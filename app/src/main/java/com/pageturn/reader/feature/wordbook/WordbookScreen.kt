package com.pageturn.reader.feature.wordbook

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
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
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.Recommend
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.StarWord
import com.pageturn.reader.data.model.StarWordsData
import com.pageturn.reader.data.model.WordStatistic
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun WordbookScreen(
    onBack: () -> Unit,
    onNavigate: (com.pageturn.reader.app.AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: WordbookViewModel = viewModel { WordbookViewModel(graph) }
    val wordsState by vm.wordsState.collectAsStateWithLifecycle()
    val selecting by vm.selecting.collectAsStateWithLifecycle()
    val selected by vm.selected.collectAsStateWithLifecycle()
    val batchPending by vm.batchPending.collectAsStateWithLifecycle()
    val toast by vm.toast.collectAsStateWithLifecycle()

    SystemBarAppearance()
    val data = (wordsState as? QueryState.Success)?.data
    val words = data?.starWordsList ?: emptyList()

    Box(modifier = modifier.fillMaxSize().background(Tokens.Bg)) {
        Column(modifier = Modifier.fillMaxSize().navigationBarsPadding()) {
            NavBar(title = "单词本", onBack = onBack)
            when (val state = wordsState) {
                QueryState.Loading -> Skeleton(rows = 4)
                is QueryState.Error -> ErrorView(onRetry = vm::retry)
                is QueryState.Success -> {
                    val successData = state.data
                    val sheetWords = successData.starWordsList
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        contentPadding = PaddingValues(bottom = 90.dp),
                    ) {
                        item(key = "wordbook-hero") { Hero(successData) }
                        item(key = "sheet-header") {
                            WordSheetHeader(
                                words = sheetWords,
                                selecting = selecting,
                                onToggleSelecting = vm::toggleSelecting,
                            )
                            if (sheetWords.isEmpty()) {
                                WordSheetEmpty(onGoRead = { onNavigate(Recommend) })
                            }
                        }
                        itemsIndexed(sheetWords, key = { index, item -> "word-${item.id}-${item.word}-$index" }) { _, item ->
                            Box(
                                modifier = Modifier.wordSheetFrame(topRounded = false)
                                    .padding(horizontal = 16.dp),
                            ) {
                                WordRow(
                                    item = item,
                                    selecting = selecting,
                                    checked = selected.contains(item.word),
                                    onToggle = { vm.toggleWord(item.word) },
                                )
                            }
                        }
                        if (sheetWords.isNotEmpty()) {
                            item(key = "sheet-hint") { WordSheetHint() }
                        }
                    }
                }
            }
        }

        if (words.isNotEmpty()) {
            WordbookFooter(
                selecting = selecting,
                selectedCount = selected.size,
                batchPending = batchPending,
                onRemoveSelected = vm::removeSelected,
                onCollect = { vm.showToast("单词巩固暂未开放，继续阅读收集单词吧") },
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }

        ToastOverlay(message = toast)
    }
}

@Composable
private fun Hero(data: StarWordsData) {
    val stats: WordStatistic = data.statisticOverall
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(
                Brush.verticalGradient(
                    0f to Color(0xFFDFF7F4),
                    0.7f to Color(0xFFEAFAF8),
                    1f to Color.White,
                ),
            )
            .padding(start = 24.dp, end = 24.dp, top = 20.dp, bottom = 28.dp),
    ) {
        Box(
            modifier = Modifier.align(Alignment.CenterHorizontally).size(220.dp, 122.dp),
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val scale = minOf(size.width / 200f, size.height / 112f)
                val ox = (size.width - 200f * scale) / 2f
                val arcSize = 172f * scale
                drawArc(
                    color = Color.White.copy(alpha = 0.88f),
                    startAngle = 180f,
                    sweepAngle = 180f,
                    useCenter = false,
                    topLeft = Offset(ox + 14f * scale, 16f * scale),
                    size = Size(arcSize, arcSize),
                    style = Stroke(width = 9f * scale, cap = StrokeCap.Round),
                )
            }
            Column(
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(text = "收藏单词数", color = Tokens.Text, fontSize = 14.sp)
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = data.starWordsCount.toString(),
                    color = Tokens.Text,
                    fontSize = 42.sp,
                    fontWeight = FontWeight.Bold,
                    lineHeight = 42.sp,
                    fontFamily = FontFamily.Serif,
                )
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LegendItem("已巩固", stats.learned, Tokens.Primary)
            Spacer(modifier = Modifier.width(28.dp))
            LegendItem("巩固中", stats.learning, Color(0xFF8FE0D9))
            Spacer(modifier = Modifier.width(28.dp))
            LegendItem("未巩固", stats.notLearned, Color(0xFFE6E9ED))
        }
    }
}

@Composable
private fun LegendItem(label: String, count: Long, dotColor: Color) {
    Box {
        Column(
            modifier = Modifier.padding(start = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(text = label, color = Tokens.TextSecondary, fontSize = 12.sp)
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = count.toString(),
                color = Tokens.Text,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Serif,
            )
        }
        Box(
            modifier = Modifier
                .align(Alignment.TopStart)
                .offset(y = 5.dp)
                .size(7.dp)
                .clip(CircleShape)
                .background(dotColor),
        )
    }
}

