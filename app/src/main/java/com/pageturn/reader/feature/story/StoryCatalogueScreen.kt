package com.pageturn.reader.feature.story

import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.dropUnlessResumed
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.pageturn.reader.R
import com.pageturn.reader.app.AppRoute
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.StoryStage
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.network.jsLong
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ChapterBrief
import com.pageturn.reader.data.model.StoryBookDetail
import com.pageturn.reader.data.model.StoryEndingItem
import com.pageturn.reader.data.model.StoryVersion
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.ReaderBottomSheet
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.cssShadow
import com.pageturn.reader.designsystem.noRippleClickable

private val CatalogueBg = Color(0xFF15181C)
private val CatalogueText = Color(0xFFF2F4F5)

@Composable
fun StoryCatalogueScreen(
    bookId: Long,
    onBack: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: StoryCatalogueViewModel = viewModel(key = "catalogue-$bookId") {
        StoryCatalogueViewModel(graph, bookId)
    }
    val bookState by vm.bookState.collectAsStateWithLifecycle()
    val versionsState by vm.versionsState.collectAsStateWithLifecycle()
    val chapters by vm.chapters.collectAsStateWithLifecycle()
    val chapterIndex by vm.chapterIndex.collectAsStateWithLifecycle()
    val pathState by vm.pathState.collectAsStateWithLifecycle()
    val runState by vm.runState.collectAsStateWithLifecycle()
    val endingsState by vm.endingsState.collectAsStateWithLifecycle()
    val showVersions by vm.showVersions.collectAsStateWithLifecycle()
    val showEndings by vm.showEndings.collectAsStateWithLifecycle()
    val switchPending by vm.switchPending.collectAsStateWithLifecycle()
    val toast by vm.toast.collectAsStateWithLifecycle()
    val apiBase = graph.prefs.apiBase()
    SystemBarAppearance()

    // 系统返回键与左上返回一致（深链进入时兜底到 HomeStory，普通进入时 pop 回上一页）
    BackHandler { onBack() }

    // 有旧数据时刷新失败仍照常渲染内容，同时显示错误提示（对应 React 各查询独立渲染）
    val book = (bookState as? QueryState.Success)?.data ?: (bookState as? QueryState.Error)?.data
    val versionsData = (versionsState as? QueryState.Success)?.data ?: (versionsState as? QueryState.Error)?.data
    val versions = versionsData?.versions ?: emptyList()
    val activeVersion = versions.firstOrNull { it.versionId == versionsData?.activeVersionId } ?: versions.firstOrNull()
    val chapter: ChapterBrief? = chapters.getOrNull(chapterIndex)
    val pathDetail = (pathState as? QueryState.Success)?.data ?: (pathState as? QueryState.Error)?.data
    val serverResumePageId = remember(pathDetail) {
        if (pathDetail?.storyPath?.hasProgress == false) return@remember null
        pathDetail?.storyPath?.resumePageId ?: pathDetail?.pathNodes.orEmpty().asReversed().firstNotNullOfOrNull { node ->
            node["pageId"].jsLong().takeIf { it != 0L }
        }
    }
    // 回到目录页时刷新设备进度（服务端无有效 pathNodes 时兜底）
    val lifecycleOwner = LocalLifecycleOwner.current
    var resumeTick by remember { mutableStateOf(0) }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) resumeTick++
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val localResumePageId = remember(resumeTick, chapter?.chapterId, versionsData?.activeVersionId, apiBase) {
        val current = chapter
        if (current == null) null else graph.storyProgressStore.get(
            current.chapterId,
            versionsData?.activeVersionId ?: 1L,
        )
    }
    val resumePageId = if (pathDetail?.storyPath?.hasProgress == false) null else serverResumePageId ?: localResumePageId
    val runData = (runState as? QueryState.Success)?.data ?: (runState as? QueryState.Error)?.data
    val completed = pathDetail?.storyPath?.isComplete == true || runData?.isEnded == true

    val loading = bookState is QueryState.Loading || versionsState is QueryState.Loading
    val error = bookState is QueryState.Error || versionsState is QueryState.Error
    // 防快速双击把同一页压进返回栈两次
    val enterStory = dropUnlessResumed {
        val current = chapter
        if (current != null) {
            // 只把服务端有效进度作为显式 pageId；设备进度由正文页在 path 查询结束后兜底，
            // 避免本机兜底抢在较晚返回的有效服务端进度之前。
            onNavigate(StoryStage(articleId = current.chapterId, pageId = serverResumePageId))
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .drawBehind {
                drawRect(CatalogueBg)
                val reach = maxOf(size.width, size.height) * 0.45f
                drawRect(
                    brush = Brush.radialGradient(
                        colors = listOf(Color.White.copy(alpha = 0.06f), Color.Transparent),
                        center = Offset(size.width * 0.2f, size.height * 0.15f),
                        radius = reach,
                    ),
                )
                drawRect(
                    brush = Brush.radialGradient(
                        colors = listOf(Tokens.Primary.copy(alpha = 0.08f), Color.Transparent),
                        center = Offset(size.width * 0.8f, size.height * 0.7f),
                        radius = reach,
                    ),
                )
            },
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 32.dp),
        ) {
            CatalogueTopBar(
                versionName = activeVersion?.name ?: "默认版本",
                onBack = onBack,
                onOpenVersions = vm::openVersions,
                onOpenEndings = vm::openEndings,
            )

            if (loading) {
                Skeleton(rows = 3)
            } else {
                if (error) {
                    ErrorView(message = "加载失败", onRetry = vm::retry)
                }
                if (book == null) {
                    if (bookState is QueryState.Success) {
                        Empty(description = "互动小说不存在")
                    }
                } else if (chapter != null) {
                    CatalogueBody(
                        book = book,
                        chapter = chapter,
                        chapters = chapters,
                        chapterIndex = chapterIndex,
                        completed = completed,
                        resumePageId = resumePageId,
                        pathError = pathState is QueryState.Error,
                        apiBase = apiBase,
                        onSelectChapter = vm::selectChapter,
                        onEnter = enterStory,
                    )
                }
            }
        }

        ReaderBottomSheet(
            open = showVersions,
            title = "选择版本",
            onClose = vm::closeVersions,
            toastMessage = toast,
        ) {
            VersionsSheetContent(
                versions = versions,
                activeVersionId = versionsData?.activeVersionId,
                switchPending = switchPending,
                onSelect = { version ->
                    if (version.versionId == versionsData?.activeVersionId) {
                        vm.closeVersions()
                    } else {
                        vm.switchVersion(version.versionId)
                    }
                },
            )
        }

        ReaderBottomSheet(
            open = showEndings,
            title = "结局收集",
            onClose = vm::closeEndings,
            toastMessage = toast,
        ) {
            EndingsSheetContent(
                endings = ((endingsState as? QueryState.Success)?.data ?: (endingsState as? QueryState.Error)?.data)?.endings ?: emptyList(),
                loading = endingsState is QueryState.Loading,
                outcomesTotalNumber = ((endingsState as? QueryState.Success)?.data ?: (endingsState as? QueryState.Error)?.data)?.outcomesTotalNumber ?: 0L,
            )
        }

        ToastOverlay(message = toast)
    }
}

