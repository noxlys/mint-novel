package com.pageturn.reader.designsystem

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density

/** 与 H5 的 1rem = min(屏宽, 450) / 10 对齐：375 个设计单位 = 屏宽。 */
@Composable
fun DesignDensity(content: @Composable () -> Unit) {
    val conf = LocalConfiguration.current
    val base = LocalDensity.current
    val scale = minOf(conf.screenWidthDp, 450) / 375f
    CompositionLocalProvider(
        // 外壳设置了 setTextZoom(100)，原生版同样不跟随系统字号
        LocalDensity provides Density(base.density * scale, fontScale = 1f),
        content = content,
    )
}
