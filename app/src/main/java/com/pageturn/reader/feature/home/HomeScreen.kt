package com.pageturn.reader.feature.home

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
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.BookDetail
import com.pageturn.reader.app.BookMall
import com.pageturn.reader.app.DailyArticle
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.Reader
import com.pageturn.reader.app.Search
import com.pageturn.reader.app.WordsBook
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.DailyFreeBook
import com.pageturn.reader.data.model.DailyQuote
import com.pageturn.reader.data.model.TodayCommend
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable
import com.pageturn.reader.designsystem.parseHexColor
import com.pageturn.reader.designsystem.rawCssPx

@Composable
fun HomeScreen(
    onSelectHomeTab: (HomeTab) -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: HomeViewModel = viewModel { HomeViewModel(graph) }
    val commendState by vm.commendState.collectAsStateWithLifecycle()
    val hotState by vm.hotState.collectAsStateWithLifecycle()
    val quote by vm.quote.collectAsStateWithLifecycle()
    val freeBook by vm.freeBook.collectAsStateWithLifecycle()
    val switchPending by vm.switchPending.collectAsStateWithLifecycle()
    val apiBase = graph.prefs.apiBase()

    Column(modifier = modifier.fillMaxSize().background(Tokens.Bg)) {
        HomeTabs(active = HomeTab.Recommend, onSelect = onSelectHomeTab)
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 24.dp),
        ) {
            QuickRow(
                onSearch = { onNavigate(Search()) },
                onMall = { onNavigate(BookMall()) },
            )
            Column(
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 4.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                when (val state = commendState) {
                    QueryState.Loading -> Skeleton(rows = 4)
                    is QueryState.Error -> ErrorView(onRetry = vm::retryCommend)
                    is QueryState.Success -> MintCard(
                        commend = state.data,
                        apiBase = apiBase,
                        switchPending = switchPending,
                        onSwitchLevel = {
                            val levels = state.data.mintDailyLevels
                            if (levels.isNotEmpty()) {
                                val idx = levels.indexOfFirst { it.readLevel == state.data.curMintDailyLevel }
                                val next = levels[(idx + 1) % levels.size]
                                vm.switchLevel(next.readLevel)
                            }
                        },
                        onNavigate = onNavigate,
                    )
                }
                WordbookEntry(onClick = { onNavigate(WordsBook) })
                HotSection(
                    state = hotState,
                    apiBase = apiBase,
                    onRetry = vm::retryHot,
                    onBookClick = { book -> onNavigate(BookDetail(book.bookId)) },
                )
                freeBook?.let { FreeCard(it, onNavigate) }
                quote?.let { QuoteCard(it) }
            }
        }
    }
}

