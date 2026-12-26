package com.boundless.whbis.app.ui.screen.map

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * 地图相机：管理中心经纬度、缩放级别，提供经纬度 ↔ 像素坐标的双向投影。
 * 投影采用 Web Mercator（与高德瓦片一致），GCJ-02 坐标系。
 * 约定：pan(dx, dy) 表示「把地图内容在屏幕上平移 (dx, dy) 像素」（dx 向右为正，dy 向下为正）。
 */
@Stable
class MapCamera(
    initialCenterLat: Double = 30.5928,
    initialCenterLng: Double = 114.3055,
    initialZoom: Float = 11f
) {
    /** 中心纬度 */
    var centerLat by mutableStateOf(initialCenterLat)
        private set
    /** 中心经度 */
    var centerLng by mutableStateOf(initialCenterLng)
        private set
    /** 缩放级别（3~18，允许小数） */
    var zoom by mutableStateOf(initialZoom)
        private set
    /** 地图容器像素尺寸（布局完成后由 onSizeChanged 写入） */
    var size by mutableStateOf(Offset.Zero)
        private set

    /** 设置容器尺寸，触发重投影 */
    fun setSize(width: Float, height: Float) {
        if (width > 0f && height > 0f) size = Offset(width, height)
    }

    /** 平移地图内容：dx 向右为正，dy 向下为正 */
    fun pan(dx: Float, dy: Float) {
        if (dx == 0f && dy == 0f) return
        val metersPerPixel = metersPerPixel()
        val latMetersPerDeg = 111320.0
        val lngMetersPerDeg = max(111320.0 * cos(centerLat * Math.PI / 180.0), 1.0)
        // 内容右移 dx → 中心经度减小；内容下移 dy → 中心纬度增大（往北看）
        centerLng -= dx * metersPerPixel / lngMetersPerDeg
        centerLat += dy * metersPerPixel / latMetersPerDeg
        centerLat = centerLat.coerceIn(-85.0, 85.0)
        centerLng = ((centerLng + 540.0) % 360.0) - 180.0
    }

    /** 按钮缩放：直接增减缩放级别 */
    fun zoomBy(delta: Float) {
        zoom = (zoom + delta).coerceIn(MIN_ZOOM, MAX_ZOOM)
    }

    /** 双指缩放：factor 为缩放倍数（>1 放大），以容器像素坐标 focus 为锚点保持该点不动 */
    fun zoomBy(factor: Float, focus: Offset) {
        if (!factor.isFinite() || factor <= 0f) return
        val delta = (ln(factor.toDouble()) / ln(2.0)).toFloat()
        val newZoom = (zoom + delta).coerceIn(MIN_ZOOM, MAX_ZOOM)
        if (newZoom == zoom) return
        val anchor = pxToLatLng(focus.x, focus.y)
        zoom = newZoom
        val after = latLngToPx(anchor.first, anchor.second)
        pan(focus.x - after.x, focus.y - after.y)
    }

    /** 设置中心点 */
    fun setCenter(lat: Double, lng: Double) {
        centerLat = lat.coerceIn(-85.0, 85.0)
        centerLng = ((lng + 540.0) % 360.0) - 180.0
    }

    /** 设置缩放级别（避免与属性 setter 的 JVM 签名冲突） */
    fun setZoomLevel(z: Float) {
        zoom = z.coerceIn(MIN_ZOOM, MAX_ZOOM)
    }

    /**
     * 缩放到指定经纬度范围（自适应视野）：在墨卡托平面上按容器尺寸计算能完整容纳该范围的缩放级别，
     * 不再依赖与屏幕宽高比无关的粗略估算；单点 / 直线范围会扩出最小跨度避免除零。
     */
    fun fitBounds(minLat: Double, maxLat: Double, minLng: Double, maxLng: Double, paddingFraction: Float = 0.80f) {
        if (!minLat.isFinite() || !maxLat.isFinite() || !minLng.isFinite() || !maxLng.isFinite()) return
        if (minLat > maxLat || minLng > maxLng) return
        val w = if (size.x > 1f) size.x.toDouble() else 1080.0
        val h = if (size.y > 1f) size.y.toDouble() else 1600.0
        var lat0 = minLat
        var lat1 = maxLat
        var lng0 = minLng
        var lng1 = maxLng
        if (lat1 - lat0 < 1e-4) { lat0 -= 0.002; lat1 += 0.002 }
        if (lng1 - lng0 < 1e-4) { lng0 -= 0.002; lng1 += 0.002 }
        val dx = (mercX(lng1) - mercX(lng0)).coerceAtLeast(1e-9)
        val dy = (mercY(lat0) - mercY(lat1)).coerceAtLeast(1e-9)
        val zx = ln(w * paddingFraction / dx) / ln(2.0)
        val zy = ln(h * paddingFraction / dy) / ln(2.0)
        zoom = min(zx, zy).toFloat().coerceIn(MIN_ZOOM, MAX_ZOOM)
        centerLat = ((lat0 + lat1) / 2.0).coerceIn(-85.0, 85.0)
        centerLng = (((lng0 + lng1) / 2.0 + 540.0) % 360.0) - 180.0
    }

    /** 当前缩放级别对应的每像素米数（Web Mercator，纬度 0 处） */
    private fun metersPerPixel(): Double =
        40075016.686 / (256.0 * Math.pow(2.0, zoom.toDouble()))

    /** 经纬度 → 像素坐标（相对容器左上角） */
    fun latLngToPx(lat: Double, lng: Double): Offset {
        val cw = size.x
        val ch = size.y
        if (cw <= 0f || ch <= 0f) return Offset.Zero
        val worldSize = 256.0 * Math.pow(2.0, zoom.toDouble())
        val x = (lng + 180.0) / 360.0 * worldSize
        val y = mercYNorm(lat) * worldSize
        val centerWorldX = (centerLng + 180.0) / 360.0 * worldSize
        val centerWorldY = mercYNorm(centerLat) * worldSize
        return Offset(
            ((x - centerWorldX) + cw / 2f).toFloat(),
            ((y - centerWorldY) + ch / 2f).toFloat()
        )
    }

    /** 像素坐标 → 经纬度 */
    fun pxToLatLng(px: Float, py: Float): Pair<Double, Double> {
        val cw = size.x
        val ch = size.y
        if (cw <= 0f || ch <= 0f) return Pair(centerLat, centerLng)
        val worldSize = 256.0 * Math.pow(2.0, zoom.toDouble())
        val centerWorldX = (centerLng + 180.0) / 360.0 * worldSize
        val centerWorldY = mercYNorm(centerLat) * worldSize
        val x = centerWorldX + (px - cw / 2f)
        val y = centerWorldY + (py - ch / 2f)
        val lng = x / worldSize * 360.0 - 180.0
        val n = Math.PI - 2.0 * Math.PI * y / worldSize
        val lat = 180.0 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
        return Pair(lat.coerceIn(-85.0, 85.0), lng)
    }

    companion object {
        const val MIN_ZOOM = 3f
        const val MAX_ZOOM = 18f

        /** z=0 时世界宽度 256px 下的墨卡托 X */
        private fun mercX(lng: Double): Double = (lng + 180.0) / 360.0 * 256.0

        /** z=0 时世界宽度 256px 下的墨卡托 Y */
        private fun mercY(lat: Double): Double = mercYNorm(lat) * 256.0

        /** 纬度 → 归一化墨卡托 Y（0~1） */
        private fun mercYNorm(lat: Double): Double {
            val s = sin(lat * Math.PI / 180.0).coerceIn(-0.9999, 0.9999)
            return (1.0 - ln((1.0 + s) / (1.0 - s)) / Math.PI) / 2.0
        }
    }
}

/** 创建地图相机实例（默认视野：武汉市中心） */
@Composable
fun rememberMapCamera(
    initialCenterLat: Double = 30.5928,
    initialCenterLng: Double = 114.3055,
    initialZoom: Float = 11f
): MapCamera = remember { MapCamera(initialCenterLat, initialCenterLng, initialZoom) }