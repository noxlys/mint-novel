package com.pageturn.reader.designsystem

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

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
        content = content,
    )
}
