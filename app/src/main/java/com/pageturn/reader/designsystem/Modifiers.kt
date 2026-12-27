package com.pageturn.reader.designsystem

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import android.graphics.Color as AndroidColor

@Composable
fun Modifier.noRippleClickable(enabled: Boolean = true, onClick: () -> Unit): Modifier {
    val interactionSource = remember { MutableInteractionSource() }
    return this.clickable(
        interactionSource = interactionSource,
        indication = null,
        enabled = enabled,
        onClick = onClick,
    )
}

fun parseHexColor(value: String, fallback: Color): Color {
    if (value.isBlank()) return fallback
    return runCatching { Color(AndroidColor.parseColor(value)) }.getOrDefault(fallback)
}

@Suppress("unused")
fun Color.toArgbCompat(): Int = toArgb()
