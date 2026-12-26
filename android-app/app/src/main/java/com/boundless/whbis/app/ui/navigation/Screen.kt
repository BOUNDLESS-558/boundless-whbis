package com.boundless.whbis.app.ui.navigation

/** 页面路由定义：移动端四档导航对应四个落地页。 */
sealed class Screen(val route: String) {
    object Map : Screen("map")
    object Db : Screen("db")
    object Fav : Screen("fav")
    object Settings : Screen("settings")
}
