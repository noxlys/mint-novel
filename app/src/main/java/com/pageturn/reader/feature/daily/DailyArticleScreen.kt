package com.pageturn.reader.feature.daily

import androidx.compose.foundation.layout.navigationBarsPadding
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
import androidx.compose.runtime.remember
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
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.Reader
import com.pageturn.reader.app.Recommend
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun DailyArticleScreen(
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: DailyArticleViewModel = viewModel { DailyArticleViewModel(graph) }
    val dailyState by vm.dailyState.collectAsStateWithLifecycle()
    val apiBase = graph.prefs.apiBase()
    SystemBarAppearance()

    val articles = (dailyState as? QueryState.Success)?.data?.pageItems ?: emptyList()

    Column(modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)) {
        NavBar(title = "MintDaily 往期", onBack = onBack)
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 28.dp),
        ) {
            when (val state = dailyState) {
                QueryState.Loading -> Skeleton(rows = 5)
                is QueryState.Error -> ErrorView(onRetry = vm::retry)
                is QueryState.Success -> {
                    if (articles.isEmpty()) {
                        Empty(
                            description = "还没有往期文章",
                            action = {
                                Box(
                                    modifier = Modifier
                                        .height(40.dp)
                                        .clip(CircleShape)
                                        .background(Tokens.Primary)
                                        .noRippleClickable { onNavigate(Recommend) }
                                        .padding(horizontal = 24.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(text = "返回首页", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                }
                            },
                        )
                    } else {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            articles.forEach { article ->
                                DailyCard(article, apiBase) {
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

@Composable
private fun DailyCard(article: ArticleBrief, apiBase: String, onClick: () -> Unit) {
    val coverPath = article.thumbnail.ifEmpty { article.coverImg }
    val coverUrl = remember(coverPath, apiBase) {
        if (coverPath.isEmpty()) "" else AssetUrls.resolve(coverPath, apiBase)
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
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = article.titleCn.ifEmpty { article.title },
                    color = Tokens.Text,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                if (article.isReadDone) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(Tokens.PrimarySoft)
                            .padding(horizontal = 6.dp, vertical = 1.dp),
                    ) {
                        Text(text = "已读", color = Tokens.Primary, fontSize = 11.sp)
                    }
                }
            }
            Spacer(modifier = Modifier.height(2.dp))
            Text(text = article.title, color = Tokens.TextSecondary, fontSize = 12.sp)
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = buildString {
                    append(article.author)
                    if (article.gradeShowName.isNotEmpty()) append(" · ").append(article.gradeShowName)
                    if (article.wordsCount != 0L) append(" · ").append(article.wordsCount).append(" 词")
                },
                color = Tokens.TextMuted,
                fontSize = 12.sp,
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = article.onlineTime.take(10),
                color = Tokens.TextMuted,
                fontSize = 11.sp,
            )
        }
    }
}
