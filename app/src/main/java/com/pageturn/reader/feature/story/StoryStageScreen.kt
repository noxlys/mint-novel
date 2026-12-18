package com.pageturn.reader.feature.story

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.pageturn.reader.R
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.StoryStage
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ArticleParagraph
import com.pageturn.reader.data.model.StoryArticle
import com.pageturn.reader.data.model.StoryEnding
import com.pageturn.reader.data.model.StoryOption
import com.pageturn.reader.data.model.StorySummary
import com.pageturn.reader.designsystem.AppTextStyle
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.AppFontFamily
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.noRippleClickable

private val StageBg = Color(0xFF0C1A24)
private val StagePanelText = Color(0xFF162833)
private val StagePrimaryDark = Color(0xFF0D2A28)

@Composable
fun StoryStageScreen(
    articleId: Long,
    bookIdParam: Long,
    pageIdParam: Long?,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    onGoCatalogue: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: StoryStageViewModel = viewModel(key = "stage-$articleId-${pageIdParam ?: ""}") {
        StoryStageViewModel(graph, articleId, bookIdParam, pageIdParam)
    }
    val articleState by vm.articleState.collectAsStateWithLifecycle()
    val pathState by vm.pathState.collectAsStateWithLifecycle()
    val runState by vm.runState.collectAsStateWithLifecycle()
    val engineState by vm.engineState.collectAsStateWithLifecycle()
    val summaryState by vm.summaryState.collectAsStateWithLifecycle()
    val replayPending by vm.replayPending.collectAsStateWithLifecycle()
    val toast by vm.toast.collectAsStateWithLifecycle()
    val bookId by vm.bookId.collectAsStateWithLifecycle()
    val apiBase = graph.prefs.apiBase()
    val inSummary = (articleState as? QueryState.Success)?.data?.let { engineState.showSummary } == true
    SystemBarAppearance()

    // 触发 run-state 查询（与 React 版请求一致）
    runState.hashCode()

    LaunchedEffect(Unit) {
        vm.navigation.collect { nav ->
            onNavigate(StoryStage(articleId = nav.articleId, pageId = nav.pageId))
        }
    }

    val article = (articleState as? QueryState.Success)?.data
    val initializing = article != null && pathState is QueryState.Loading && engineState.currentPageId == null

    when {
        articleState is QueryState.Loading || initializing -> {
            Box(modifier = modifier.fillMaxSize().background(StageBg).statusBarsPadding()) {
                Column(modifier = Modifier.fillMaxWidth().padding(top = 60.dp)) {
                    Skeleton(rows = 4)
                }
            }
            return
        }
        articleState is QueryState.Error -> {
            Box(modifier = modifier.fillMaxSize().background(StageBg).statusBarsPadding()) {
                Column(modifier = Modifier.fillMaxWidth().padding(top = 60.dp)) {
                    ErrorView(message = "故事加载失败", onRetry = vm::retryArticle)
                }
            }
            return
        }
        article == null -> {
            Box(modifier = modifier.fillMaxSize().background(StageBg).statusBarsPadding()) {
                Column(modifier = Modifier.fillMaxWidth().padding(top = 60.dp)) {
                    Empty(description = "故事不存在或已下架")
                }
            }
            return
        }
    }

    val currentPage = StoryEngine.currentPage(article, engineState)
    val currentItem = StoryEngine.currentItem(article, engineState)
    val currentDialogue = if (currentItem?.kind == "dialogue") {
        currentItem.dialogues?.getOrNull(engineState.dialogueIndex) ?: currentItem.dialogues?.firstOrNull()
    } else {
        null
    }

    if (engineState.showSummary) {
        SummaryPage(
            article = article,
            summaryState = summaryState,
            replayPending = replayPending,
            toast = toast,
            onBack = { onGoCatalogue(bookId) },
            onRetrySummary = vm::retrySummary,
            onReplay = vm::replay,
            onGoCatalogue = { onGoCatalogue(bookId) },
            modifier = modifier,
        )
        return
    }

    if (currentItem?.kind == "ending") {
        val ending = currentItem.ending ?: StoryEnding("", "", "")
        EndingPage(
            article = article,
            ending = ending,
            toast = toast,
            onBack = onBack,
            onShare = { vm.showToast("分享功能暂未开放") },
            onContinue = vm::continueAfterEnding,
            modifier = modifier,
        )
        return
    }

    val bgImage = currentDialogue?.bgImg?.takeIf { it.isNotEmpty() } ?: (currentItem?.bgImg ?: "")
    val bgUrl = if (bgImage.isNotEmpty()) AssetUrls.resolve(bgImage, apiBase) else ""

    Box(modifier = modifier.fillMaxSize().background(StageBg)) {
        // WebView 的 100dvh 不包含状态栏与导航栏：把所有页面内容约束在两者之间，背景图裁切也与网页一致。
        Box(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            if (bgUrl.isNotEmpty()) {
                AsyncImage(
                    model = bgUrl,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Box(
                    modifier = Modifier.fillMaxSize().drawBehind {
                        drawRect(
                            brush = Brush.verticalGradient(
                                0f to Color(0xFF102433),
                                0.55f to Color(0xFF0C1A24),
                                1f to Color(0xFF07121A),
                            ),
                        )
                        drawRect(
                            brush = Brush.radialGradient(
                                colors = listOf(Color(0x47FFE296), Color.Transparent),
                                center = Offset(size.width * 0.5f, size.height * 0.3f),
                                radius = size.width * 0.6f,
                            ),
                        )
                    },
                )
            }
            // 背景遮罩
            Box(
                modifier = Modifier.fillMaxSize().background(
                    Brush.verticalGradient(
                        listOf(Color(0x2E050E14), Color(0x6B050E14)),
                    ),
                ),
            )

            Column(modifier = Modifier.fillMaxSize()) {
                StageTopBar(
                    chapterName = article.bookNameCn.ifEmpty { article.titleCn },
                    onBack = onBack,
                )
                Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                    // CSS：stageBody 占 100dvh - 56px，padding 120px 0 72px，justify-content:flex-end；
                    // topBar 高 50，页面底部还留 6px，所以底部内边距为 72 + 6 = 78。
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.Bottom,
                        contentPadding = PaddingValues(top = 120.dp, bottom = 78.dp),
                    ) {
                    item {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            if (currentItem == null) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(46.dp)
                                        .clip(RoundedCornerShape(23.dp))
                                        .background(Brush.verticalGradient(listOf(Color(0xFF9CE6DF), Color(0xFF6FD4CB))))
                                        .noRippleClickable(onClick = vm::advancePage),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = "继续",
                                        color = StagePrimaryDark,
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }

                            if (currentDialogue != null) {
                                StagePanel(ribbonText = currentDialogue.npcName, ribbonKind = RibbonKind.Dialogue) {
                                    StoryParagraphs(
                                        paragraphs = currentDialogue.paragraphs,
                                        translated = engineState.translatedSentences,
                                        onToggle = vm::toggleTranslation,
                                    )
                                }
                            }

                            if (currentItem?.kind == "aside") {
                                StagePanel(ribbonText = "旁白", ribbonKind = RibbonKind.Narration) {
                                    StoryParagraphs(
                                        paragraphs = currentItem.paragraphs.orEmpty(),
                                        translated = engineState.translatedSentences,
                                        onToggle = vm::toggleTranslation,
                                    )
                                }
                            }

                            if (currentItem?.kind == "choice") {
                                StagePanel(ribbonText = "选择", ribbonKind = RibbonKind.Choice) {
                                    val stem = currentItem.stem.orEmpty()
                                    if (stem.isNotEmpty()) {
                                        StoryParagraphs(
                                            paragraphs = stem,
                                            translated = engineState.translatedSentences,
                                            onToggle = vm::toggleTranslation,
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        currentItem.options.orEmpty().forEach { option ->
                                            StageOptionButton(option) { vm.chooseOption(option.id) }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    }
                }
            }

            if (currentDialogue != null || currentItem?.kind == "aside") {
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 20.dp, bottom = 24.dp),
                    contentAlignment = Alignment.BottomEnd,
                ) {
                    Box(
                        modifier = Modifier
                            .size(52.dp)
                            .shadow(
                                elevation = 14.dp,
                                shape = CircleShape,
                                ambientColor = Color(0x735EE6DC),
                                spotColor = Color(0x735EE6DC),
                            )
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.14f))
                            .noRippleClickable(onClick = vm::advance),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_story_advance),
                            contentDescription = "继续",
                            tint = Color(0xFF5EE6DC),
                            modifier = Modifier.size(26.dp),
                        )
                    }
                }
            }
        }

        ToastOverlay(message = toast)
    }
}

