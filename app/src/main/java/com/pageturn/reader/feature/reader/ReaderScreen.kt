package com.pageturn.reader.feature.reader

import android.os.SystemClock
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldDecorator
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.pageturn.reader.R
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.Recommend
import com.pageturn.reader.app.Reader
import com.pageturn.reader.app.WordsBook
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.prefs.ReaderSettings
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ArticleDetail
import com.pageturn.reader.data.model.ArticleParagraph
import com.pageturn.reader.data.model.ArticleProblem
import com.pageturn.reader.data.model.ArticleSentence
import com.pageturn.reader.data.model.ArticleWord
import com.pageturn.reader.data.model.KnowledgeCard
import com.pageturn.reader.data.model.NoteItem
import com.pageturn.reader.data.model.WordDictResult
import com.pageturn.reader.designsystem.AppTextStyle
import com.pageturn.reader.designsystem.AppTightTextStyle
import com.pageturn.reader.designsystem.LocalDesignScale
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.AppFontFamily
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.ReaderBottomSheet
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.noRippleClickable
import kotlinx.coroutines.delay
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.roundToLong

private data class ReaderPalette(
    val bg: Color,
    val card: Color,
    val mintCard: Color,
    val selectedOption: Color,
    val text: Color,
    val secondary: Color,
    val muted: Color,
    val border: Color,
    val borderStrong: Color,
)

private fun paletteFor(dark: Boolean): ReaderPalette = if (dark) {
    ReaderPalette(
        bg = Color(0xFF16181C),
        card = Color(0xFF242930),
        mintCard = Color(0xFF143432),
        selectedOption = Color(0xFF143432),
        text = Color(0xFFE6E8EB),
        secondary = Color(0xFF9AA1AB),
        muted = Color(0xFF929CA8),
        border = Color(0xFF2A2E35),
        borderStrong = Color(0xFF3A3F48),
    )
} else {
    ReaderPalette(
        bg = Tokens.Bg,
        card = Tokens.BgSubtle,
        mintCard = Tokens.BgMint,
        selectedOption = Tokens.PrimarySoft,
        text = Tokens.Text,
        secondary = Tokens.TextSecondary,
        muted = Tokens.TextMuted,
        border = Tokens.Border,
        borderStrong = Tokens.BorderStrong,
    )
}

internal class ReadingTimer(
    private val clock: () -> Long = SystemClock::elapsedRealtime,
    private val onReport: (Long) -> Unit,
) {
    private var start: Long? = null

    fun resume() {
        if (start == null) start = clock()
    }

    fun flush() {
        val started = start ?: return
        val now = clock()
        val seconds = ((now - started) / 1000.0).roundToLong()
        start = now
        if (seconds >= 3) onReport(seconds)
    }

    fun pause() {
        flush()
        start = null
    }
}

