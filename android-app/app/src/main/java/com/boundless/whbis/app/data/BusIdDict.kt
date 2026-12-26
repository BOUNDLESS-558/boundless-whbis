package com.boundless.whbis.app.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * 车辆自编号还原：上游接口的 busId / busNo 是 MD5(自编号) 摘要，
 * 直接展示给用户是一串乱码；这里加载 assets/data/bus-id-dict.json（44k+ 条）
 * 的「MD5 → 自编号」反查表，口径与 H5 的 src/utils/busId.ts 一致。
 */
class BusIdDict(private val context: Context) {

    @Volatile
    private var dict: Map<String, String> = emptyMap()

    @Volatile
    private var prefix8: Map<String, String> = emptyMap()

    @Volatile
    private var ready = false

    private val mutex = Mutex()

    /** 预置的高频车辆（与 H5 KNOWN_BUS_IDS 相同） */
    private val known = mapOf(
        "2f9fb60d8cd21c36765ffb4c04a86f35" to "32379",
        "d15426b9c324676610fbb01360473ed8" to "3240",
        "fac99c77695b5655eefadf78498b8430" to "32426",
        "040a99f23e8960763e680041c601acab" to "3228",
        "6623f60e12e3d40244a0a59f4f765695" to "32195",
        "5003307d211c815c97cc8bada9c6edec" to "32415",
        "16fc18d787294ad5171100e33d05d4e2" to "3306"
    )

    suspend fun ensureLoaded() {
        if (ready) return
        mutex.withLock {
            if (ready) return
            val loaded = withContext(Dispatchers.IO) {
                try {
                    val text = context.assets.open("data/bus-id-dict.json").bufferedReader().use { it.readText() }
                    val byHash = JSONObject(text).optJSONObject("byHash") ?: JSONObject()
                    val d = HashMap<String, String>(byHash.length() + known.size)
                    val p = HashMap<String, String>()
                    for ((k, v) in known) d[k] = v
                    val keys = byHash.keys()
                    while (keys.hasNext()) {
                        val h = keys.next()
                        val v = byHash.optString(h, "")
                        if (v.isEmpty()) continue
                        val lower = h.lowercase()
                        if (d[lower] == null) d[lower] = v
                        if (h.length == 32) {
                            // 掌上公交部分车辆只给 MD5 前 8 位：用完整 hash 的前 8 位建前缀索引
                            val pre = h.substring(0, 8).uppercase()
                            if (p[pre] == null) p[pre] = v
                        } else if (h.length == 8) {
                            if (p[h.uppercase()] == null) p[h.uppercase()] = v
                        }
                    }
                    Pair(d, p)
                } catch (e: Exception) {
                    android.util.Log.w("WHBIS/BUSID", "自编号字典加载失败: ${e.message}")
                    Pair(known, emptyMap<String, String>())
                }
            }
            dict = loaded.first
            prefix8 = loaded.second
            ready = true
        }
    }

    /** 32 位 MD5 精确查表；8 位前缀查前缀表；查不到返回 null */
    fun decode(hash: String?): String? {
        if (hash.isNullOrEmpty() || !ready) return null
        val lower = hash.lowercase()
        known[lower]?.let { return it }
        if (hash.length == 8) return prefix8[hash.uppercase()]
        if (hash.length != 32) return null
        return dict[lower]
    }
}