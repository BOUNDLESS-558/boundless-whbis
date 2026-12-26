package com.boundless.whbis.app.ui.screen.map

import android.graphics.Paint
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import com.boundless.whbis.app.data.Bus
import com.boundless.whbis.app.data.Route
import com.boundless.whbis.app.ui.theme.BusArriving
import com.boundless.whbis.app.ui.theme.BusLive
import com.boundless.whbis.app.ui.theme.BusOffline
import com.boundless.whbis.app.ui.theme.LoopRoute
import com.boundless.whbis.app.ui.theme.RouteDown
import com.boundless.whbis.app.ui.theme.RouteUp
import com.boundless.whbis.app.ui.theme.TextMain
import kotlin.math.hypot

/**
 * 线路叠加层：在瓦片底图之上绘制走向线、站点与实时车辆（纯绘制，不注册任何手势）。
 *
 * 说明：旧实现所有半径/线宽都是写死的裸像素（drawCircle(radius = 5f) 在高分屏上小到看不见），
 * 这里统一用 dp 换算；站点/车辆标签用原生 Canvas 文本绘制，车辆被点中时高亮。
 * 点按选车由底层的 TileMap 手势统一识别后回调，避免盖住底图导致拖动/缩放失效。
 */
@Composable
fun LineMapScreen(
    camera: MapCamera,
    route: Route? = null,
    buses: List<Bus> = emptyList(),
    selectedBusId: String? = null,
    modifier: Modifier = Modifier
) {
    val density = LocalDensity.current
    val labelPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = TextMain.toArgb()
            textSize = 30f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }
    val busPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            textSize = 28f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
    }
    val bgPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color(0xCC0B1130).toArgb() }
    }

    Canvas(modifier = modifier.fillMaxSize()) {
        val dp = density.density
        clipRect {
            if (route != null) {
                drawRouteLine(camera, route, dp)
                drawStations(camera, route, dp, labelPaint, bgPaint)
            }
        }
        drawBuses(camera, buses, selectedBusId, dp, busPaint, bgPaint)
    }
}

/** 走向配色：上行青蓝、下行玫红、环线/其他紫罗兰 */
private fun routeColor(direction: Int, loop: Boolean): Color = when {
    loop -> LoopRoute
    direction == 0 -> RouteUp
    direction == 1 -> RouteDown
    else -> LoopRoute
}

/** 绘制走向线：深色描边打底 + 主色线 + 中心高光线，线宽随屏幕密度缩放 */
private fun DrawScope.drawRouteLine(camera: MapCamera, route: Route, dp: Float) {
    val pts = route.points
    if (pts.size < 2) return
    val color = routeColor(route.direction, false)
    val path = Path()
    var lastX = Float.NaN
    var lastY = Float.NaN
    val minStep = 1.2f * dp
    for (p in pts) {
        val px = camera.latLngToPx(p.lat, p.lng)
        if (px.x.isNaN() || px.y.isNaN()) continue
        if (lastX.isNaN()) {
            path.moveTo(px.x, px.y)
            lastX = px.x
            lastY = px.y
        } else if (hypot(px.x - lastX, px.y - lastY) >= minStep) {
            path.lineTo(px.x, px.y)
            lastX = px.x
            lastY = px.y
        }
    }
    // 终点补上最后一个点，避免提前截断
    if (lastX.isFinite()) {
        val end = camera.latLngToPx(pts.last().lat, pts.last().lng)
        if (end.x.isFinite() && end.y.isFinite()) path.lineTo(end.x, end.y)
    }
    drawPath(
        path = path,
        color = Color(0xFF050A18).copy(alpha = 0.75f),
        style = Stroke(width = 8.5f * dp, cap = StrokeCap.Round, join = StrokeJoin.Round)
    )
    drawPath(
        path = path,
        color = color,
        style = Stroke(width = 5.5f * dp, cap = StrokeCap.Round, join = StrokeJoin.Round)
    )
    drawPath(
        path = path,
        color = Color.White.copy(alpha = 0.35f),
        style = Stroke(width = 1.5f * dp, cap = StrokeCap.Round, join = StrokeJoin.Round)
    )
}

