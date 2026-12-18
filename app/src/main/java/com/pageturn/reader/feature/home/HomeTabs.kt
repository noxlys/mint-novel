package com.pageturn.reader.feature.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.noRippleClickable

enum class HomeTab(val label: String) {
    Recommend("推荐"),
    InteractiveFiction("互动小说"),
}

@Composable
fun HomeTabs(active: HomeTab, onSelect: (HomeTab) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(52.dp)
            .background(Tokens.Bg)
            .padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        HomeTab.entries.forEach { tab ->
            val selected = tab == active
            // 对应 CSS：.tab { position: relative } + .tabActive::after { position:absolute; bottom:-10px }
            // 指示条绝对定位、不占流，所以文字保持在 52px 高的 tabs 里垂直居中。
            Box(
                modifier = Modifier
                    .noRippleClickable { onSelect(tab) }
                    .drawBehind {
                        if (selected) {
                            val w = 18.dp.toPx()
                            val h = 8.dp.toPx()
                            val left = (size.width - w) / 2f
                            // ::after bottom:-10px, height 8px → 相对文字盒子底部向下偏移 2px
                            val top = size.height + 2.dp.toPx()
                            drawOval(
                                color = Tokens.PrimaryTint,
                                topLeft = Offset(left, top),
                                size = Size(w, h),
                            )
                        }
                    },
            ) {
                Text(
                    text = tab.label,
                    color = if (selected) Tokens.Text else Tokens.TextSecondary,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = 20.sp,
                )
            }
        }
    }
}
