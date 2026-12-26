package com.boundless.whbis.app

import android.app.Application
import com.boundless.whbis.app.di.networkModule
import com.boundless.whbis.app.di.repositoryModule
import com.boundless.whbis.app.di.storageModule
import org.koin.android.ext.koin.androidContext
import org.koin.core.context.startKoin

/** 应用入口：初始化 Koin，注册网络 / 存储 / 仓库三层依赖 */
class BoundlessApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        startKoin {
            androidContext(this@BoundlessApplication)
            modules(networkModule, storageModule, repositoryModule)
        }
    }
}