@Composable
fun ReaderScreen(
    articleId: Long,
    bookId: Long,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    onReplace: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: ReaderViewModel = viewModel(key = "reader-$articleId-$bookId") {
        ReaderViewModel(graph, articleId, bookId)
    }
    val articleState by vm.articleState.collectAsStateWithLifecycle()
    val notesState by vm.notesState.collectAsStateWithLifecycle()
    val cardsState by vm.cardsState.collectAsStateWithLifecycle()
    val sheet by vm.sheet.collectAsStateWithLifecycle()
    val wordState by vm.wordState.collectAsStateWithLifecycle()
    val settings by vm.settings.collectAsStateWithLifecycle()
    val expandedSentences by vm.expandedSentences.collectAsStateWithLifecycle()
    val addedWords by vm.addedWords.collectAsStateWithLifecycle()
    val justDone by vm.justDone.collectAsStateWithLifecycle()
    val addWordPending by vm.addWordPending.collectAsStateWithLifecycle()
    val markDonePending by vm.markDonePending.collectAsStateWithLifecycle()
    val saveNotePending by vm.saveNotePending.collectAsStateWithLifecycle()
    val submitAnswerPending by vm.submitAnswerPending.collectAsStateWithLifecycle()
    val noteClearTick by vm.noteClearTick.collectAsStateWithLifecycle()
    val quizAnswers by vm.quizAnswers.collectAsStateWithLifecycle()
    val quizSubmitted by vm.quizSubmitted.collectAsStateWithLifecycle()
    val toast by vm.toast.collectAsStateWithLifecycle()

    SystemBarAppearance()
    val palette = paletteFor(settings.darkMode)
    val article = when (val state = articleState) {
        is QueryState.Success -> state.data
        is QueryState.Error -> state.data
        else -> null
    }

    DisposableEffect(vm) {
        onDispose { vm.resetTransientState() }
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    val service = graph.prefs.apiBase()
    val timer = remember(articleId, service) {
        ReadingTimer { seconds ->
            // Disposing a screen after a debug server switch must not credit the new reader.
            if (service == graph.prefs.apiBase()) vm.reportReadingTime(seconds)
        }
    }
    DisposableEffect(lifecycleOwner, timer, article?.articleId) {
        if (article == null) return@DisposableEffect onDispose {}
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> timer.resume()
                Lifecycle.Event.ON_PAUSE -> timer.pause()
                else -> {}
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) timer.resume()
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            timer.pause()
        }
    }
    LaunchedEffect(timer) {
        while (true) {
            delay(30_000)
            timer.flush()
        }
    }

    Box(modifier = modifier.fillMaxSize().background(palette.bg)) {
        Column(modifier = Modifier.fillMaxSize()) {
            ReaderTopBar(
                palette = palette,
                showTranslation = settings.showTranslation,
                starredCount = article?.userStarWords?.size ?: 0,
                onBack = onBack,
                onToggleTranslation = vm::toggleTranslation,
                onOpenWordsBook = { onNavigate(WordsBook) },
                onOpenSettings = vm::openSettings,
            )

            when (val state = articleState) {
                QueryState.Loading -> {
                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        Skeleton(rows = 5)
                    }
                }
                is QueryState.Error, is QueryState.Success -> {
                    val data = when (state) {
                        is QueryState.Success -> state.data
                        is QueryState.Error -> state.data
                        else -> null
                    }
                    if (data == null) {
                        if (state is QueryState.Error) {
                            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                                ErrorView(message = "文章加载失败", onRetry = vm::retryArticle)
                            }
                        } else {
                            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                                Empty(
                                    description = "文章不存在或已下架",
                                    action = {
                                        Box(
                                            modifier = Modifier
                                                .height(44.dp)
                                                .clip(CircleShape)
                                                .background(Tokens.Primary)
                                                .noRippleClickable { onNavigate(Recommend) }
                                                .padding(horizontal = 24.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = "返回首页",
                                                color = Color.White,
                                                fontSize = 15.sp,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                        }
                                    },
                                )
                            }
                        }
                    } else {
                        Column(modifier = Modifier.weight(1f).fillMaxWidth()) {
                            if (state is QueryState.Error) {
                                ErrorView(message = "文章加载失败", onRetry = vm::retryArticle)
                            }
                            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                                ReaderArticle(
                                    article = data,
                                    palette = palette,
                                    settings = settings,
                                    expandedSentences = expandedSentences,
                                    addedWords = addedWords,
                                    justDone = justDone,
                                    markDonePending = markDonePending,
                                    onWordClick = { word, sentence -> vm.openWord(word, sentence) },
                                    onToggleSentence = vm::toggleSentence,
                                    onOpenNotes = { sentenceId, text -> vm.openNotes(sentenceId, text) },
                                    onOpenQuiz = vm::openQuiz,
                                    onMarkDone = vm::markDone,
                                    onNavigate = onNavigate,
                                )
                            }
                        }
                        ReaderToolbar(
                            palette = palette,
                            onOpenToc = vm::openToc,
                            onOpenSettings = vm::openSettings,
                            onOpenNotes = { vm.openNotes() },
                        )
                    }
                }
            }
        }

        // 查词弹层
        val wordSheet = sheet as? ReaderSheet.Word
        ReaderBottomSheet(
            open = wordSheet != null,
            title = "查词",
            onClose = vm::closeSheet,
            toastMessage = toast,
            containerColor = palette.bg,
            titleColor = palette.text,
            secondaryColor = palette.secondary,
            handleColor = palette.borderStrong,
        ) {
            if (wordSheet != null) {
                WordSheetContent(
                    sheet = wordSheet,
                    wordState = wordState,
                    article = article,
                    cardsState = cardsState,
                    addedWords = addedWords,
                    addWordPending = addWordPending,
                    palette = palette,
                    onRetry = vm::retryWord,
                    onAddWord = vm::addWord,
                )
            }
        }

        // 阅读设置弹层
        ReaderBottomSheet(
            open = sheet is ReaderSheet.Settings,
            title = "阅读设置",
            onClose = vm::closeSheet,
            toastMessage = toast,
            containerColor = palette.bg,
            titleColor = palette.text,
            secondaryColor = palette.secondary,
            handleColor = palette.borderStrong,
        ) {
            SettingsSheetContent(
                settings = settings,
                palette = palette,
                onStepFontSize = vm::stepFontSize,
                onToggleTranslation = vm::toggleTranslation,
                onToggleDarkMode = vm::toggleDarkMode,
            )
        }

        // 笔记弹层
        val notesSheet = sheet as? ReaderSheet.Notes
        ReaderBottomSheet(
            open = notesSheet != null,
            title = if (notesSheet?.sentenceId != null) "句子笔记" else "我的笔记",
            onClose = vm::closeSheet,
            toastMessage = toast,
            containerColor = palette.bg,
            titleColor = palette.text,
            secondaryColor = palette.secondary,
            handleColor = palette.borderStrong,
        ) {
            NotesSheetContent(
                sheet = notesSheet,
                notesState = notesState,
                noteClearTick = noteClearTick,
                saveNotePending = saveNotePending,
                palette = palette,
                onRetry = vm::retryNotes,
                onSave = vm::saveNote,
                onDelete = vm::deleteNote,
            )
        }

        // 目录弹层
        ReaderBottomSheet(
            open = sheet is ReaderSheet.Toc,
            title = "目录",
            onClose = vm::closeSheet,
            toastMessage = toast,
            containerColor = palette.bg,
            titleColor = palette.text,
            secondaryColor = palette.secondary,
            handleColor = palette.borderStrong,
        ) {
            TocSheetContent(
                article = article,
                articleId = articleId,
                bookId = bookId,
                palette = palette,
                onSelectChapter = { chapterId, targetBookId ->
                    onReplace(Reader(chapterId, targetBookId))
                    vm.closeSheet()
                },
            )
        }

        // 答题弹层
        ReaderBottomSheet(
            open = sheet is ReaderSheet.Quiz,
            title = "文末答题",
            onClose = vm::closeSheet,
            toastMessage = toast,
            containerColor = palette.bg,
            titleColor = palette.text,
            secondaryColor = palette.secondary,
            handleColor = palette.borderStrong,
        ) {
            QuizSheetContent(
                article = article,
                answers = quizAnswers,
                submitted = quizSubmitted,
                submitPending = submitAnswerPending,
                palette = palette,
                onSelect = vm::selectAnswer,
                onSubmit = vm::submitQuiz,
                onClose = vm::closeSheet,
            )
        }

        ToastOverlay(message = toast)
    }
}

