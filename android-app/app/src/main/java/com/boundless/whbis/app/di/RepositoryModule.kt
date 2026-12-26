package com.boundless.whbis.app.di

import com.boundless.whbis.app.data.BusIdDict
import com.boundless.whbis.app.data.LineRepository
import com.boundless.whbis.app.data.RouteRepository
import com.boundless.whbis.app.data.VehicleRepository
import com.boundless.whbis.app.data.impl.LineRepositoryImpl
import com.boundless.whbis.app.data.impl.VehicleRepositoryImpl
import com.boundless.whbis.app.state.SelectionStore
import org.koin.android.ext.koin.androidContext
import org.koin.dsl.module

/** 数据仓库依赖模块：索引与走向共用一个 assets 加载器，车辆仓库持有 ApiService 与自编号字典 */
val repositoryModule = module {
    single<LineRepositoryImpl> { LineRepositoryImpl(androidContext()) }
    single<LineRepository> { get<LineRepositoryImpl>() }
    single<RouteRepository> { get<LineRepositoryImpl>() }
    single { BusIdDict(androidContext()) }
    single<VehicleRepository> { VehicleRepositoryImpl(get(), get()) }
    single { SelectionStore() }
}