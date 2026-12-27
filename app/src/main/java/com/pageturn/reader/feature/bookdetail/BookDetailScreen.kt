package com.pageturn.reader.feature.bookdetail

import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.BookMall
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.Reader
import com.pageturn.reader.app.StoryCatalogue
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookComment
import com.pageturn.reader.data.model.BookDetail
import com.pageturn.reader.designsystem.AppTightTextStyle
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.noRippleClickable

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BookDetailScreen(
    bookId: Long,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: BookDetailViewModel = viewModel(key = "book-detail-$bookId") { BookDetailViewModel(graph, bookId) }
    val bookState by vm.bookState.collectAsStateWithLifecycle()
    val commentsState by vm.commentsState.collectAsStateWithLifecycle()
    val shelfPending by vm.shelfPending.collectAsStateWithLifecycle()
    val confirmedShelf by vm.confirmedShelf.collectAsStateWithLifecycle()
    val toast by vm.toast.collectAsStateWithLifecycle()
    val apiBase = graph.prefs.apiBase()
    SystemBarAppearance()

    // 刷新失败但带旧数据时，章节与阅读入口同样要保留（对应 React Query 保留 data）
    val book = (bookState as? QueryState.Success)?.data ?: (bookState as? QueryState.Error)?.data
    val chapters = remember(book) { book?.chapters?.filter { it.isOnline } ?: emptyList() }
    val isInteractive = book?.readingMode == 1L

    fun openChapter(chapterId: Long) {
        if (isInteractive) onNavigate(StoryCatalogue(bookId)) else onNavigate(Reader(chapterId, bookId))
    }

    Box(modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)) {
        Column(modifier = Modifier.fillMaxSize()) {
            NavBar(title = "书籍详情", onBack = onBack)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(bottom = 32.dp),
            ) {
                when (val state = bookState) {
                    QueryState.Loading -> Skeleton(rows = 4)
                    is QueryState.Error -> {
                        ErrorView(onRetry = vm::retryBook)
                        val data = state.data
                        if (data != null) {
                            BookDetailBody(
                                book = data,
                                chapters = chapters,
                                isInteractive = isInteractive,
                                commentsState = commentsState,
                                shelfPending = shelfPending,
                                isInBookshelf = confirmedShelf ?: data.isInBookshelf,
                                apiBase = apiBase,
                                onOpenChapter = ::openChapter,
                                onAddShelf = vm::addShelf,
                                onRemoveShelf = vm::removeShelf,
                                onRetryComments = vm::retryComments,
                            )
                        }
                    }
                    is QueryState.Success -> {
                        val data = state.data
                        if (data == null) {
                            Empty(
                                description = "书籍不存在或已下架",
                                action = {
                                    PillButton("去书城看看") { onNavigate(BookMall()) }
                                },
                            )
                        } else {
                            BookDetailBody(
                                book = data,
                                chapters = chapters,
                                isInteractive = isInteractive,
                                commentsState = commentsState,
                                shelfPending = shelfPending,
                                isInBookshelf = confirmedShelf ?: data.isInBookshelf,
                                apiBase = apiBase,
                                onOpenChapter = ::openChapter,
                                onAddShelf = vm::addShelf,
                                onRemoveShelf = vm::removeShelf,
                                onRetryComments = vm::retryComments,
                            )
                        }
                    }
                }
            }
        }
        ToastOverlay(message = toast)
    }
}

