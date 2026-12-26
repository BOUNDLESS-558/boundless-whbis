package com.boundless.whbis.app.ui.screen.map

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.boundless.whbis.app.data.Bus
import com.boundless.whbis.app.data.GeoPoint
import com.boundless.whbis.app.data.Route
import com.boundless.whbis.app.data.Station
import com.boundless.whbis.app.ui.theme.RouteDown
import com.boundless.whbis.app.ui.theme.RouteDownDeep
import com.boundless.whbis.app.ui.theme.RouteUp
import com.boundless.whbis.app.ui.theme.RouteUpDeep

/**
 * 线路绘图层：在瓦片底图之上绘制走向线、站点标记与实时车辆。
 * 上下行分色（青蓝/玫红），环线紫罗兰；站点为白色圆点 + 名称标签；车辆为状态配色圆点。
 */
@Composable
fun LineMapScreen(
    camera: MapCamera,
    route: Route? = null,
    buses: List<Bus> = emptyList(),
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier.fillMaxSize()) {
        if (route != null) {
            drawRoute(camera, route)
            drawStations(camera, route)
        }
        drawBuses(camera, buses)
    }
}

/** 绘制走向线：上下行分色，环线紫罗兰，空数据时无操作 */
private fun DrawScope.drawRoute(camera: MapCamera, route: Route) {
    val pts = route.points
    if (pts.size < 2) return

    val color = when (route.direction) {
        0 -> RouteUp
        1 -> RouteDown
        else -> com.boundless.whbis.app.ui.theme.LoopRoute
    }
    // 主线（粗）
    val path = Path()
    for (i in pts.indices) {
        val px = camera.latLngToPx(pts[i].lat, pts[i].lng)
        if (i == 0) path.moveTo(px.x, px.y) else path.lineTo(px.x, px.y)
    }
    drawPath(path = path, color = color, style = Stroke(width = 8f))

    // 亮线（细，中心高亮）
    drawPath(path = path, color = Color.White.copy(alpha = 0.3f), style = Stroke(width = 2f))
}

/** 绘制站点：白色圆点 + 首尾站标记 */
private fun DrawScope.drawStations(camera: MapCamera, route: Route) {
    val stations = route.stations
    if (stations.isEmpty()) return

    stations.forEachIndexed { index, station ->
        val px = camera.latLngToPx(station.lat, station.lng)
        // 站点圆点
        drawCircle(
            color = Color.White,
            radius = 5f,
            center = Offset(px.x, px.y)
        )
        // 首尾站用强调色描边
        if (index == 0 || index == stations.lastIndex) {
            drawCircle(
                color = Color.White.copy(alpha = 0.4f),
                radius = 9f,
                center = Offset(px.x, px.y)
            )
        }
    }
}

/** 绘制车辆点：状态配色（在站=金色，行驶=绿色，离线=灰色） */
private fun DrawScope.drawBuses(camera: MapCamera, buses: List<Bus>) {
    buses.forEach { bus ->
        val px = camera.latLngToPx(bus.lat, bus.lng)
        val color = when {
            bus.arrived -> Color(0xFFFFD700)   // 到站金色
            bus.speed > 0 -> Color(0xFF10B981) // 行驶绿色
            else -> Color(0xFF9CA3AF)         // 离线灰色
        }
        // 外圈光晕
        drawCircle(
            color = color.copy(alpha = 0.25f),
            radius = 14f,
            center = Offset(px.x, px.y)
        )
        // 实心圆
        drawCircle(
            color = color,
            radius = 7f,
            center = Offset(px.x, px.y)
        )
        // 白色描边
        drawCircle(
            color = Color.White,
            radius = 7f,
            center = Offset(px.x, px.y),
            style = Stroke(width = 1.5f)
        )
    }
}