@Composable
private fun StageTopBar(chapterName: String, onBack: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        CircleIconButton(onClick = onBack, contentDescription = "返回") {
            Icon(
                painter = painterResource(R.drawable.ic_back),
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(20.dp),
            )
        }
        Text(
            text = chapterName,
            color = Color.White.copy(alpha = 0.72f),
            fontSize = 13.sp,
            letterSpacing = 1.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.weight(1f),
        )
        Spacer(modifier = Modifier.width(38.dp))
    }
}

private enum class RibbonKind { Dialogue, Narration, Choice }

@Composable
private fun StagePanel(
    ribbonText: String,
    ribbonKind: RibbonKind,
    content: @Composable () -> Unit,
) {
    Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 14.dp)
                .shadow(elevation = 14.dp, shape = RoundedCornerShape(4.dp), ambientColor = Color.Black.copy(alpha = 0.35f), spotColor = Color.Black.copy(alpha = 0.35f))
                .clip(RoundedCornerShape(4.dp))
                .background(
                    Brush.verticalGradient(
                        0f to Color(0xE6DCEEF3),
                        0.65f to Color(0xD1CEE5EC),
                        1f to Color(0x8C0A1C26),
                    ),
                )
                .padding(start = 20.dp, end = 20.dp, top = 30.dp, bottom = 26.dp),
        ) {
            content()
        }
        val ribbonColors = when (ribbonKind) {
            RibbonKind.Dialogue -> listOf(Color(0xFF0F8F8A), Color(0xFF2FC2B8))
            RibbonKind.Narration -> listOf(Color(0xFF5B6678), Color(0xFF8A97AB))
            RibbonKind.Choice -> listOf(Color(0xFFB06A1F), Color(0xFFE0A04A))
        }
        Row(
            modifier = Modifier
                .align(Alignment.TopStart)
                .shadow(elevation = 6.dp, shape = RoundedCornerShape(topEnd = 14.dp, bottomEnd = 14.dp))
                .clip(RoundedCornerShape(topEnd = 14.dp, bottomEnd = 14.dp))
                .background(Brush.horizontalGradient(ribbonColors))
                .padding(start = 18.dp, end = 22.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = ribbonText,
                color = Color.White,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 2.sp,
                modifier = Modifier.widthIn(min = 52.dp),
            )
        }
    }
}

