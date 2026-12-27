package com.pageturn.reader.feature.mynotes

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.Reader
import com.pageturn.reader.app.Recommend
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun MyNotesScreen(
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: MyNotesViewModel = viewModel { MyNotesViewModel(graph) }
    val notesState by vm.notesState.collectAsStateWithLifecycle()
    val deletePending by vm.deletePending.collectAsStateWithLifecycle()
    val toast by vm.toast.collectAsStateWithLifecycle()
    SystemBarAppearance()

    Box(modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)) {
        Column(modifier = Modifier.fillMaxSize()) {
            NavBar(title = "我的笔记", onBack = onBack)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(bottom = 28.dp),
            ) {
                when (val state = notesState) {
                    QueryState.Loading -> Skeleton(rows = 4)
                    is QueryState.Error -> ErrorView(onRetry = vm::retry)
                    is QueryState.Success -> {
                        val notes = state.data.orEmpty()
                        if (notes.isEmpty()) {
                            Empty(
                                description = "还没有笔记，去阅读时记下喜欢的句子吧",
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
                                        Text(text = "去阅读", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                },
                            )
                        } else {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                notes.forEach { note ->
                                    Column(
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
                                            .padding(14.dp),
                                    ) {
                                        Text(text = note.content, color = Tokens.Text, fontSize = 15.sp, lineHeight = 24.sp)
                                        Spacer(modifier = Modifier.height(10.dp))
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Text(text = note.createdAt, color = Tokens.TextMuted, fontSize = 11.sp)
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                if (note.articleId > 0) {
                                                    Text(
                                                        text = "查看原文",
                                                        color = Tokens.Primary,
                                                        fontSize = 12.sp,
                                                        modifier = Modifier.noRippleClickable {
                                                            onNavigate(Reader(note.articleId))
                                                        },
                                                    )
                                                }
                                                Text(
                                                    text = "删除",
                                                    color = Tokens.Danger,
                                                    fontSize = 12.sp,
                                                    modifier = Modifier.noRippleClickable(enabled = !deletePending) {
                                                        vm.deleteNote(note.id)
                                                    },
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
        ToastOverlay(message = toast)
    }
}
