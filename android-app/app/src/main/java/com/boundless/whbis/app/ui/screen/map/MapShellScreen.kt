package com.boundless.whbis.app.ui.screen.map

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CenterFocusStrong
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.boundless.whbis.app.data.Bus
import com.boundless.whbis.app.data.Favorite
import com.boundless.whbis.app.data.Line
import com.boundless.whbis.app.data.LineRepository
import com.boundless.whbis.app.data.Route
import com.boundless.whbis.app.data.RouteRepository
import com.boundless.whbis.app.data.Station
import com.boundless.whbis.app.data.VehicleRepository
import com.boundless.whbis.app.di.AppPrefs
import com.boundless.whbis.app.state.SelectedLine
import com.boundless.whbis.app.state.SelectionStore
import com.boundless.whbis.app.ui.component.GlassCard
import com.boundless.whbis.app.ui.component.RoundIconButton
import com.boundless.whbis.app.ui.component.SegItem
import com.boundless.whbis.app.ui.component.SegmentedTabs
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.AccentHi
import com.boundless.whbis.app.ui.theme.Background
import com.boundless.whbis.app.ui.theme.BusArriving
import com.boundless.whbis.app.ui.theme.BusLive
import com.boundless.whbis.app.ui.theme.BusOffline
import com.boundless.whbis.app.ui.theme.Danger
import com.boundless.whbis.app.ui.theme.GlassBorder
import com.boundless.whbis.app.ui.theme.TextMain
import com.boundless.whbis.app.ui.theme.TextSub
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.koin.androidx.compose.get
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.hypot
import kotlin.math.max

