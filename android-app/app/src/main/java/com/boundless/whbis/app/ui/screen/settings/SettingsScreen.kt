package com.boundless.whbis.app.ui.screen.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.boundless.whbis.app.di.AppPrefs
import com.boundless.whbis.app.ui.component.GlassCard
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.TextMain
import kotlinx.coroutines.launch
import org.koin.androidx.compose.get

/** 主题色预设（对齐 settings.ts 的 ACCENT_PRESETS 常用档） */
private val ACCENTS = listOf("#6366F1" to "靛蓝", "#06B6D4" to "青蓝", "#10B981" to "翠绿", "#F43F5E" to "玫红")
private val REFRESH_OPTS = listOf(5, 10, 15, 30)
private val COPY_MODES = listOf("text" to "文本", "excel" to "Excel", "image" to "图片")

/**
 * 账号与设置页面：登录会话信息 + 偏好设置（刷新 / 导出 / 主题色 / 地图模式）。
 * 所有改动即时写入 DataStore，与 H5 的 localStorage 语义对应。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(onBack: () -> Unit) {
    val prefs: AppPrefs = get()
    val scope = rememberCoroutineScope()

    val refreshSec by prefs.refreshSec.collectAsState(initial = 5)
    val accent by prefs.accent.collectAsState(initial = "#6366F1")
    val mapMode by prefs.mapMode.collectAsState(initial = "line")
    val copyMode by prefs.copyMode.collectAsState(initial = "text")

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(10.dp)
            .verticalScroll(rememberScrollState())
    ) {
        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text("账号与设置", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = TextMain)
                Spacer(modifier = Modifier.height(4.dp))
                Text("本地账号 · 仅存本机", fontSize = 12.sp, color = TextMain.copy(alpha = 0.65f))
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                SectionTitle("登录与安全")
                Text("登录状态：本机会话有效", fontSize = 13.sp, color = TextMain.copy(alpha = 0.75f))
                Text("账号：本地预置账号（口令由账号确定性派生）", fontSize = 12.sp, color = TextMain.copy(alpha = 0.55f))
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                SectionTitle("偏好设置 · 刷新间隔")
                ChipRow(
                    labels = REFRESH_OPTS.map { "${it}s" },
                    selectedIndex = REFRESH_OPTS.indexOf(refreshSec).coerceAtLeast(0),
                    onSelect = { scope.launch { prefs.setRefreshSec(REFRESH_OPTS[it]) } }
                )

                Spacer(modifier = Modifier.height(12.dp))
                SectionTitle("主题色")
                ChipRow(
                    labels = ACCENTS.map { it.second },
                    selectedIndex = ACCENTS.indexOfFirst { it.first == accent }.coerceAtLeast(0),
                    onSelect = { scope.launch { prefs.setAccent(ACCENTS[it].first) } }
                )

                Spacer(modifier = Modifier.height(12.dp))
                SectionTitle("导出档位")
                ChipRow(
                    labels = COPY_MODES.map { it.second },
                    selectedIndex = COPY_MODES.indexOfFirst { it.first == copyMode }.coerceAtLeast(0),
                    onSelect = { scope.launch { prefs.setCopyMode(COPY_MODES[it].first) } }
                )

                Spacer(modifier = Modifier.height(12.dp))
                SectionTitle("地图模式")
                ChipRow(
                    labels = listOf("线路", "全市"),
                    selectedIndex = if (mapMode == "city") 1 else 0,
                    onSelect = { scope.launch { prefs.setMapMode(if (it == 1) "city" else "line") } }
                )
            }
        }
    }
}

/** 分区标题 */
@Composable
private fun SectionTitle(text: String) {
    Text(text, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = TextMain)
    Spacer(modifier = Modifier.height(8.dp))
}

/** 单行胶囊选择器 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChipRow(labels: List<String>, selectedIndex: Int, onSelect: (Int) -> Unit) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        labels.forEachIndexed { index, label ->
            FilterChip(
                selected = index == selectedIndex,
                onClick = { onSelect(index) },
                label = { Text(label, fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = Accent,
                    selectedLabelColor = Color.White
                )
            )
        }
    }
}
