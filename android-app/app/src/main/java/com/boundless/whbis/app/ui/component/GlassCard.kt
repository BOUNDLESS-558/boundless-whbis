package com.boundless.whbis.app.ui.component

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.GlassBorder
import com.boundless.whbis.app.ui.theme.Surface
import com.boundless.whbis.app.ui.theme.TextMain

/**
 * 玻璃拟态卡片：半透明深色底 + 细边框 + 轻阴影，全站面板统一容器。
 */
@Composable
fun GlassCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Surface.copy(alpha = 0.88f)),
        border = BorderStroke(1.dp, GlassBorder),
        elevation = CardDefaults.cardElevation(defaultElevation = 6.dp),
        content = content
    )
}

/** 主题色按钮：用于「保存 / 确定 / 查询」等主操作 */
@Composable
fun AccentButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true
) {
    Button(
        onClick = onClick,
        modifier = modifier,
        enabled = enabled,
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = Accent,
            contentColor = Color.White
        )
    ) {
        Text(text = text, fontWeight = FontWeight.Medium)
    }
}

/** 圆形图标按钮：用于标题栏的折叠、关闭、刷新等次要操作 */
@Composable
fun RoundIconButton(
    icon: ImageVector,
    description: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    FilledIconButton(
        onClick = onClick,
        modifier = modifier,
        shape = CircleShape,
        colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = Surface,
            contentColor = TextMain
        )
    ) {
        Icon(imageVector = icon, contentDescription = description)
    }
}

/**
 * 可折叠面板：标题栏常驻，内容区随折叠状态显隐（对齐 uni-app 的 PC 端折叠语义）。
 */
@Composable
fun SlidablePanel(
    title: String,
    collapsed: Boolean,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    GlassCard(modifier = modifier) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = title,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                color = TextMain
            )
            Spacer(modifier = Modifier.weight(1f))
            RoundIconButton(
                icon = if (collapsed) Icons.Filled.KeyboardArrowDown else Icons.Filled.KeyboardArrowUp,
                description = if (collapsed) "展开" else "收起",
                onClick = onToggle
            )
        }
        if (!collapsed) {
            content()
        }
    }
}

/** 视图分段器 */
data class SegItem(val key: String, val label: String)

/**
 * 分段页签：顶部「地图 / 线路库 / 收藏」与底栏语义分组共用同一视觉语言。
 */
@Composable
fun SegmentedTabs(
    items: List<SegItem>,
    active: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        items.forEach { item ->
            val selected = item.key == active
            Button(
                onClick = { onSelect(item.key) },
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (selected) Accent else Color.Transparent,
                    contentColor = if (selected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant
                ),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp)
            ) {
                Text(text = item.label, fontSize = 14.sp)
            }
            Spacer(modifier = Modifier.width(4.dp))
        }
    }
}
