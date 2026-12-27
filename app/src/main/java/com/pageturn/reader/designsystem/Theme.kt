package com.pageturn.reader.designsystem

import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import android.content.Context
import android.graphics.Typeface
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.ui.text.font.AndroidFont
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontLoadingStrategy
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp

/**
 * 与 CSS 的 line-height: normal / 显式 line-height 对齐的基础样式：
 * - includeFontPadding = false + Trim.Both + Mode.Tight：让单行/多行 Text 的高度严格等于 lineHeight
 *   （CSS 的 line box 同样按 line-height 收放，不受 CJK fallback 字体大行高影响）；
 * - 未指定 lineHeight 时使用字体自身行高（normal），避免 Material3 默认 24sp 被继承。
 */
/** 加载系统 NotoSansCJK-Regular.ttc 中指定 TTC 面（2 = SC）和字重，模拟 WebView 的 Noto Sans CJK SC 字体。 */
private class SystemTtcFont(
    private val filePath: String,
    private val ttcIndex: Int,
    override val weight: FontWeight,
    override val style: FontStyle = FontStyle.Normal,
) : AndroidFont(
    loadingStrategy = FontLoadingStrategy.Blocking,
    typefaceLoader = Loader,
    variationSettings = FontVariation.Settings(),
) {
    object Loader : AndroidFont.TypefaceLoader {
        override fun loadBlocking(context: Context, font: AndroidFont): Typeface? {
            val ttc = font as? SystemTtcFont ?: return null
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                return Typeface.create(
                    "sans-serif",
                    if (ttc.weight.weight >= FontWeight.SemiBold.weight) Typeface.BOLD else Typeface.NORMAL,
                )
            }
            return runCatching { loadTtc(ttc) }.getOrNull()
        }

        override suspend fun awaitLoad(context: Context, font: AndroidFont): Typeface? =
            loadBlocking(context, font)

        @RequiresApi(Build.VERSION_CODES.Q)
        private fun loadTtc(ttc: SystemTtcFont): Typeface? {
            val file = java.io.File(ttc.filePath)
            if (!file.exists()) return null
            val builder = android.graphics.fonts.Font.Builder(file)
                .setTtcIndex(ttc.ttcIndex)
                .setWeight(ttc.weight.weight)
                .setFontVariationSettings("'wght' ${ttc.weight.weight}")
            if (ttc.style == FontStyle.Italic) builder.setSlant(android.graphics.fonts.FontStyle.FONT_SLANT_ITALIC)
            val af = builder.build()
            val family = android.graphics.fonts.FontFamily.Builder(af).build()
            return Typeface.CustomFallbackBuilder(family).build()
        }
    }
}

private fun buildSystemFontFamily(filePath: String, ttcIndex: Int): FontFamily {
    return FontFamily(
        SystemTtcFont(filePath, ttcIndex, FontWeight.Normal),
        SystemTtcFont(filePath, ttcIndex, FontWeight.Medium),
        SystemTtcFont(filePath, ttcIndex, FontWeight.SemiBold),
        SystemTtcFont(filePath, ttcIndex, FontWeight.Bold),
    )
}

val AppFontFamily: FontFamily = buildSystemFontFamily("/system/fonts/NotoSansCJK-Regular.ttc", 2)

val AppTextStyle: TextStyle = TextStyle.Default.copy(
    fontFamily = AppFontFamily,
    fontWeight = FontWeight.Normal,
    fontSize = 16.sp,
    platformStyle = PlatformTextStyle(includeFontPadding = false),
    lineHeightStyle = LineHeightStyle(
        alignment = LineHeightStyle.Alignment.Center,
        trim = LineHeightStyle.Trim.None,
        mode = LineHeightStyle.Mode.Tight,
    ),
)

/**
 * v2 是 CSS：没有显式 line-height 的文本按字体自然行高（normal）排版。
 * Material3 的默认 bodyLarge 带有 lineHeight = 24sp、letterSpacing = 0.5sp，
 * 会让所有未写 lineHeight 的 Text 继承 24sp 行盒（小字被撑高、大号 serif 被压矮），
 * 所以这里把默认排版重置为未指定的 TextStyle.Default。
 */
private val AppTypography: Typography = Typography().let { base ->
    fun TextStyle.cssNormal() = copy(
        lineHeight = TextUnit.Unspecified,
        letterSpacing = TextUnit.Unspecified,
    )
    Typography(
        displayLarge = base.displayLarge.cssNormal(),
        displayMedium = base.displayMedium.cssNormal(),
        displaySmall = base.displaySmall.cssNormal(),
        headlineLarge = base.headlineLarge.cssNormal(),
        headlineMedium = base.headlineMedium.cssNormal(),
        headlineSmall = base.headlineSmall.cssNormal(),
        titleLarge = base.titleLarge.cssNormal(),
        titleMedium = base.titleMedium.cssNormal(),
        titleSmall = base.titleSmall.cssNormal(),
        bodyLarge = base.bodyLarge.cssNormal(),
        bodyMedium = base.bodyMedium.cssNormal(),
        bodySmall = base.bodySmall.cssNormal(),
        labelLarge = base.labelLarge.cssNormal(),
        labelMedium = base.labelMedium.cssNormal(),
        labelSmall = base.labelSmall.cssNormal(),
    )
}

/** 用于显式 line-height 小于字体自然行高的单行标题（CSS line-height 会压缩行盒）。 */
val AppTightTextStyle: TextStyle = AppTextStyle.copy(
    lineHeightStyle = LineHeightStyle(
        alignment = LineHeightStyle.Alignment.Center,
        trim = LineHeightStyle.Trim.Both,
        mode = LineHeightStyle.Mode.Tight,
    ),
)

@Composable
fun ReaderTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Tokens.Primary,
            onPrimary = Color.White,
            primaryContainer = Tokens.PrimarySoft,
            onPrimaryContainer = Tokens.Primary,
            secondary = Tokens.Primary,
            onSecondary = Color.White,
            background = Tokens.Bg,
            onBackground = Tokens.Text,
            surface = Tokens.Bg,
            onSurface = Tokens.Text,
            surfaceVariant = Tokens.BgSubtle,
            onSurfaceVariant = Tokens.TextSecondary,
            outline = Tokens.Border,
            outlineVariant = Tokens.Border,
            error = Tokens.Danger,
        ),
        typography = AppTypography,
    ) {
        CompositionLocalProvider(
            LocalTextStyle provides AppTextStyle,
            content = content,
        )
    }
}
