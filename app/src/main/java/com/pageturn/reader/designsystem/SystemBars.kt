package com.pageturn.reader.designsystem

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

/**
 * 与 v2 外壳一致：状态栏 / 导航栏始终白底、深色图标（ReaderActivity 设置了
 * statusBarColor/navigationBarColor 白色 + light flags）。原生页面使用 edge-to-edge，
 * 这里在系统栏区域叠加白色背景并固定深色图标。
 */
@Composable
fun SystemBarAppearance() {
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = view.context.findActivity()?.window ?: return@SideEffect
            val controller = WindowCompat.getInsetsController(window, view)
            controller.isAppearanceLightStatusBars = true
            controller.isAppearanceLightNavigationBars = true
        }
    }
}

@Composable
fun SystemBarBackdrop() {
    val density = LocalDensity.current
    val statusHeight = with(density) { WindowInsets.statusBars.getTop(this).toDp() }
    val navHeight = with(density) { WindowInsets.navigationBars.getBottom(this).toDp() }
    Box(modifier = Modifier.fillMaxSize()) {
        Box(
            modifier = Modifier
                .align(Alignment.TopStart)
                .fillMaxWidth()
                .height(statusHeight)
                .background(Color.White),
        )
        Box(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .height(navHeight)
                .background(Color.White),
        )
    }
}