/**
 * 地图主页面：唯一的数据流是「SelectionStore 里的当前线路 → 走向 + 实时车辆」。
 *
 *  - 搜索卡：输入线路号/名称 → 联想 → 选中写入 SelectionStore（线路库/收藏点选也写同一个 Store）；
 *  - 地图区：高德瓦片底图 + 走向叠加层，右上角缩放 / 适应线路，点车辆可高亮定位；
 *  - 面板：线路信息、收藏星标、上下行切换、刷新间隔与更新时间、车辆/站点两个列表；
 *  - 宽屏（>840dp）左右分栏，窄屏上下布局。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MapShellScreen() {
    val selectionStore: SelectionStore = get()
    val lineRepo: LineRepository = get()
    val routeRepo: RouteRepository = get()
    val vehicleRepo: VehicleRepository = get()
    val prefs: AppPrefs = get()

    val selected by selectionStore.selected.collectAsStateWithLifecycle()
    val favorites by prefs.favorites.collectAsStateWithLifecycle(initialValue = emptyList())
    val refreshSec by prefs.refreshSec.collectAsStateWithLifecycle(initialValue = 5)

    val camera = rememberMapCamera()
    val scope = rememberCoroutineScope()
    val timeFmt = remember { SimpleDateFormat("HH:mm:ss", Locale.getDefault()) }

    var keyword by remember { mutableStateOf("") }
    var allLoaded by remember { mutableStateOf(false) }
    var route by remember { mutableStateOf<Route?>(null) }
    var loadingRoute by remember { mutableStateOf(false) }
    var buses by remember { mutableStateOf<List<Bus>>(emptyList()) }
    var plans by remember { mutableStateOf<List<String>>(emptyList()) }
    var updatedAt by remember { mutableStateOf<Long?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var focusBusId by remember { mutableStateOf<String?>(null) }
    var refreshTick by remember { mutableIntStateOf(0) }
    // 走向资产缺失时（约 100 条线路），等首批实时车辆到达后把视野对准车辆
    var autoFitPending by remember { mutableStateOf(false) }

    val lineNo = selected?.line?.no
    val reqCode = selected?.line?.reqCode ?: lineNo
    val direction = selected?.direction ?: 0

    // 1) 首次进入：加载线路索引；若尚未选线，恢复上次查看的线路
    LaunchedEffect(Unit) {
        lineRepo.all()
        allLoaded = true
        if (selectionStore.selected.value == null) {
            val last = prefs.lastLine.first()
            if (last != null) {
                lineRepo.find(last.first)?.let { selectionStore.select(it, last.second) }
            }
        }
    }

    // 2) 搜索联想：索引加载完成后随关键字实时计算
    val suggestions = remember(keyword, allLoaded) {
        if (!allLoaded || keyword.isBlank()) emptyList() else lineRepo.suggest(keyword, 10)
    }

    // 3) 选线/换向：加载走向 → 等地图布局完成后自适应视野 → 记录“上次查看”
    LaunchedEffect(lineNo, direction) {
        focusBusId = null
        autoFitPending = false
        buses = emptyList()
        plans = emptyList()
        error = null
        updatedAt = null
        if (lineNo == null) {
            route = null
            loadingRoute = false
            return@LaunchedEffect
        }
        prefs.setLastLine(lineNo, direction)
        loadingRoute = true
        val r = routeRepo.route(lineNo, direction)
        route = r
        loadingRoute = false
        if (r != null) {
            // 相机需要容器尺寸才能精确算缩放；最多等 1.5 秒，等不到就按默认尺寸估算
            withTimeoutOrNull(1500) {
                snapshotFlow { camera.size }.first { it.x > 1f && it.y > 1f }
            }
            fitCameraToRoute(camera, r)
        } else {
            autoFitPending = true
        }
    }

    // 4) 实时车辆轮询：走向缺失或接口失败都不再阻断；接口异常展示错误并继续按间隔重试
    LaunchedEffect(lineNo, reqCode, direction, refreshSec, refreshTick) {
        if (lineNo == null || reqCode == null) return@LaunchedEffect
        val interval = max(refreshSec, 3) * 1000L
        while (true) {
            try {
                // 实时接口用内部编码 reqCode（如 H81 → 81），不用展示号
                val snap = vehicleRepo.realtime(reqCode, direction)
                buses = snap.buses
                plans = snap.plans
                updatedAt = snap.at
                error = null
                if (autoFitPending && snap.buses.isNotEmpty()) {
                    autoFitPending = false
                    fitCameraToBuses(camera, snap.buses)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message?.take(80) ?: "网络请求失败"
            }
            delay(interval)
        }
    }

    val pickLine: (Line) -> Unit = { line -> selectionStore.select(line, 0) }

    val focusBus: (Bus) -> Unit = { bus ->
        focusBusId = bus.id
        camera.setCenter(bus.lat, bus.lng)
        if (camera.zoom < 14f) camera.setZoomLevel(14f)
    }

    val toggleFavorite: () -> Unit = {
        val cur = selected
        if (cur != null) {
            scope.launch {
                prefs.toggleFavorite(
                    Favorite(code = cur.line.code, no = cur.line.no, name = cur.line.name, direction = cur.direction)
                )
            }
        }
    }

    val isFavorite = selected != null && favorites.any { it.no == selected?.line?.no }
    val updatedText = updatedAt?.let { "更新 ${timeFmt.format(Date(it))}" }

    BoxWithConstraints(modifier = Modifier.fillMaxSize().background(Background)) {
        val wide = maxWidth > 840.dp
        if (wide) {
            Row(modifier = Modifier.fillMaxSize().padding(10.dp)) {
                Column(modifier = Modifier.weight(1f).fillMaxHeight()) {
                    SearchCard(
                        keyword = keyword,
                        onKeywordChange = { keyword = it },
                        suggestions = suggestions,
                        allLoaded = allLoaded,
                        onPick = pickLine,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    MapPane(
                        camera = camera,
                        route = route,
                        buses = buses,
                        selected = selected,
                        loadingRoute = loadingRoute,
                        focusBusId = focusBusId,
                        onBusTap = focusBus,
                        modifier = Modifier.weight(1f).fillMaxWidth()
                    )
                }
                Spacer(modifier = Modifier.width(10.dp))
                LineInfoPanel(
                    selected = selected,
                    route = route,
                    buses = buses,
                    plans = plans,
                    updatedText = updatedText,
                    updatedAt = updatedAt,
                    error = error,
                    loadingRoute = loadingRoute,
                    refreshSec = refreshSec,
                    isFavorite = isFavorite,
                    focusBusId = focusBusId,
                    onDirection = { selectionStore.setDirection(it) },
                    onToggleFavorite = toggleFavorite,
                    onRefresh = { refreshTick++ },
                    onBusClick = focusBus,
                    onStationClick = { st -> camera.setCenter(st.lat, st.lng) },
                    modifier = Modifier.width(360.dp).fillMaxHeight()
                )
            }
        } else {
            val panelMax = (maxHeight * 0.42f).coerceIn(170.dp, 300.dp)
            Column(modifier = Modifier.fillMaxSize().padding(8.dp)) {
                SearchCard(
                    keyword = keyword,
                    onKeywordChange = { keyword = it },
                    suggestions = suggestions,
                    allLoaded = allLoaded,
                    onPick = pickLine,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(6.dp))
                MapPane(
                    camera = camera,
                    route = route,
                    buses = buses,
                    selected = selected,
                    loadingRoute = loadingRoute,
                    focusBusId = focusBusId,
                    onBusTap = focusBus,
                    modifier = Modifier.weight(1f).fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(6.dp))
                LineInfoPanel(
                    selected = selected,
                    route = route,
                    buses = buses,
                    plans = plans,
                    updatedText = updatedText,
                    updatedAt = updatedAt,
                    error = error,
                    loadingRoute = loadingRoute,
                    refreshSec = refreshSec,
                    isFavorite = isFavorite,
                    focusBusId = focusBusId,
                    onDirection = { selectionStore.setDirection(it) },
                    onToggleFavorite = toggleFavorite,
                    onRefresh = { refreshTick++ },
                    onBusClick = focusBus,
                    onStationClick = { st -> camera.setCenter(st.lat, st.lng) },
                    modifier = Modifier.fillMaxWidth().heightIn(max = panelMax)
                )
            }
        }
    }
}

// ───────────────────────── 搜索卡 ─────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SearchCard(
    keyword: String,
    onKeywordChange: (String) -> Unit,
    suggestions: List<Line>,
    allLoaded: Boolean,
    onPick: (Line) -> Unit,
    modifier: Modifier = Modifier
) {
    var focused by remember { mutableStateOf(false) }
    val focusManager = LocalFocusManager.current
    val pick: (Line) -> Unit = { line ->
        focusManager.clearFocus()
        onPick(line)
        onKeywordChange(line.no)
    }

    GlassCard(modifier = modifier) {
        Column(modifier = Modifier.padding(10.dp)) {
            OutlinedTextField(
                value = keyword,
                onValueChange = onKeywordChange,
                modifier = Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused },
                placeholder = { Text("输入线路号或线路名，如 703、P123", fontSize = 14.sp) },
                singleLine = true,
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                trailingIcon = {
                    if (keyword.isNotEmpty()) {
                        IconButton(onClick = { onKeywordChange("") }) {
                            Icon(Icons.Filled.Close, contentDescription = "清空")
                        }
                    }
                },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { suggestions.firstOrNull()?.let(pick) }),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = Accent,
                    unfocusedBorderColor = Color(0xFF4B5563),
                    focusedTextColor = TextMain,
                    unfocusedTextColor = TextMain,
                    cursorColor = Accent
                )
            )
            val showList = focused && keyword.isNotBlank()
            if (showList && suggestions.isEmpty()) {
                Text(
                    text = if (!allLoaded) "正在加载线路索引…" else if (keyword.isBlank()) "" else "没有找到匹配的线路",
                    color = TextSub,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 8.dp)
                )
            }
            if (showList && suggestions.isNotEmpty()) {
                Spacer(modifier = Modifier.height(4.dp))
                LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 232.dp)) {
                    items(suggestions, key = { it.no }) { line ->
                        SuggestionRow(line = line, onClick = { pick(line) })
                        Divider(color = GlassBorder.copy(alpha = 0.25f))
                    }
                }
            }
        }
    }
}

@Composable
private fun SuggestionRow(line: Line, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = line.no,
            color = AccentHi,
            fontWeight = FontWeight.Bold,
            fontSize = 15.sp,
            maxLines = 1,
            modifier = Modifier.widthIn(min = 54.dp, max = 100.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(line.name, color = TextMain, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                text = listOf(line.start, line.end).filter { it.isNotEmpty() }.joinToString(" → "),
                color = TextSub,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Spacer(modifier = Modifier.width(6.dp))
        Text(line.companyLabel, color = TextSub, fontSize = 11.sp, maxLines = 1)
    }
}

// ───────────────────────── 地图区 ─────────────────────────

@Composable
private fun MapPane(
    camera: MapCamera,
    route: Route?,
    buses: List<Bus>,
    selected: SelectedLine?,
    loadingRoute: Boolean,
    focusBusId: String?,
    onBusTap: (Bus) -> Unit,
    modifier: Modifier = Modifier
) {
    // 点按选车：命中 24dp 半径内最近的车辆
    val hitRadiusPx = with(LocalDensity.current) { 24.dp.toPx() }
    val pickBusAt: (Offset) -> Unit = { tap ->
        var best: Bus? = null
        var bestDist = hitRadiusPx
        for (bus in buses) {
            val p = camera.latLngToPx(bus.lat, bus.lng)
            val d = hypot(tap.x - p.x, tap.y - p.y)
            if (d <= bestDist) {
                bestDist = d
                best = bus
            }
        }
        best?.let(onBusTap)
    }

    Box(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .onSizeChanged { camera.setSize(it.width.toFloat(), it.height.toFloat()) }
    ) {
        // 底图瓦片层同时负责全部地图手势（拖动 / 捏合缩放 / 点按选车）
        TileMap(camera = camera, modifier = Modifier.fillMaxSize(), onTap = pickBusAt)
        // 走向、站点、车辆叠加层：纯绘制，不拦截触摸
        LineMapScreen(
            camera = camera,
            route = route,
            buses = buses,
            selectedBusId = focusBusId,
            modifier = Modifier.fillMaxSize()
        )

        // 未选线提示
        if (selected == null) {
            GlassCard(modifier = Modifier.align(Alignment.Center).padding(20.dp)) {
                Column(
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Icon(Icons.Filled.Map, contentDescription = null, tint = AccentHi, modifier = Modifier.size(34.dp))
                    Spacer(modifier = Modifier.height(6.dp))
                    Text("输入线路号开始查看", color = TextMain, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Spacer(modifier = Modifier.height(2.dp))
                    Text("也可以去「线路库」点一条线路", color = TextSub, fontSize = 12.sp)
                }
            }
        }

        // 走向数据缺口提示（不阻断实时车辆）
        if (selected != null && route == null && !loadingRoute) {
            Text(
                text = "该方向暂无走向数据，仍可查看实时车辆",
                color = BusArriving,
                fontSize = 12.sp,
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(10.dp)
                    .background(Color(0xCC0B1130), RoundedCornerShape(8.dp))
                    .padding(horizontal = 8.dp, vertical = 4.dp)
            )
        }

        // 缩放 / 适应线路
        Column(
            modifier = Modifier.align(Alignment.TopEnd).padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            RoundIconButton(icon = Icons.Filled.Add, description = "放大", onClick = { camera.zoomBy(1f) })
            RoundIconButton(icon = Icons.Filled.Remove, description = "缩小", onClick = { camera.zoomBy(-1f) })
            RoundIconButton(
                icon = Icons.Filled.CenterFocusStrong,
                description = "适应线路范围",
                onClick = { fitCameraToRoute(camera, route) }
            )
        }

        // 底图版权标注
        Text(
            text = "© 高德地图",
            color = TextMain.copy(alpha = 0.85f),
            fontSize = 10.sp,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(6.dp)
                .background(Color(0x99000000), RoundedCornerShape(4.dp))
                .padding(horizontal = 6.dp, vertical = 2.dp)
        )

        if (loadingRoute) {
            LinearProgressIndicator(
                modifier = Modifier.align(Alignment.TopCenter).fillMaxWidth(),
                color = AccentHi,
                trackColor = Color.Transparent
            )
        }
    }
}

/** 把相机适配到整条走向（站点 + 路径点）的范围 */
private fun fitCameraToRoute(camera: MapCamera, route: Route?) {
    if (route == null) return
    var minLat = Double.MAX_VALUE
    var maxLat = -Double.MAX_VALUE
    var minLng = Double.MAX_VALUE
    var maxLng = -Double.MAX_VALUE
    fun add(lat: Double, lng: Double) {
        if (!lat.isFinite() || !lng.isFinite() || lat == 0.0 || lng == 0.0) return
        if (lat < minLat) minLat = lat
        if (lat > maxLat) maxLat = lat
        if (lng < minLng) minLng = lng
        if (lng > maxLng) maxLng = lng
    }
    route.stations.forEach { add(it.lat, it.lng) }
    route.points.forEach { add(it.lat, it.lng) }
    if (minLat > maxLat || minLng > maxLng) return
    camera.fitBounds(minLat, maxLat, minLng, maxLng)
}

