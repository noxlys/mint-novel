package com.pageturn.reader.designsystem.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.pageturn.reader.designsystem.DesignDensity
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.noRippleClickable

/** 对应 React 的 BottomSheet：顶部圆角 18、拖拽条、标题 + 关闭、内容可滚动、返回键先关闭弹层。 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReaderBottomSheet(
    open: Boolean,
    title: String,
    onClose: () -> Unit,
    toastMessage: String = "",
    containerColor: Color = Tokens.Bg,
    titleColor: Color = Tokens.Text,
    secondaryColor: Color = Tokens.TextSecondary,
    handleColor: Color = Tokens.BorderStrong,
    content: @Composable ColumnScope.() -> Unit,
) {
    if (!open) return
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = sheetState,
        containerColor = containerColor,
        shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
        scrimColor = Color.Black.copy(alpha = 0.42f),
        dragHandle = {
            // ModalBottomSheet 会新建窗口（不继承外层 DesignDensity），弹层内容需再包一层
            DesignDensity {
                Box(
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .size(36.dp, 4.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(handleColor),
                    )
                }
            }
        },
    ) {
        DesignDensity {
            val density = LocalDensity.current
            val containerHeightPx = LocalWindowInfo.current.containerSize.height
            val insets = WindowInsets.systemBars
            val usablePx = (containerHeightPx - insets.getTop(density) - insets.getBottom(density)).coerceAtLeast(0)
            // 对应 CSS .sheet { max-height: 78vh }（vh 不含系统栏）
            val maxHeight = (usablePx / density.density * 0.78f).dp
            Box(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = maxHeight)
                .padding(bottom = 20.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = title,
                    color = titleColor,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                Box(
                    modifier = Modifier.size(30.dp).noRippleClickable(onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(text = "×", color = secondaryColor, fontSize = 24.sp, lineHeight = 24.sp)
                }
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 16.dp, end = 16.dp, top = 8.dp),
                content = content,
            )
        }
        if (toastMessage.isNotEmpty()) {
            Box(modifier = Modifier.matchParentSize(), contentAlignment = Alignment.BottomCenter) {
                ToastBubble(toastMessage)
            }
        }
        }
        }
    }
}
