package com.boundless.whbis.app.ui.screen.lineDb

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.boundless.whbis.app.data.Line
import com.boundless.whbis.app.data.LineRepository
import com.boundless.whbis.app.ui.component.GlassCard
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.TextMain
import org.koin.androidx.compose.get

/** 9 家营运主体筛选档（对齐 companies.ts 的公司字典） */
private val COMPANIES = listOf("" to "全部", "JT" to "公交集团", "CC" to "蔡城", "ML" to "木兰", "HQ" to "汉奇", "XZ" to "新洲", "XL" to "协力", "YK" to "尧康", "JC" to "江夏", "SS" to "盛世通")

/**
 * 线路库页面：全量列表 + 公司筛选 + 联想搜索 + 翻页，点一条直达地图。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LineDbScreen(onPickLine: (String, String, Int) -> Unit) {
    val repo: LineRepository = get()
    var lines by remember { mutableStateOf(emptyList<Line>()) }
    var keyword by remember { mutableStateOf("") }
    var company by remember { mutableStateOf("") }
    var page by remember { mutableStateOf(0) }

    LaunchedEffect(Unit) { lines = repo.all() }

    val filtered = lines.filter { line ->
        (company.isEmpty() || line.company.equals(company, true)) &&
            (keyword.isEmpty() || line.no.contains(keyword, true) || line.name.contains(keyword, true))
    }
    val pageSize = 20
    val pageCount = ((filtered.size + pageSize - 1) / pageSize).coerceAtLeast(1)
    val current = page.coerceIn(0, pageCount - 1)
    val shown = filtered.drop(current * pageSize).take(pageSize)

    Column(modifier = Modifier.fillMaxSize().padding(10.dp)) {
        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text("线路库", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = TextMain)
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = keyword,
                    onValueChange = { keyword = it; page = 0 },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = { Text("输入线路号/线路名") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Accent,
                        unfocusedBorderColor = Color(0xFF6B7280),
                        focusedTextColor = TextMain,
                        unfocusedTextColor = TextMain
                    )
                )
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            COMPANIES.take(5).forEach { (key, label) ->
                FilterChip(
                    selected = company == key,
                    onClick = { company = key; page = 0 },
                    label = { Text(label, fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = Accent,
                        selectedLabelColor = Color.White
                    )
                )
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        GlassCard(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (shown.isEmpty()) {
                Text(
                    text = if (lines.isEmpty()) "正在加载线路索引" else "没有匹配的线路",
                    color = TextMain.copy(alpha = 0.6f),
                    modifier = Modifier.padding(16.dp)
                )
            } else {
                LazyColumn(modifier = Modifier.fillMaxSize()) {
                    items(shown) { line ->
                        LineRow(line = line, onPick = { onPickLine(line.code, line.no, 0) })
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("共 ${filtered.size} 条", color = TextMain.copy(alpha = 0.7f), fontSize = 13.sp)
            Text("${current + 1} / $pageCount", color = TextMain.copy(alpha = 0.7f), fontSize = 13.sp)
        }
    }
}

/** 线路行：显示线路号、名称、起讫站与公司 */
@Composable
private fun LineRow(line: Line, onPick: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onPick)
            .padding(horizontal = 14.dp, vertical = 10.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(line.no, fontWeight = FontWeight.Bold, color = TextMain, fontSize = 16.sp)
            Text(line.company, color = Accent, fontSize = 12.sp)
        }
        Text(
            text = listOf(line.name, line.start, line.end).filter { it.isNotEmpty() }.joinToString(" · "),
            color = TextMain.copy(alpha = 0.65f),
            fontSize = 12.sp
        )
    }
}
