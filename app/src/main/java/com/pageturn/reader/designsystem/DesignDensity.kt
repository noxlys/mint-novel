package com.pageturn.reader.designsystem

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** DesignDensity 缩放系数：375 个设计单位 = min(屏宽, 450)。 */
val LocalDesignScale = compositionLocalOf { 1f }

/** 把 v2 CSS 里的原始 px（未被 postcss-pxtorem 转换的值，例如内联样式、:root 变量）换算成当前密度下的 dp。 */
@Composable
fun rawCssPx(value: Float): Dp = (value / LocalDesignScale.current).dp

/** 与 H5 的 1rem = min(屏宽, 450) / 10 对齐：375 个设计单位 = 屏宽。 */
@Composable
fun DesignDensity(content: @Composable () -> Unit) {
    val conf = LocalConfiguration.current
    val base = LocalDensity.current
    val scale = minOf(conf.screenWidthDp, 450) / 375f
    CompositionLocalProvider(
        // 外壳设置了 setTextZoom(100)，原生版同样不跟随系统字号
        LocalDensity provides Density(base.density * scale, fontScale = 1f),
        LocalDesignScale provides scale,
        content = content,
    )
}
