package com.pageturn.reader.feature.myreadbooks

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.BookDetail
import com.pageturn.reader.app.BookMall
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.Reader
import com.pageturn.reader.app.Recommend
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.BookCover
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun MyReadBooksScreen(
    initialShowTab: String?,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    onTabChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: MyReadBooksViewModel = viewModel { MyReadBooksViewModel(graph) }
    val booksState by vm.booksState.collectAsStateWithLifecycle()
    val articlesState by vm.articlesState.collectAsStateWithLifecycle()
    val apiBase = graph.prefs.apiBase()
    SystemBarAppearance()

    var tab by rememberSaveable {
        mutableStateOf(if (initialShowTab == "articles" || initialShowTab == "article") "articles" else "books")
    }

    Column(modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)) {
        NavBar(title = "已读", onBack = onBack)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Tokens.Bg)
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            ReadTab("已读书籍", selected = tab == "books") {
                tab = "books"
                onTabChange("books")
            }
            ReadTab("已完成文章", selected = tab == "articles") {
                tab = "articles"
                onTabChange("articles")
            }
        }
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 28.dp),
        ) {
            if (tab == "books") {
                when (val state = booksState) {
                    QueryState.Loading -> Skeleton(rows = 3)
                    is QueryState.Error -> ErrorView(onRetry = vm::retryBooks)
                    is QueryState.Success -> {
                        val books = state.data.pageItems
                        if (books.isEmpty()) {
                            Empty(
                                description = "还没有读完的书",
                                action = { PrimaryPill("去书城看看") { onNavigate(BookMall()) } },
                            )
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                books.forEach { book ->
                                    ReadBookRow(book) { onNavigate(BookDetail(book.bookId)) }
                                }
                            }
                        }
                    }
                }
            } else {
                when (val state = articlesState) {
                    QueryState.Loading -> Skeleton(rows = 3)
                    is QueryState.Error -> ErrorView(onRetry = vm::retryArticles)
                    is QueryState.Success -> {
                        val articles = state.data.pageItems
                        if (articles.isEmpty()) {
                            Empty(
                                description = "还没有完成的文章",
                                action = { PrimaryPill("去阅读") { onNavigate(Recommend) } },
                            )
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                articles.forEach { article ->
                                    ReadArticleRow(article, apiBase) {
                                        onNavigate(Reader(article.articleId, article.bookId))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ReadTab(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier.height(44.dp).noRippleClickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = if (selected) Tokens.Text else Tokens.TextSecondary,
            fontSize = 15.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
        if (selected) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 4.dp)
                    .size(16.dp, 3.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(Tokens.Primary),
            )
        }
    }
}

@Composable
private fun PrimaryPill(text: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .height(40.dp)
            .clip(CircleShape)
            .background(Tokens.Primary)
            .noRippleClickable(onClick = onClick)
            .padding(horizontal = 24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = text, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun ReadBookRow(book: BookBrief, onClick: () -> Unit) {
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
            .noRippleClickable(onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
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
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(4.dp))
                .background(Tokens.PrimarySoft)
                .padding(horizontal = 8.dp, vertical = 2.dp),
        ) {
            Text(text = "已读完", color = Tokens.Primary, fontSize = 11.sp)
        }
    }
}

@Composable
private fun ReadArticleRow(article: ArticleBrief, apiBase: String, onClick: () -> Unit) {
    val coverPath = article.thumbnail.ifEmpty { article.coverImg }
    val coverUrl = if (coverPath.isEmpty()) "" else AssetUrls.resolve(coverPath, apiBase)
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
            .noRippleClickable(onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (coverUrl.isNotEmpty()) {
            AsyncImage(
                model = coverUrl,
                contentDescription = article.titleCn.ifEmpty { article.title },
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(56.dp, 76.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Color(0xFFE8EAF0)),
            )
        } else {
            Box(
                modifier = Modifier
                    .size(56.dp, 76.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Brush.linearGradient(listOf(Color(0xFF5F667E), Color(0xFF8B93AD)))),
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = article.titleCn.ifEmpty { article.title },
                color = Tokens.Text,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(text = article.title, color = Tokens.TextSecondary, fontSize = 12.sp)
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = buildString {
                    if (article.wordsCount != 0L) append(article.wordsCount).append(" 词")
                    if (article.onlineTime.isNotEmpty()) append(" · ").append(article.onlineTime.take(10))
                },
                color = Tokens.TextMuted,
                fontSize = 12.sp,
            )
        }
    }
}