@Composable
private fun QuickRow(onSearch: () -> Unit, onMall: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .weight(1f)
                .height(34.dp)
                .clip(RoundedCornerShape(17.dp))
                .background(Tokens.BgSubtle)
                .noRippleClickable(onClick = onSearch)
                .padding(horizontal = 14.dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            Text(text = "搜索书籍 / 文章", color = Tokens.TextMuted, fontSize = 13.sp)
        }
        Box(
            modifier = Modifier
                .height(34.dp)
                .clip(RoundedCornerShape(17.dp))
                .background(Tokens.PrimarySoft)
                .noRippleClickable(onClick = onMall)
                .padding(horizontal = 14.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(text = "书城", color = Tokens.Primary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MintCard(
    commend: TodayCommend,
    apiBase: String,
    switchPending: Boolean,
    onSwitchLevel: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val today: ArticleBrief? = commend.todayArticle.firstOrNull()
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 4.dp,
                shape = RoundedCornerShape(Tokens.RadiusLg),
                ambientColor = Tokens.Primary.copy(alpha = 0.12f),
                spotColor = Tokens.Primary.copy(alpha = 0.12f),
            )
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(
                Brush.verticalGradient(
                    0f to Color(0xFFE6FBF8),
                    0.6f to Color(0xFFF4FEFD),
                    1f to Color(0xFFFFFFFF),
                ),
            )
            .padding(horizontal = 12.dp, vertical = 16.dp),
    ) {
        // 对应 v2 WebView 实际盒子：header 高 59.4 CSS px（约 54 设计单位，由根元素 strut 撑开），
        // 左侧 div 里的 inline span 用基线对齐，标题距顶 18，副标题距顶 28，按钮在 header 内垂直居中。
        Box(modifier = Modifier.fillMaxWidth().height(54.dp)) {
            Row(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(top = 18.dp),
                verticalAlignment = Alignment.Top,
            ) {
                Text(
                    text = "MintDaily",
                    color = Tokens.Primary,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "科学分级",
                    color = Tokens.TextSecondary,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(top = 10.dp),
                )
            }
            Text(
                text = "当前等级 | ${commend.curMintDailyLevel.ifEmpty { "—" }} ⇄",
                color = Tokens.Primary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .align(Alignment.CenterEnd)
                    .noRippleClickable(enabled = !switchPending, onClick = onSwitchLevel),
            )
        }
        Spacer(modifier = Modifier.height(10.dp))

        if (today != null) {
            val coverUrl = remember(today.coverImg, apiBase) {
                if (today.coverImg.isEmpty()) "" else AssetUrls.resolve(today.coverImg, apiBase)
            }
            Column(
                modifier = Modifier.fillMaxWidth().noRippleClickable {
                    onNavigate(Reader(today.articleId, today.bookId))
                },
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(150.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(
                            Brush.linearGradient(
                                listOf(Color(0xFF5B5FE0), Color(0xFF7D80EA), Color(0xFFA7A9F5)),
                            ),
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    if (coverUrl.isNotEmpty()) {
                        AsyncImage(
                            model = coverUrl,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    } else {
                        Text(
                            text = "MINT NOVEL",
                            color = Color.White,
                            fontSize = 15.sp,
                            letterSpacing = 4.sp,
                        )
                    }
                }
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = today.titleCn.ifEmpty { today.title },
                    color = Tokens.Text,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(text = today.title, color = Tokens.TextSecondary, fontSize = 14.sp)
                Spacer(modifier = Modifier.height(8.dp))
                val tags = buildList {
                    add("${today.wordsCount} 词")
                    if (today.gradeShowName.isNotEmpty()) add(today.gradeShowName)
                    addAll(today.tags.take(3))
                }
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    tags.forEach { tag ->
                        Box(
                            modifier = Modifier
                                .border(1.dp, Tokens.Border, RoundedCornerShape(Tokens.RadiusSm))
                                .clip(RoundedCornerShape(Tokens.RadiusSm))
                                .background(Color.White.copy(alpha = 0.7f))
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(text = tag, color = Tokens.TextSecondary, fontSize = 12.sp)
                        }
                    }
                }
            }
        } else {
            Empty(description = "今日暂未推荐文章")
        }

        Spacer(modifier = Modifier.height(14.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = "查看往期 ≡",
                color = Tokens.TextSecondary,
                fontSize = 14.sp,
                modifier = Modifier.noRippleClickable { onNavigate(DailyArticle) },
            )
            if (today != null) {
                Box(
                    modifier = Modifier
                        .height(40.dp)
                        .widthIn(min = 108.dp)
                        .border(1.dp, Tokens.Primary, CircleShape)
                        .noRippleClickable { onNavigate(Reader(today.articleId, today.bookId)) }
                        .padding(horizontal = 20.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "开始阅读",
                        color = Tokens.Primary,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            } else {
                Box(
                    modifier = Modifier
                        .height(40.dp)
                        .widthIn(min = 108.dp)
                        .border(1.dp, Tokens.BorderStrong, CircleShape)
                        .padding(horizontal = 20.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(text = "开始阅读", color = Tokens.TextMuted, fontSize = 16.sp)
                }
            }
        }
    }
}

@Composable
private fun WordbookEntry(onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(52.dp)
            .border(1.dp, Tokens.Border, RoundedCornerShape(Tokens.RadiusLg))
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(Tokens.Bg)
            .noRippleClickable(onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier
                .size(22.dp)
                .border(2.dp, Tokens.Text, RoundedCornerShape(4.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Text(text = "A", color = Tokens.Text, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(modifier = Modifier.size(8.dp))
        Text(text = "单词本", color = Tokens.Text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun HotSection(
    state: QueryState<List<BookBrief>>,
    apiBase: String,
    onRetry: () -> Unit,
    onBookClick: (BookBrief) -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = "热门榜单",
            color = Tokens.Text,
            fontSize = 22.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(top = 4.dp, bottom = 12.dp),
        )
        when (state) {
            QueryState.Loading -> Skeleton(rows = 2)
            is QueryState.Error -> ErrorView(onRetry = onRetry)
            is QueryState.Success -> {
                val books = state.data
                if (books.isEmpty()) {
                    Empty(description = "暂无榜单内容")
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        books.forEachIndexed { index, book ->
                            HotCard(index + 1, book, apiBase) { onBookClick(book) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HotCard(rank: Int, book: BookBrief, apiBase: String, onClick: () -> Unit) {
    val coverUrl = remember(book.coverImg, apiBase) {
        if (book.coverImg.isEmpty()) "" else AssetUrls.resolve(book.coverImg, apiBase)
    }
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
        Box {
            if (coverUrl.isNotEmpty()) {
                AsyncImage(
                    model = coverUrl,
                    contentDescription = book.titleCn,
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
            Box(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .clip(RoundedCornerShape(topStart = 6.dp, bottomEnd = 6.dp))
                    .background(Color(0xFFFF7A00))
                    .padding(horizontal = 6.dp, vertical = 1.dp),
            ) {
                Text(
                    text = rank.toString(),
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.Center,
        ) {
            Text(
                text = book.titleCn.ifEmpty { book.title },
                color = Tokens.Text,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                book.gradeShowName?.takeIf { it.isNotEmpty() }?.let {
                    Text(text = it, color = Tokens.TextSecondary, fontSize = 13.sp)
                }
                book.chapterCount?.takeIf { it > 0 }?.let {
                    Text(text = "$it 章", color = Tokens.TextSecondary, fontSize = 13.sp)
                }
            }
        }
    }
}

@Composable
private fun FreeCard(freeBook: DailyFreeBook, onNavigate: (AppRoute) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(parseHexColor(freeBook.backgroundColor, Color(0xFFD3AF73)))
            .padding(16.dp),
    ) {
        Text(
            text = freeBook.editorNote.ifEmpty { "今日限免" },
            color = Color.White.copy(alpha = 0.9f),
            fontSize = 12.sp,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(text = freeBook.title, color = Color.White, fontSize = 16.sp)
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = freeBook.bookIntro,
                    color = Color.White.copy(alpha = 0.92f),
                    fontSize = 13.sp,
                    lineHeight = 19.5.sp,
                )
            }
            Box(
                modifier = Modifier
                    .height(40.dp)
                    .widthIn(min = 108.dp)
                    .border(1.dp, Color.White, CircleShape)
                    .noRippleClickable { onNavigate(BookDetail(freeBook.bookId)) }
                    .padding(horizontal = 20.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(text = "查看书籍", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun QuoteCard(quote: DailyQuote) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(Tokens.BgMint)
            .padding(16.dp),
    ) {
        Text(
            text = quote.editorNote.ifEmpty { "每日金句" },
            color = Tokens.Primary,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = quote.sentence,
            color = Tokens.Text,
            fontSize = 15.sp,
            fontFamily = FontFamily.Serif,
            lineHeight = 24.sp,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = quote.translate,
            color = Tokens.TextSecondary,
            fontSize = 13.sp,
            lineHeight = 19.5.sp,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "—— ${quote.titleCn} · ${quote.author}",
            color = Tokens.TextMuted,
            fontSize = 12.sp,
            textAlign = TextAlign.End,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
