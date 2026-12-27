package com.pageturn.reader.feature.homeStory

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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.dropUnlessResumed
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.StoryCatalogue
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.StoryBook
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable
import com.pageturn.reader.feature.home.HomeTab
import com.pageturn.reader.feature.home.HomeTabs

@Composable
fun HomeStoryScreen(
    onSelectHomeTab: (HomeTab) -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: HomeStoryViewModel = viewModel { HomeStoryViewModel(graph) }
    val storyState by vm.storyState.collectAsStateWithLifecycle()
    val apiBase = graph.prefs.apiBase()

    Column(modifier = modifier.fillMaxSize().background(Tokens.Bg)) {
        HomeTabs(active = HomeTab.InteractiveFiction, onSelect = onSelectHomeTab)
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
        ) {
            when (val state = storyState) {
                QueryState.Loading -> Skeleton(rows = 4)
                is QueryState.Error -> ErrorView(onRetry = vm::retry)
                is QueryState.Success -> {
                    val data = state.data
                    if (data.books.isEmpty()) {
                        Empty(description = "暂无互动小说")
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            data.books.forEach { book ->
                                StoryCard(
                                    book = book,
                                    apiBase = apiBase,
                                    onClick = { onNavigate(StoryCatalogue(book.bookId)) },
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StoryCard(book: StoryBook, apiBase: String, onClick: () -> Unit) {
    val guardedClick = dropUnlessResumed { onClick() }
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
            .noRippleClickable(onClick = guardedClick)
            .padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (coverUrl.isNotEmpty()) {
            AsyncImage(
                model = coverUrl,
                contentDescription = book.titleCn,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(64.dp, 86.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Color(0xFFE8EAF0)),
            )
        } else {
            Box(
                modifier = Modifier
                    .size(64.dp, 86.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Color(0xFFE8EAF0)),
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = book.titleCn.ifEmpty { book.title },
                    color = Tokens.Text,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                book.optionTags.firstOrNull()?.let { tag ->
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(Tokens.PrimarySoft)
                            .padding(horizontal = 6.dp, vertical = 1.dp),
                    ) {
                        Text(text = tag, color = Tokens.Primary, fontSize = 11.sp)
                    }
                }
            }
            Spacer(modifier = Modifier.height(2.dp))
            Text(text = book.title, color = Tokens.TextSecondary, fontSize = 12.sp)
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = book.intro,
                color = Tokens.TextSecondary,
                fontSize = 13.sp,
                lineHeight = 19.5.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (book.recommendPercent != 0L) {
                    Text(text = "推荐值 ${book.recommendPercent}%", color = Tokens.TextSecondary, fontSize = 12.sp)
                }
                if (book.gradeShowName.isNotEmpty()) {
                    Text(text = book.gradeShowName, color = Tokens.TextSecondary, fontSize = 12.sp)
                }
                if (book.isReadOver) {
                    Text(text = "已读完", color = Tokens.Primary, fontSize = 12.sp)
                }
            }
        }
    }
}
