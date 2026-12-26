package com.boundless.whbis.app.state

import com.boundless.whbis.app.data.Line
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** 当前选中的线路 + 方向（线路库 / 收藏 / 地图三处共用同一份选择） */
data class SelectedLine(val line: Line, val direction: Int = 0)

/**
 * 选线状态单例（Koin single）：线路库、收藏夹点选后写入，地图页订阅后加载走向与实时车辆。
 * 这就是「点线路库里的 703 直接跳到地图并显示 703」的那条数据链路。
 */
class SelectionStore {
    private val _selected = MutableStateFlow<SelectedLine?>(null)
    val selected: StateFlow<SelectedLine?> = _selected

    fun select(line: Line, direction: Int = 0) {
        val dir = if (direction in line.dirs) direction else (line.dirs.firstOrNull() ?: 0)
        _selected.value = SelectedLine(line, dir)
    }

    fun setDirection(direction: Int) {
        val cur = _selected.value ?: return
        if (cur.line.dirs.contains(direction)) _selected.value = cur.copy(direction = direction)
    }
}