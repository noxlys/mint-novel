package com.pageturn.reader.designsystem.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.designsystem.Tokens

enum class BookCoverSize(val width: Dp, val height: Dp) {
    Sm(40.dp, 54.dp),
    Md(56.dp, 76.dp),
}

@Composable
fun BookCover(
    src: String?,
    title: String = "",
    size: BookCoverSize = BookCoverSize.Md,
    modifier: Modifier = Modifier,
) {
    val apiBase = LocalAppGraph.current.prefs.apiBase()
    val url = remember(src, apiBase) { if (src.isNullOrEmpty()) "" else AssetUrls.resolve(src, apiBase) }
    val shape = RoundedCornerShape(6.dp)
    if (url.isNotEmpty()) {
        AsyncImage(
            model = url,
            contentDescription = title,
            contentScale = ContentScale.Crop,
            modifier = modifier
                .size(size.width, size.height)
                .clip(shape)
                .background(Color(0xFFE8EAF0)),
        )
    } else {
        Box(
            modifier = modifier
                .size(size.width, size.height)
                .clip(shape)
                .background(Brush.linearGradient(listOf(Color(0xFF6B6FD3), Color(0xFF8B8FE8)))),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = title.take(2).ifEmpty { "书" },
                color = Color.White,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                maxLines = 1,
            )
        }
    }
}
