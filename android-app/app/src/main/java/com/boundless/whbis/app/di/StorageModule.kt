package com.boundless.whbis.app.di

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.boundless.whbis.app.data.Favorite
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import org.json.JSONArray
import org.json.JSONObject
import org.koin.android.ext.koin.androidContext
import org.koin.dsl.module

/** DataStore 实例，文件名与 uni-app 的 localStorage 语义对应 */
private val Context.prefs: DataStore<Preferences> by preferencesDataStore(name = "whbis_prefs")

/** 存储依赖模块 */
val storageModule = module {
    single<DataStore<Preferences>> { androidContext().prefs }
    single { AppPrefs(get()) }
}

/**
 * 应用偏好包装器：所有用户设置的统一读写入口。
 * 键名对齐 uni-app 的 whbis:* 系列，语义保持一致。
 */
class AppPrefs(private val store: DataStore<Preferences>) {

    companion object {
        private val REFRESH_SEC = intPreferencesKey("whbis:refresh-sec")
        private val FAVORITES = stringPreferencesKey("whbis:fav-lines:v1")
        private val LAST_NO = stringPreferencesKey("whbis:last-line")
        private val LAST_DIR = intPreferencesKey("whbis:last-dir")

        /** 收藏上限（与 H5 favorites.ts 的 FAV_MAX 一致） */
        const val FAV_MAX = 10

        private fun decodeFavorites(raw: String?): List<Favorite> {
            if (raw.isNullOrBlank()) return emptyList()
            return try {
                val arr = JSONArray(raw)
                val out = ArrayList<Favorite>(arr.length())
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val no = o.optString("no", "")
                    if (no.isEmpty()) continue
                    out += Favorite(
                        code = o.optString("code", no),
                        no = no,
                        name = o.optString("name", no),
                        direction = o.optInt("direction", 0)
                    )
                }
                out.take(FAV_MAX)
            } catch (e: Exception) {
                emptyList()
            }
        }

        private fun encodeFavorites(list: List<Favorite>): String {
            val arr = JSONArray()
            for (f in list) {
                arr.put(
                    JSONObject()
                        .put("code", f.code)
                        .put("no", f.no)
                        .put("name", f.name)
                        .put("direction", f.direction)
                )
            }
            return arr.toString()
        }
    }

    /** 实时刷新间隔（秒），默认 5 秒；地图页轮询直接订阅这个值 */
    val refreshSec: Flow<Int> = store.data.map { (it[REFRESH_SEC] ?: 5).coerceIn(3, 120) }

    /** 收藏线路（按收藏时间倒序，最多 10 条） */
    val favorites: Flow<List<Favorite>> = store.data.map { decodeFavorites(it[FAVORITES]) }

    /** 上次查看的线路（线路号 to 方向），冷启动时恢复 */
    val lastLine: Flow<Pair<String, Int>?> = store.data.map { p ->
        val no = p[LAST_NO]?.takeIf { it.isNotEmpty() } ?: return@map null
        no to (p[LAST_DIR] ?: 0)
    }

    suspend fun setRefreshSec(sec: Int) {
        store.edit { it[REFRESH_SEC] = sec }
    }

    /** 收藏 / 取消收藏（同一线路号只保留一条） */
    suspend fun toggleFavorite(fav: Favorite) {
        store.edit { p ->
            val cur = decodeFavorites(p[FAVORITES]).toMutableList()
            val idx = cur.indexOfFirst { it.no == fav.no }
            if (idx >= 0) {
                cur.removeAt(idx)
            } else {
                cur.add(0, fav)
                while (cur.size > FAV_MAX) cur.removeAt(cur.size - 1)
            }
            p[FAVORITES] = encodeFavorites(cur)
        }
    }

    suspend fun removeFavorite(no: String) {
        store.edit { p ->
            val cur = decodeFavorites(p[FAVORITES]).filterNot { it.no == no }
            p[FAVORITES] = encodeFavorites(cur)
        }
    }

    suspend fun setLastLine(no: String, direction: Int) {
        store.edit {
            it[LAST_NO] = no
            it[LAST_DIR] = direction
        }
    }
}