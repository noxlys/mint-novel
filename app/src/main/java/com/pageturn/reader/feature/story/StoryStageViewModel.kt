package com.pageturn.reader.feature.story

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.prefs.StoryProgressStore
import com.pageturn.reader.core.prefs.StoryProgressWriter
import com.pageturn.reader.core.query.QueryCache
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.StoryApi
import kotlinx.coroutines.CoroutineScope
import com.pageturn.reader.data.model.StoryArticle
import com.pageturn.reader.data.model.StoryPathDetail
import com.pageturn.reader.data.model.StoryRunState
import com.pageturn.reader.data.model.StorySummary
import com.pageturn.reader.data.model.StoryVersions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class StoryStageNav(val articleId: Long, val pageId: Long)

@OptIn(ExperimentalCoroutinesApi::class)
class StoryStageViewModel internal constructor(
    private val cache: QueryCache,
    private val storyApi: StoryApi,
    progressStore: StoryProgressStore,
    private val mutationScope: CoroutineScope,
    private val articleId: Long,
    private val bookIdParam: Long,
    private val pageIdParam: Long?,
    private val savedStateHandle: SavedStateHandle = SavedStateHandle(),
) : ViewModel() {
    constructor(
        graph: AppGraph,
        articleId: Long,
        bookIdParam: Long,
        pageIdParam: Long?,
        savedStateHandle: SavedStateHandle,
    ) : this(
        graph.queryCache,
        graph.storyApi,
        graph.storyProgressStore,
        graph.mutationScope,
        articleId,
        bookIdParam,
        pageIdParam,
        savedStateHandle,
    )

    // 进程被回收前读者翻到的页；优先于路由里的初始 pageId
    private val restoredPageId: Long? = savedStateHandle[KEY_PAGE_ID]

    private val progressWriter = StoryProgressWriter(progressStore)

    val articleState: StateFlow<QueryState<StoryArticle?>> =
        if (articleId > 0) {
            cache.observe(listOf("story", "article", articleId)) { storyApi.getStoryArticle(articleId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            MutableStateFlow<QueryState<StoryArticle?>>(QueryState.Success(null)).asStateFlow()
        }

    private val articleFlow: Flow<StoryArticle?> = articleState.map { (it as? QueryState.Success)?.data }

    private val bookIdFlow: Flow<Long> = articleFlow
        .map { article -> article?.bookId?.takeIf { it != 0L } ?: bookIdParam }
        .distinctUntilChanged()

    val bookId: StateFlow<Long> = bookIdFlow
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), bookIdParam)

    // A restart may select slot 2 before the version list has been refetched.
    private val restartedVersion = MutableStateFlow<Long?>(null)

    val versionsState: StateFlow<QueryState<StoryVersions>> = bookIdFlow
        .flatMapLatest { bid ->
            if (bid > 0) {
                cache.observe(listOf("story", "versions", bid)) { storyApi.getStoryVersions(bid) }
            } else {
                // 没有 bookId 时与 React 一致按 versionId = 1 处理，不能让 versions 永远 Loading
                flowOf(QueryState.Success(StoryVersions(emptyList(), 1L)))
            }
        }
        .onEach { state ->
            if (state is QueryState.Success && state.data.activeVersionId == restartedVersion.value) {
                restartedVersion.value = null
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private data class VersionInfo(val resolved: Boolean, val id: Long)

    private val versionInfoFlow: Flow<VersionInfo> = versionsState
        .combine(restartedVersion) { state, restarted ->
            val data = (state as? QueryState.Success)?.data ?: (state as? QueryState.Error)?.data
            VersionInfo(
                resolved = restarted != null || state !is QueryState.Loading || data != null,
                id = restarted ?: data?.activeVersionId ?: 1L,
            )
        }
        .distinctUntilChanged()

    private val versionIdFlow: Flow<Long> = versionInfoFlow.map { it.id }.distinctUntilChanged()

    private data class PathInfo(
        val resolved: Boolean,
        val versionId: Long,
        val state: QueryState<StoryPathDetail>,
    )

    private val pathInfoFlow: Flow<PathInfo> =
        combine(articleFlow, versionInfoFlow) { article, version -> article to version }
            .flatMapLatest { (article, version) ->
                if (article != null) {
                    cache.observe(listOf("story", "path", articleId, version.id)) {
                        storyApi.getStoryPathDetail(articleId, version.id)
                    }.map { state -> PathInfo(version.resolved, version.id, state) }
                } else {
                    flowOf(PathInfo(version.resolved, version.id, QueryState.Loading))
                }
            }

    val pathState: StateFlow<QueryState<StoryPathDetail>> = pathInfoFlow
        .map { it.state }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val runState: StateFlow<QueryState<StoryRunState>> =
        combine(bookIdFlow, versionIdFlow) { bid, versionId -> bid to versionId }
            .flatMapLatest { (bid, versionId) ->
                if (bid > 0) {
                    cache.observe(listOf("story", "run-state", bid, versionId)) {
                        storyApi.getStoryRunState(bid, versionId)
                    }
                } else {
                    flowOf(QueryState.Loading)
                }
            }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _engineState = MutableStateFlow(StoryEngineState())
    val engineState: StateFlow<StoryEngineState> = _engineState.asStateFlow()

    /**
     * 对齐 React 的 `initializing = article && pathQuery.isLoading && effectivePageId == null`：
     * 版本尚未确定、路径仍在加载，或初始页尚未落到 engine 时都停留在骨架屏，
     * 避免先显示 v1 页面再跳到 activeVersionId 对应页面。
     */
    val initializing: StateFlow<Boolean> =
        combine(articleState, pathInfoFlow, _engineState) { aState, info, engine ->
            val article = (aState as? QueryState.Success)?.data
            article != null &&
                engine.currentPageId == null &&
                (!info.resolved || info.state is QueryState.Loading || article.pages.isNotEmpty())
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)

    val summaryState: StateFlow<QueryState<StorySummary>> =
        combine(_engineState, versionIdFlow) { state, versionId -> state.showSummary to versionId }
            .distinctUntilChanged()
            .flatMapLatest { (showSummary, versionId) ->
                if (showSummary && articleId > 0) {
                    cache.observe(listOf("story", "summary", articleId, versionId)) {
                        storyApi.getStorySummary(articleId, versionId)
                    }
                } else {
                    flowOf(QueryState.Loading)
                }
            }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _replayPending = MutableStateFlow(false)
    val replayPending: StateFlow<Boolean> = _replayPending.asStateFlow()

    private val _navigation = MutableSharedFlow<StoryStageNav>(extraBufferCapacity = 1)
    val navigation: SharedFlow<StoryStageNav> = _navigation.asSharedFlow()

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()
    private var toastJob: Job? = null

    /** 只有页面处于 STARTED 及可见状态时才会上报 record_node。 */
    private val visible = MutableStateFlow(false)

    private var advancing = false
    private var manualNavigation = false
    private var lastRecordedArticle: StoryArticle? = null
    private var lastRecordedPageId: Long? = null
    private var lastRecordedVersionId: Long? = null

    init {
        // 优先使用服务端确认的游标。旧服务依次使用显式页码、历史进度、入口和第一页。
        // 与 React 的 useMemo 一致：等 activeVersionId 对应的 path 查询完成后再计算；
        // 在用户主动翻页前，版本切换/重查后都按最新 path 重算，不锁死先到的 v1 结果。
        viewModelScope.launch {
            combine(articleFlow, pathInfoFlow) { article, info -> article to info }
                .collect { (article, info) ->
                    if (article == null || manualNavigation) return@collect
                    if (!info.resolved || info.state is QueryState.Loading) return@collect
                    val pageId = StoryEngine.initialPageId(
                        article,
                        restoredPageId?.takeIf { id -> article.pages.any { it.id == id } } ?: pageIdParam,
                        (info.state as? QueryState.Success)?.data,
                        progressStore.get(articleId, info.versionId),
                    ) ?: return@collect
                    val current = _engineState.value
                    if (current.currentPageId != pageId) {
                        _engineState.value = current.copy(currentPageId = pageId)
                    }
                }
        }
        // 记录访问过的节点（供后端保存进度）。
        // - 仅在页面可见（STARTED）时上报，避免返回栈里不可见的正文页在目录切换版本后误报；
        // - article 用结构相等比较（对应 React structuralSharing：内容相同不重复上报）；
        // - 上报成功后失效 path 查询（对应 React record_node.then(invalidateQueries(['story','path',articleId]))）。
        viewModelScope.launch {
            val articleRevisions: Flow<QueryState<StoryArticle?>> = if (articleId > 0) {
                cache.observe(listOf("story", "article", articleId)) { storyApi.getStoryArticle(articleId) }
            } else {
                flowOf(QueryState.Loading)
            }
            combine(articleRevisions, _engineState, versionInfoFlow, visible) { aState, engine, version, isVisible ->
                val article = (aState as? QueryState.Success)?.data
                RecordSnapshot(
                    article = article,
                    pageId = engine.currentPageId,
                    versionId = if (version.resolved) version.id else null,
                    visible = isVisible,
                )
            }.collect { snapshot ->
                val article = snapshot.article
                val pageId = snapshot.pageId
                val versionId = snapshot.versionId
                if (!snapshot.visible || article == null || pageId == null || versionId == null) return@collect
                if (article != lastRecordedArticle || pageId != lastRecordedPageId || versionId != lastRecordedVersionId) {
                    val page = article.pages.firstOrNull { it.id == pageId } ?: return@collect
                    lastRecordedArticle = article
                    lastRecordedPageId = pageId
                    lastRecordedVersionId = versionId
                    val progressToken = progressWriter.begin()
                    launchFireAndForget {
                        storyApi.recordStoryNode(
                            articleId = article.articleId,
                            bookId = article.bookId,
                            versionId = versionId,
                            pageId = pageId,
                            lessonId = page.lessonId,
                        )
                        progressWriter.commit(progressToken, articleId, versionId, pageId)
                        cache.invalidate(listOf("story", "path", articleId))
                    }
                }
            }
        }
    }

    private data class RecordSnapshot(
        val article: StoryArticle?,
        val pageId: Long?,
        val versionId: Long?,
        val visible: Boolean,
    )

    fun setVisible(value: Boolean) {
        visible.value = value
    }

    /** 与 record_node 一致：版本列表刷新失败但有旧数据时沿用旧 activeVersionId，否则回退 1。 */
    private fun currentVersionId(): Long {
        val state = versionsState.value
        val data = (state as? QueryState.Success)?.data ?: (state as? QueryState.Error)?.data
        return restartedVersion.value ?: data?.activeVersionId ?: 1L
    }

    private fun launchFireAndForget(block: suspend () -> Unit) {
        mutationScope.launch {
            try {
                block()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
            }
        }
    }

    fun showToast(text: String) {
        _toast.value = text
        toastJob?.cancel()
        toastJob = viewModelScope.launch {
            delay(2200)
            _toast.value = ""
        }
    }

    private fun currentArticle(): StoryArticle? = (articleState.value as? QueryState.Success)?.data

    private fun moveTo(state: StoryEngineState) {
        if (state.currentPageId != _engineState.value.currentPageId) {
            manualNavigation = true
            savedStateHandle[KEY_PAGE_ID] = state.currentPageId
        }
        _engineState.value = state
    }

    private fun invalidateProgress(bookId: Long) {
        cache.invalidate(listOf("story", "path", articleId))
        for (key in listOf("run-state", "endings", "tasks", "capacities")) {
            cache.invalidate(listOf("story", key, bookId))
        }
    }

    private fun apply(result: StoryReduceResult, article: StoryArticle?, optionIndex: Long? = null) {
        if (advancing || _replayPending.value) return
        val before = _engineState.value
        val from = before.currentPageId
        val cross = result.effects.filterIsInstance<StoryEffect.NavigateStage>().firstOrNull()
        val leaving = result.state.currentPageId != from || result.state.showSummary != before.showSummary || cross != null
        if (article == null || from == null || !leaving) {
            moveTo(result.state)
            return
        }
        val version = currentVersionId()
        val componentId = StoryEngine.currentItem(article, before)?.id
        val token = progressWriter.begin()
        advancing = true
        mutationScope.launch {
            try {
                // Wait for the acknowledged destination. A failed request leaves
                // the reader on the same page, where a tap can safely retry.
                val saved = storyApi.advanceStory(articleId, article.bookId, version, from, componentId, optionIndex)
                val nextArticle = saved?.nextArticleId ?: cross?.targetLessonId ?: articleId
                val nextPage = if (saved != null) saved.nextPageId else cross?.targetPageId
                    ?: result.state.currentPageId.takeUnless { result.state.showSummary }
                if (nextPage != null) progressWriter.commit(token, nextArticle, version, nextPage)
                invalidateProgress(article.bookId)
                if (nextArticle != articleId || nextPage == null) {
                    cache.invalidate(listOf("user"))
                    cache.invalidate(listOf("read"))
                    cache.invalidate(listOf("shelf"))
                    cache.invalidate(listOf("story", "summary", articleId))
                    cache.invalidate(listOf("story", "book", article.bookId))
                    cache.invalidate(listOf("story", "versions", article.bookId))
                }
                if (version != currentVersionId()) return@launch
                when {
                    nextPage == null -> moveTo(before.copy(showSummary = true))
                    nextArticle != articleId -> {
                        cache.invalidate(listOf("story", "path", nextArticle))
                        _navigation.tryEmit(StoryStageNav(nextArticle, nextPage))
                    }
                    else -> {
                        if (saved != null) {
                            // PostgreSQL already saved this destination in the advance transaction.
                            lastRecordedArticle = article
                            lastRecordedPageId = nextPage
                            lastRecordedVersionId = version
                        }
                        moveTo(StoryEngine.reduce(before, StoryAction.GoToPage(nextPage), article).state)
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("进度未确认，请重试")
            } finally {
                advancing = false
            }
        }
    }

    fun advance() {
        val article = currentArticle() ?: return
        apply(StoryEngine.reduce(_engineState.value, StoryAction.Advance, article), article)
    }

    fun advancePage() {
        val article = currentArticle() ?: return
        apply(StoryEngine.reduce(_engineState.value, StoryAction.AdvanceItemOrPage, article), article)
    }

    fun chooseOption(optionId: Long) {
        val article = currentArticle() ?: return
        apply(StoryEngine.reduce(_engineState.value, StoryAction.ChooseOption(optionId), article), article, optionId)
    }

    fun toggleTranslation(sentenceId: Long) {
        apply(StoryEngine.reduce(_engineState.value, StoryAction.ToggleTranslation(sentenceId)), currentArticle())
    }

    fun continueAfterEnding() {
        val article = currentArticle()
        apply(StoryEngine.reduce(_engineState.value, StoryAction.ContinueAfterEnding, article), article)
    }

    fun replay() {
        val article = currentArticle() ?: return
        if (advancing || _replayPending.value) return
        val state = _engineState.value
        val startPageId = article.startPageId ?: article.pages.firstOrNull()?.id
        val versionId = currentVersionId()
        val currentBookId = article.bookId.takeIf { it != 0L } ?: bookIdParam
        _replayPending.value = true
        mutationScope.launch {
            try {
                val targetVersion = storyApi.replayStory(
                    articleId = articleId,
                    versionId = versionId,
                    fromPageId = state.currentPageId,
                    toPageId = startPageId,
                    content = "",
                    restart = true,
                ) ?: versionId
                progressWriter.clear(articleId, targetVersion)
                manualNavigation = true
                if (targetVersion != versionId) restartedVersion.value = targetVersion
                moveTo(StoryEngine.reduce(state, StoryAction.Reset(startPageId), article).state)
                showToast("已重新开始本章")
                cache.invalidate(listOf("story", "versions", currentBookId))
                cache.invalidate(listOf("story", "path"))
                invalidateProgress(currentBookId)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("重玩失败，请重试")
            } finally {
                _replayPending.value = false
            }
        }
    }

    fun retryArticle() = cache.invalidate(listOf("story", "article", articleId))

    fun retrySummary() = cache.invalidate(listOf("story", "summary", articleId))

    internal companion object {
        const val KEY_PAGE_ID = "story_current_page_id"
    }
}
