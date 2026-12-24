package com.pageturn.reader.feature.bookshelf

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.BookDetail
import com.pageturn.reader.app.BookMall
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.BookCover
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable

private val SHELF_TABS = listOf(
    "books" to "书籍",
    "story" to "互动小说",
    "articles" to "文章",
    "import" to "我的导入",
)

@Composable
fun BookshelfScreen(
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: BookshelfViewModel = viewModel { BookshelfViewModel(graph) }
    val shelfState by vm.shelfState.collectAsStateWithLifecycle()
    val removePending by vm.removePending.collectAsStateWithLifecycle()
    var activeTab by rememberSaveable { mutableStateOf("books") }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(Tokens.Bg)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
    ) {
        Text(
            text = "书架",
            color = Tokens.Text,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.height(12.dp))
        Row(
            modifier = Modifier.fillMaxWidth().height(40.dp).horizontalScroll(rememberScrollState()),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            SHELF_TABS.forEach { (key, label) ->
                val selected = activeTab == key
                // CSS：.tab 为相对定位文字盒子；::after 绝对定位 bottom:-8px（指示条 3px 高，与文字底相距 5px）
                Box(
                    modifier = Modifier
                        .noRippleClickable { activeTab = key }
                        .drawBehind {
                            if (selected) {
                                val w = 16.dp.toPx()
                                val h = 3.dp.toPx()
                                val r = 2.dp.toPx()
                                val left = (size.width - w) / 2f
                                val top = size.height + 5.dp.toPx()
                                drawRoundRect(
                                    color = Tokens.Primary,
                                    topLeft = Offset(left, top),
                                    size = Size(w, h),
                                    cornerRadius = CornerRadius(r, r),
                                )
                            }
                        },
                ) {
                    Text(
                        text = label,
                        color = if (selected) Tokens.Text else Tokens.TextSecondary,
                        fontSize = 15.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
            }
        }
        Spacer(modifier = Modifier.height(8.dp))

        when (activeTab) {
            "books" -> when (val state = shelfState) {
                QueryState.Loading -> Skeleton(rows = 3)
                is QueryState.Error -> ErrorView(onRetry = vm::retry)
                is QueryState.Success -> {
                    val items = state.data.pageItems
                    if (items.isEmpty()) {
                        Empty(
                            description = "喜欢的书籍、收藏的文章都会放在书架这里哦，查阅更方便",
                            action = {
                                Box(
                                    modifier = Modifier
                                        .height(40.dp)
                                        .clip(CircleShape)
                                        .background(Tokens.Primary)
                                        .noRippleClickable { onNavigate(BookMall()) }
                                        .padding(horizontal = 28.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = "去找书",
                                        color = Color.White,
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            },
                        )
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            items.forEach { book ->
                                ShelfBookRow(
                                    book = book,
                                    removePending = removePending,
                                    onBookClick = { onNavigate(BookDetail(book.bookId)) },
                                    onRemove = { vm.removeBook(book.bookId) },
                                )
                            }
                        }
                    }
                }
            }
            "story" -> Empty(description = "还没有收藏的互动小说")
            "articles" -> Empty(description = "还没有收藏的文章")
            "import" -> Empty(description = "暂无导入内容")
        }
    }
}

@Composable
private fun ShelfBookRow(
    book: BookBrief,
    removePending: Boolean,
    onBookClick: () -> Unit,
    onRemove: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 4.dp,
                shape = RoundedCornerShape(Tokens.RadiusLg),
                ambientColor = Color.Black.copy(alpha = 0.05f),
                spotColor = Color.Black.copy(alpha = 0.05f),
            )
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(Tokens.Bg)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier
                .weight(1f)
                .noRippleClickable(onClick = onBookClick),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BookCover(src = book.coverImg, title = book.titleCn)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = book.titleCn.ifEmpty { book.title },
                    color = Tokens.Text,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(text = book.title, color = Tokens.TextSecondary, fontSize = 12.sp)
                Spacer(modifier = Modifier.height(6.dp))
                Text(text = book.author, color = Tokens.TextMuted, fontSize = 12.sp)
            }
        }
        Box(
            modifier = Modifier
                .height(28.dp)
                .border(1.dp, Tokens.BorderStrong, CircleShape)
                .noRippleClickable(enabled = !removePending, onClick = onRemove)
                .padding(horizontal = 12.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(text = "移出", color = Tokens.TextSecondary, fontSize = 12.sp)
        }
    }
}
