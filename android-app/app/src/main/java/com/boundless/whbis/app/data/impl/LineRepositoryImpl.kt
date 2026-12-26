package com.boundless.whbis.app.data.impl

import android.content.Context
import com.boundless.whbis.app.data.GeoPoint
import com.boundless.whbis.app.data.LINE_NATURAL_ORDER
import com.boundless.whbis.app.data.Line
import com.boundless.whbis.app.data.LineRepository
import com.boundless.whbis.app.data.Route
import com.boundless.whbis.app.data.RouteRepository
import com.boundless.whbis.app.data.Station
import com.boundless.whbis.app.data.companyKeyOfNo
import com.boundless.whbis.app.data.foreignShardOf
import com.boundless.whbis.app.data.naturalCompare
import com.boundless.whbis.app.data.shardOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * 线路索引 + 走向仓库实现：从 assets 读取静态 JSON。
 * lines.json 为全量索引（1333 条），一次性解析成不可变快照后发布，UI 线程只读快照，不存在并发读写；
 * 走向按需懒加载分片（集团线 jt/JTNN.json，非集团线 <abbr>/<ABBRNN>.json），结果带缓存。
 */
class LineRepositoryImpl(
    private val context: Context,
    private val indexFile: String = "lines/lines.json"
) : LineRepository, RouteRepository {

    @Volatile
    private var lines: List<Line> = emptyList()

    @Volatile
    private var byNo: Map<String, Line> = emptyMap()

    @Volatile
    private var loaded = false
    private val loadMutex = Mutex()

    /** 走向缓存：key = "线路号|方向"，sentinel 值表示「确认无数据」，避免重复读盘 */
    private val routeCache = HashMap<String, Route?>()
    private val routeLock = Any()
    private val noRoute = Route()

    /** 首次访问时在 IO 线程解析索引，解析完成后整体发布（失败则保持空列表，UI 显示空态） */
    private suspend fun ensureLoaded() {
        if (loaded) return
        loadMutex.withLock {
            if (loaded) return
            val parsed: Map<String, Line> = withContext(Dispatchers.IO) {
                try {
                    val text = context.assets.open(indexFile).bufferedReader().use { it.readText() }
                    val root = JSONObject(text)
                    val arr = root.optJSONArray("lines") ?: JSONArray()
                    val map = LinkedHashMap<String, Line>(arr.length())
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val no = o.optString("no", "")
                        if (no.isEmpty()) continue
                        val dirs = mutableListOf<Int>()
                        val dirArr = o.optJSONArray("dirs")
                        if (dirArr != null) {
                            for (k in 0 until dirArr.length()) dirs += dirArr.optInt(k, 0)
                        }
                        map[no] = Line(
                            code = o.optString("code", no),
                            no = no,
                            name = o.optString("name", no),
                            org = o.optString("org", ""),
                            start = o.optString("start", ""),
                            end = o.optString("end", ""),
                            loop = o.optInt("type", 0) == 1,
                            dirs = if (dirs.isEmpty()) listOf(0, 1) else dirs,
                            early = o.optString("early", ""),
                            last = o.optString("last", ""),
                            price = o.optString("price", ""),
                            status = o.optString("status", ""),
                            stopCount = o.optInt("stops", 0)
                        )
                    }
                    map
                } catch (e: Exception) {
                    android.util.Log.w("WHBIS/LINE", "线路索引加载失败: ${e.message}")
                    emptyMap()
                }
            }
            byNo = parsed
            lines = parsed.values.sortedWith(LINE_NATURAL_ORDER)
            loaded = true
        }
    }

    override suspend fun all(): List<Line> {
        ensureLoaded()
        return lines
    }

    /** 注意：find/byCompany/suggest 读取已加载快照，调用前须先 all()；未加载时返回空结果 */
    override fun find(no: String): Line? = byNo[no] ?: byNo[no.trim()]

    override fun byCompany(companyKey: String): List<Line> =
        if (companyKey.isEmpty()) lines else lines.filter { it.companyKey == companyKey }

    /** 线路号前缀优先，其次线路号包含，再按自然顺序；同一线路只出现一次 */
    override fun suggest(keyword: String, limit: Int): List<Line> {
        val kw = keyword.trim()
        if (kw.isEmpty()) return emptyList()
        return lines.asSequence()
            .filter { it.no.contains(kw, true) || it.name.contains(kw, true) }
            .sortedWith(compareBy<Line> { if (it.no.startsWith(kw, true)) 0 else 1 }.then(LINE_NATURAL_ORDER))
            .take(limit)
            .toList()
    }

    /** 按公司分片懒加载线路走向（磁盘读取在 IO 线程，路径口径与 H5 lineAsset.shardRel 一致） */
    override suspend fun route(lineNo: String, direction: Int): Route? {
        val key = "$lineNo|$direction"
        synchronized(routeLock) { routeCache[key]?.let { return if (it === noRoute) null else it } }

        val result: Route? = withContext(Dispatchers.IO) {
            try {
                val abbr = companyKeyOfNo(lineNo)
                val file = if (abbr == "JT") shardOf(lineNo) else foreignShardOf(lineNo, abbr)
                val path = if (abbr == "JT") "lines/jt/$file.json" else "lines/${abbr.lowercase()}/$file.json"
                val text = context.assets.open(path).bufferedReader().use { it.readText() }
                val root = JSONObject(text)
                val linesObj = root.optJSONObject("lines") ?: throw IllegalArgumentException("lines not found")
                val lineObj = linesObj.optJSONObject(lineNo) ?: throw IllegalArgumentException("line $lineNo not found in $file")
                val dirsObj = lineObj.optJSONObject("dirs") ?: throw IllegalArgumentException("dirs not found")
                val dir = dirsObj.optJSONObject(direction.toString()) ?: throw IllegalArgumentException("dir $direction not found")

                // 站点
                val stations = mutableListOf<Station>()
                val stopsArr = dir.optJSONArray("stops")
                if (stopsArr != null) {
                    for (i in 0 until stopsArr.length()) {
                        val s = stopsArr.optJSONObject(i) ?: continue
                        val lat = s.optDouble("latitude", 0.0)
                        val lng = s.optDouble("longitude", 0.0)
                        if (!lat.isFinite() || !lng.isFinite()) continue
                        stations += Station(
                            id = s.optString("stopId", ""),
                            name = s.optString("stopName", ""),
                            lat = lat,
                            lng = lng,
                            order = s.optInt("stopNo", i + 1)
                        )
                    }
                }

                // 走向：扁平数组 [lng, lat, lng, lat, ...]
                val points = mutableListOf<GeoPoint>()
                val routeArr = dir.optJSONArray("route")
                if (routeArr != null) {
                    var i = 0
                    while (i + 1 < routeArr.length()) {
                        val lng = routeArr.optDouble(i, Double.NaN)
                        val lat = routeArr.optDouble(i + 1, Double.NaN)
                        if (lat.isFinite() && lng.isFinite() && lat != 0.0 && lng != 0.0) {
                            points += GeoPoint(lat = lat, lng = lng)
                        }
                        i += 2
                    }
                }

                if (points.isEmpty() && stations.isEmpty()) null
                else Route(lineNo, direction, points, stations, dir.optBoolean("snapped", false))
            } catch (e: Exception) {
                android.util.Log.w("WHBIS/ROUTE", "走向加载失败 $lineNo ($direction): ${e.message}")
                null
            }
        }
        synchronized(routeLock) { routeCache[key] = result ?: noRoute }
        return result
    }
}