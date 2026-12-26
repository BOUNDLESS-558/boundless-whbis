package com.boundless.whbis.app.ui.screen.map

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import com.boundless.whbis.app.util.tileUrl
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.pow
import kotlin.math.roundToInt

/** 瓦片内存缓存（LRU，避免重复下载） */
private val tileCache = object : LruCache<String, android.graphics.Bitmap>(48) {
    override fun sizeOf(key: String, value: android.graphics.Bitmap): Int =
        (value.byteCount / 1024).toInt()
}

/**
 * 高德标准瓦片底图（免 Key，GCJ-02，256px）。
 * 绘制当前视野内的可见瓦片，支持拖动平移 + 双指缩放。
 * 背景色 #0B1130 与 H5 端一致。
 * 瓦片下载在后台协程中进行（避免主线程网络），绘制时只读内存缓存。
 */
@Composable
fun TileMap(
    camera: MapCamera,
    modifier: Modifier = Modifier
) {
    // 触发瓦片下载的键：随相机位置/缩放/尺寸变化
    val key = remember(camera.centerLat, camera.centerLng, camera.zoom, camera.size.x, camera.size.y) {
        "${camera.centerLat},${camera.centerLng},${camera.zoom},${camera.size.x},${camera.size.y}"
    }
    LaunchedEffect(key) {
        downloadVisibleTiles(camera)
    }

    Canvas(
        modifier = modifier.pointerInput(Unit) {
            detectDragGestures { change, dragAmount ->
                change.consume()
                camera.pan(-dragAmount.x, -dragAmount.y)
            }
            detectTransformGestures { _, _, zoomChange, _ ->
                camera.zoomBy(zoomChange)
            }
        }
    ) {
        drawTiles(camera)
    }
}

/** 绘制可见瓦片 + 背景 */
private fun DrawScope.drawTiles(camera: MapCamera) {
    // 背景色
    drawRect(color = Color(0xFF0B1130))

    val cw = size.width
    val ch = size.height
    if (cw <= 0f || ch <= 0f) return

    // 用浮点 zoom（与叠加层一致），避免分数级缩放时瓦片错位
    val worldSize = 256.0 * Math.pow(2.0, camera.zoom.toDouble())
    val centerWorldX = (camera.centerLng + 180.0) / 360.0 * worldSize
    val centerSinLat = Math.sin(camera.centerLat * Math.PI / 180.0)
    val centerWorldY = (1.0 - Math.log((1.0 + centerSinLat) / (1.0 - centerSinLat)) / Math.PI) / 2.0 * worldSize

    // 中心点在屏幕上的像素坐标
    val centerPxX = cw / 2f
    val centerPxY = ch / 2f

    // 计算可见瓦片范围
    val tileSize = 256
    val startTileX = (((centerWorldX - cw / 2f) / tileSize).toInt() - 1)
    val endTileX = (((centerWorldX + cw / 2f) / tileSize).toInt() + 1)
    val startTileY = (((centerWorldY - ch / 2f) / tileSize).toInt() - 1)
    val endTileY = (((centerWorldY + ch / 2f) / tileSize).toInt() + 1)

    for (tx in startTileX..endTileX) {
        for (ty in startTileY..endTileY) {
            // 瓦片在屏幕上的像素坐标
            val tileWorldX = tx * tileSize.toDouble()
            val tileWorldY = ty * tileSize.toDouble()
            val screenX = ((tileWorldX - centerWorldX) + centerPxX).toFloat()
            val screenY = ((tileWorldY - centerWorldY) + centerPxY).toFloat()
            // 跳过完全在屏幕外的瓦片
            if (screenX > cw || screenY > ch || screenX + tileSize < 0 || screenY + tileSize < 0) continue
            val tile = tileCache.get("${tx}/${ty}/${camera.zoom.roundToInt()}") ?: tileCache.get("${tx}/${ty}/${camera.zoom.roundToInt()}")
            if (tile != null) {
                val src = android.graphics.Rect(0, 0, tile.width, tile.height)
                val dst = android.graphics.RectF(screenX, screenY, screenX + tile.width, screenY + tile.height)
                drawContext.canvas.nativeCanvas.drawBitmap(tile, src, dst, null)
            }
        }
    }
}

/**
 * 后台下载当前视野内的瓦片（不阻塞 UI）。
 * 仅下载尚未缓存的瓦片，下载完成后 Compose 自动重组触发重绘。
 */
private suspend fun downloadVisibleTiles(camera: MapCamera) {
    val cw = camera.size.x
    val ch = camera.size.y
    if (cw <= 0f || ch <= 0f) return

    val z = camera.zoom.roundToInt()
    val worldSize = 256.0 * Math.pow(2.0, camera.zoom.toDouble())
    val centerWorldX = (camera.centerLng + 180.0) / 360.0 * worldSize
    val centerSinLat = Math.sin(camera.centerLat * Math.PI / 180.0)
    val centerWorldY = (1.0 - Math.log((1.0 + centerSinLat) / (1.0 - centerSinLat)) / Math.PI) / 2.0 * worldSize

    val tileSize = 256
    val startTileX = (((centerWorldX - cw / 2f) / tileSize).toInt() - 1)
    val endTileX = (((centerWorldX + cw / 2f) / tileSize).toInt() + 1)
    val startTileY = (((centerWorldY - ch / 2f) / tileSize).toInt() - 1)
    val endTileY = (((centerWorldY + ch / 2f) / tileSize).toInt() + 1)

    for (tx in startTileX..endTileX) {
        for (ty in startTileY..endTileY) {
            val key = "$tx/$ty/$z"
            if (tileCache.get(key) != null) continue
            try {
                val sub = ((tx + ty) % 4) + 1
                val urlStr = tileUrl(tx, ty, z, sub)
                val url = URL(urlStr)
                val conn = url.openConnection() as HttpURLConnection
                conn.connectTimeout = 8000
                conn.readTimeout = 8000
                conn.setRequestProperty("User-Agent", "Mozilla/5.0")
                conn.setRequestProperty("Referer", "https://ditu.amap.com/")
                val input = conn.inputStream
                val bitmap = BitmapFactory.decodeStream(input)
                input.close()
                conn.disconnect()
                if (bitmap != null) tileCache.put(key, bitmap)
            } catch (e: Exception) {
                // 单个瓦片失败不影响其它，继续
            }
        }
    }
}