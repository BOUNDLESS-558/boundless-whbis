package com.boundless.whbis.app.ui.screen.map

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.layout.onSizeChanged
import com.boundless.whbis.app.data.Bus
import com.boundless.whbis.app.data.Line
import com.boundless.whbis.app.data.Route
import com.boundless.whbis.app.ui.component.AccentButton
import com.boundless.whbis.app.ui.component.GlassCard
import com.boundless.whbis.app.ui.component.RoundIconButton
import com.boundless.whbis.app.ui.component.SegItem
import com.boundless.whbis.app.ui.component.SegmentedTabs
import com.boundless.whbis.app.ui.component.SlidablePanel
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.Background
import com.boundless.whbis.app.ui.theme.TextMain
import kotlinx.coroutines.delay
import org.koin.androidx.compose.get

/**
 * 地图主页面（阶段 3）：
 * 瓦片底图 + Canvas 自绘走向图 + 实时车辆轮询。
 * 顶部控制卡（搜索选线）+ 地图层 + 车辆面板 + 底栏。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MapShellScreen() {
    var keyword by remember { mutableStateOf("") }
    var selectedLine by remember { mutableStateOf<Line?>(null) }
    var route by remember { mutableStateOf<Route?>(null) }
    var buses by remember { mutableStateOf<List<Bus>>(emptyList()) }
    var vehicleCollapsed by remember { mutableStateOf(false) }
    var activeGroup by remember { mutableStateOf("refresh") }
    var loadingRoute by remember { mutableStateOf(false) }

    val camera = rememberMapCamera()
    val repo = get<com.boundless.whbis.app.data.impl.LineRepositoryImpl>()
    val vehicleRepo = get<com.boundless.whbis.app.data.VehicleRepository>()

    // 加载线路索引
    LaunchedEffect(Unit) { repo.all() }

    // 搜索联想
    val suggestions = remember(keyword) {
        if (keyword.isBlank()) emptyList()
        else repo.suggest(keyword, 8)
    }

    // 选中线路后加载走向
    LaunchedEffect(selectedLine) {
        if (selectedLine != null) {
            loadingRoute = true
            route = repo.route(selectedLine!!.no, 0)
            loadingRoute = false
            // 自适应视野到走向范围
            route?.let {
                val minLat = it.stations.minOfOrNull { s -> s.lat } ?: return@let
                val maxLat = it.stations.maxOfOrNull { s -> s.lat } ?: return@let
                val minLng = it.stations.minOfOrNull { s -> s.lng } ?: return@let
                val maxLng = it.stations.maxOfOrNull { s -> s.lng } ?: return@let
                camera.fitBounds(minLat, maxLat, minLng, maxLng)
            }
        } else {
            route = null
            buses = emptyList()
        }
    }

    // 实时车辆轮询
    LaunchedEffect(selectedLine, route) {
        if (selectedLine != null && route != null) {
            while (true) {
                try {
                    buses = vehicleRepo.realtime(selectedLine!!.no, 0)
                } catch (e: Exception) {
                    buses = emptyList()
                }
                delay(5000)
            }
        }
    }

    val tabs = listOf(
        SegItem("map", "🗺 地图"),
        SegItem("db", "📚 线路库"),
        SegItem("fav", "⭐ 收藏")
    )
    val groups = listOf("refresh", "view", "vehicle", "data")

    BoxWithConstraints(modifier = Modifier.fillMaxSize().background(Background)) {
        val wide = maxWidth > 720.dp

        Column(modifier = Modifier.fillMaxSize().padding(10.dp)) {
            // ── 顶部控制卡：分段 + 搜索 + 联想 ──
            GlassCard(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(12.dp)) {
                    SegmentedTabs(items = tabs, active = "map", onSelect = { })
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = keyword,
                        onValueChange = { keyword = it },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = { Text("输入线路号搜索") },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Accent,
                            unfocusedBorderColor = Color(0xFF6B7280),
                            focusedTextColor = TextMain,
                            unfocusedTextColor = TextMain
                        )
                    )
                    // 联想下拉
                    if (suggestions.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(4.dp))
                        Column {
                            suggestions.forEach { line ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            selectedLine = line
                                            keyword = line.no
                                        }
                                        .padding(vertical = 6.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(line.no, color = Accent, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text(
                                        "${line.start} → ${line.end}",
                                        color = TextMain.copy(alpha = 0.6f),
                                        fontSize = 12.sp
                                    )
                                }
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            // ── 主体：地图层 + 车辆面板 ──
            Row(modifier = Modifier.weight(1f)) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .onSizeChanged { camera.setSize(it.width.toFloat(), it.height.toFloat()) }
                ) {
                    // 瓦片底图
                    TileMap(camera = camera, modifier = Modifier.fillMaxSize())
                    // 走向图 + 车辆叠加层
                    LineMapScreen(
                        camera = camera,
                        route = route,
                        buses = buses,
                        modifier = Modifier.fillMaxSize()
                    )
                    // 线路信息浮层
                    selectedLine?.let { line ->
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopStart)
                                .padding(12.dp)
                        ) {
                            GlassCard(
                                modifier = Modifier
                            ) {
                                Column(modifier = Modifier.padding(10.dp)) {
                                    Text(
                                        "${line.no} ${line.name}",
                                        fontWeight = FontWeight.Bold,
                                        color = TextMain,
                                        fontSize = 14.sp
                                    )
                                    if (line.start.isNotEmpty()) {
                                        Text(
                                            "${line.start} → ${line.end}",
                                            color = TextMain.copy(alpha = 0.65f),
                                            fontSize = 11.sp
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                if (wide) {
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.widthIn(max = 320.dp).fillMaxHeight()) {
                        VehiclePanel(
                            collapsed = vehicleCollapsed,
                            onToggle = { vehicleCollapsed = !vehicleCollapsed },
                            buses = buses,
                            loading = loadingRoute
                        )
                    }
                }
            }

            if (!wide) {
                Spacer(modifier = Modifier.height(8.dp))
                VehiclePanel(
                    collapsed = vehicleCollapsed,
                    onToggle = { vehicleCollapsed = !vehicleCollapsed },
                    buses = buses,
                    loading = loadingRoute
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            // ── 底栏：语义分组 ──
            GlassCard(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        groups.forEach { key ->
                            FilterChip(
                                selected = activeGroup == key,
                                onClick = { activeGroup = key },
                                label = { Text(groupLabel(key), fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = Accent,
                                    selectedLabelColor = Color.White
                                )
                            )
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        RoundIconButton(
                            icon = Icons.Filled.Refresh,
                            description = "刷新数据",
                            onClick = { }
                        )
                        AccentButton(text = "刷新快照", onClick = { })
                    }
                }
            }
        }
    }
}

/** 底栏分组文案 */
private fun groupLabel(key: String): String = when (key) {
    "refresh" -> "🔄 数据刷新"
    "view" -> "🎯 地图视野"
    "vehicle" -> "🚌 车辆面板"
    "data" -> "📊 全市数据"
    else -> key
}