@Composable
private fun PillButton(text: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .height(42.dp)
            .clip(RoundedCornerShape(21.dp))
            .background(Tokens.Primary)
            .noRippleClickable(onClick = onClick)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = text, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BookDetailBody(
    book: BookDetail,
    chapters: List<com.pageturn.reader.data.model.BookChapter>,
    isInteractive: Boolean,
    commentsState: QueryState<List<BookComment>>,
    shelfPending: Boolean,
    isInBookshelf: Boolean,
    apiBase: String,
    onOpenChapter: (Long) -> Unit,
    onAddShelf: () -> Unit,
    onRemoveShelf: () -> Unit,
    onRetryComments: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().background(Tokens.Bg).padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            val coverUrl = remember(book.coverImg, apiBase) {
                if (book.coverImg.isEmpty()) "" else AssetUrls.resolve(book.coverImg, apiBase)
            }
            if (coverUrl.isNotEmpty()) {
                AsyncImage(
                    model = coverUrl,
                    contentDescription = book.titleCn,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(96.dp, 132.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(Color(0xFFE8EAF0)),
                )
            } else {
                Box(
                    modifier = Modifier
                        .size(96.dp, 132.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(Brush.linearGradient(listOf(Color(0xFF5B5FE0), Color(0xFF8B8FE8)))),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = book.titleCn.take(2),
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = book.titleCn.ifEmpty { book.title },
                    style = AppTightTextStyle.copy(
                        color = Tokens.Text,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        lineHeight = 26.sp,
                    ),
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(text = book.title, color = Tokens.TextSecondary, fontSize = 13.sp)
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = book.author + if (book.nationality.isNotEmpty()) " · ${book.nationality}" else "",
                    color = Tokens.TextSecondary,
                    fontSize = 13.sp,
                )
                Spacer(modifier = Modifier.height(8.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (book.gradeShowName.isNotEmpty()) {
                        Tag(book.gradeShowName, primary = true)
                    }
                    book.tags.forEach { tag -> Tag(tag, primary = false) }
                }
                Spacer(modifier = Modifier.height(8.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (book.recommendPercent != 0L) {
                        Text(text = "推荐值 ${book.recommendPercent}%", color = Tokens.TextMuted, fontSize = 11.sp)
                    }
                    if (book.doubanScore.isNotEmpty()) {
                        Text(text = "评分 ${book.doubanScore}", color = Tokens.TextMuted, fontSize = 11.sp)
                    }
                    val count = if (book.chapterCount != 0L) book.chapterCount else chapters.size.toLong()
                    Text(text = "$count 章", color = Tokens.TextMuted, fontSize = 11.sp)
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            chapters.firstOrNull()?.let { first ->
                ActionButton(
                    text = if (isInteractive) "进入互动故事" else "开始阅读",
                    primary = true,
                    enabled = true,
                    modifier = Modifier.weight(1f),
                    onClick = { onOpenChapter(first.chapterId) },
                )
            }
            ActionButton(
                text = when {
                    shelfPending -> "处理中…"
                    isInBookshelf -> "移出书架"
                    else -> "加入书架"
                },
                primary = false,
                enabled = !shelfPending,
                modifier = Modifier.weight(1f),
                onClick = { if (isInBookshelf) onRemoveShelf() else onAddShelf() },
            )
        }

        if (book.intro.isNotEmpty()) {
            SectionCard {
                SectionTitle("简介")
                Text(
                    text = book.intro,
                    color = Tokens.TextSecondary,
                    fontSize = 14.sp,
                    lineHeight = 23.8.sp,
                )
            }
        }

        if (chapters.isNotEmpty()) {
            SectionCard {
                SectionTitle("目录")
                Column(modifier = Modifier.fillMaxWidth()) {
                    chapters.forEachIndexed { index, chapter ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .noRippleClickable { onOpenChapter(chapter.chapterId) }
                                .padding(vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text(
                                text = chapter.chapterNum.toString(),
                                color = Tokens.TextMuted,
                                fontSize = 12.sp,
                                modifier = Modifier.width(22.dp),
                            )
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = chapter.titleCn.ifEmpty { chapter.title },
                                    color = Tokens.Text,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                                if (chapter.titleCn.isNotEmpty() && chapter.title.isNotEmpty()) {
                                    Text(text = chapter.title, color = Tokens.TextSecondary, fontSize = 12.sp)
                                }
                            }
                            if (chapter.wordsCount > 0) {
                                Text(text = "${chapter.wordsCount} 词", color = Tokens.TextMuted, fontSize = 11.sp)
                            }
                        }
                        if (index != chapters.lastIndex) {
                            Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))
                        }
                    }
                }
            }
        }

        SectionCard {
            SectionTitle("评论")
            when (commentsState) {
                QueryState.Loading -> CommentHint("加载评论…")
                is QueryState.Error -> {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(text = "评论加载失败", color = Tokens.TextMuted, fontSize = 13.sp)
                        Text(
                            text = "重试",
                            color = Tokens.Primary,
                            fontSize = 12.sp,
                            modifier = Modifier.noRippleClickable(onClick = onRetryComments).padding(horizontal = 4.dp),
                        )
                    }
                    val oldComments = commentsState.data ?: emptyList()
                    if (oldComments.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            oldComments.forEach { comment -> CommentItem(comment) }
                        }
                    }
                }
                is QueryState.Success -> {
                    val comments = commentsState.data ?: emptyList()
                    if (comments.isEmpty()) {
                        CommentHint("还没有评论")
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            comments.forEach { comment -> CommentItem(comment) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Tag(text: String, primary: Boolean) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(4.dp))
            .background(if (primary) Tokens.PrimarySoft else Tokens.BgSubtle)
            .padding(horizontal = 8.dp, vertical = 2.dp),
    ) {
        Text(
            text = text,
            color = if (primary) Tokens.Primary else Tokens.TextSecondary,
            fontSize = 11.sp,
        )
    }
}

@Composable
private fun ActionButton(
    text: String,
    primary: Boolean,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(
        modifier = modifier
            .height(42.dp)
            .alpha(if (enabled) 1f else 0.55f)
            .clip(CircleShape)
            .then(
                if (primary) {
                    Modifier.background(Tokens.Primary)
                } else {
                    Modifier.border(1.dp, Tokens.Primary, CircleShape)
                },
            )
            .noRippleClickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            color = if (primary) Color.White else Tokens.Primary,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun SectionCard(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 12.dp, end = 12.dp, top = 14.dp)
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(Tokens.Bg)
            .padding(16.dp),
    ) {
        content()
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(
        text = text,
        color = Tokens.Text,
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.padding(bottom = 10.dp),
    )
}

@Composable
private fun CommentHint(text: String) {
    Text(
        text = text,
        color = Tokens.TextMuted,
        fontSize = 13.sp,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
    )
}

@Composable
private fun CommentItem(comment: BookComment) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Tokens.RadiusMd))
            .background(Tokens.BgSubtle)
            .padding(10.dp),
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(text = comment.userName, color = Tokens.Text, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(text = comment.createdAt, color = Tokens.TextMuted, fontSize = 11.sp)
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(text = comment.content, color = Tokens.Text, fontSize = 13.sp, lineHeight = 19.5.sp)
    }
}