/** 走向资产缺失时的兜底：把相机对准当前在线车辆（最多放大到 15 级，避免只有一辆车时过分贴近） */
private fun fitCameraToBuses(camera: MapCamera, buses: List<Bus>) {
    if (buses.isEmpty()) return
    val minLat = buses.minOf { it.lat }
    val maxLat = buses.maxOf { it.lat }
    val minLng = buses.minOf { it.lng }
    val maxLng = buses.maxOf { it.lng }
    camera.fitBounds(minLat, maxLat, minLng, maxLng)
    if (camera.zoom > 15f) camera.setZoomLevel(15f)
}

// ───────────────────────── 线路面板 ─────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LineInfoPanel(
    selected: SelectedLine?,
    route: Route?,
    buses: List<Bus>,
    plans: List<String>,
    updatedText: String?,
    updatedAt: Long?,
    error: String?,
    loadingRoute: Boolean,
    refreshSec: Int,
    isFavorite: Boolean,
    focusBusId: String?,
    onDirection: (Int) -> Unit,
    onToggleFavorite: () -> Unit,
    onRefresh: () -> Unit,
    onBusClick: (Bus) -> Unit,
    onStationClick: (Station) -> Unit,
    modifier: Modifier = Modifier
) {
    GlassCard(modifier = modifier) {
        if (selected == null) {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp)) {
                Text("尚未选择线路", color = TextMain, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    "在上方搜索线路号，或切到「线路库」点一条线路，这里会显示线路信息、实时车辆和站点。",
                    color = TextSub,
                    fontSize = 12.sp
                )
            }
            return@GlassCard
        }
        val line = selected.line
        val stations = route?.stations ?: emptyList()
        var tab by remember(line.no) { mutableStateOf("buses") }

        // 整张面板就是一个 LazyColumn：线路信息与车辆/站点列表一起滚动，
        // 窄屏限高时列表不会被头部挤成 0 高度，条目少时面板自动收紧。
        LazyColumn(modifier = Modifier.fillMaxWidth()) {
            item(key = "header") {
                Column(modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp)) {
                    // 线路号 + 名称 + 收藏
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(line.no, color = AccentHi, fontWeight = FontWeight.Bold, fontSize = 22.sp, maxLines = 1)
                        Spacer(modifier = Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = line.name.ifEmpty { line.no },
                                color = TextMain,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            val od = listOf(line.start, line.end).filter { it.isNotEmpty() }.joinToString(" → ")
                            if (od.isNotEmpty()) {
                                Text(od, color = TextSub, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                        IconButton(onClick = onToggleFavorite) {
                            Icon(
                                imageVector = if (isFavorite) Icons.Filled.Star else Icons.Outlined.StarBorder,
                                contentDescription = if (isFavorite) "取消收藏" else "收藏线路",
                                tint = if (isFavorite) BusArriving else TextSub
                            )
                        }
                    }

                    // 标签：公司 / 环线 / 票价 / 首末班
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Tag(text = line.companyLabel, color = AccentHi)
                        if (line.loop) Tag(text = "环线", color = BusLive)
                        if (line.price.isNotEmpty()) Tag(text = line.price, color = TextSub)
                        val earlyLast = listOf(line.early, line.last).filter { it.isNotEmpty() }.joinToString("–")
                        if (earlyLast.isNotEmpty()) Tag(text = earlyLast, color = TextSub)
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    // 方向切换
                    if (line.dirs.size > 1 || line.loop) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            line.dirs.sorted().forEach { d ->
                                FilterChip(
                                    selected = selected.direction == d,
                                    onClick = { onDirection(d) },
                                    label = { Text(directionLabel(line, d), fontSize = 12.sp) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = Accent,
                                        selectedLabelColor = Color.White
                                    )
                                )
                            }
                        }
                    }

                    // 更新时间 + 刷新
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = updatedText ?: if (updatedAt == null) "等待实时数据…" else "",
                            color = TextSub,
                            fontSize = 11.sp,
                            modifier = Modifier.weight(1f)
                        )
                        Text("每 ${refreshSec}s 刷新", color = TextSub, fontSize = 11.sp)
                        IconButton(onClick = onRefresh, modifier = Modifier.size(32.dp)) {
                            Icon(
                                imageVector = Icons.Filled.Refresh,
                                contentDescription = "立即刷新",
                                tint = TextMain,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                    if (error != null) {
                        Text("实时数据获取失败：$error（稍后自动重试）", color = Danger, fontSize = 11.sp)
                    }

                    Spacer(modifier = Modifier.height(4.dp))
                    Divider(color = GlassBorder.copy(alpha = 0.3f))
                    Spacer(modifier = Modifier.height(4.dp))

                    val tabs = listOf(
                        SegItem("buses", "车辆 (${buses.size})"),
                        SegItem("stations", "站点 (${stations.size})")
                    )
                    SegmentedTabs(items = tabs, active = tab, onSelect = { tab = it })
                    Spacer(modifier = Modifier.height(4.dp))
                }
            }

            if (tab == "buses") {
                if (buses.isEmpty()) {
                    item(key = "empty-bus") {
                        EmptyHint(
                            text = if (loadingRoute) "正在加载…" else "暂无在线车辆，稍后会自动刷新",
                            modifier = Modifier.padding(horizontal = 12.dp)
                        )
                    }
                } else {
                    itemsIndexed(buses, key = { i, b -> "bus_${i}_${b.id}" }) { _, bus ->
                        BusRow(bus = bus, selected = bus.id == focusBusId, onClick = { onBusClick(bus) })
                    }
                }
            } else {
                if (stations.isEmpty()) {
                    item(key = "empty-station") {
                        EmptyHint(
                            text = if (loadingRoute) "正在加载走向数据…" else "该方向暂无站点数据",
                            modifier = Modifier.padding(horizontal = 12.dp)
                        )
                    }
                } else {
                    itemsIndexed(stations, key = { i, st -> "st_${i}_${st.id}" }) { index, st ->
                        StationRow(
                            index = index,
                            station = st,
                            isFirst = index == 0,
                            isLast = index == stations.lastIndex,
                            onClick = { onStationClick(st) }
                        )
                    }
                }
            }

            if (plans.isNotEmpty()) {
                item(key = "plans") {
                    Text(
                        text = "计划发车：${plans.joinToString("  ")}",
                        color = TextSub,
                        fontSize = 11.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 6.dp, bottom = 12.dp)
                    )
                }
            } else {
                item(key = "bottom-space") { Spacer(modifier = Modifier.height(10.dp)) }
            }
        }
    }
}
@Composable
private fun EmptyHint(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        color = TextSub,
        fontSize = 13.sp,
        modifier = modifier.padding(vertical = 14.dp, horizontal = 4.dp)
    )
}

