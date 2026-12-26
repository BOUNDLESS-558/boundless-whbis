package com.boundless.whbis.app.data.impl

import android.content.Context
import com.boundless.whbis.app.data.CompanyInfo
import com.boundless.whbis.app.data.GeoPoint
import com.boundless.whbis.app.data.Line
import com.boundless.whbis.app.data.LineRepository
import com.boundless.whbis.app.data.Route
import com.boundless.whbis.app.data.RouteRepository
import com.boundless.whbis.app.data.Station
import com.boundless.whbis.app.data.companyKeyOfNo
import com.boundless.whbis.app.data.foreignShardOf
import com.boundless.whbis.app.data.resolveCompanyKey
import com.boundless.whbis.app.data.shardOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * 线路索引 + 走向仓库实现：从 assets 读取静态 JSON。
 * lines.json 为全量索引，按 HashMap 缓存；走向分片懒加载（集团线 jt/，非集团线公司缩写目录）。
 */
class LineRepositoryImpl(
    private val context: Context,
    private val indexFile: String = "lines/lines.json"
) : LineRepository, RouteRepository {

    private val cache = mutableMapOf<String, Line>()
    private var loaded = false

    // 线路走向缓存（key = (lineNo, direction)）
    private val routeCache = mutableMapOf<Pair<String, Int>, Route?>()

    /** 首次访问时懒加载索引，解析失败则回退空列表（供 UI 显示空态） */
    private suspend fun ensureLoaded() = withContext(Dispatchers.IO) {
        if (loaded) return@withContext
        loaded = true
        try {
            val text = context.assets.open(indexFile).bufferedReader().use { it.readText() }
            val root = JSONObject(text)
            val arr = root.optJSONArray("lines") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                cache[o.optString("no", "")] = Line(
                    code = o.optString("code", o.optString("no", "")),
                    no = o.optString("no", ""),
                    name = o.optString("name", ""),
                    company = o.optString("org", ""),
                    start = o.optString("start", ""),
                    end = o.optString("end", ""),
                    loop = o.optInt("type", 0) == 1
                )
            }
        } catch (e: Exception) {
            android.util.Log.w("WHBIS/LINE", "线路索引加载失败: ${e.message}")
        }
    }

    override suspend fun all(): List<Line> {
        ensureLoaded()
        return cache.values.toList()
    }

    /** 注意：find/byCompany/suggest 依赖已加载缓存，调用前应先 all() */
    override fun find(no: String): Line? =
        cache[no] // 根据 cache 中的实际键

    override fun byCompany(company: String): List<Line> =
        cache.values.filter { it.company.contains(company, ignoreCase = true) }

    /** 线路号前缀优先，其次线路名包含，最后按线路号自然排序 */
    override fun suggest(keyword: String, limit: Int): List<Line> {
        val kw = keyword.trim()
        if (kw.isEmpty()) return emptyList()
        return cache.values.filter { it.no.contains(kw, true) || it.name.contains(kw, true) }
            .sortedBy { if (it.no.startsWith(kw, true)) 0 else 1 }
            .take(limit)
    }

    /** 按公司分片懒加载线路走向 */
    override suspend fun route(lineNo: String, direction: Int): Route? {
        val key = lineNo.lowercase() to direction
        routeCache[key]?.let { return it }

        return withContext(Dispatchers.IO) {
            try {
                val abbr = resolveCompanyKey(lineNo)
                val path = if (abbr == "JT") {
                    "lines/jt/${shardOf(lineNo)}.json"
                } else {
                    "lines/${abbr.lowercase()}/${foreignShardOf(lineNo, abbr)}.json"
                }
                val text = context.assets.open(path).bufferedReader().use { it.readText() }
                val root = JSONObject(text)
                val lines = root.optJSONObject("lines") ?: throw IllegalArgumentException("lines not found")
                val line = lines.optJSONObject(lineNo) ?: throw IllegalArgumentException("line $lineNo not found")
                val dirs = line.optJSONObject("dirs") ?: throw IllegalArgumentException("dirs not found")
                val dir = dirs.optJSONObject(direction.toString()) ?: throw IllegalArgumentException("dir $direction not found")

                // 解析站点
                val stopsArr = dir.optJSONArray("stops")
                val stations = mutableListOf<Station>()
                if (stopsArr != null) {
                    for (i in 0 until stopsArr.length()) {
                        val s = stopsArr.optJSONObject(i) ?: continue
                        stations += Station(
                            id = s.optString("stopId", ""),
                            name = s.optString("stopName", ""),
                            lat = s.optDouble("latitude", 0.0),
                            lng = s.optDouble("longitude", 0.0),
                            order = s.optInt("stopNo", 0)
                        )
                    }
                }

                // 解析走向（扁平数组 [lng, lat, lng, lat, ...]）
                val routeArr = dir.optJSONArray("route")
                val points = mutableListOf<GeoPoint>()
                if (routeArr != null) {
                    for (i in 0 until routeArr.length() step 2) {
                        val lng = routeArr.optDouble(i, 0.0)
                        val lat = routeArr.optDouble(i + 1, 0.0)
                        points += GeoPoint(lat = lat, lng = lng)
                    }
                }

                if (points.isEmpty() && stations.isEmpty()) {
                    routeCache[key] = null
                    return@withContext null
                }

                val r = Route(
                    lineNo = lineNo,
                    direction = direction,
                    points = points,
                    stations = stations,
                    snapped = dir.optBoolean("snapped", false)
                )
                routeCache[key] = r
                r
            } catch (e: Exception) {
                android.util.Log.w("WHBIS/ROUTE", "走向加载失败 $lineNo ($direction): ${e.message}")
                routeCache[key] = null
                null
            }
        }
    }
}
