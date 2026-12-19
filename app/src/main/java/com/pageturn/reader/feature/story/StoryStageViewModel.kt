package com.pageturn.reader.feature.story

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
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
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class StoryStageNav(val articleId: Long, val pageId: Long)

@OptIn(ExperimentalCoroutinesApi::class)
class StoryStageViewModel(
    private val graph: AppGraph,
    private val articleId: Long,
    private val bookIdParam: Long,
    private val pageIdParam: Long?,
) : ViewModel() {
    private val cache = graph.queryCache
    private val storyApi = graph.storyApi

    val articleState: StateFlow<QueryState<StoryArticle?>> =
        if (articleId > 0) {
            cache.observe(listOf("story", "article", articleId)) { storyApi.getStoryArticle(articleId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            flowOf<QueryState<StoryArticle?>>(QueryState.Loading)
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        }

    private val articleFlow: Flow<StoryArticle?> = articleState.map { (it as? QueryState.Success)?.data }

    private val bookIdFlow: Flow<Long> = articleFlow
        .map { article -> article?.bookId?.takeIf { it != 0L } ?: bookIdParam }
        .distinctUntilChanged()

    val bookId: StateFlow<Long> = bookIdFlow
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), bookIdParam)

    val versionsState: StateFlow<QueryState<StoryVersions>> = bookIdFlow
        .flatMapLatest { bid ->
            if (bid > 0) {
                cache.observe(listOf("story", "versions", bid)) { storyApi.getStoryVersions(bid) }
            } else {
                flowOf(QueryState.Loading)
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private data class VersionInfo(val resolved: Boolean, val id: Long)

    private val versionInfoFlow: Flow<VersionInfo> = versionsState
        .map { state ->
            val data = (state as? QueryState.Success)?.data ?: (state as? QueryState.Error)?.data
            VersionInfo(
                resolved = state !is QueryState.Loading || data != null,
                id = data?.activeVersionId ?: 1L,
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

    private var manualNavigation = false
    private var lastRecordedArticle: StoryArticle? = null
    private var lastRecordedPageId: Long? = null
    private var lastRecordedVersionId: Long? = null

    init {
        // 初始页面：显式 pageId → 上次进度 → 章节入口 → 第一页。
        // 与 React 的 useMemo 一致：等 activeVersionId 对应的 path 查询完成后再计算；
        // 在用户主动翻页前，版本切换/重查后都按最新 path 重算，不锁死先到的 v1 结果。
        viewModelScope.launch {
            combine(articleFlow, pathInfoFlow) { article, info -> article to info }
                .collect { (article, info) ->
                    if (article == null || manualNavigation) return@collect
                    if (!info.resolved || info.state is QueryState.Loading) return@collect
                    val pageId = StoryEngine.initialPageId(
                        article,
                        pageIdParam,
                        (info.state as? QueryState.Success)?.data,
                    ) ?: return@collect
                    val current = _engineState.value
                    if (current.currentPageId != pageId) {
                        _engineState.value = current.copy(currentPageId = pageId)
                    }
                }
        }
        // 记录访问过的节点（供后端保存进度）。
        // 直接订阅 cache.observe 以获得每次 refetch 的新 revision（即使数据相等，StateFlow 也不会吞掉）；
        // article 用引用身份比较，等价于 React effect 依赖 article 对象身份。
        viewModelScope.launch {
            val articleRevisions: Flow<QueryState<StoryArticle?>> = if (articleId > 0) {
                cache.observe(listOf("story", "article", articleId)) { storyApi.getStoryArticle(articleId) }
            } else {
                flowOf(QueryState.Loading)
            }
            combine(articleRevisions, _engineState, versionInfoFlow) { aState, engine, version ->
                val article = (aState as? QueryState.Success)?.data
                Triple(article, engine.currentPageId, if (version.resolved) version.id else null)
            }.collect { (article, pageId, versionId) ->
                if (article == null || pageId == null || versionId == null) return@collect
                val articleChanged = article !== lastRecordedArticle
                if (articleChanged || pageId != lastRecordedPageId || versionId != lastRecordedVersionId) {
                    val page = article.pages.firstOrNull { it.id == pageId } ?: return@collect
                    lastRecordedArticle = article
                    lastRecordedPageId = pageId
                    lastRecordedVersionId = versionId
                    launchFireAndForget {
                        storyApi.recordStoryNode(
                            articleId = article.articleId,
                            bookId = article.bookId,
                            versionId = versionId,
                            pageId = pageId,
                            lessonId = page.lessonId,
                        )
                    }
                }
            }
        }
    }

    private fun launchFireAndForget(block: suspend () -> Unit) {
        graph.mutationScope.launch {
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

    private fun apply(result: StoryReduceResult, article: StoryArticle?) {
        val previousPageId = _engineState.value.currentPageId
        _engineState.value = result.state
        if (result.state.currentPageId != previousPageId) manualNavigation = true
        if (article == null || result.effects.isEmpty()) return
        val versionId = (versionsState.value as? QueryState.Success)?.data?.activeVersionId ?: 1L
        result.effects.forEach { effect ->
            when (effect) {
                is StoryEffect.RecordJump -> launchFireAndForget {
                    storyApi.recordStoryJumpEntry(
                        bookId = article.bookId,
                        versionId = versionId,
                        articleId = article.articleId,
                        sourcePageId = effect.sourcePageId,
                        sourceType = effect.sourceType,
                        targetLessonId = effect.targetLessonId,
                        targetPageId = effect.targetPageId,
                    )
                }
                is StoryEffect.NavigateStage -> {
                    _navigation.tryEmit(StoryStageNav(effect.targetLessonId, effect.targetPageId))
                }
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
        apply(StoryEngine.reduce(_engineState.value, StoryAction.ChooseOption(optionId), article), article)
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
        if (_replayPending.value) return
        val state = _engineState.value
        val startPageId = article.startPageId ?: article.pages.firstOrNull()?.id
        val versionId = (versionsState.value as? QueryState.Success)?.data?.activeVersionId ?: 1L
        val currentBookId = article.bookId.takeIf { it != 0L } ?: bookIdParam
        graph.mutationScope.launch {
            _replayPending.value = true
            try {
                storyApi.replayStory(
                    articleId = articleId,
                    versionId = versionId,
                    fromPageId = state.currentPageId,
                    toPageId = startPageId,
                    content = "",
                )
                apply(StoryEngine.reduce(state, StoryAction.Reset(startPageId), article), article)
                manualNavigation = true
                showToast("已重新开始本章")
                cache.invalidate(listOf("story", "path", articleId))
                cache.invalidate(listOf("story", "run-state", currentBookId))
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
}