@Composable
private fun ReaderTopBar(
    palette: ReaderPalette,
    showTranslation: Boolean,
    starredCount: Int,
    onBack: () -> Unit,
    onToggleTranslation: () -> Unit,
    onOpenWordsBook: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .height(48.dp)
            .background(palette.bg)
            .padding(start = 4.dp, end = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Box(
            modifier = Modifier.size(36.dp).noRippleClickable(onClick = onBack),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                painter = painterResource(R.drawable.ic_back),
                contentDescription = "返回",
                tint = palette.text,
                modifier = Modifier.size(20.dp),
            )
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .clip(CircleShape)
                    .border(1.5.dp, if (showTranslation) Tokens.Primary else palette.text, CircleShape)
                    .noRippleClickable(onClick = onToggleTranslation),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "译",
                    color = if (showTranslation) Tokens.Primary else palette.text,
                    fontSize = 13.sp,
                    lineHeight = 13.sp,
                )
            }
            Box(
                modifier = Modifier.size(34.dp).noRippleClickable(onClick = onOpenWordsBook),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(22.dp)
                        .border(2.dp, Tokens.Primary, RoundedCornerShape(4.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "A",
                        color = Tokens.Primary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
                if (starredCount > 0) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .heightIn(min = 15.dp)
                            .widthIn(min = 15.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(Tokens.Primary)
                            .padding(horizontal = 3.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = starredCount.toString(),
                            color = Color.White,
                            fontSize = 10.sp,
                            lineHeight = 15.sp,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }
            Box(
                modifier = Modifier.size(36.dp).noRippleClickable(onClick = onOpenSettings),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    painter = painterResource(R.drawable.ic_reader_settings),
                    contentDescription = "阅读设置",
                    tint = palette.text,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

@Composable
private fun ReaderArticle(
    article: ArticleDetail,
    palette: ReaderPalette,
    settings: ReaderSettings,
    expandedSentences: Set<Long>,
    addedWords: Set<String>,
    justDone: Boolean,
    markDonePending: Boolean,
    onWordClick: (ArticleWord, ArticleSentence) -> Unit,
    onToggleSentence: (Long) -> Unit,
    onOpenNotes: (Long?, String?) -> Unit,
    onOpenQuiz: () -> Unit,
    onMarkDone: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    val done = article.isDone || justDone
    val chapters = article.book?.chapters ?: emptyList()
    val currentIndex = chapters.indexOfFirst { it.chapterId == article.articleId }
    val nextChapter = if (currentIndex >= 0) chapters.drop(currentIndex + 1).firstOrNull { it.isOnline } else null

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 24.dp),
    ) {
        item(key = "header") {
            Column(modifier = Modifier.fillMaxWidth()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = article.title,
                    color = palette.text,
                    style = AppTightTextStyle.copy(
                        fontSize = 28.sp,
                        fontWeight = FontWeight.Bold,
                        lineHeight = 35.sp,
                    ),
                )
                Spacer(modifier = Modifier.height(10.dp))
                if (article.author.isNotEmpty()) {
                    Text(
                        text = "作者：${article.author}",
                        color = palette.secondary,
                        fontSize = 13.sp,
                        lineHeight = 22.1.sp,
                    )
                }
                Text(
                    text = buildString {
                        append(article.wordsCount).append("词")
                        if (article.gradeShowName.isNotEmpty()) append(" · ").append(article.gradeShowName)
                    },
                    color = palette.secondary,
                    fontSize = 13.sp,
                    lineHeight = 22.1.sp,
                )
                Spacer(modifier = Modifier.height(28.dp))
            }
        }
        itemsIndexed(article.paragraphs, key = { index, paragraph -> "$index-${paragraph.id}" }) { index, paragraph ->
            ParagraphBlock(
                paragraph = paragraph,
                userStarWords = article.userStarWords,
                addedWords = addedWords,
                showTranslation = settings.showTranslation,
                expandedSentences = expandedSentences,
                fontSize = settings.fontSize,
                isLast = index == article.paragraphs.lastIndex,
                palette = palette,
                onWordClick = onWordClick,
                onToggleSentence = onToggleSentence,
                onOpenNotes = onOpenNotes,
            )
        }
        item(key = "end") {
            EndSection(
                article = article,
                done = done,
                nextChapterTitle = nextChapter?.let { it.chapterTitleCn.ifEmpty { it.chapterTitle } },
                nextChapterId = nextChapter?.chapterId,
                markDonePending = markDonePending,
                palette = palette,
                onOpenQuiz = onOpenQuiz,
                onMarkDone = onMarkDone,
                onNavigate = onNavigate,
            )
        }
    }
}

private class ParagraphSegment(
    val text: AnnotatedString,
    val inlineContent: Map<String, InlineTextContent>,
    val translation: String?,
    val starredRanges: List<TextRange>,
)

@Composable
private fun ParagraphBlock(
    paragraph: ArticleParagraph,
    userStarWords: List<String>,
    addedWords: Set<String>,
    showTranslation: Boolean,
    expandedSentences: Set<Long>,
    fontSize: Int,
    isLast: Boolean,
    palette: ReaderPalette,
    onWordClick: (ArticleWord, ArticleSentence) -> Unit,
    onToggleSentence: (Long) -> Unit,
    onOpenNotes: (Long?, String?) -> Unit,
) {
    val currentOnWord = rememberUpdatedState(onWordClick)
    val currentOnToggle = rememberUpdatedState(onToggleSentence)
    val currentOnNotes = rememberUpdatedState(onOpenNotes)
    // v2 的正文 font-size 写在 React 内联 style 里，postcss-pxtorem 不会转换，是原始 CSS px。
    // 这里除以 DesignDensity 的缩放系数，让 16px 字号与 1.9 行高按 v2 的 CSS px 渲染。
    val designScale = LocalDesignScale.current
    val contentFontSize = (fontSize / designScale).sp
    val contentLineHeight = (fontSize * 1.9f / designScale).sp

    // 只根据本段涉及到的句子/生词派生 key，展开一句译文不会让所有段落重建
    val paragraphSentenceIds = remember(paragraph) { paragraph.sentences.map { it.id }.toSet() }
    val paragraphExpanded = remember(expandedSentences, paragraphSentenceIds) {
        expandedSentences.filterTo(mutableSetOf()) { it in paragraphSentenceIds }
    }
    val paragraphWords = remember(paragraph) {
        paragraph.sentences.flatMap { s -> s.words.map { it.text.lowercase() } }.toSet()
    }
    val paragraphAdded = remember(addedWords, paragraphWords) {
        addedWords.filterTo(mutableSetOf()) { it in paragraphWords }
    }
    val segments = remember(
        paragraph,
        userStarWords,
        paragraphAdded,
        showTranslation,
        paragraphExpanded,
        palette.text,
        palette.secondary,
        palette.borderStrong,
    ) {
        buildParagraphSegments(
            paragraph = paragraph,
            userStarWords = userStarWords,
            addedWords = paragraphAdded,
            showTranslation = showTranslation,
            expanded = paragraphExpanded,
            textColor = palette.text,
            secondaryColor = palette.secondary,
            borderStrong = palette.borderStrong,
            onWord = { word, sentence -> currentOnWord.value(word, sentence) },
            onToggle = { id -> currentOnToggle.value(id) },
            onNotes = { id, text -> currentOnNotes.value(id, text) },
        )
    }

    // CSS 中最后一段的 margin-bottom:26px 会与 endSection 的 margin-top:32px 折叠，只保留 32px
    Column(modifier = Modifier.fillMaxWidth().padding(bottom = if (isLast) 0.dp else 26.dp)) {
        segments.forEach { segment ->
            if (segment.text.isNotEmpty()) {
                val textStyle = AppTextStyle.copy(
                    color = palette.text,
                    fontSize = contentFontSize,
                    lineHeight = contentLineHeight,
                    letterSpacing = (0.1f / designScale).sp,
                    fontFamily = FontFamily.Serif,
                )
                if (segment.starredRanges.isEmpty()) {
                    Text(
                        text = segment.text,
                        inlineContent = segment.inlineContent,
                        style = textStyle,
                    )
                } else {
                    // 对应 CSS .starred { text-decoration-color: primary; text-underline-offset: 3px }
                    var layoutResult by remember(segment.text) { mutableStateOf<TextLayoutResult?>(null) }
                    Box(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = segment.text,
                            inlineContent = segment.inlineContent,
                            style = textStyle,
                            onTextLayout = { layoutResult = it },
                        )
                        val layout = layoutResult
                        if (layout != null) {
                            Canvas(modifier = Modifier.matchParentSize()) {
                                // CSS text-underline-offset: 3px 是相对字体默认下划线位置（约基线下 0.09em）
                                // 的偏移，画在字母基线下方，而不是行盒底部。
                                val offsetPx = ((3f + fontSize * 0.09f) / designScale).dp.toPx()
                                val stroke = 1.dp.toPx()
                                for (range in segment.starredRanges) {
                                    var i = range.start
                                    while (i < range.end) {
                                        val line = layout.getLineForOffset(i)
                                        val firstBox = layout.getBoundingBox(i)
                                        var maxRight = firstBox.right
                                        var j = i + 1
                                        while (j < range.end && layout.getLineForOffset(j) == line) {
                                            val nextBox = layout.getBoundingBox(j)
                                            if (nextBox.right > maxRight) maxRight = nextBox.right
                                            j++
                                        }
                                        val y = layout.getLineBaseline(line) + offsetPx
                                        drawLine(
                                            color = Tokens.Primary,
                                            start = Offset(firstBox.left, y),
                                            end = Offset(maxRight, y),
                                            strokeWidth = stroke,
                                            cap = StrokeCap.Round,
                                        )
                                        i = j
                                    }
                                }
                            }
                        }
                    }
                }
            }
            segment.translation?.let { translation ->
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 4.dp, bottom = 16.dp)
                        .drawBehind {
                            drawRect(
                                color = Tokens.PrimaryTint,
                                topLeft = Offset.Zero,
                                size = Size(2.dp.toPx(), size.height),
                            )
                        }
                        .padding(start = 10.dp),
                ) {
                    Text(
                        text = translation,
                        color = palette.secondary,
                        fontSize = 13.sp,
                        lineHeight = 20.8.sp,
                        fontFamily = AppFontFamily,
                    )
                }
            }
        }
    }
}