/** 绘制站点：起点绿色、终点红色、途经白色圆点；终点始终显示站名，放大后密集标注沿途站名 */
private fun DrawScope.drawStations(
    camera: MapCamera,
    route: Route,
    dp: Float,
    labelPaint: Paint,
    bgPaint: Paint
) {
    val stations = route.stations
    if (stations.isEmpty()) return
    val showAllNames = camera.zoom >= 14.5f
    val cw = size.width
    val ch = size.height
    val margin = 60f * dp

    // 先画圆点
    stations.forEachIndexed { index, st ->
        val p = camera.latLngToPx(st.lat, st.lng)
        if (p.x < -margin || p.y < -margin || p.x > cw + margin || p.y > ch + margin) return@forEachIndexed
        val first = index == 0
        val last = index == stations.lastIndex
        val r = when {
            first || last -> 5.5f * dp
            else -> 3.2f * dp
        }
        drawCircle(color = Color(0xCC050A18), radius = r + 1.6f * dp, center = p)
        drawCircle(
            color = when {
                first -> Color(0xFF22C55E)
                last -> Color(0xFFEF4444)
                else -> Color.White
            },
            radius = r,
            center = p
        )
    }

    // 再画站名（盖在圆点上方）
    labelPaint.textSize = 11f * dp
    var lastLabelPos: Offset? = null
    val minGap = 34f * dp
    stations.forEachIndexed { index, st ->
        val first = index == 0
        val last = index == stations.lastIndex
        if (!first && !last && !showAllNames) return@forEachIndexed
        val p = camera.latLngToPx(st.lat, st.lng)
        if (p.x < -20f * dp || p.y < -20f * dp || p.x > cw + 20f * dp || p.y > ch + 20f * dp) return@forEachIndexed
        if (!first && !last) {
            val lp = lastLabelPos
            if (lp != null && hypot(p.x - lp.x, p.y - lp.y) < minGap) return@forEachIndexed
        }
        val name = st.name.take(14)
        if (name.isEmpty()) return@forEachIndexed
        lastLabelPos = p
        val prefix = if (first) "起 " else if (last) "终 " else ""
        drawPillText(bgPaint, labelPaint, prefix + name, p.x + 8f * dp, p.y - 12f * dp)
    }
}

/** 绘制车辆：状态配色圆点 + 自编号标签；选中车辆外圈加高亮环 */
private fun DrawScope.drawBuses(
    camera: MapCamera,
    buses: List<Bus>,
    selectedBusId: String?,
    dp: Float,
    textPaint: Paint,
    bgPaint: Paint
) {
    val cw = size.width
    val ch = size.height
    // 先把未选中的画掉，选中的最后画（压在最上层）
    val ordered = buses.sortedBy { if (it.id == selectedBusId) 1 else 0 }
    for (bus in ordered) {
        val p = camera.latLngToPx(bus.lat, bus.lng)
        if (p.x.isNaN() || p.y.isNaN()) continue
        if (p.x < -40f * dp || p.y < -40f * dp || p.x > cw + 40f * dp || p.y > ch + 40f * dp) continue
        val color = when {
            bus.arrived -> BusArriving
            bus.speed > 1.0 -> BusLive
            else -> BusOffline
        }
        val selected = bus.id == selectedBusId
        val r = (if (selected) 9.5f else 8f) * dp
        // 光晕
        drawCircle(color = color.copy(alpha = 0.28f), radius = r * 2.1f, center = p)
        if (selected) {
            drawCircle(color = Color.White.copy(alpha = 0.9f), radius = r + 5f * dp, center = p, style = Stroke(width = 2f * dp))
        }
        // 实心圆 + 白边
        drawCircle(color = color, radius = r, center = p)
        drawCircle(color = Color(0xFF050A18), radius = r, center = p, style = Stroke(width = 1.6f * dp))
        drawCircle(color = Color.White, radius = r - 1.6f * dp, center = p, style = Stroke(width = 1.4f * dp))

        // 自编号标签（上方胶囊）
        val label = bus.label
        if (label.isNotEmpty()) {
            textPaint.textSize = 11f * dp
            textPaint.color = if (selected) Color.White.toArgb() else TextMain.toArgb()
            drawPillText(
                bgPaint, textPaint, label,
                p.x - textPaint.measureText(label) / 2f - 5f * dp,
                p.y - r - 7f * dp,
                centered = false
            )
        }
    }
}

/** 画一个深色圆角胶囊并在其中绘制文本（x/baselineY 为胶囊左上角基准） */
private fun DrawScope.drawPillText(
    bgPaint: Paint,
    textPaint: Paint,
    text: String,
    x: Float,
    baselineY: Float,
    centered: Boolean = true
) {
    val padH = textPaint.textSize * 0.45f
    val padV = textPaint.textSize * 0.28f
    val tw = textPaint.measureText(text)
    val left = if (centered) x else x
    val top = baselineY - textPaint.textSize + padV
    val rect = androidx.compose.ui.geometry.Rect(
        left - padH, top, left + tw + padH, baselineY + padV
    )
    val canvas = drawContext.canvas.nativeCanvas
    canvas.drawRoundRect(
        rect.left, rect.top, rect.right, rect.bottom,
        (textPaint.textSize * 0.35f), (textPaint.textSize * 0.35f), bgPaint
    )
    canvas.drawText(text, left, baselineY, textPaint)
}