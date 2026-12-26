package com.boundless.whbis.app.ui.screen.map

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.RectF
import android.util.LruCache
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import com.boundless.whbis.app.util.tileUrl
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.floor
import kotlin.math.roundToInt

/**
 * 瓦片内存缓存：LruCache 的 maxSize 单位是「sizeOf 返回值的单位」，sizeOf 返回 KB，
 * 所以这里是 24 * 1024 KB = 24MB（旧实现传 48 被当成 48KB，一张 256KB 的瓦片都存不住）。
 */
private val tileCache = object : LruCache<String, Bitmap>(24 * 1024) {
    override fun sizeOf(key: String, value: Bitmap): Int = (value.byteCount / 1024).coerceAtLeast(1)
}

/** 瓦片到货版本号：每次有新瓦片写入自增；Canvas 在绘制阶段读取它，从而自动重绘 */
private var tileVersion by mutableIntStateOf(0)

/** 视野快照（center + zoom + 容器尺寸），用于触发瓦片加载 */
private data class TileViewport(
    val lat: Double,
    val lng: Double,
    val zoom: Float,
    val w: Float,
    val h: Float
)

/**
 * 高德标准瓦片底图（免 Key，GCJ-02，256px）。
 * 修复点：
 *  1. 瓦片下载切到 Dispatchers.IO（旧实现直接在 Main 协程里阻塞联网，每张都抛 NetworkOnMainThreadException 被吞掉 → 永远白板）；
 *  2. LRU 容量改为 24MB（旧实现 48KB，写入即被淘汰）；
 *  3. 新瓦片到货后自增版本号触发 Canvas 重绘（旧实现非 State，到货也不重绘）；
 *  4. 瓦片层与叠加层统一按整数瓦片级 + 缩放倍率绘制，捏合缩放到小数级别不再错位；
 *  5. 拖动 / 捏合 / 点按合并到同一个手势检测器，并放在最底层瓦片画布上：
 *     Compose 的触摸命中会停在最上层带 pointerInput 的兄弟节点，若点按层盖在瓦片层之上，
 *     底图就再也收不到拖动和缩放；所以上层叠加层（走向/车辆）只负责绘制，不注册任何手势。
 */
@Composable
fun TileMap(
    camera: MapCamera,
    modifier: Modifier = Modifier,
    onTap: (Offset) -> Unit = {}
) {
    // 用 rememberUpdatedState 包一层：pointerInput 只以 camera 为 key，不会因回调变化重启
    val currentOnTap by rememberUpdatedState(onTap)

    // 视野变化（防抖由 collectLatest 完成：拖动中旧任务被取消，停手后只下载最终视野）
    LaunchedEffect(camera) {
        snapshotFlow {
            TileViewport(camera.centerLat, camera.centerLng, camera.zoom, camera.size.x, camera.size.y)
        }.collectLatest { vp ->
            if (vp.w > 0f && vp.h > 0f) loadVisibleTiles(vp)
        }
    }

    Canvas(
        modifier = modifier.pointerInput(camera) {
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false)
                val touchSlop = viewConfiguration.touchSlop
                var pastSlop = false
                var multiTouch = false
                var canceled = false
                var totalPan = Offset.Zero
                do {
                    val event = awaitPointerEvent()
                    canceled = event.changes.any { it.isConsumed }
                    if (!canceled) {
                        if (event.changes.count { it.pressed } > 1) multiTouch = true
                        val zoomChange = event.calculateZoom()
                        val panChange = event.calculatePan()
                        totalPan += panChange
                        if (!pastSlop && (totalPan.getDistance() > touchSlop || kotlin.math.abs(1f - zoomChange) > 0.05f)) {
                            pastSlop = true
                        }
                        if (pastSlop) {
                            // 超过触摸阈值才算拖动/缩放：先以双指中心为锚点缩放，再平移
                            val centroid = event.calculateCentroid(useCurrent = false)
                            if (zoomChange != 1f) camera.zoomBy(zoomChange, centroid)
                            if (panChange != Offset.Zero) camera.pan(panChange.x, panChange.y)
                            event.changes.forEach { if (it.position != it.previousPosition) it.consume() }
                        }
                    }
                } while (!canceled && event.changes.any { it.pressed })

                // 没有移动、没有多指、没被按钮等上层消费 → 视为点按（用于点选车辆）
                if (!canceled && !pastSlop && !multiTouch) {
                    currentOnTap(down.position)
                }
            }
        }
    ) {
        // 读取版本号：瓦片到货后自动触发重绘
        val tick = tileVersion
        @Suppress("UNUSED_VARIABLE")
        val unused = tick
        drawTiles(camera)
    }
}