private fun buildParagraphSegments(
    paragraph: ArticleParagraph,
    userStarWords: List<String>,
    addedWords: Set<String>,
    showTranslation: Boolean,
    expanded: Set<Long>,
    textColor: Color,
    secondaryColor: Color,
    borderStrong: Color,
    onWord: (ArticleWord, ArticleSentence) -> Unit,
    onToggle: (Long) -> Unit,
    onNotes: (Long, String) -> Unit,
): List<ParagraphSegment> {
    val segments = mutableListOf<ParagraphSegment>()
    var builder = AnnotatedString.Builder()
    var inline = linkedMapOf<String, InlineTextContent>()
    var starredRanges = mutableListOf<TextRange>()

    fun flush(translation: String?) {
        segments.add(ParagraphSegment(builder.toAnnotatedString(), inline, translation, starredRanges))
        builder = AnnotatedString.Builder()
        inline = linkedMapOf()
        starredRanges = mutableListOf()
    }

    fun addAction(placeholderId: String, label: String, onClick: () -> Unit) {
        inline[placeholderId] = InlineTextContent(
            Placeholder(
                width = 24.sp,
                height = 18.sp,
                placeholderVerticalAlign = PlaceholderVerticalAlign.TextCenter,
            ),
        ) {
            Row(
                modifier = Modifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Spacer(modifier = Modifier.width(4.dp))
                Box(
                    modifier = Modifier
                        .size(18.dp)
                        .clip(CircleShape)
                        .border(1.dp, borderStrong, CircleShape)
                        .noRippleClickable(onClick = onClick),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = label,
                        color = secondaryColor,
                        fontSize = 10.sp,
                        lineHeight = 10.sp,
                        fontFamily = AppFontFamily,
                    )
                }
                Spacer(modifier = Modifier.width(2.dp))
            }
        }
        builder.appendInlineContent(placeholderId, label)
    }

    for (sentence in paragraph.sentences) {
        for (word in sentence.words) {
            if (word.type == 1 || word.type == 2) {
                builder.append(word.text)
            } else {
                val lower = word.text.lowercase()
                val isKeyWord = word.exams.isNotEmpty()
                val starred = userStarWords.contains(lower) || addedWords.contains(lower)
                val style = SpanStyle(
                    color = if (isKeyWord) Tokens.Primary else textColor,
                )
                val link = LinkAnnotation.Clickable(
                    tag = "word-${word.id}",
                    styles = TextLinkStyles(style = style),
                    linkInteractionListener = { onWord(word, sentence) },
                )
                val start = builder.length
                builder.withLink(link) {
                    append(word.text)
                }
                if (starred) {
                    starredRanges.add(TextRange(start, builder.length))
                }
            }
        }
        addAction("trans-${sentence.id}", "译") { onToggle(sentence.id) }
        addAction("note-${sentence.id}", "记") { onNotes(sentence.id, sentence.text) }

        val showTrans = showTranslation || expanded.contains(sentence.id)
        if (showTrans && sentence.translate.isNotEmpty()) {
            flush(sentence.translate)
        }
    }
    if (builder.length > 0) {
        flush(null)
    } else if (segments.isEmpty()) {
        segments.add(ParagraphSegment(AnnotatedString(""), emptyMap(), null, emptyList()))
    }
    return segments
}

