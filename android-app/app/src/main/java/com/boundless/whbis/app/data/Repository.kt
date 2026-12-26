package com.boundless.whbis.app.data

/**
 * 数据层：实体定义 + 仓库接口。
 * 实体字段对齐 src/static/lines/lines.json 与官方接口的字段口径。
 */

/** 线路索引条目（lines.json 的 lines[]） */
data class Line(
    val code: String = "",
    val no: String = "",
    val name: String = "",
    val org: String = "",
    val start: String = "",
    val end: String = "",
    val loop: Boolean = false,
    val dirs: List<Int> = listOf(0, 1),
    val early: String = "",
    val last: String = "",
    val price: String = "",
    val status: String = "",
    val stopCount: Int = 0
) {
    /**
     * 实时接口请求用的线路编码：H5 的「内部编码」。
     * 多数线路 code == no；但夜行703（code=YX703）、H81~H99（code=81~99）等对外展示号与请求号不同，
     * 官方 /detailData 接口按 code 传 lineId。走向分片资产则相反，是按 [no] 存的（已验证 19 条全部命中）。
     */
    val reqCode: String get() = code.ifBlank { no }

    /** 所属营运主体 key（JT / CC / ML / HQ / XZ / XL / YK / JC / SS） */
    val companyKey: String get() = companyKeyOfLine(no, org)

    /** 展示用公司简称 */
    val companyLabel: String get() = COMPANIES[companyKey]?.short ?: "公交集团"
}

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
    val order: String = ""
) {
    /** 列表/标签展示名：优先自编号，其次 hash 前 6 位 */
    val label: String get() = selfNo.ifEmpty { id.take(6) }
}

/** 一次实时快照 */
data class RealtimeSnapshot(
    val at: Long = 0L,
    val buses: List<Bus> = emptyList(),
    val plans: List<String> = emptyList()
)

/** 缓存条目 */
data class CacheEntry(val at: Long, val buses: List<Bus>)

/** 收藏条目（最多 10 条，与 H5 favorites.ts 的 FAV_MAX 一致） */
data class Favorite(val code: String, val no: String, val name: String, val direction: Int = 0)

/** 线路索引仓库 */
interface LineRepository {
    suspend fun all(): List<Line>
    fun find(no: String): Line?
    fun byCompany(companyKey: String): List<Line>
    fun suggest(keyword: String, limit: Int = 12): List<Line>
}

/** 实时车辆仓库 */
interface VehicleRepository {
    suspend fun realtime(lineNo: String, direction: Int): RealtimeSnapshot
    fun lastCache(): CacheEntry?
}

/** 线路走向仓库 */
interface RouteRepository {
    suspend fun route(lineNo: String, direction: Int): Route?
}