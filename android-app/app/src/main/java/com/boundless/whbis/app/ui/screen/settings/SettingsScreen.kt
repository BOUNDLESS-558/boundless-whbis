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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.boundless.whbis.app.BuildConfig
import com.boundless.whbis.app.di.AppPrefs
import com.boundless.whbis.app.ui.component.GlassCard
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.TextMain
import com.boundless.whbis.app.ui.theme.TextSub
import kotlinx.coroutines.launch
import org.koin.androidx.compose.get

/** 实时刷新间隔可选项（秒） */
private val REFRESH_OPTS = listOf(5, 10, 15, 30)

/**
 * 设置页：只保留原生端真正生效的选项。
 * 「刷新间隔」会实时作用于地图页的车辆轮询；其余为只读的关于信息。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen() {
    val prefs: AppPrefs = get()
    val scope = rememberCoroutineScope()
    val refreshSec by prefs.refreshSec.collectAsStateWithLifecycle(initialValue = 5)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(10.dp)
            .verticalScroll(rememberScrollState())
    ) {
        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text("设置", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = TextMain)
                Spacer(modifier = Modifier.height(4.dp))
                Text("偏好仅保存在本机，不上传", fontSize = 12.sp, color = TextSub)
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                SectionTitle("实时刷新间隔")
                Text(
                    text = "地图页按此间隔拉取实时车辆，当前 ${refreshSec} 秒",
                    fontSize = 12.sp,
                    color = TextSub
                )
                Spacer(modifier = Modifier.height(8.dp))
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    REFRESH_OPTS.forEach { sec ->
                        FilterChip(
                            selected = refreshSec == sec,
                            onClick = { scope.launch { prefs.setRefreshSec(sec) } },
                            label = { Text("${sec}s", fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = Accent,
                                selectedLabelColor = Color.White
                            )
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                SectionTitle("关于")
                InfoLine("版本", "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
                InfoLine("实时数据", "武汉公交实时到站接口")
                InfoLine("底图", "高德地图瓦片（© 高德地图）")
                InfoLine("离线数据", "线网索引、线路走向、站点与车辆自编号字典内置于安装包")
                InfoLine("本机数据", "收藏线路、上次查看线路、刷新间隔")
            }
        }
    }
}

/** 分区标题 */
@Composable
private fun SectionTitle(text: String) {
    Text(text, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = TextMain)
    Spacer(modifier = Modifier.height(6.dp))
}

/** 关于信息行 */
@Composable
private fun InfoLine(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Text(label, fontSize = 13.sp, color = TextSub, modifier = Modifier.padding(end = 12.dp))
        Text(value, fontSize = 13.sp, color = TextMain, modifier = Modifier.weight(1f))
    }
}