@Composable
private fun CatalogueTopBar(
    versionName: String,
    onBack: () -> Unit,
    onOpenVersions: () -> Unit,
    onOpenEndings: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 12.dp, end = 12.dp, top = 12.dp),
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
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .height(34.dp)
                    .clip(RoundedCornerShape(17.dp))
                    .background(Color.White.copy(alpha = 0.08f))
                    .border(1.dp, Color.White.copy(alpha = 0.16f), RoundedCornerShape(17.dp))
                    .noRippleClickable(onClick = onOpenVersions)
                    .padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(text = versionName, color = Color(0xFFE8F6F4), fontSize = 13.sp)
            }
            CircleIconButton(onClick = onOpenEndings, contentDescription = "结局") {
                Icon(
                    painter = painterResource(R.drawable.ic_story_bookmark),
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

@Composable
fun CircleIconButton(
    onClick: () -> Unit,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Box(
        modifier = modifier
            .size(38.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = 0.08f))
            .border(1.dp, Color.White.copy(alpha = 0.14f), CircleShape)
            .noRippleClickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}

@Composable
private fun CatalogueBody(
    book: StoryBookDetail,
    chapter: ChapterBrief,
    chapters: List<ChapterBrief>,
    chapterIndex: Int,
    completed: Boolean,
    resumePageId: Long?,
    pathError: Boolean,
    apiBase: String,
    onSelectChapter: (Int) -> Unit,
    onEnter: () -> Unit,
) {
    val coverUrl = remember(book.coverImg, apiBase) {
        if (book.coverImg.isEmpty()) "" else AssetUrls.resolve(book.coverImg, apiBase)
    }
    Column(modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp)) {
        Box(
            modifier = Modifier.fillMaxWidth().padding(top = 28.dp, bottom = 18.dp),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier
                    .width(268.dp)
                    // CSS box-shadow 两层：0 12px 28px rgba(0,0,0,.45) + 0 0 28px rgba(255,245,210,.28)
                    .cssShadow(
                        color = Color.Black.copy(alpha = 0.45f),
                        blurRadius = 28.dp,
                        offsetY = 12.dp,
                        cornerRadius = 18.dp,
                    )
                    .cssShadow(
                        color = Color(0xFFFFF5D2).copy(alpha = 0.28f),
                        blurRadius = 28.dp,
                        cornerRadius = 18.dp,
                    )
                    .clip(RoundedCornerShape(18.dp))
                    .background(Brush.verticalGradient(listOf(Color(0xFFF7F2E4), Color(0xFFEFE7D2)))),
            ) {
                Column(modifier = Modifier.fillMaxWidth().padding(start = 10.dp, end = 10.dp, top = 10.dp)) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(360.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(Brush.linearGradient(listOf(Color(0xFF4B5266), Color(0xFF6B7188)))),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (coverUrl.isNotEmpty()) {
                            AsyncImage(
                                model = coverUrl,
                                contentDescription = book.nameCn,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        } else {
                            Text(
                                text = book.nameCn,
                                color = Color.White,
                                fontSize = 28.sp,
                                fontWeight = FontWeight.Bold,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }
                    Box(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 8.dp, end = 8.dp, top = 18.dp, bottom = 22.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(
                                text = "Chapter ${chapter.chapterNum}",
                                color = Color(0xFF1F2329),
                                fontSize = 24.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Serif,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = chapter.chapterTitleCn.ifEmpty { chapter.chapterTitle },
                                color = Color(0xFF5B6068),
                                fontSize = 16.sp,
                            )
                        }
                        if (completed) {
                            // CSS absolute bottom:8px 相对 chapterInfo 的 padding box（包含 22px 下内边距）
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomEnd)
                                    .padding(end = 6.dp, bottom = 8.dp)
                                    .graphicsLayer { rotationZ = -16f }
                                    .border(1.5.dp, Tokens.Primary.copy(alpha = 0.65f), CircleShape)
                                    .padding(horizontal = 8.dp, vertical = 2.dp),
                            ) {
                                Text(
                                    text = "已完成",
                                    color = Color(0xFF00968E).copy(alpha = 0.85f),
                                    fontSize = 11.sp,
                                )
                            }
                        }
                    }
                }
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                        .clip(RoundedCornerShape(bottomStart = 16.dp, bottomEnd = 16.dp))
                        .background(Brush.verticalGradient(listOf(Color(0xFF9CE6DF), Color(0xFF7BD7CF))))
                        .noRippleClickable(onClick = onEnter),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (resumePageId != null) "继续故事" else "进入故事",
                        color = Color(0xFF0D2A28),
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.sp,
                    )
                }
            }
        }

        Column(
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = book.nameCn.ifEmpty { book.name },
                color = CatalogueText,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(text = book.name, color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp)
            if (book.intro.isNotEmpty()) {
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = book.intro,
                    color = Color.White.copy(alpha = 0.72f),
                    fontSize = 13.sp,
                    lineHeight = 20.8.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.widthIn(max = 320.dp),
                )
            }
        }

        if (chapters.size > 1) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                PagerButton(text = "‹", enabled = chapterIndex > 0) { onSelectChapter(chapterIndex - 1) }
                Spacer(modifier = Modifier.width(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    chapters.forEachIndexed { index, _ ->
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(
                                    if (index == chapterIndex) Color(0xFF7BD7CF) else Color.White.copy(alpha = 0.25f),
                                )
                                .noRippleClickable { onSelectChapter(index) },
                        )
                    }
                }
                Spacer(modifier = Modifier.width(14.dp))
                PagerButton(text = "›", enabled = chapterIndex < chapters.lastIndex) { onSelectChapter(chapterIndex + 1) }
            }
        }

        Text(
            text = "${chapterIndex + 1} / ${chapters.size}",
            color = Color.White.copy(alpha = 0.65f),
            fontSize = 13.sp,
            fontFamily = FontFamily.Serif,
            textAlign = TextAlign.End,
            modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
        )

        if (pathError) {
            Text(
                text = "进度加载失败，仍可从开头进入故事",
                color = Color(0xFFF5A623),
                fontSize = 12.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
            )
        }
    }
}

