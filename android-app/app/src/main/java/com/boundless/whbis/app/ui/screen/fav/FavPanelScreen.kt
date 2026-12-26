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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.boundless.whbis.app.data.Favorite
import com.boundless.whbis.app.di.AppPrefs
import com.boundless.whbis.app.ui.component.GlassCard
import com.boundless.whbis.app.ui.theme.BusArriving
import com.boundless.whbis.app.ui.theme.GlassBorder
import com.boundless.whbis.app.ui.theme.TextMain
import com.boundless.whbis.app.ui.theme.TextSub
import kotlinx.coroutines.launch
import org.koin.androidx.compose.get

/**
 * 收藏夹页面：读取 DataStore 里持久化的收藏线路（最多 10 条），点一条回到地图查看，右侧可删除。
 * 收藏入口在地图页线路面板的星标按钮上。
 */
@Composable
fun FavPanelScreen(onPick: (Favorite) -> Unit) {
    val prefs: AppPrefs = get()
    val favorites by prefs.favorites.collectAsStateWithLifecycle(initialValue = emptyList())
    val scope = rememberCoroutineScope()

    Column(modifier = Modifier.fillMaxSize().padding(10.dp)) {
        GlassCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text("线路收藏", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = TextMain)
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "常用线路 · ${favorites.size} / ${AppPrefs.FAV_MAX} 条 · 点一条直达地图",
                    fontSize = 12.sp,
                    color = TextSub
                )
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        GlassCard(modifier = Modifier.fillMaxWidth().weight(1f)) {
            if (favorites.isEmpty()) {
                Column(
                    modifier = Modifier.fillMaxSize().padding(20.dp),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Icon(Icons.Filled.Star, contentDescription = null, tint = BusArriving.copy(alpha = 0.6f))
                    Spacer(modifier = Modifier.height(6.dp))
                    Text("还没有收藏任何线路", color = TextMain.copy(alpha = 0.8f), fontSize = 14.sp)
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        "在地图页选中线路后，点线路名右侧的星标即可收藏",
                        color = TextSub,
                        fontSize = 12.sp
                    )
                }
            } else {
                LazyColumn(modifier = Modifier.fillMaxSize()) {
                    items(favorites, key = { it.no }) { fav ->
                        FavRow(
                            fav = fav,
                            onPick = { onPick(fav) },
                            onRemove = { scope.launch { prefs.removeFavorite(fav.no) } }
                        )
                        Divider(color = GlassBorder.copy(alpha = 0.25f), modifier = Modifier.padding(horizontal = 12.dp))
                    }
                }
            }
        }
    }
}

/** 收藏行：线路号 + 方向标签 / 线路名 + 删除按钮 */
@Composable
private fun FavRow(fav: Favorite, onPick: () -> Unit, onRemove: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onPick)
            .padding(start = 14.dp, top = 8.dp, bottom = 8.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(fav.no, fontWeight = FontWeight.Bold, color = TextMain, fontSize = 16.sp, maxLines = 1)
            Text(
                text = fav.name.ifEmpty { fav.no } + " · " + if (fav.direction == 0) "上行" else "下行",
                color = TextSub,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Spacer(modifier = Modifier.width(6.dp))
        IconButton(onClick = onRemove) {
            Icon(Icons.Filled.Delete, contentDescription = "删除收藏 ${fav.no}", tint = TextSub)
        }
    }
}