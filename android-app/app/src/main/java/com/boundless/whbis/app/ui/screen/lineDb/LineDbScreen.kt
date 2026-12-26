package com.boundless.whbis.app.ui.screen.lineDb

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Divider
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.boundless.whbis.app.data.COMPANIES
import com.boundless.whbis.app.data.COMPANY_KEYS
import com.boundless.whbis.app.data.LINE_NATURAL_ORDER
import com.boundless.whbis.app.data.Line
import com.boundless.whbis.app.data.LineRepository
import com.boundless.whbis.app.ui.component.GlassCard
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.AccentHi
import com.boundless.whbis.app.ui.theme.GlassBorder
import com.boundless.whbis.app.ui.theme.TextMain
import com.boundless.whbis.app.ui.theme.TextSub
import org.koin.androidx.compose.get

private const val PAGE_SIZE = 20

/**
 * 线路库页面：全量线路索引（1333 条）+ 公司筛选（9 家，横向可滚动）+ 关键字搜索 + 翻页。
 * 点一条线路后写入 SelectionStore 并回到地图页（由 MainActivity 负责跳转）。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LineDbScreen(onPickLine: (Line) -> Unit) {
    val repo: LineRepository = get()
    var lines by remember { mutableStateOf(emptyList<Line>()) }
    var loaded by remember { mutableStateOf(false) }
    var keyword by remember { mutableStateOf("") }
    var company by remember { mutableStateOf("") }
    var page by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        lines = repo.all()
        loaded = true
    }

    val filtered = remember(lines, keyword, company) {
        val kw = keyword.trim()
        lines.asSequence()
            .filter { company.isEmpty() || it.companyKey == company }
            .filter { kw.isEmpty() || it.no.contains(kw, true) || it.name.contains(kw, true) }
            .sortedWith(LINE_NATURAL_ORDER)
            .toList()
    }
    val pageCount = ((filtered.size + PAGE_SIZE - 1) / PAGE_SIZE).coerceAtLeast(1)
    val current = page.coerceIn(0, pageCount - 1)
    val shown = filtered.drop(current * PAGE_SIZE).take(PAGE_SIZE)

    Column(modifier = Modifier.fillMaxSize().padding(10.dp)) {
        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("线路库", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = TextMain)
                    Spacer(modifier = Modifier.weight(1f))
                    Text("共 ${filtered.size} 条", color = TextSub, fontSize = 12.sp)
                }
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = keyword,
                    onValueChange = { keyword = it; page = 0 },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = { Text("输入线路号或线路名") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Accent,
                        unfocusedBorderColor = Color(0xFF4B5563),
                        focusedTextColor = TextMain,
                        unfocusedTextColor = TextMain
                    )
                )
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        // 公司筛选：9 家 + 全部，一行放不下时横向滚动
        LazyRow(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            item(key = "all") {
                FilterChip(
                    selected = company.isEmpty(),
                    onClick = { company = ""; page = 0 },
                    label = { Text("全部", fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = Accent,
                        selectedLabelColor = Color.White
                    )
                )
            }
            items(COMPANY_KEYS, key = { it }) { key ->
                FilterChip(
                    selected = company == key,
                    onClick = { company = key; page = 0 },
                    label = { Text(COMPANIES[key]?.short ?: key, fontSize = 12.sp) },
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
                Column(
                    modifier = Modifier.fillMaxSize().padding(20.dp),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = when {
                            !loaded -> "正在加载线路索引…"
                            lines.isEmpty() -> "线路索引为空，请检查安装包资源"
                            else -> "没有匹配的线路，换个关键字或公司试试"
                        },
                        color = TextSub,
                        fontSize = 14.sp
                    )
                }
            } else {
                LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(vertical = 4.dp)) {
                    itemsIndexed(shown, key = { _, line -> line.no }) { index, line ->
                        LineRow(line = line, onPick = { onPickLine(line) })
                        if (index != shown.lastIndex) {
                            Divider(color = GlassBorder.copy(alpha = 0.25f), modifier = Modifier.padding(horizontal = 12.dp))
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        // 翻页栏
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            OutlinedButton(onClick = { page = (current - 1).coerceAtLeast(0) }, enabled = current > 0) {
                Text("上一页")
            }
            Text(
                text = "第 ${current + 1} / $pageCount 页 · 共 ${filtered.size} 条",
                color = TextSub,
                fontSize = 13.sp
            )
            OutlinedButton(onClick = { page = (current + 1).coerceAtMost(pageCount - 1) }, enabled = current < pageCount - 1) {
                Text("下一页")
            }
        }
    }
}

/** 线路行：线路号 · 公司标签 / 线路名 / 起讫站与站点数 */
@Composable
private fun LineRow(line: Line, onPick: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onPick)
            .padding(horizontal = 14.dp, vertical = 10.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(line.no, fontWeight = FontWeight.Bold, color = AccentHi, fontSize = 16.sp, maxLines = 1)
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = line.name.ifEmpty { line.no },
                color = TextMain,
                fontSize = 13.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(line.companyLabel, color = Accent, fontSize = 12.sp, maxLines = 1)
        }
        val od = listOf(line.start, line.end).filter { it.isNotEmpty() }.joinToString(" → ")
        if (od.isNotEmpty()) {
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = od + if (line.stopCount > 0) " · ${line.stopCount} 站" else "",
                color = TextSub,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}