package com.pageturn.reader.feature.bookgroup

import androidx.compose.foundation.layout.navigationBarsPadding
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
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
import com.pageturn.reader.data.model.BookPackageBrief
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.BookCover
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun BookGroupDetailScreen(
    packageId: Long,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: BookGroupDetailViewModel = viewModel(key = "book-group-$packageId") {
        BookGroupDetailViewModel(graph, packageId)
    }
    val packageState by vm.packageState.collectAsStateWithLifecycle()
    val addPending by vm.addPending.collectAsStateWithLifecycle()
    val toast by vm.toast.collectAsStateWithLifecycle()
    SystemBarAppearance()

    Box(modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)) {
        Column(modifier = Modifier.fillMaxSize()) {
            NavBar(title = "书单详情", onBack = onBack)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(bottom = 28.dp),
            ) {
                when (val state = packageState) {
                    QueryState.Loading -> Skeleton(rows = 4)
                    is QueryState.Error -> ErrorView(onRetry = vm::retry)
                    is QueryState.Success -> {
                        val pkg = state.data
                        if (pkg == null) {
                            Empty(
                                description = "书单不存在或已下架",
                                action = { GoMallButton { onNavigate(BookMall()) } },
                            )
                        } else {
                            GroupBody(
                                pkg = pkg,
                                addPending = addPending,
                                onAdd = vm::addPackage,
                                onBookClick = { onNavigate(BookDetail(it)) },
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
private fun GoMallButton(onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .height(40.dp)
            .clip(CircleShape)
            .background(Tokens.Primary)
            .noRippleClickable(onClick = onClick)
            .padding(horizontal = 24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = "去书城看看", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun GroupBody(
    pkg: BookPackageBrief,
    addPending: Boolean,
    onAdd: () -> Unit,
    onBookClick: (Long) -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().background(Tokens.Bg).padding(start = 16.dp, end = 16.dp, top = 18.dp, bottom = 16.dp),
        ) {
            Text(
                text = pkg.nameCn.ifEmpty { pkg.name },
                color = Tokens.Text,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
            )
            if (pkg.intro.isNotEmpty()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = pkg.intro,
                    color = Tokens.TextSecondary,
                    fontSize = 14.sp,
                    lineHeight = 22.4.sp,
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(text = "${pkg.books.size} 本", color = Tokens.TextMuted, fontSize = 13.sp)
                Box(
                    modifier = Modifier
                        .height(34.dp)
                        .clip(CircleShape)
                        .border(1.dp, Tokens.Primary, CircleShape)
                        .noRippleClickable(enabled = !addPending, onClick = onAdd)
                        .padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (addPending) "处理中…" else "收藏书单",
                        color = Tokens.Primary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }

        if (pkg.books.isEmpty()) {
            Empty(description = "书单暂时没有书籍")
        } else {
            Column(
                modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                pkg.books.forEach { book ->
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
                            .noRippleClickable { onBookClick(book.bookId) }
                            .padding(12.dp),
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
                            Text(
                                text = book.author + if (!book.gradeShowName.isNullOrEmpty()) " · ${book.gradeShowName}" else "",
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
