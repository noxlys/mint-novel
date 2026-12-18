package com.pageturn.reader.feature.mine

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
import com.pageturn.reader.app.MyFile
import com.pageturn.reader.app.MyNotes
import com.pageturn.reader.app.MyReadBooks
import com.pageturn.reader.app.Setting
import com.pageturn.reader.app.WordsBook
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.UserInfo
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable

private data class MineEntry(
    val label: String,
    val desc: String?,
    val route: AppRoute,
)

private val ENTRIES = listOf(
    MineEntry("我的档案", "阅读水平与统计", MyFile),
    MineEntry("我的笔记", null, MyNotes),
    MineEntry("已读", null, MyReadBooks()),
    MineEntry("单词本", null, WordsBook),
    MineEntry("设置", null, Setting),
)

@Composable
fun MineScreen(
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: MineViewModel = viewModel { MineViewModel(graph) }
    val userState by vm.userState.collectAsStateWithLifecycle()
    val apiBase = graph.prefs.apiBase()

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(Tokens.Bg)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
    ) {
        Text(
            text = "我的",
            color = Tokens.Text,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.height(16.dp))

        when (val state = userState) {
            QueryState.Loading -> Skeleton(rows = 2)
            is QueryState.Error -> ErrorView(onRetry = vm::retry)
            is QueryState.Success -> {
                val user = state.data
                ProfileCard(user, apiBase)
                Spacer(modifier = Modifier.height(16.dp))
                EntriesCard(onNavigate)
            }
        }
    }
}

@Composable
private fun ProfileCard(user: UserInfo, apiBase: String) {
    val avatarUrl = remember(user.avatar, apiBase) {
        if (user.avatar.isEmpty()) "" else AssetUrls.resolve(user.avatar, apiBase)
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 4.dp,
                shape = RoundedCornerShape(12.dp),
                ambientColor = Color.Black.copy(alpha = 0.05f),
                spotColor = Color.Black.copy(alpha = 0.05f),
            )
            .clip(RoundedCornerShape(12.dp))
            .background(Tokens.Bg)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (avatarUrl.isNotEmpty()) {
            AsyncImage(
                model = avatarUrl,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(Tokens.PrimarySoft),
            )
        } else {
            Box(
                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(Tokens.PrimarySoft),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = user.nickname.take(1),
                    color = Tokens.Primary,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        Column {
            Text(
                text = user.nickname,
                color = Tokens.Text,
                fontSize = 17.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(text = "ID: ${user.id}", color = Tokens.TextSecondary, fontSize = 12.sp)
        }
    }
}

@Composable
private fun EntriesCard(onNavigate: (AppRoute) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 4.dp,
                shape = RoundedCornerShape(12.dp),
                ambientColor = Color.Black.copy(alpha = 0.05f),
                spotColor = Color.Black.copy(alpha = 0.05f),
            )
            .clip(RoundedCornerShape(12.dp))
            .background(Tokens.Bg),
    ) {
        ENTRIES.forEachIndexed { index, entry ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .noRippleClickable { onNavigate(entry.route) }
                    .padding(horizontal = 16.dp, vertical = 15.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(text = entry.label, color = Tokens.Text, fontSize = 15.sp)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    entry.desc?.let {
                        Text(text = it, color = Tokens.TextMuted, fontSize = 12.sp)
                    }
                    Text(text = "›", color = Tokens.TextMuted, fontSize = 20.sp, lineHeight = 20.sp)
                }
            }
            if (index != ENTRIES.lastIndex) {
                Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))
            }
        }
    }
}