@Composable
private fun EndSection(
    article: ArticleDetail,
    done: Boolean,
    nextChapterTitle: String?,
    nextChapterId: Long?,
    markDonePending: Boolean,
    palette: ReaderPalette,
    onOpenQuiz: () -> Unit,
    onMarkDone: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Spacer(modifier = Modifier.height(32.dp))
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border))
        Spacer(modifier = Modifier.height(20.dp))
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (article.problems.isNotEmpty()) {
                OutlineButton(text = if (done) "查看题目" else "回答文末题目", onClick = onOpenQuiz)
            }
            if (!done) {
                PrimaryButton(
                    text = if (markDonePending) "提交中…" else "完成阅读",
                    enabled = !markDonePending,
                    onClick = onMarkDone,
                )
            } else {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(Tokens.RadiusLg))
                        .background(palette.mintCard)
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "已完成阅读",
                        color = Tokens.Primary,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (nextChapterId != null) {
                            PrimaryButton(
                                text = "下一篇：${nextChapterTitle.orEmpty()}",
                                enabled = true,
                                onClick = { onNavigate(Reader(nextChapterId, article.bookId)) },
                            )
                        }
                        OutlineButton(text = "返回首页", onClick = { onNavigate(Recommend) })
                    }
                }
            }
        }
    }
}

