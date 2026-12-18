package com.pageturn.reader.designsystem.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.pageturn.reader.R
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun NavBar(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    right: (@Composable () -> Unit)? = null,
) {
    Column(modifier = modifier.fillMaxWidth().background(Tokens.Bg).statusBarsPadding()) {
        // CSS .bar 是 border-box：height:44px 含底部 1px 边框，所以内容行高为 43dp
        Row(
            modifier = Modifier.fillMaxWidth().height(43.dp).padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier.size(36.dp).noRippleClickable(onClick = onBack),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    painter = painterResource(R.drawable.ic_back),
                    contentDescription = "返回",
                    tint = Tokens.Text,
                    modifier = Modifier.size(20.dp),
                )
            }
            Text(
                text = title,
                color = Tokens.Text,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                modifier = Modifier.weight(1f),
            )
            Box(
                modifier = Modifier.widthIn(min = 36.dp).padding(end = 8.dp),
                contentAlignment = Alignment.CenterEnd,
            ) {
                right?.invoke()
            }
        }
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))
    }
}
