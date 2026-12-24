package com.pageturn.reader.designsystem

import android.graphics.BlurMaskFilter
import android.graphics.Paint
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Dp

/**
 * CSS `box-shadow` 语义：blur radius 的标准差为 blur/2，可选 x/y 偏移。
 * RenderNode 的 elevation 阴影无法做到「零偏移的暖色光晕」或精确的向下偏移，
 * 因此用 BlurMaskFilter 自绘阴影（Skia 的 BlurMaskFilter radius 约等于 sigma / 0.57735）。
 */
private fun cssBlurFilter(blurRadius: Dp, density: Float): BlurMaskFilter? {
    val blurPx = blurRadius.value * density
    if (blurPx <= 0f) return null
    return BlurMaskFilter(blurPx * 0.866f, BlurMaskFilter.Blur.NORMAL)
}

private fun shadowPaint(color: Color, filter: BlurMaskFilter): Paint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color = color.toArgb()
        maskFilter = filter
    }

/** 圆角矩形 CSS box-shadow（单层）。 */
fun Modifier.cssShadow(
    color: Color,
    blurRadius: Dp,
    cornerRadius: Dp,
    offsetX: Dp = Dp(0f),
    offsetY: Dp = Dp(0f),
): Modifier = drawBehind {
    val filter = cssBlurFilter(blurRadius, density) ?: return@drawBehind
    val paint = shadowPaint(color, filter)
    val r = (cornerRadius.value * density).coerceAtMost(size.minDimension / 2f)
    val dx = offsetX.value * density
    val dy = offsetY.value * density
    drawIntoCanvas { canvas ->
        val nc = canvas.nativeCanvas
        val save = nc.save()
        // CSS 外阴影只在 border box 之外可见（不会透过半透明背景显示出来）
        val clip = android.graphics.Path().apply {
            addRoundRect(0f, 0f, size.width, size.height, r, r, android.graphics.Path.Direction.CW)
        }
        nc.clipOutPath(clip)
        nc.drawRoundRect(
            dx,
            dy,
            size.width + dx,
            size.height + dy,
            r,
            r,
            paint,
        )
        nc.restoreToCount(save)
    }
}

/** 圆形 CSS box-shadow（零偏移光晕）。 */
fun Modifier.cssCircleShadow(
    color: Color,
    blurRadius: Dp,
): Modifier = drawBehind {
    val filter = cssBlurFilter(blurRadius, density) ?: return@drawBehind
    val paint = shadowPaint(color, filter)
    val radius = size.minDimension / 2f
    drawIntoCanvas { canvas ->
        val nc = canvas.nativeCanvas
        val save = nc.save()
        val clip = android.graphics.Path().apply {
            addCircle(size.width / 2f, size.height / 2f, radius, android.graphics.Path.Direction.CW)
        }
        nc.clipOutPath(clip)
        nc.drawCircle(size.width / 2f, size.height / 2f, radius, paint)
        nc.restoreToCount(save)
    }
}