@Composable
private fun Tag(text: String, color: Color) {
    Text(
        text = text,
        color = color,
        fontSize = 11.sp,
        maxLines = 1,
        modifier = Modifier
            .background(color.copy(alpha = 0.14f), RoundedCornerShape(6.dp))
            .padding(horizontal = 6.dp, vertical = 2.dp)
    )
}

private fun directionLabel(line: Line, d: Int): String = when {
    line.loop -> "环线"
    d == 0 -> "上行"
    d == 1 -> "下行"
    else -> "方向 $d"
}

@Composable
private fun BusRow(bus: Bus, selected: Boolean, onClick: () -> Unit) {
    val dotColor = when {
        bus.arrived -> BusArriving
        bus.speed > 1.0 -> BusLive
        else -> BusOffline
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 1.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(if (selected) Accent.copy(alpha = 0.18f) else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(modifier = Modifier.size(8.dp).background(dotColor, CircleShape))
        Spacer(modifier = Modifier.width(8.dp))
        Text(bus.label, color = TextMain, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1)
        Spacer(modifier = Modifier.width(8.dp))
        if (bus.order.isNotEmpty()) {
            Text("班次 ${bus.order}", color = TextSub, fontSize = 11.sp, maxLines = 1)
        }
        Spacer(modifier = Modifier.weight(1f))
        Text(
            text = if (bus.arrived) "在站" else "${bus.speed.toInt()} km/h",
            color = if (bus.arrived) BusArriving else TextMain.copy(alpha = 0.75f),
            fontSize = 12.sp
        )
    }
}

@Composable
private fun StationRow(index: Int, station: Station, isFirst: Boolean, isLast: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = (index + 1).toString(),
            color = TextSub,
            fontSize = 11.sp,
            modifier = Modifier.widthIn(min = 24.dp)
        )
        Text(
            text = station.name.ifEmpty { "（未命名站点）" },
            color = TextMain,
            fontSize = 13.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f)
        )
        if (isFirst) Tag(text = "起点", color = BusLive)
        if (isLast) Tag(text = "终点", color = Danger)
    }
}