@Composable
private fun PrimaryButton(
    text: String,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(44.dp)
            .alpha(if (enabled) 1f else 0.55f)
            .clip(CircleShape)
            .background(Tokens.Primary)
            .noRippleClickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = text, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun OutlineButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(44.dp)
            .clip(CircleShape)
            .border(1.dp, Tokens.Primary, CircleShape)
            .noRippleClickable(onClick = onClick)
            .padding(horizontal = 24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = text, color = Tokens.Primary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun ReaderToolbar(
    palette: ReaderPalette,
    onOpenToc: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenNotes: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.bg)
            .navigationBarsPadding(),
    ) {
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border))
        Row(
            modifier = Modifier.fillMaxWidth().height(52.dp),
            horizontalArrangement = Arrangement.SpaceAround,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ToolButton(onClick = onOpenToc) {
                Icon(
                    painter = painterResource(R.drawable.ic_reader_toc),
                    contentDescription = "目录",
                    tint = palette.text,
                    modifier = Modifier.size(20.dp),
                )
            }
            ToolButton(onClick = onOpenSettings) {
                Text(
                    text = "A",
                    color = palette.text,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            ToolButton(onClick = onOpenNotes) {
                Icon(
                    painter = painterResource(R.drawable.ic_reader_note),
                    contentDescription = "我的笔记",
                    tint = palette.text,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

@Composable
private fun ToolButton(onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(
        modifier = Modifier.size(64.dp, 44.dp).noRippleClickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}

@Composable
private fun SheetHint(text: String, palette: ReaderPalette) {
    Box(modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp), contentAlignment = Alignment.Center) {
        Text(text = text, color = palette.secondary, fontSize = 14.sp, textAlign = TextAlign.Center)
    }
}

@Composable
private fun SheetHintWithRetry(text: String, palette: ReaderPalette, onRetry: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text = text, color = palette.secondary, fontSize = 14.sp)
        Text(
            text = "重试",
            color = Tokens.Primary,
            fontSize = 13.sp,
            modifier = Modifier.noRippleClickable(onClick = onRetry).padding(horizontal = 4.dp),
        )
    }
}

@Composable
private fun ContextBox(label: String, english: String, chinese: String?, palette: ReaderPalette) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Tokens.RadiusMd))
            .background(palette.card)
            .padding(12.dp),
    ) {
        Text(text = label, color = palette.muted, fontSize = 11.sp)
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = english,
            color = palette.text,
            fontSize = 14.sp,
            lineHeight = 22.4.sp,
            fontFamily = FontFamily.Serif,
        )
        if (!chinese.isNullOrEmpty()) {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = chinese,
                color = palette.secondary,
                fontSize = 13.sp,
                lineHeight = 19.5.sp,
            )
        }
    }
}

@Composable
private fun WordSheetContent(
    sheet: ReaderSheet.Word,
    wordState: QueryState<WordDictResult>,
    article: ArticleDetail?,
    cardsState: QueryState<List<KnowledgeCard>>,
    addedWords: Set<String>,
    addWordPending: Boolean,
    palette: ReaderPalette,
    onRetry: () -> Unit,
    onAddWord: (WordDictResult) -> Unit,
) {
    when (wordState) {
        QueryState.Loading -> SheetHint("查询中…", palette)
        is QueryState.Error -> SheetHintWithRetry("查询失败", palette, onRetry)
        is QueryState.Success -> {
            val dict = wordState.data
            val lower = sheet.word.lowercase()
            val isStarred = (article?.userStarWords?.contains(lower) == true) || addedWords.contains(lower)
            val matchedCard = (cardsState as? QueryState.Success)?.data
                ?.firstOrNull { it.name.lowercase() == lower }
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = dict.word,
                        color = palette.text,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    if (dict.phonetic.isNotEmpty()) {
                        Text(text = dict.phonetic, color = palette.secondary, fontSize = 15.sp)
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    dict.means.forEach { mean ->
                        Text(
                            text = mean.type + mean.means,
                            color = palette.text,
                            fontSize = 15.sp,
                            lineHeight = 22.5.sp,
                        )
                    }
                }
                if (matchedCard != null) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(Tokens.RadiusMd))
                            .background(palette.mintCard)
                            .padding(12.dp),
                    ) {
                        Text(
                            text = matchedCard.translate,
                            color = Tokens.Primary,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = matchedCard.explain,
                            color = palette.secondary,
                            fontSize = 13.sp,
                            lineHeight = 20.8.sp,
                        )
                    }
                }
                if (sheet.sentence.isNotEmpty()) {
                    ContextBox(
                        label = "例句",
                        english = sheet.sentence,
                        chinese = sheet.sentenceTranslate,
                        palette = palette,
                    )
                }
                PrimaryButton(
                    text = when {
                        isStarred -> "已加入单词本"
                        addWordPending -> "加入中…"
                        else -> "加入生词本"
                    },
                    enabled = !isStarred && !addWordPending,
                    onClick = { onAddWord(dict) },
                )
            }
        }
    }
}

