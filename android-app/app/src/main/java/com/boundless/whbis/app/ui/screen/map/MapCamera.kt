package com.boundless.whbis.app.ui.screen.map

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.Constraints
import kotlin.math.abs
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 地图相机：管理中心经纬度、缩放级别，提供经纬度↔像素坐标的双向投影。
 * 投影采用 Web Mercator（与高德瓦片一致），GCJ-02 坐标系。
 */
@Stable
class MapCamera(
    initialCenterLat: Double = 30.5928,
    initialCenterLng: Double = 114.3055,
    initialZoom: Float = 12f
) {
    /** 中心纬度 */
    var centerLat by mutableStateOf(initialCenterLat)
        private set
    /** 中心经度 */
    var centerLng by mutableStateOf(initialCenterLng)
        private set
    /** 缩放级别（1~20） */
    var zoom by mutableStateOf(initialZoom)
        private set

    /** 地图容器像素尺寸 */
    var size by mutableStateOf(Offset.Zero)
        private set

    /** 设置容器尺寸，触发重投影 */
    fun setSize(width: Float, height: Float) {
        size = Offset(width, height)
    }

    /** 平移：dx/dy 为像素偏移量 */
    fun pan(dx: Float, dy: Float) {
        val metersPerPixel = metersPerPixel()
        // 经度偏移：1° 经度 ≈ 111320m × cos(lat)
        val latMetersPerDeg = 111320.0
        val lngMetersPerDeg = 111320.0 * Math.cos(centerLat * Math.PI / 180.0)
        centerLng -= dx.toDouble() * metersPerPixel / lngMetersPerDeg
        centerLat += dy.toDouble() * metersPerPixel / latMetersPerDeg
        // 纬度裁剪到 [-85, 85]（Web Mercator 极限）
        centerLat = centerLat.coerceIn(-85.0, 85.0)
        // 经度裁剪到 [-180, 180]
        centerLng = ((centerLng + 540.0) % 360.0 - 180.0).coerceIn(-180.0, 180.0)
    }

    /** 缩放：以容器中心为锚点 */
    fun zoomBy(delta: Float) {
        zoom = (zoom + delta).coerceIn(3f, 18f)
    }

    /** 设置中心点 */
    fun setCenter(lat: Double, lng: Double) {
        centerLat = lat.coerceIn(-85.0, 85.0)
        centerLng = ((lng + 540.0) % 360.0 - 180.0).coerceIn(-180.0, 180.0)
    }

    /** 设置缩放级别（避免与属性 setter 的 JVM 签名冲突） */
    fun setZoomLevel(z: Float) {
        zoom = z.coerceIn(3f, 18f)
    }

    /** 缩放到指定经纬度范围（自适应视野） */
    fun fitBounds(minLat: Double, maxLat: Double, minLng: Double, maxLng: Double) {
        val latRange = maxLat - minLat
        val lngRange = maxLng - minLng
        if (latRange <= 0 || lngRange <= 0) return
        val centerLatNew = (minLat + maxLat) / 2
        val centerLngNew = (minLng + maxLng) / 2
        // 根据范围估算缩放级别
        val zoomX = lg(lngRange / 360.0)
        val zoomY = lg(latRange / 170.0)
        val newZoom = min(zoomX, zoomY).coerceIn(3f, 18f)
        centerLat = centerLatNew.coerceIn(-85.0, 85.0)
        centerLng = ((centerLngNew + 540.0) % 360.0 - 180.0).coerceIn(-180.0, 180.0)
        zoom = newZoom
    }

    /** 当前缩放级别对应的每像素米数（Web Mercator） */
    private fun metersPerPixel(): Double {
        // 地球周长 ≈ 40075016.686m，缩放 z 时每像素 = 周长 / (256 × 2^z)
        return 40075016.686 / (256.0 * Math.pow(2.0, zoom.toDouble()))
    }

    /** 经纬度 → 像素坐标（相对容器左上角） */
    fun latLngToPx(lat: Double, lng: Double): Offset {
        val cw = size.x
        val ch = size.y
        if (cw <= 0f || ch <= 0f) return Offset.Zero
        // Web Mercator：X = (lng + 180) / 360 × 256 × 2^z
        val worldSize = 256.0 * Math.pow(2.0, zoom.toDouble())
        val x = (lng + 180.0) / 360.0 * worldSize
        // Y 采用墨卡托投影：y = (1 - ln(tan(lat) + sec(lat)) / π) / 2 × worldSize
        val sinLat = Math.sin(lat * Math.PI / 180.0)
        val y = (1.0 - ln((1.0 + sinLat) / (1.0 - sinLat)) / Math.PI) / 2.0 * worldSize
        // 减去中心点像素，转换到容器坐标
        val centerWorldX = (centerLng + 180.0) / 360.0 * worldSize
        val centerSinLat = Math.sin(centerLat * Math.PI / 180.0)
        val centerWorldY = (1.0 - ln((1.0 + centerSinLat) / (1.0 - centerSinLat)) / Math.PI) / 2.0 * worldSize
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
        val centerSinLat = Math.sin(centerLat * Math.PI / 180.0)
        val centerWorldY = (1.0 - ln((1.0 + centerSinLat) / (1.0 - centerSinLat)) / Math.PI) / 2.0 * worldSize
        val x = centerWorldX + (px - cw / 2f)
        val y = centerWorldY + (py - ch / 2f)
        // 反墨卡托
        val lng = x / worldSize * 360.0 - 180.0
        val n = Math.PI - 2.0 * Math.PI * y / worldSize
        val lat = 180.0 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
        return Pair(lat.coerceIn(-85.0, 85.0), lng)
    }

    /** 根据范围估算缩放级别：zoom ≈ log2(1/ratio) */
    private fun lg(rangeRatio: Double): Float {
        if (rangeRatio <= 0) return 3f
        return (Math.log(1.0 / rangeRatio) / Math.log(2.0)).toFloat().coerceIn(3f, 18f)
    }
}

/** 创建地图相机实例 */
@Composable
fun rememberMapCamera(
    initialCenterLat: Double = 30.5928,
    initialCenterLng: Double = 114.3055,
    initialZoom: Float = 12f
): MapCamera = remember { MapCamera(initialCenterLat, initialCenterLng, initialZoom) }