private fun Modifier.wordSheetFrame(topRounded: Boolean): Modifier = this
    .padding(horizontal = 12.dp)
    .then(
        if (topRounded) Modifier.clip(RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)) else Modifier,
    )
    .background(Tokens.Bg)
    .drawBehind {
        val stroke = 1.dp.toPx()
        val r = 16.dp.toPx()
        val borderColor = Color(0xFFE6F4F3)
        val w = size.width
        val h = size.height
        val half = stroke / 2f
        if (topRounded) {
            drawLine(borderColor, Offset(half, h), Offset(half, r), stroke)
            drawArc(
                color = borderColor,
                startAngle = 180f,
                sweepAngle = 90f,
                useCenter = false,
                topLeft = Offset(half, half),
                size = Size(r * 2, r * 2),
                style = Stroke(stroke),
            )
            drawLine(borderColor, Offset(r, half), Offset(w - r, half), stroke)
            drawArc(
                color = borderColor,
                startAngle = 270f,
                sweepAngle = 90f,
                useCenter = false,
                topLeft = Offset(w - half - r * 2, half),
                size = Size(r * 2, r * 2),
                style = Stroke(stroke),
            )
            drawLine(borderColor, Offset(w - half, r), Offset(w - half, h), stroke)
        } else {
            drawLine(borderColor, Offset(half, 0f), Offset(half, h), stroke)
            drawLine(borderColor, Offset(w - half, 0f), Offset(w - half, h), stroke)
        }
    }

@Composable
private fun WordSheetHeader(
    words: List<StarWord>,
    selecting: Boolean,
    onToggleSelecting: () -> Unit,
) {
    Column(
        modifier = Modifier.wordSheetFrame(topRounded = true)
            .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp))
                    .background(Tokens.BgMint)
                    .padding(horizontal = 14.dp, vertical = 6.dp),
            ) {
                Text(text = "单词列表", color = Tokens.Text, fontSize = 14.sp)
            }
            if (words.isNotEmpty()) {
                Text(
                    text = if (selecting) "取消" else "移除",
                    color = Tokens.Text,
                    fontSize = 13.sp,
                    modifier = Modifier.noRippleClickable(onClick = onToggleSelecting).padding(horizontal = 8.dp, vertical = 4.dp),
                )
            }
        }
    }
}

@Composable
private fun WordSheetEmpty(onGoRead: () -> Unit) {
    Column(
        modifier = Modifier.wordSheetFrame(topRounded = false)
            .padding(start = 16.dp, end = 16.dp, bottom = 8.dp),
    ) {
        Empty(
            description = "还没有收藏的单词，去阅读中查词加入吧",
            action = {
                // 与 v2 实际渲染一致：.primaryButton width:100% 落在收缩的 .action 里，按钮跟随文字宽度呈圆形
                Box(
                    modifier = Modifier
                        .height(48.dp)
                        .clip(RoundedCornerShape(24.dp))
                        .background(Tokens.Primary)
                        .noRippleClickable(onClick = onGoRead),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "去阅读",
                        color = Color.White,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            },
        )
    }
}

@Composable
private fun WordSheetHint() {
    Column(
        modifier = Modifier.wordSheetFrame(topRounded = false)
            .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 16.dp),
    ) {
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))
        Spacer(modifier = Modifier.height(14.dp))
        Text(
            text = "列表仅展示500词，更多单词请前往【单词巩固】科学复习吧",
            color = Tokens.TextSecondary,
            fontSize = 12.sp,
            lineHeight = 19.2.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun WordRow(item: StarWord, selecting: Boolean, checked: Boolean, onToggle: () -> Unit) {
    val translation = item.means
        .map { "${it.type}${it.means}" }
        .filter { it.isNotEmpty() }
        .joinToString("；")
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .noRippleClickable(enabled = selecting, onClick = onToggle)
                .padding(vertical = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (selecting) {
                SelectionCheckbox(checked)
            }
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = item.word,
                        color = Tokens.Text,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    if (item.phonetic.isNotEmpty()) {
                        Text(text = item.phonetic, color = Tokens.TextSecondary, fontSize = 15.sp)
                    }
                }
                if (translation.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = translation,
                        color = Tokens.Text,
                        fontSize = 15.sp,
                        lineHeight = 22.5.sp,
                    )
                }
            }
        }
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))
    }
}

@Composable
private fun SelectionCheckbox(checked: Boolean) {
    Box(
        modifier = Modifier
            .padding(top = 4.dp)
            .size(18.dp)
            .clip(CircleShape)
            .then(
                if (checked) {
                    Modifier.background(Tokens.Primary).border(1.5.dp, Tokens.Primary, CircleShape)
                } else {
                    Modifier.border(1.5.dp, Tokens.BorderStrong, CircleShape)
                },
            )
            .drawBehind {
                if (checked) {
                    drawCircle(
                        color = Color.White,
                        radius = size.minDimension / 2f - 1.5.dp.toPx() - 1.5.dp.toPx(),
                        style = Stroke(width = 3.dp.toPx()),
                    )
                }
            },
    )
}

@Composable
private fun WordbookFooter(
    selecting: Boolean,
    selectedCount: Int,
    batchPending: Boolean,
    onRemoveSelected: () -> Unit,
    onCollect: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val enabled = if (selecting) !batchPending && selectedCount > 0 else true
    val text = if (selecting) {
        if (batchPending) "移除中…" else "移除选中 ($selectedCount)"
    } else {
        "单词巩固"
    }
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(
                Brush.verticalGradient(
                    0f to Color.White.copy(alpha = 0f),
                    0.3f to Color.White,
                    1f to Color.White,
                ),
            )
            .navigationBarsPadding()
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
                .alpha(if (enabled) 1f else 0.5f)
                .clip(RoundedCornerShape(24.dp))
                .background(Tokens.Primary)
                .noRippleClickable(enabled = enabled) {
                    if (selecting) onRemoveSelected() else onCollect()
                },
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = text,
                color = Color.White,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}
