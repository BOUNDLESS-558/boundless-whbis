package com.boundless.whbis.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.boundless.whbis.app.ui.navigation.Screen
import com.boundless.whbis.app.ui.screen.fav.FavPanelScreen
import com.boundless.whbis.app.ui.screen.lineDb.LineDbScreen
import com.boundless.whbis.app.ui.screen.map.MapShellScreen
import com.boundless.whbis.app.ui.screen.settings.SettingsScreen
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.BoundlessTheme
import com.boundless.whbis.app.ui.theme.Surface
import com.boundless.whbis.app.ui.theme.TextMain

/** 应用主活动：Compose 导航 + 移动端四档底部导航（对齐 H5 的 app-tabs） */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            BoundlessTheme {
                val nav = rememberNavController()
                val entry by nav.currentBackStackEntryAsState()
                val current = entry?.destination?.route ?: Screen.Map.route

                Scaffold(
                    modifier = Modifier.fillMaxSize(),
                    containerColor = Color(0xFF070B18),
                    bottomBar = {
                        NavigationBar(
                            containerColor = Surface,
                            contentColor = TextMain
                        ) {
                            val items = listOf(
                                Triple(Screen.Map.route, "地图", Icons.Filled.Map),
                                Triple(Screen.Db.route, "线路库", Icons.Filled.List),
                                Triple(Screen.Fav.route, "收藏", Icons.Filled.Favorite),
                                Triple(Screen.Settings.route, "我的", Icons.Filled.Person)
                            )
                            items.forEach { (route, label, icon) ->
                                NavigationBarItem(
                                    selected = current == route,
                                    onClick = {
                                        nav.navigate(route) {
                                            popUpTo(Screen.Map.route)
                                            launchSingleTop = true
                                        }
                                    },
                                    icon = { Icon(icon, contentDescription = label) },
                                    label = { Text(label) },
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = Accent,
                                        selectedTextColor = Accent,
                                        unselectedIconColor = TextMain.copy(alpha = 0.6f),
                                        unselectedTextColor = TextMain.copy(alpha = 0.6f),
                                        indicatorColor = Accent.copy(alpha = 0.18f)
                                    )
                                )
                            }
                        }
                    }
                ) { padding ->
                    NavHost(
                        navController = nav,
                        startDestination = Screen.Map.route,
                        modifier = Modifier.fillMaxSize().padding(padding)
                    ) {
                        composable(Screen.Map.route) { MapShellScreen() }
                        composable(Screen.Db.route) {
                            LineDbScreen(onPickLine = { _, _, _ -> nav.navigate(Screen.Map.route) })
                        }
                        composable(Screen.Fav.route) {
                            FavPanelScreen(onPickLine = { _, _, _ -> nav.navigate(Screen.Map.route) })
                        }
                        composable(Screen.Settings.route) {
                            SettingsScreen(onBack = { nav.popBackStack() })
                        }
                    }
                }
            }
        }
    }
}