/** 绘制当前视野内的瓦片 + 背景（无损缩放：整数瓦片级 z，倍率 scale = 2^(zoom - z)） */
private fun DrawScope.drawTiles(camera: MapCamera) {
    drawRect(color = Color(0xFF0B1130))

    val cw = size.width
    val ch = size.height
    if (cw <= 0f || ch <= 0f) return

    val z = camera.zoom.roundToInt().coerceIn(MapCamera.MIN_ZOOM.toInt(), MapCamera.MAX_ZOOM.toInt())
    val scale = Math.pow(2.0, (camera.zoom - z).toDouble()).toFloat() // 当前缩放下的 1 个 z 级瓦片像素 = 256 * scale
    val tilePx = 256f * scale
    val worldSize = 256.0 * Math.pow(2.0, z.toDouble())
    val centerWorldX = (camera.centerLng + 180.0) / 360.0 * worldSize
    val centerWorldY = mercYNorm(camera.centerLat) * worldSize

    // 可见瓦片范围（z 级像素空间）
    val left = centerWorldX - (cw / 2f) / scale
    val right = centerWorldX + (cw / 2f) / scale
    val top = centerWorldY - (ch / 2f) / scale
    val bottom = centerWorldY + (ch / 2f) / scale

    val maxTile = (1 shl z) - 1
    val x0 = floor(left / 256.0).toInt().coerceIn(0, maxTile)
    val x1 = floor(right / 256.0).toInt().coerceIn(0, maxTile)
    val y0 = floor(top / 256.0).toInt().coerceIn(0, maxTile)
    val y1 = floor(bottom / 256.0).toInt().coerceIn(0, maxTile)

    val canvas = drawContext.canvas.nativeCanvas
    for (tx in x0..x1) {
        for (ty in y0..y1) {
            val tile = tileCache.get("$z/$tx/$ty") ?: continue
            val screenX = ((tx * 256.0 - centerWorldX) * scale + cw / 2f).toFloat()
            val screenY = ((ty * 256.0 - centerWorldY) * scale + ch / 2f).toFloat()
            canvas.drawBitmap(tile, null, RectF(screenX, screenY, screenX + tilePx, screenY + tilePx), null)
        }
    }
}

/** 后台（IO 线程）下载当前视野内尚缓存的瓦片；全部完成后回到调用协程（主线程）写缓存并自增版本号 */
private suspend fun loadVisibleTiles(vp: TileViewport) {
    val z = vp.zoom.roundToInt().coerceIn(MapCamera.MIN_ZOOM.toInt(), MapCamera.MAX_ZOOM.toInt())
    val scale = Math.pow(2.0, (vp.zoom - z).toDouble())
    val worldSize = 256.0 * Math.pow(2.0, z.toDouble())
    val centerWorldX = (vp.lng + 180.0) / 360.0 * worldSize
    val centerWorldY = mercYNorm(vp.lat) * worldSize

    val left = centerWorldX - (vp.w / 2f) / scale
    val right = centerWorldX + (vp.w / 2f) / scale
    val top = centerWorldY - (vp.h / 2f) / scale
    val bottom = centerWorldY + (vp.h / 2f) / scale

    val maxTile = (1 shl z) - 1
    val x0 = floor(left / 256.0).toInt().coerceIn(0, maxTile)
    val x1 = floor(right / 256.0).toInt().coerceIn(0, maxTile)
    val y0 = floor(top / 256.0).toInt().coerceIn(0, maxTile)
    val y1 = floor(bottom / 256.0).toInt().coerceIn(0, maxTile)

    val missing = ArrayList<Pair<Int, Int>>()
    for (tx in x0..x1) {
        for (ty in y0..y1) {
            if (tileCache.get("$z/$tx/$ty") == null) missing += tx to ty
        }
    }
    if (missing.isEmpty()) return

    val fetched: List<Pair<String, Bitmap?>> = withContext(Dispatchers.IO) {
        coroutineScope {
            missing.map { (tx, ty) ->
                async { "$z/$tx/$ty" to fetchTile(tx, ty, z) }
            }.awaitAll()
        }
    }

    var changed = false
    for ((key, bitmap) in fetched) {
        if (bitmap != null) {
            tileCache.put(key, bitmap)
            changed = true
        }
    }
    if (changed) tileVersion++
}

/** 下载并解码单张瓦片；任何失败返回 null（下一轮视野变化会自动重试） */
private fun fetchTile(tx: Int, ty: Int, z: Int): Bitmap? {
    var conn: HttpURLConnection? = null
    return try {
        val sub = (((tx + ty) % 4) + 4) % 4 + 1
        conn = URL(tileUrl(tx, ty, z, sub)).openConnection() as HttpURLConnection
        conn.connectTimeout = 8000
        conn.readTimeout = 8000
        conn.setRequestProperty("User-Agent", "Mozilla/5.0")
        conn.setRequestProperty("Referer", "https://ditu.amap.com/")
        conn.inputStream.use { BitmapFactory.decodeStream(it) }
    } catch (e: Exception) {
        null
    } finally {
        try { conn?.disconnect() } catch (_: Exception) { }
    }
}

/** 纬度 → 归一化墨卡托 Y（0~1），与 MapCamera 同口径 */
private fun mercYNorm(lat: Double): Double {
    val s = kotlin.math.sin(lat * Math.PI / 180.0).coerceIn(-0.9999, 0.9999)
    return (1.0 - kotlin.math.ln((1.0 + s) / (1.0 - s)) / Math.PI) / 2.0
}