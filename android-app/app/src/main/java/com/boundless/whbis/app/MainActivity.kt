package com.boundless.whbis.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Star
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
import com.boundless.whbis.app.data.Line
import com.boundless.whbis.app.data.LineRepository
import com.boundless.whbis.app.state.SelectionStore
import com.boundless.whbis.app.ui.navigation.Screen
import com.boundless.whbis.app.ui.screen.fav.FavPanelScreen
import com.boundless.whbis.app.ui.screen.lineDb.LineDbScreen
import com.boundless.whbis.app.ui.screen.map.MapShellScreen
import com.boundless.whbis.app.ui.screen.settings.SettingsScreen
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.BoundlessTheme
import com.boundless.whbis.app.ui.theme.Surface
import com.boundless.whbis.app.ui.theme.TextMain
import org.koin.androidx.compose.get

/**
 * 应用主活动：Compose 导航 + 四档底部导航（地图 / 线路库 / 收藏 / 设置）。
 * 线路库与收藏点选后写入同一个 SelectionStore，再回到地图页展示该线路。
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            BoundlessTheme {
                val nav = rememberNavController()
                val entry by nav.currentBackStackEntryAsState()
                val current = entry?.destination?.route ?: Screen.Map.route

                val selectionStore: SelectionStore = get()
                val lineRepo: LineRepository = get()

                // 回到地图页：地图在栈里就弹回，否则新开（避免重复入栈）
                val goMap: () -> Unit = {
                    if (!nav.popBackStack(Screen.Map.route, false)) {
                        nav.navigate(Screen.Map.route) { launchSingleTop = true }
                    }
                }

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
                                Triple(Screen.Fav.route, "收藏", Icons.Filled.Star),
                                Triple(Screen.Settings.route, "设置", Icons.Filled.Person)
                            )
                            items.forEach { (route, label, icon) ->
                                NavigationBarItem(
                                    selected = current == route,
                                    onClick = {
                                        if (current != route) {
                                            nav.navigate(route) {
                                                popUpTo(Screen.Map.route)
                                                launchSingleTop = true
                                            }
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
                            LineDbScreen(
                                onPickLine = { line: Line ->
                                    selectionStore.select(line, 0)
                                    goMap()
                                }
                            )
                        }
                        composable(Screen.Fav.route) {
                            FavPanelScreen(
                                onPick = { fav ->
                                    // 优先用索引里的完整条目，索引缺失时按收藏里记录的信息兜底
                                    val line = lineRepo.find(fav.no)
                                        ?: Line(code = fav.code, no = fav.no, name = fav.name)
                                    selectionStore.select(line, fav.direction)
                                    goMap()
                                }
                            )
                        }
                        composable(Screen.Settings.route) {
                            SettingsScreen()
                        }
                    }
                }
            }
        }
    }
}