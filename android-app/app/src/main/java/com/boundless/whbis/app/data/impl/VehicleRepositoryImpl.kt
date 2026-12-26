package com.boundless.whbis.app.data.impl

import com.boundless.whbis.app.data.Bus
import com.boundless.whbis.app.data.BusIdDict
import com.boundless.whbis.app.data.CacheEntry
import com.boundless.whbis.app.data.RealtimeSnapshot
import com.boundless.whbis.app.data.VehicleRepository
import com.boundless.whbis.app.model.ApiService
import com.boundless.whbis.app.util.ApiConstants
import com.boundless.whbis.app.util.apiBody
import com.boundless.whbis.app.util.buildLineCode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * 实时车辆仓库实现：调用 /detailData，解析 data.lineBusDtoList 与 data.plans。
 * 字段口径与线上接口实测一致：busId/busNo（MD5 摘要）、busOrder、gpsSpeed、gpsTime、latitude、longitude、arrived。
 * 接口失败时抛出异常，由调用方把错误展示给用户（不再静默吞掉）。
 */
class VehicleRepositoryImpl(
    private val api: ApiService,
    private val busIds: BusIdDict
) : VehicleRepository {

    @Volatile
    private var last: CacheEntry? = null

    override suspend fun realtime(lineNo: String, direction: Int): RealtimeSnapshot = withContext(Dispatchers.IO) {
        val envelope = api.detailData(
            ApiConstants.OPEN_ID,
            apiBody("lineId" to buildLineCode(lineNo, direction))
        )
        if (!envelope.isOk) throw IllegalStateException(envelope.errorMessage)

        // 首次请求时顺带加载自编号字典（2.2MB 静态资产，解析约百毫秒）
        busIds.ensureLoaded()

        val data = envelope.data?.takeIf { it.isJsonObject }?.asJsonObject
        val arr = data?.getAsJsonArray("lineBusDtoList")

        val buses = ArrayList<Bus>()
        if (arr != null) {
            for (el in arr) {
                if (!el.isJsonObject) continue
                val o = el.asJsonObject
                fun str(k: String): String = o.get(k)?.takeIf { it.isJsonPrimitive }?.asString ?: ""
                fun dbl(k: String): Double = str(k).toDoubleOrNull() ?: 0.0
                val lat = dbl("latitude")
                val lng = dbl("longitude")
                val id = str("busId").ifEmpty { str("busNo") }
                if (id.isEmpty() || lat == 0.0 || lng == 0.0) continue
                buses += Bus(
                    id = id,
                    selfNo = busIds.decode(id) ?: "",
                    lineNo = lineNo,
                    direction = direction,
                    lat = lat,
                    lng = lng,
                    speed = dbl("gpsSpeed"),
                    arrived = str("arrived") == "1",
                    order = str("busOrder")
                )
            }
        }

        val plans = data?.getAsJsonArray("plans")?.mapNotNull { e ->
            e.takeIf { it.isJsonPrimitive }?.asString?.takeIf { it.isNotBlank() }
        } ?: emptyList()

        val snapshot = RealtimeSnapshot(System.currentTimeMillis(), buses, plans)
        last = CacheEntry(snapshot.at, buses)
        snapshot
    }

    override fun lastCache(): CacheEntry? = last
}