@Composable
private fun SettingsSheetContent(
    settings: ReaderSettings,
    palette: ReaderPalette,
    onStepFontSize: (Int) -> Unit,
    onToggleTranslation: () -> Unit,
    onToggleDarkMode: () -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        SettingRow(palette = palette, showDivider = true) {
            Text(text = "字号", color = palette.text, fontSize = 15.sp)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                StepButton(text = "A-", palette = palette, enabled = settings.fontSize > 14) {
                    onStepFontSize(-1)
                }
                Text(
                    text = settings.fontSize.toString(),
                    color = palette.text,
                    fontSize = 15.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.widthIn(min = 24.dp),
                )
                StepButton(text = "A+", palette = palette, enabled = settings.fontSize < 24) {
                    onStepFontSize(1)
                }
            }
        }
        SettingRow(palette = palette, showDivider = true) {
            Text(text = "显示译文", color = palette.text, fontSize = 15.sp)
            ReaderSwitch(checked = settings.showTranslation, onToggle = onToggleTranslation)
        }
        SettingRow(palette = palette, showDivider = false) {
            Text(text = "夜间模式", color = palette.text, fontSize = 15.sp)
            ReaderSwitch(checked = settings.darkMode, onToggle = onToggleDarkMode)
        }
    }
}

@Composable
private fun SettingRow(
    palette: ReaderPalette,
    showDivider: Boolean,
    content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            content = content,
        )
        if (showDivider) {
            Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border))
        }
    }
}

@Composable
private fun StepButton(text: String, palette: ReaderPalette, enabled: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .height(32.dp)
            .alpha(if (enabled) 1f else 0.4f)
            .clip(CircleShape)
            .border(1.dp, palette.borderStrong, CircleShape)
            .noRippleClickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = text, color = palette.text, fontSize = 14.sp)
    }
}

@Composable
private fun ReaderSwitch(checked: Boolean, onToggle: () -> Unit) {
    val offset by animateDpAsState(
        targetValue = if (checked) 18.dp else 0.dp,
        animationSpec = tween(durationMillis = 200),
        label = "switch",
    )
    Box(
        modifier = Modifier
            .size(44.dp, 26.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(if (checked) Tokens.Primary else Color(0xFFD9DDE2))
            .noRippleClickable(onClick = onToggle),
    ) {
        Box(
            modifier = Modifier
                .offset(x = 3.dp + offset, y = 3.dp)
                .size(20.dp)
                .clip(CircleShape)
                .background(Color.White),
        )
    }
}

@Composable
private fun NotesSheetContent(
    sheet: ReaderSheet.Notes?,
    notesState: QueryState<List<NoteItem>>,
    noteClearTick: Int,
    saveNotePending: Boolean,
    palette: ReaderPalette,
    onRetry: () -> Unit,
    onSave: (String) -> Unit,
    onDelete: (Long) -> Unit,
) {
    // 笔记输入交给 Compose TextFieldState（避免拼音输入法丢字），500 字上限用 InputTransformation
    val inputState = rememberTextFieldState()
    LaunchedEffect(noteClearTick) {
        if (noteClearTick > 0 && inputState.text.isNotEmpty()) inputState.clearText()
    }
    val noteContent = inputState.text.toString()
    Column(modifier = Modifier.fillMaxWidth()) {
        val sentenceText = sheet?.sentenceText
        if (!sentenceText.isNullOrEmpty()) {
            ContextBox(label = "选中句子", english = sentenceText, chinese = null, palette = palette)
        }
        val notes = (notesState as? QueryState.Success)?.data ?: (notesState as? QueryState.Error)?.data
        when (notesState) {
            QueryState.Loading -> SheetHint("加载中…", palette)
            is QueryState.Error -> {
                SheetHintWithRetry("笔记加载失败", palette, onRetry)
                if (!notes.isNullOrEmpty()) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        notes.forEach { note ->
                            NoteRow(note = note, palette = palette, onDelete = onDelete)
                        }
                    }
                }
            }
            is QueryState.Success -> {
                val current = notes ?: emptyList()
                if (current.isEmpty()) {
                    SheetHint("还没有笔记", palette)
                } else {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        current.forEach { note ->
                            NoteRow(note = note, palette = palette, onDelete = onDelete)
                        }
                    }
                }
            }
        }
        Column(
            modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            BasicTextField(
                state = inputState,
                inputTransformation = InputTransformation.maxLength(500),
                textStyle = AppTextStyle.copy(
                    color = palette.text,
                    fontSize = 14.sp,
                    lineHeight = 21.sp,
                ),
                cursorBrush = SolidColor(Tokens.Primary),
                modifier = Modifier.fillMaxWidth(),
                decorator = TextFieldDecorator { innerTextField ->
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 84.dp)
                            .clip(RoundedCornerShape(Tokens.RadiusMd))
                            .border(1.dp, palette.borderStrong, RoundedCornerShape(Tokens.RadiusMd))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                    ) {
                        if (noteContent.isEmpty()) {
                            Text(
                                text = "写下你的笔记…",
                                color = palette.muted,
                                fontSize = 14.sp,
                                lineHeight = 21.sp,
                            )
                        }
                        innerTextField()
                    }
                },
            )
            PrimaryButton(
                text = if (saveNotePending) "保存中…" else "保存笔记",
                enabled = noteContent.trim().isNotEmpty() && !saveNotePending,
                onClick = { onSave(noteContent) },
            )
        }
    }
}

