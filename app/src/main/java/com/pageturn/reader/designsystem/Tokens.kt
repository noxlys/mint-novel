package com.pageturn.reader.designsystem

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** 与 ui/src/styles/tokens.css 一一对应。设计稿以 375 宽为基准。 */
object Tokens {
    val Primary = Color(0xFF00B4AA)
    val PrimarySoft = Color(0xFFE5F7F6)
    val PrimaryTint = Color(0xFFD6F3F1)

    val Text = Color(0xFF282828)
    val TextSecondary = Color(0xFF808080)
    val TextMuted = Color(0xFFB0B0B0)
    val TextInverse = Color(0xFFFFFFFF)

    val Bg = Color(0xFFFFFFFF)
    val BgSubtle = Color(0xFFF7F8FA)
    val BgMint = Color(0xFFEAFAF9)
    val Border = Color(0xFFEEEEEE)
    val BorderStrong = Color(0xFFE0E0E0)

    val Danger = Color(0xFFE5534B)
    val Warning = Color(0xFFF5A623)
    val Success = Color(0xFF00B4AA)

    val FontXs = 11.sp
    val FontSm = 12.sp
    val FontMd = 14.sp
    val FontLg = 16.sp
    val FontXl = 20.sp
    val Font2Xl = 24.sp

    // tokens.css 的 :root 被 postcss-pxtorem 排除，这些值在 v2 中是原始 CSS px（不随设计单位放大）。
    val RadiusSm: androidx.compose.ui.unit.Dp @Composable get() = rawCssPx(4f)
    val RadiusMd: androidx.compose.ui.unit.Dp @Composable get() = rawCssPx(8f)
    val RadiusLg: androidx.compose.ui.unit.Dp @Composable get() = rawCssPx(12f)
    val RadiusXl: androidx.compose.ui.unit.Dp @Composable get() = rawCssPx(16f)

    val Space1 = 4.dp
    val Space2 = 8.dp
    val Space3 = 12.dp
    val Space4 = 16.dp
    val Space5 = 20.dp
    val Space6 = 24.dp
    val Space8 = 32.dp

    val TabBarHeight: androidx.compose.ui.unit.Dp @Composable get() = rawCssPx(52f)
}
