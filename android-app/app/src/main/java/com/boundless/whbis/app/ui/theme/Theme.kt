package com.boundless.whbis.app.ui.theme

import android.app.Activity
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

/** 深色配色方案：把常量表映射到 Material3 的语义槽位。 */
private val BoundlessColorScheme = darkColorScheme(
    primary = Accent,
    onPrimary = TextMain,
    primaryContainer = AccentDeep,
    onPrimaryContainer = TextMain,
    secondary = Accent2,
    onSecondary = TextMain,
    tertiary = LoopRoute,
    background = Background,
    onBackground = TextMain,
    surface = Surface,
    onSurface = TextMain,
    surfaceVariant = SurfaceVariant,
    onSurfaceVariant = TextSub,
    error = Danger
)

/** 沿用系统字形，仅由主题统一控制颜色（字体切换留到阶段 4 设置页） */
private val BoundlessTypography = Typography()

/**
 * 应用主题：固定深色玻璃拟态，不跟随系统。
 * 状态栏/导航栏同底色，避免与半透明卡片叠加出现色块。
 */
@Composable
fun BoundlessTheme(content: @Composable () -> Unit) {
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            window.statusBarColor = Background.toArgb()
            window.navigationBarColor = Background.toArgb()
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = false
                isAppearanceLightNavigationBars = false
            }
        }
    }
    MaterialTheme(
        colorScheme = BoundlessColorScheme,
        typography = BoundlessTypography,
        content = content
    )
}