@Composable
private fun NoteRow(note: NoteItem, palette: ReaderPalette, onDelete: (Long) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Tokens.RadiusMd))
            .background(palette.card)
            .padding(12.dp),
    ) {
        Text(
            text = note.content,
            color = palette.text,
            fontSize = 14.sp,
            lineHeight = 22.4.sp,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(text = note.createdAt, color = palette.muted, fontSize = 11.sp)
            Text(
                text = "删除",
                color = Tokens.Primary,
                fontSize = 13.sp,
                modifier = Modifier.noRippleClickable { onDelete(note.id) },
            )
        }
    }
}

@Composable
private fun TocSheetContent(
    article: ArticleDetail?,
    articleId: Long,
    bookId: Long,
    palette: ReaderPalette,
    onSelectChapter: (Long, Long) -> Unit,
) {
    val chapters = article?.book?.chapters ?: emptyList()
    val targetBookId = article?.bookId ?: bookId
    Column(modifier = Modifier.fillMaxWidth()) {
        article?.book?.let { book ->
            Text(
                text = "${book.nameCn.ifEmpty { book.name }} · ${chapters.size} 章",
                color = palette.secondary,
                fontSize = 13.sp,
                modifier = Modifier.padding(bottom = 8.dp),
            )
        }
        if (chapters.isEmpty()) {
            SheetHint("暂无目录", palette)
        } else {
            Column(modifier = Modifier.fillMaxWidth()) {
                chapters.forEach { chapter ->
                    val active = chapter.chapterId == articleId
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .alpha(if (chapter.isOnline) 1f else 0.4f),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .noRippleClickable(enabled = chapter.isOnline) {
                                    onSelectChapter(chapter.chapterId, targetBookId)
                                }
                                .padding(vertical = 12.dp, horizontal = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text(
                                text = chapter.chapterNum.toString(),
                                color = Tokens.TextMuted,
                                fontSize = 12.sp,
                                modifier = Modifier.width(24.dp),
                            )
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = chapter.chapterTitleCn.ifEmpty { chapter.chapterTitle },
                                    color = if (active) Tokens.Primary else palette.text,
                                    fontSize = 14.sp,
                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                )
                                if (chapter.chapterTitle.isNotEmpty() && chapter.chapterTitleCn.isNotEmpty()) {
                                    Text(
                                        text = chapter.chapterTitle,
                                        color = palette.secondary,
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border))
                    }
                }
            }
        }
    }
}

@Composable
private fun QuizSheetContent(
    article: ArticleDetail?,
    answers: Map<Long, Int>,
    submitted: Boolean,
    submitPending: Boolean,
    palette: ReaderPalette,
    onSelect: (Long, Int) -> Unit,
    onSubmit: (List<Pair<Long, Int>>) -> Unit,
    onClose: () -> Unit,
) {
    if (article == null || article.problems.isEmpty()) {
        SheetHint("本文暂无题目", palette)
        return
    }
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        article.problems.forEachIndexed { qIndex, problem ->
            QuestionBlock(
                index = qIndex,
                problem = problem,
                selected = answers[problem.id],
                submitted = submitted,
                palette = palette,
                onSelect = { optionIndex -> onSelect(problem.id, optionIndex) },
            )
        }
        if (!submitted) {
            val allAnswered = article.problems.all { answers.containsKey(it.id) }
            PrimaryButton(
                text = if (submitPending) "提交中…" else "提交答案",
                enabled = !submitPending && allAnswered,
                onClick = {
                    onSubmit(article.problems.map { it.id to (answers[it.id] ?: -1) })
                },
            )
        } else {
            PrimaryButton(text = "完成", enabled = true, onClick = onClose)
        }
    }
}

@Composable
private fun QuestionBlock(
    index: Int,
    problem: ArticleProblem,
    selected: Int?,
    submitted: Boolean,
    palette: ReaderPalette,
    onSelect: (Int) -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = "${index + 1}. ${problem.title}",
            color = palette.text,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            lineHeight = 22.5.sp,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            problem.options.forEachIndexed { oIndex, option ->
                val chosen = selected == oIndex
                val borderColor: Color
                val bgColor: Color
                val textColor: Color
                if (submitted) {
                    when {
                        option.isRight -> {
                            borderColor = Tokens.Primary
                            bgColor = palette.selectedOption
                            textColor = Tokens.Primary
                        }
                        chosen -> {
                            borderColor = Tokens.Danger
                            bgColor = Color(0xFFFDECEB)
                            textColor = Tokens.Danger
                        }
                        else -> {
                            borderColor = palette.borderStrong
                            bgColor = Color.Transparent
                            textColor = palette.text
                        }
                    }
                } else if (chosen) {
                    borderColor = Tokens.Primary
                    bgColor = palette.selectedOption
                    textColor = palette.text
                } else {
                    borderColor = palette.borderStrong
                    bgColor = Color.Transparent
                    textColor = palette.text
                }
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(Tokens.RadiusMd))
                        .background(bgColor)
                        .border(1.dp, borderColor, RoundedCornerShape(Tokens.RadiusMd))
                        .noRippleClickable(enabled = !submitted) { onSelect(oIndex) }
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                ) {
                    Text(
                        text = "${'A' + oIndex}. ${option.text}",
                        color = textColor,
                        fontSize = 14.sp,
                        lineHeight = 21.sp,
                    )
                }
            }
        }
        if (submitted && problem.analysis.isNotEmpty()) {
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "解析：${problem.analysis}",
                color = palette.secondary,
                fontSize = 13.sp,
                lineHeight = 20.8.sp,
            )
        }
    }
}
