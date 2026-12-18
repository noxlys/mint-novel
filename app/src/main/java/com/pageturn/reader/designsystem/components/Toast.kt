package com.pageturn.reader.designsystem.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun ToastBubble(message: String, modifier: Modifier = Modifier) {
    if (message.isEmpty()) return
    Box(
        modifier = modifier
            .navigationBarsPadding()
            .padding(bottom = 84.dp, start = 24.dp, end = 24.dp)
            .widthIn(max = 300.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(Color(0xDC1E2024))
            .padding(horizontal = 16.dp, vertical = 8.dp),
    ) {
        Text(
            text = message,
            color = Color.White,
            fontSize = 13.sp,
            lineHeight = 18.2.sp,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
fun ToastOverlay(message: String, modifier: Modifier = Modifier) {
    if (message.isEmpty()) return
    Box(modifier = modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
        ToastBubble(message)
    }
}
