package com.boundless.whbis.app.ui.theme

import androidx.compose.ui.graphics.Color

/**
 * 全站配色常量，与 src/App.vue 的 CSS 变量族一一对应。
 * 仅保留深色皮肤（黑色），与 H5 端口径一致。
 */

/** 主题强调色族 */
val Accent = Color(0xFF6366F1)
val AccentHi = Color(0xFF818CF8)
val AccentDeep = Color(0xFF4F46E5)
val AccentText = Color(0xFFC7D2FE)
val Accent2 = Color(0xFF06B6D4)

/** 背景与玻璃表面 */
val Background = Color(0xFF070B18)
val Surface = Color(0xFF131A2F)
val SurfaceVariant = Color(0xFF1E2742)
val GlassBorder = Color(0x40FFFFFF)
val GlassFill = Color(0x20FFFFFF)

/** 文字 */
val TextMain = Color(0xFFEEF1FF)
val TextSub = Color(0xFFA0A4B3)

/** 方向配色唯一真源（对齐 LineMap.vue 的 DIR_STYLE） */
val RouteUp = Color(0xFF22D3EE)
val RouteUpDeep = Color(0xFF06B6D4)
val RouteDown = Color(0xFFFB7185)
val RouteDownDeep = Color(0xFFF43F5E)
val LoopRoute = Color(0xFFA78BFA)

/** 车辆状态 */
val BusLive = Color(0xFF10B981)
val BusArriving = Color(0xFFFFD700)
val BusOffline = Color(0xFF9CA3AF)

/** 错误 */
val Danger = Color(0xFFEF4444)
