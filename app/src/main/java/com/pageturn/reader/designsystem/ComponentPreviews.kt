package com.pageturn.reader.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastBubble

@Preview(name = "NavBar", showBackground = true, widthDp = 375)
@Composable
private fun NavBarPreview() {
    ReaderTheme {
        DesignDensity {
            NavBar(title = "书籍详情", onBack = {})
        }
    }
}

@Preview(name = "Empty", showBackground = true, widthDp = 375, heightDp = 500)
@Composable
private fun EmptyPreview() {
    ReaderTheme {
        DesignDensity {
            Box(Modifier.fillMaxWidth().background(Tokens.BgSubtle)) {
                Empty(description = "暂无内容")
            }
        }
    }
}

@Preview(name = "ErrorView", showBackground = true, widthDp = 375, heightDp = 400)
@Composable
private fun ErrorViewPreview() {
    ReaderTheme {
        DesignDensity {
            Box(Modifier.fillMaxWidth().background(Tokens.BgSubtle)) {
                ErrorView(message = "加载失败", onRetry = {})
            }
        }
    }
}

@Preview(name = "Skeleton", showBackground = true, widthDp = 375, heightDp = 400)
@Composable
private fun SkeletonPreview() {
    ReaderTheme {
        DesignDensity {
            Box(Modifier.fillMaxWidth().background(Tokens.Bg).padding(16.dp)) {
                Skeleton(rows = 4)
            }
        }
    }
}

@Preview(name = "Toast", showBackground = true, widthDp = 375, heightDp = 120)
@Composable
private fun ToastPreview() {
    ReaderTheme {
        DesignDensity {
            Box(Modifier.fillMaxWidth().padding(16.dp)) {
                ToastBubble("已加入单词本")
            }
        }
    }
}
