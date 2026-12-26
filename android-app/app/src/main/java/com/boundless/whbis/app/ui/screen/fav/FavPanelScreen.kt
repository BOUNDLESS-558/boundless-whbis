package com.boundless.whbis.app.ui.screen.fav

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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.boundless.whbis.app.ui.component.GlassCard
import com.boundless.whbis.app.ui.theme.Accent
import com.boundless.whbis.app.ui.theme.TextMain

/** 收藏条目（最多 10 条，与 favorites.ts 的 FAV_MAX 一致） */
data class Favorite(val code: String, val no: String, val name: String, val direction: Int = 0)

/**
 * 收藏夹页面：常用线路列表，点一条直达地图。
 * 阶段 4 接入 DataStore 持久化，阶段 2 先固定列表结构与空态。
 */
@Composable
fun FavPanelScreen(onPickLine: (String, String, Int) -> Unit) {
    val favorites = remember { mutableStateListOf<Favorite>() }

    Column(modifier = Modifier.fillMaxSize().padding(10.dp)) {
        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text("线路收藏", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = TextMain)
                Spacer(modifier = Modifier.height(4.dp))
                Text("常用线路 · 最多 10 条 · 点一条直达", fontSize = 12.sp, color = TextMain.copy(alpha = 0.65f))
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        GlassCard(modifier = Modifier.fillMaxWidth().weight(1f)) {
            if (favorites.isEmpty()) {
                Column(
                    modifier = Modifier.fillMaxSize().padding(16.dp),
                    verticalArrangement = Arrangement.Center
                ) {
                    Text("还没有收藏任何线路", color = TextMain.copy(alpha = 0.6f), fontSize = 14.sp)
                    Text("在地图或线路库里点星即可加入", color = TextMain.copy(alpha = 0.45f), fontSize = 12.sp)
                }
            } else {
                LazyColumn(modifier = Modifier.fillMaxSize()) {
                    items(favorites) { fav ->
                        FavRow(
                            fav = fav,
                            onPick = { onPickLine(fav.code, fav.no, fav.direction) }
                        )
                    }
                }
            }
        }
    }
}

/** 收藏行 */
@Composable
private fun FavRow(fav: Favorite, onPick: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onPick)
            .padding(horizontal = 14.dp, vertical = 10.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(fav.no, fontWeight = FontWeight.Bold, color = TextMain, fontSize = 16.sp)
            Text("→", color = Accent, fontSize = 14.sp)
        }
        Text(fav.name, color = TextMain.copy(alpha = 0.65f), fontSize = 12.sp)
    }
}
