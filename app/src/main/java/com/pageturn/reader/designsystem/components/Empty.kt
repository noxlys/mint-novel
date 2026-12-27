package com.pageturn.reader.designsystem.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.pageturn.reader.R
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.rawCssPx

@Composable
fun Empty(
    description: String = "暂无内容",
    modifier: Modifier = Modifier,
    action: (@Composable () -> Unit)? = null,
) {
    Column(
        modifier = modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // v2 的 icon 是 64×64 CSS px 的 inline SVG，行盒里还带 baseline 下方约 12.2px 的空白；
        // .action 里的 inline-flex 按钮同样受根元素 41.1px 的 strut 影响，按钮上方多出约 18.4px。
        Image(
            painter = painterResource(R.drawable.ic_empty),
            contentDescription = null,
            modifier = Modifier.size(rawCssPx(64f)),
        )
        Spacer(modifier = Modifier.height(rawCssPx(12.2f)))
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = description,
            color = Tokens.TextSecondary,
            fontSize = Tokens.FontMd,
            lineHeight = 22.sp,
            textAlign = TextAlign.Center,
        )
        if (action != null) {
            Spacer(modifier = Modifier.height(rawCssPx(40.3f)))
            action()
        }
    }
}