@Composable
private fun StageOptionButton(option: StoryOption, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(Color.White.copy(alpha = 0.62f))
            .border(1.dp, Color(0x730F8F8A), RoundedCornerShape(10.dp))
            .noRippleClickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
    ) {
        Text(
            text = option.label,
            color = Color(0xFF143038),
            fontSize = 16.sp,
            lineHeight = 24.sp,
            fontFamily = FontFamily.Serif,
        )
    }
}

private class StorySegment(
    val text: AnnotatedString,
    val inline: Map<String, InlineTextContent>,
    val translation: String?,
)

@Composable
private fun StoryParagraphs(
    paragraphs: List<ArticleParagraph>,
    translated: Set<Long>,
    onToggle: (Long) -> Unit,
) {
    val onToggleState = rememberUpdatedState(onToggle)
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        paragraphs.forEach { paragraph ->
            val segments = remember(paragraph, translated) {
                buildStoryParagraphSegments(paragraph, translated) { id -> onToggleState.value(id) }
            }
            Column(modifier = Modifier.fillMaxWidth()) {
                segments.forEach { segment ->
                    if (segment.text.isNotEmpty()) {
                        Text(
                            text = segment.text,
                            inlineContent = segment.inline,
                            style = AppTextStyle.copy(
                                color = StagePanelText,
                                fontSize = 21.sp,
                                lineHeight = 35.28.sp,
                                fontFamily = FontFamily.Serif,
                            ),
                        )
                    }
                    segment.translation?.let { translation ->
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 4.dp, bottom = 10.dp)
                                .drawBehind {
                                    drawRect(
                                        color = Color(0xA62FC2B8),
                                        topLeft = Offset.Zero,
                                        size = Size(2.dp.toPx(), size.height),
                                    )
                                }
                                .padding(start = 10.dp),
                        ) {
                            Text(
                                text = translation,
                                color = Color(0xFF445461),
                                fontSize = 13.sp,
                                lineHeight = 20.8.sp,
                                fontFamily = AppFontFamily,
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun buildStoryParagraphSegments(
    paragraph: ArticleParagraph,
    translated: Set<Long>,
    onToggle: (Long) -> Unit,
): List<StorySegment> {
    val segments = mutableListOf<StorySegment>()
    var builder = AnnotatedString.Builder()
    var inline = linkedMapOf<String, InlineTextContent>()

    fun flush(translation: String?) {
        segments.add(StorySegment(builder.toAnnotatedString(), inline, translation))
        builder = AnnotatedString.Builder()
        inline = linkedMapOf()
    }

    for (sentence in paragraph.sentences) {
        if (sentence.words.isNotEmpty()) {
            for (word in sentence.words) {
                if (word.type == 0 && word.exams.isNotEmpty()) {
                    builder.withStyle(SpanStyle(color = Color(0xFF0A8F89), fontWeight = FontWeight.SemiBold)) {
                        append(word.text)
                    }
                } else {
                    builder.append(word.text)
                }
            }
        } else {
            builder.append(sentence.text)
        }
        val placeholderId = "trans-${sentence.id}"
        inline[placeholderId] = InlineTextContent(
            Placeholder(
                width = 28.sp,
                height = 20.sp,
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
                        .size(20.dp)
                        .clip(CircleShape)
                        .border(1.dp, Color(22, 40, 51).copy(alpha = 0.35f), CircleShape)
                        .noRippleClickable { onToggle(sentence.id) },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "译",
                        color = Color(22, 40, 51).copy(alpha = 0.7f),
                        fontSize = 10.sp,
                        lineHeight = 10.sp,
                        fontFamily = AppFontFamily,
                    )
                }
                Spacer(modifier = Modifier.width(4.dp))
            }
        }
        builder.appendInlineContent(placeholderId, "译")

        if (translated.contains(sentence.id) && sentence.translate.isNotEmpty()) {
            flush(sentence.translate)
        }
    }
    if (builder.length > 0) {
        flush(null)
    } else if (segments.isEmpty()) {
        segments.add(StorySegment(AnnotatedString(""), emptyMap(), null))
    }
    return segments
}

private val ParallelogramShape = GenericShape { size, _ ->
    moveTo(size.width * 0.08f, 0f)
    lineTo(size.width, 0f)
    lineTo(size.width * 0.92f, size.height)
    lineTo(0f, size.height)
    close()
}

@Composable
private fun EndingPage(
    article: StoryArticle,
    ending: StoryEnding,
    toast: String,
    onBack: () -> Unit,
    onShare: () -> Unit,
    onContinue: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier.fillMaxSize().background(Color(0xFF050607))) {
        Column(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircleIconButton(onClick = onBack, contentDescription = "返回") {
                    Icon(
                        painter = painterResource(R.drawable.ic_back),
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                Text(
                    text = "UNLOCKED",
                    color = Color.White.copy(alpha = 0.07f),
                    fontSize = 44.sp,
                    letterSpacing = 8.sp,
                    fontFamily = FontFamily.Serif,
                    maxLines = 1,
                    modifier = Modifier.align(Alignment.TopStart).padding(top = 88.dp),
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .align(Alignment.TopCenter)
                        .padding(start = 26.dp, end = 26.dp, top = 76.dp, bottom = 24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = "你的结局",
                        color = Color(0xFFF2EFEA),
                        fontSize = 20.sp,
                        letterSpacing = 4.sp,
                        fontFamily = FontFamily.Serif,
                    )
                    Spacer(modifier = Modifier.height(40.dp))
                    Text(
                        text = "The ending",
                        color = Color(0xFF8D8A84),
                        fontSize = 14.sp,
                        fontStyle = FontStyle.Italic,
                        letterSpacing = 3.sp,
                        fontFamily = FontFamily.Serif,
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = ending.titleCn.ifEmpty { article.titleCn },
                        color = Color(0xFFF4F0E8),
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Serif,
                        textAlign = TextAlign.Center,
                        style = AppTextStyle.copy(
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Serif,
                            shadow = Shadow(
                                color = Color(0x73F0E6D2),
                                offset = Offset.Zero,
                                blurRadius = 18f,
                            ),
                        ),
                    )
                    Spacer(modifier = Modifier.height(18.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(0.68f)
                            .height(1.dp)
                            .background(
                                Brush.horizontalGradient(
                                    listOf(Color.Transparent, Color.White.copy(alpha = 0.4f), Color.Transparent),
                                ),
                            ),
                    )
                    Spacer(modifier = Modifier.height(24.dp))
                    Box(
                        modifier = Modifier
                            .widthIn(max = 320.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(
                                Brush.radialGradient(
                                    colors = listOf(Color(0x59786E56), Color(0x2E28241C)),
                                    radius = 400f,
                                ),
                            )
                            .padding(horizontal = 18.dp, vertical = 24.dp),
                    ) {
                        Text(
                            text = ending.contentCn,
                            color = Color(0xFFE7E1D6),
                            fontSize = 16.sp,
                            lineHeight = 30.4.sp,
                            textAlign = TextAlign.Center,
                            style = AppTextStyle.copy(
                                fontSize = 16.sp,
                                lineHeight = 30.4.sp,
                                textAlign = TextAlign.Center,
                                shadow = Shadow(
                                    color = Color(0x99000000),
                                    offset = Offset(0f, 4f),
                                    blurRadius = 12f,
                                ),
                            ),
                        )
                    }
                }
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 24.dp, end = 24.dp, top = 16.dp, bottom = 28.dp),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .clip(ParallelogramShape)
                        .background(Color(0xFF2A2C2F))
                        .border(1.dp, Color.White.copy(alpha = 0.35f), ParallelogramShape)
                        .noRippleClickable(onClick = onShare),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "分享结局",
                        color = Color(0xFFF0F2F4),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.sp,
                    )
                }
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .clip(ParallelogramShape)
                        .background(Brush.verticalGradient(listOf(Color(0xFFA8ECE6), Color(0xFF79D8D0))))
                        .noRippleClickable(onClick = onContinue),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "继续",
                        color = StagePrimaryDark,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.sp,
                    )
                }
            }
        }
        ToastOverlay(message = toast)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SummaryPage(
    article: StoryArticle,
    summaryState: QueryState<StorySummary>,
    replayPending: Boolean,
    toast: String,
    onBack: () -> Unit,
    onRetrySummary: () -> Unit,
    onReplay: () -> Unit,
    onGoCatalogue: () -> Unit,
    modifier: Modifier = Modifier,
) {
    SystemBarAppearance()
    Box(modifier = modifier.fillMaxSize().background(Color(0xFFF7F8FA))) {
        Column(modifier = Modifier.fillMaxSize()) {
            Column(modifier = Modifier.fillMaxWidth().background(Color.White).statusBarsPadding()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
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
                            tint = Color(0xFF1F2329),
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Text(
                        text = "阅读总结",
                        color = Color(0xFF1F2329),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(modifier = Modifier.width(36.dp))
                }
                Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 32.dp),
            ) {
                Text(
                    text = article.titleCn.ifEmpty { article.title },
                    color = Color(0xFF1F2329),
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(bottom = 16.dp),
                )

                when (summaryState) {
                    QueryState.Loading -> SummaryHint("加载总结中…")
                    is QueryState.Error -> Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(text = "总结加载失败", color = Tokens.TextSecondary, fontSize = 14.sp)
                        Text(
                            text = "重试",
                            color = Tokens.Primary,
                            fontSize = 13.sp,
                            modifier = Modifier.noRippleClickable(onClick = onRetrySummary).padding(horizontal = 6.dp),
                        )
                    }
                    is QueryState.Success -> {
                        val summary = summaryState.data
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            StatItem(summary.wordCount, "阅读词数", Modifier.weight(1f))
                            StatItem(summary.lineCount, "句子数", Modifier.weight(1f))
                            StatItem(summary.starWordCount, "生词数", Modifier.weight(1f))
                        }
                        if (summary.queryWordList.isNotEmpty()) {
                            Column(modifier = Modifier.fillMaxWidth().padding(top = 20.dp)) {
                                Text(
                                    text = "本文查过的词",
                                    color = Color(0xFF1F2329),
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(bottom = 10.dp),
                                )
                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    summary.queryWordList.forEach { word ->
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .shadow(
                                                    elevation = 3.dp,
                                                    shape = RoundedCornerShape(Tokens.RadiusLg),
                                                    ambientColor = Color.Black.copy(alpha = 0.05f),
                                                    spotColor = Color.Black.copy(alpha = 0.05f),
                                                )
                                                .clip(RoundedCornerShape(Tokens.RadiusLg))
                                                .background(Color.White)
                                                .padding(horizontal = 14.dp, vertical = 12.dp),
                                        ) {
                                            FlowRow(
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                verticalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                Text(
                                                    text = word.word,
                                                    color = Tokens.Text,
                                                    fontSize = 18.sp,
                                                    fontWeight = FontWeight.Bold,
                                                )
                                                if (word.phonetic.isNotEmpty()) {
                                                    Text(
                                                        text = word.phonetic,
                                                        color = Tokens.TextSecondary,
                                                        fontSize = 13.sp,
                                                    )
                                                }
                                                word.exams.forEach { exam ->
                                                    Box(
                                                        modifier = Modifier
                                                            .clip(RoundedCornerShape(4.dp))
                                                            .background(Tokens.PrimarySoft)
                                                            .padding(horizontal = 6.dp, vertical = 1.dp),
                                                    ) {
                                                        Text(text = exam, color = Tokens.Primary, fontSize = 11.sp)
                                                    }
                                                }
                                            }
                                            val means = word.means
                                                .map { "${it.type}${it.mean}" }
                                                .filter { it.isNotEmpty() }
                                                .joinToString("；")
                                            if (means.isNotEmpty()) {
                                                Spacer(modifier = Modifier.height(6.dp))
                                                Text(
                                                    text = means,
                                                    color = Tokens.TextSecondary,
                                                    fontSize = 13.sp,
                                                    lineHeight = 19.5.sp,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 24.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp)
                            .alpha(if (replayPending) 0.5f else 1f)
                            .clip(RoundedCornerShape(23.dp))
                            .border(1.dp, Tokens.Primary.copy(alpha = 0.7f), RoundedCornerShape(23.dp))
                            .noRippleClickable(enabled = !replayPending, onClick = onReplay),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = if (replayPending) "重玩中…" else "重玩本章",
                            color = Color(0xFF6FD4CB),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp)
                            .clip(RoundedCornerShape(23.dp))
                            .background(Brush.verticalGradient(listOf(Color(0xFF9CE6DF), Color(0xFF6FD4CB))))
                            .noRippleClickable(onClick = onGoCatalogue),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "返回目录",
                            color = StagePrimaryDark,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
        ToastOverlay(message = toast)
    }
}

@Composable
private fun StatItem(value: Long, label: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .shadow(
                elevation = 3.dp,
                shape = RoundedCornerShape(Tokens.RadiusLg),
                ambientColor = Color.Black.copy(alpha = 0.05f),
                spotColor = Color.Black.copy(alpha = 0.05f),
            )
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(Color.White)
            .padding(horizontal = 8.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = value.toString(),
            color = Tokens.Primary,
            fontSize = 26.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Serif,
        )
        Text(text = label, color = Tokens.TextSecondary, fontSize = 12.sp)
    }
}

@Composable
private fun SummaryHint(text: String) {
    Box(modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp), contentAlignment = Alignment.Center) {
        Text(text = text, color = Tokens.TextSecondary, fontSize = 14.sp, textAlign = TextAlign.Center)
    }
}
