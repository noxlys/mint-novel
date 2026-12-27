package com.pageturn.reader.feature.search

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.BookDetail
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.Reader
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.AppTextStyle
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.BookCover
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun SearchScreen(
    initialKeyword: String?,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: SearchViewModel = viewModel { SearchViewModel(graph, initialKeyword, createSavedStateHandle()) }
    val booksState by vm.booksState.collectAsStateWithLifecycle()
    val articlesState by vm.articlesState.collectAsStateWithLifecycle()
    val keyword by vm.keyword.collectAsStateWithLifecycle()
    var input by rememberSaveable { mutableStateOf(keyword) }
    var focused by remember { mutableStateOf(false) }
    SystemBarAppearance()

    val hasKeyword = keyword.isNotEmpty()
    val loading = booksState is QueryState.Loading || articlesState is QueryState.Loading
    val error = booksState is QueryState.Error || articlesState is QueryState.Error

    val allBooks = (booksState as? QueryState.Success)?.data?.pageItems ?: emptyList()
    val allArticles = (articlesState as? QueryState.Success)?.data?.pageItems ?: emptyList()
    val results = remember(keyword, allBooks, allArticles) {
        if (keyword.isEmpty()) {
            emptyList<BookBrief>() to emptyList<ArticleBrief>()
        } else {
            val k = keyword.lowercase()
            fun matches(fields: List<String?>): Boolean = fields.any { (it ?: "").lowercase().contains(k) }
            allBooks.filter { b ->
                matches(listOf(b.title, b.titleCn, b.name, b.nameCn, b.author) + b.tags.orEmpty())
            } to allArticles.filter { a ->
                matches(listOf(a.title, a.titleCn, a.author) + a.tags)
            }
        }
    }
    val matchedBooks = results.first
    val matchedArticles = results.second

    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    fun submit() {
        vm.setKeyword(input.trim())
        focusManager.clearFocus()
        keyboard?.hide()
    }

    Column(
        modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)
            .navigationBarsPadding().imePadding(),
    ) {
        NavBar(title = "搜索", onBack = onBack)
        Row(
            modifier = Modifier.fillMaxWidth().background(Tokens.Bg).padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            BasicTextField(
                value = input,
                onValueChange = { input = it },
                singleLine = true,
                textStyle = AppTextStyle.copy(color = Tokens.Text, fontSize = 14.sp),
                cursorBrush = SolidColor(Tokens.Primary),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { submit() }),
                modifier = Modifier.weight(1f).onFocusChanged { focused = it.isFocused },
                decorationBox = { innerTextField ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(38.dp)
                            .clip(RoundedCornerShape(19.dp))
                            .border(
                                1.dp,
                                if (focused) Tokens.Primary else Tokens.BorderStrong,
                                RoundedCornerShape(19.dp),
                            )
                            .padding(start = 14.dp, end = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            if (input.isEmpty()) {
                                Text(text = "搜索书名、文章或作者", color = Tokens.TextMuted, fontSize = 14.sp)
                            }
                            innerTextField()
                        }
                        if (focused && input.isNotEmpty()) {
                            Box(
                                modifier = Modifier.size(32.dp).clip(CircleShape)
                                    .semantics {
                                        role = Role.Button
                                        contentDescription = "清空搜索"
                                    }
                                    .noRippleClickable { input = "" },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("×", color = Tokens.TextSecondary, fontSize = 18.sp)
                            }
                        }
                    }
                },
            )
            Box(
                modifier = Modifier
                    .height(38.dp)
                    .clip(RoundedCornerShape(19.dp))
                    .background(Tokens.Primary)
                    .noRippleClickable(onClick = ::submit)
                    .padding(horizontal = 18.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(text = "搜索", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 28.dp),
        ) {
            when {
                !hasKeyword -> Empty(description = "输入书名、文章名或作者开始搜索")
                loading -> Skeleton(rows = 4)
                error -> ErrorView(onRetry = vm::retry)
                matchedBooks.isEmpty() && matchedArticles.isEmpty() ->
                    Empty(description = "没有找到与「$keyword」相关的内容")
                else -> {
                    if (matchedBooks.isNotEmpty()) {
                        Column(modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
                            Text(
                                text = "书籍 · ${matchedBooks.size}",
                                color = Tokens.TextSecondary,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(start = 4.dp, bottom = 8.dp),
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                matchedBooks.forEach { book ->
                                    ResultCard(onClick = { onNavigate(BookDetail(book.bookId)) }) {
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
                                }
                            }
                        }
                    }
                    if (matchedArticles.isNotEmpty()) {
                        Column(modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
                            Text(
                                text = "文章 · ${matchedArticles.size}",
                                color = Tokens.TextSecondary,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(start = 4.dp, bottom = 8.dp),
                            )
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                matchedArticles.forEach { article ->
                                    ResultCard(onClick = { onNavigate(Reader(article.articleId, article.bookId)) }) {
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
                                                text = article.author + if (article.wordsCount != 0L) " · ${article.wordsCount} 词" else "",
                                                color = Tokens.TextMuted,
                                                fontSize = 12.sp,
                                            )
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
}

@Composable
private fun ResultCard(onClick: () -> Unit, content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit) {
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
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}