@Composable
private fun PagerButton(text: String, enabled: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(30.dp)
            .alpha(if (enabled) 1f else 0.3f)
            .clip(CircleShape)
            .border(1.dp, Color.White.copy(alpha = 0.18f), CircleShape)
            .noRippleClickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = text, color = Color.White, fontSize = 18.sp, lineHeight = 18.sp)
    }
}

@Composable
private fun VersionsSheetContent(
    versions: List<StoryVersion>,
    activeVersionId: Long?,
    switchPending: Boolean,
    onSelect: (StoryVersion) -> Unit,
) {
    if (versions.isEmpty()) {
        CatalogueSheetHint("暂无版本信息")
        return
    }
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        versions.forEach { version ->
            val active = version.versionId == activeVersionId
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .alpha(if (switchPending) 0.6f else 1f)
                    .clip(RoundedCornerShape(Tokens.RadiusMd))
                    .background(if (active) Tokens.PrimarySoft else Color.Transparent)
                    .border(
                        1.dp,
                        if (active) Tokens.Primary else Tokens.BorderStrong,
                        RoundedCornerShape(Tokens.RadiusMd),
                    )
                    .noRippleClickable(enabled = !switchPending) { onSelect(version) }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = version.name,
                    color = if (active) Tokens.Primary else Tokens.Text,
                    fontSize = 15.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                )
                if (active) {
                    Text(text = "当前", color = Tokens.Primary, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
private fun EndingsSheetContent(
    endings: List<StoryEndingItem>,
    loading: Boolean,
    outcomesTotalNumber: Long,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        if (endings.isEmpty()) {
            CatalogueSheetHint(if (loading) "加载中…" else "还没有解锁的结局")
        } else {
            Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                endings.forEach { ending ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(Tokens.RadiusMd))
                            .background(Tokens.BgSubtle)
                            .padding(12.dp),
                    ) {
                        Text(
                            text = ending.titleCn.ifEmpty { "未命名结局" },
                            color = Tokens.Text,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        if (ending.contentCn.isNotEmpty()) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = ending.contentCn,
                                color = Tokens.TextSecondary,
                                fontSize = 13.sp,
                                lineHeight = 19.5.sp,
                            )
                        }
                    }
                }
            }
        }
        if (outcomesTotalNumber > 0) {
            CatalogueSheetHint("已解锁 ${endings.size} / $outcomesTotalNumber")
        }
    }
}

@Composable
private fun CatalogueSheetHint(text: String) {
    Box(modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp), contentAlignment = Alignment.Center) {
        Text(text = text, color = Tokens.TextSecondary, fontSize = 14.sp, textAlign = TextAlign.Center)
    }
}
