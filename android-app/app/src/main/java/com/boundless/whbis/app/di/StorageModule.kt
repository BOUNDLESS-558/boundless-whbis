package com.boundless.whbis.app.di

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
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
        private val ACCENT = stringPreferencesKey("whbis:accent")
        private val MAP_MODE = stringPreferencesKey("whbis:map-mode")
        private val COPY_MODE = stringPreferencesKey("whbis:copy-mode")
    }

    /** 刷新间隔（秒），默认 5 秒 */
    val refreshSec: Flow<Int> = store.data.map { it[REFRESH_SEC] ?: 5 }

    /** 主题色（十六进制串），默认靛蓝 */
    val accent: Flow<String> = store.data.map { it[ACCENT] ?: "#6366F1" }

    /** 地图模式：line | city */
    val mapMode: Flow<String> = store.data.map { it[MAP_MODE] ?: "line" }

    /** 导出档位 */
    val copyMode: Flow<String> = store.data.map { it[COPY_MODE] ?: "text" }

    /** 写刷新间隔 */
    suspend fun setRefreshSec(sec: Int) { store.edit { it[REFRESH_SEC] = sec } }

    /** 写主题色 */
    suspend fun setAccent(hex: String) { store.edit { it[ACCENT] = hex } }

    /** 写地图模式 */
    suspend fun setMapMode(mode: String) { store.edit { it[MAP_MODE] = mode } }

    /** 写导出档位 */
    suspend fun setCopyMode(mode: String) { store.edit { it[COPY_MODE] = mode } }
}
