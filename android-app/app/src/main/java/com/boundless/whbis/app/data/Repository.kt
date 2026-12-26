package com.boundless.whbis.app.data

/**
 * 数据层：实体定义 + 仓库接口。
 * 实体字段对齐 src/static/lines/index.json 与官方接口的字段口径。
 */

/** 线路索引条目 */
data class Line(
    val code: String = "",
    val no: String = "",
    val name: String = "",
    val company: String = "",
    val start: String = "",
    val end: String = "",
    val loop: Boolean = false,
    val dirs: List<Int> = listOf(0, 1)
)

/** 站点 */
data class Station(
    val id: String = "",
    val name: String = "",
    val lat: Double = 0.0,
    val lng: Double = 0.0,
    val order: Int = 0
)

/** 地理坐标（GCJ-02） */
data class GeoPoint(val lat: Double = 0.0, val lng: Double = 0.0)

/** 线路走向 */
data class Route(
    val lineNo: String = "",
    val direction: Int = 0,
    val points: List<GeoPoint> = emptyList(),
    val stations: List<Station> = emptyList(),
    val snapped: Boolean = false
)

/** 实时车辆 */
data class Bus(
    val id: String = "",
    val selfNo: String = "",
    val lineNo: String = "",
    val direction: Int = 0,
    val lat: Double = 0.0,
    val lng: Double = 0.0,
    val speed: Double = 0.0,
    val arrived: Boolean = false,
    val planTime: String? = null
)

/** 缓存条目 */
data class CacheEntry(val at: Long, val buses: List<Bus>)

/** 线路索引仓库 */
interface LineRepository {
    suspend fun all(): List<Line>
    fun find(no: String): Line?
    fun byCompany(company: String): List<Line>
    fun suggest(keyword: String, limit: Int = 12): List<Line>
}

/** 实时车辆仓库 */
interface VehicleRepository {
    suspend fun realtime(lineNo: String, direction: Int): List<Bus>
    fun lastCache(): CacheEntry?
}

/** 线路走向仓库 */
interface RouteRepository {
    suspend fun route(lineNo: String, direction: Int): Route?
}