/** 实时车辆面板：标题栏常驻，内容区可折叠 */
@Composable
private fun VehiclePanel(
    collapsed: Boolean,
    onToggle: () -> Unit,
    buses: List<Bus>,
    loading: Boolean
) {
    SlidablePanel(
        title = "实时车辆",
        collapsed = collapsed,
        onToggle = onToggle,
        modifier = Modifier.fillMaxWidth().heightIn(max = 300.dp)
    ) {
        if (loading) {
            Text("正在加载走向数据...", color = TextMain.copy(alpha = 0.6f), fontSize = 13.sp)
        } else if (buses.isEmpty()) {
            Text("暂无在线车辆", color = TextMain.copy(alpha = 0.6f), fontSize = 13.sp)
        } else {
            LazyColumn(modifier = Modifier.padding(horizontal = 12.dp)) {
                items(buses) { bus ->
                    VehicleRow(bus = bus)
                }
            }
        }
    }
}

/** 车辆行：显示自编号、速度、到站状态 */
@Composable
private fun VehicleRow(bus: Bus) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { }
            .padding(vertical = 8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                bus.selfNo.ifEmpty { bus.id.take(8) },
                fontWeight = FontWeight.Bold,
                color = TextMain,
                fontSize = 14.sp
            )
            Text(
                if (bus.arrived) "在站" else "${bus.speed.toInt()} km/h",
                color = if (bus.arrived) Color(0xFFFFD700) else TextMain.copy(alpha = 0.7f),
                fontSize = 12.sp
            )
        }
    }
}
