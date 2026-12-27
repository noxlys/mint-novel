package com.pageturn.reader.feature.bookmall

import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.BookDetail
import com.pageturn.reader.app.BookGroupDetail
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.BookPackageBrief
import com.pageturn.reader.designsystem.AppTightTextStyle
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.BookCover
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BookMallScreen(
    initialTag: String,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: BookMallViewModel = viewModel { BookMallViewModel(graph, initialTag, createSavedStateHandle()) }
    val booksState by vm.booksState.collectAsStateWithLifecycle()
    val tagsState by vm.tagsState.collectAsStateWithLifecycle()
    val packagesState by vm.packagesState.collectAsStateWithLifecycle()
    val selectedTag by vm.selectedTag.collectAsStateWithLifecycle()
    SystemBarAppearance()

    val books = (booksState as? QueryState.Success)?.data?.pageItems ?: emptyList()
    val tags = (tagsState as? QueryState.Success)?.data ?: emptyList()
    val packages = (packagesState as? QueryState.Success)?.data ?: emptyList()
    val filteredBooks = if (selectedTag.isEmpty()) {
        books
    } else {
        books.filter { book ->
            (book.tags ?: emptyList()).contains(selectedTag) || (book.optionTags ?: emptyList()).contains(selectedTag)
        }
    }

    Column(modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)) {
        NavBar(title = "书城", onBack = onBack)
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 24.dp),
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().background(Tokens.Bg).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
            ) {
                when (val state = tagsState) {
                    QueryState.Loading -> FilterHint("加载分类…")
                    is QueryState.Error -> Row(verticalAlignment = Alignment.CenterVertically) {
                        FilterHint("分类加载失败")
                        LinkText("重试", onClick = vm::retryTags, fontSize = 12)
                    }
                    is QueryState.Success -> Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        TagChip(label = "全部", active = selectedTag.isEmpty()) {
                            vm.selectTag("")
                        }
                        tags.forEach { tag ->
                            TagChip(label = tag.name, active = selectedTag == tag.name) {
                                vm.selectTag(tag.name)
                            }
                        }
                    }
                }
            }

            Column(modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp)) {
                if (packages.isNotEmpty()) {
                    Column(modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
                        Text(
                            text = "精选书单",
                            color = Tokens.Text,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(bottom = 10.dp),
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            packages.forEach { pkg -> PackageCard(pkg) { onNavigate(BookGroupDetail(pkg.packageId)) } }
                        }
                    }
                }

                when (booksState) {
                    QueryState.Loading -> Skeleton(rows = 5)
                    is QueryState.Error -> ErrorView(onRetry = vm::retryBooks)
                    is QueryState.Success -> {
                        if (filteredBooks.isEmpty()) {
                            Empty(description = if (selectedTag.isNotEmpty()) "该分类下暂无书籍" else "书城暂无书籍")
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                filteredBooks.chunked(2).forEach { rowBooks ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Max),
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        rowBooks.forEach { book ->
                                            BookGridCard(
                                                book = book,
                                                modifier = Modifier.weight(1f).fillMaxHeight(),
                                                onClick = { onNavigate(BookDetail(book.bookId)) },
                                            )
                                        }
                                        if (rowBooks.size == 1) {
                                            Spacer(modifier = Modifier.weight(1f))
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
private fun FilterHint(text: String) {
    Text(
        text = text,
        color = Tokens.TextMuted,
        fontSize = 12.sp,
        modifier = Modifier.padding(vertical = 6.dp),
    )
}

@Composable
private fun LinkText(text: String, onClick: () -> Unit, fontSize: Int) {
    Text(
        text = text,
        color = Tokens.Primary,
        fontSize = fontSize.sp,
        modifier = Modifier.noRippleClickable(onClick = onClick).padding(horizontal = 4.dp),
    )
}

@Composable
private fun TagChip(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .height(30.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(if (active) Tokens.PrimarySoft else Tokens.Bg)
            .border(1.dp, if (active) Tokens.Primary else Tokens.Border, RoundedCornerShape(15.dp))
            .noRippleClickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = if (active) Tokens.Primary else Tokens.TextSecondary,
            fontSize = 13.sp,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}

@Composable
private fun PackageCard(pkg: BookPackageBrief, onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .widthIn(min = 150.dp)
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(Brush.linearGradient(listOf(Color(0xFFE8FBF9), Color.White)))
            .border(1.dp, Tokens.Border, RoundedCornerShape(Tokens.RadiusLg))
            .noRippleClickable(onClick = onClick)
            .padding(14.dp),
    ) {
        Text(
            text = pkg.nameCn.ifEmpty { pkg.name },
            color = Tokens.Text,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(text = "${pkg.bookCount} 本", color = Tokens.TextSecondary, fontSize = 12.sp)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BookGridCard(book: BookBrief, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(
        modifier = modifier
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
    ) {
        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            BookCover(src = book.coverImg, title = book.titleCn)
        }
        Spacer(modifier = Modifier.height(10.dp))
        Text(
            text = book.titleCn.ifEmpty { book.title },
            style = AppTightTextStyle.copy(
                color = Tokens.Text,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 18.9.sp,
            ),
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = book.title,
            color = Tokens.TextSecondary,
            fontSize = 11.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = buildString {
                append(book.author)
                book.gradeShowName?.takeIf { it.isNotEmpty() }?.let { append(" · ").append(it) }
            },
            color = Tokens.TextMuted,
            fontSize = 11.sp,
        )
        val tags = book.tags.orEmpty()
        if (tags.isNotEmpty()) {
            Spacer(modifier = Modifier.height(6.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                tags.take(3).forEach { tag ->
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(Tokens.BgSubtle)
                            .padding(horizontal = 6.dp, vertical = 1.dp),
                    ) {
                        Text(text = tag, color = Tokens.TextSecondary, fontSize = 10.sp)
                    }
                }
            }
        }
    }
}
