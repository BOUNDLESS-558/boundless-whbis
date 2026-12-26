package com.boundless.whbis.app.data.impl

import com.boundless.whbis.app.data.Bus
import com.boundless.whbis.app.data.CacheEntry
import com.boundless.whbis.app.data.VehicleRepository
import com.boundless.whbis.app.model.ApiService
import com.boundless.whbis.app.util.ApiConstants
import com.boundless.whbis.app.util.apiBody
import com.boundless.whbis.app.util.buildLineCode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * 实时车辆仓库实现：调用 /detailData，解析 data.lineBusDtoList。
 * 字段口径与 docs/武汉公交实时API接口文档.md 一致。
 */
class VehicleRepositoryImpl(private val api: ApiService) : VehicleRepository {

    @Volatile
    private var last: CacheEntry? = null

    override suspend fun realtime(lineNo: String, direction: Int): List<Bus> = withContext(Dispatchers.IO) {
        val envelope = api.detailData(
            ApiConstants.OPEN_ID,
            apiBody("lineId" to buildLineCode(lineNo, direction))
        )
        if (!envelope.isOk) throw IllegalStateException(envelope.errorMessage)

        val arr = envelope.data
            ?.takeIf { it.isJsonObject }
            ?.asJsonObject
            ?.getAsJsonArray("lineBusDtoList")
            ?: return@withContext emptyList()

        val buses = arr.mapNotNull { el ->
            if (!el.isJsonObject) return@mapNotNull null
            val o = el.asJsonObject
            fun str(k: String): String = o.get(k)?.takeIf { it.isJsonPrimitive }?.asString ?: ""
            fun dbl(k: String): Double = str(k).toDoubleOrNull() ?: 0.0
            Bus(
                id = str("busId"),
                selfNo = str("busNo"),
                lineNo = lineNo,
                direction = direction,
                lat = dbl("latitude"),
                lng = dbl("longitude"),
                speed = dbl("gpsSpeed"),
                arrived = str("arrived") == "1"
            )
        }
        last = CacheEntry(System.currentTimeMillis(), buses)
        buses
    }

    override fun lastCache(): CacheEntry? = last
}
