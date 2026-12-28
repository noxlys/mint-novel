package com.pageturn.reader.feature.story

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ChapterBrief
import com.pageturn.reader.data.model.StoryBookDetail
import com.pageturn.reader.data.model.StoryEndingsData
import com.pageturn.reader.data.model.StoryPathDetail
import com.pageturn.reader.data.model.StoryRunState
import com.pageturn.reader.data.model.StoryVersions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement

@OptIn(ExperimentalCoroutinesApi::class)
class StoryCatalogueViewModel(
    private val graph: AppGraph,
    private val bookId: Long,
) : ViewModel() {
    private val cache = graph.queryCache
    private val storyApi = graph.storyApi

    val bookState: StateFlow<QueryState<StoryBookDetail?>> =
        if (bookId > 0) {
            cache.observe(listOf("story", "book", bookId)) { storyApi.getStoryBookDetail(bookId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            MutableStateFlow<QueryState<StoryBookDetail?>>(QueryState.Success(null)).asStateFlow()
        }

    val versionsState: StateFlow<QueryState<StoryVersions>> =
        if (bookId > 0) {
            cache.observe(listOf("story", "versions", bookId)) { storyApi.getStoryVersions(bookId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            MutableStateFlow<QueryState<StoryVersions>>(
                QueryState.Success(StoryVersions(emptyList(), 1L)),
            ).asStateFlow()
        }

    private val selectedChapterIndex = MutableStateFlow<Int?>(null)

    val chapters: StateFlow<List<ChapterBrief>> = bookState
        .map { onlineChapters(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val chapterIndex: StateFlow<Int> = combine(chapters, selectedChapterIndex, versionsState) { list, selected, state ->
        val data = (state as? QueryState.Success)?.data ?: (state as? QueryState.Error)?.data
        val current = data?.versions?.firstOrNull { it.versionId == data.activeVersionId }
        StoryEngine.catalogueIndex(list, selected, current?.resumeArticleId)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    private val chapterFlow: Flow<ChapterBrief?> = combine(chapters, chapterIndex) { list, index ->
        list.getOrNull(index)
    }.distinctUntilChanged()

    private val versionIdFlow: Flow<Long> = versionsState
        .map { state ->
            val data = (state as? QueryState.Success)?.data ?: (state as? QueryState.Error)?.data
            data?.activeVersionId ?: 1L
        }
        .distinctUntilChanged()

    val pathState: StateFlow<QueryState<StoryPathDetail>> =
        combine(chapterFlow, versionIdFlow) { chapter, versionId -> chapter to versionId }
            .flatMapLatest { (chapter, versionId) ->
                if (chapter != null) {
                    cache.observe(listOf("story", "path", chapter.chapterId, versionId)) {
                        storyApi.getStoryPathDetail(chapter.chapterId, versionId)
                    }
                } else {
                    flowOf(QueryState.Loading)
                }
            }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val runState: StateFlow<QueryState<StoryRunState>> = versionIdFlow
        .flatMapLatest { versionId ->
            if (bookId > 0) {
                cache.observe(listOf("story", "run-state", bookId, versionId)) {
                    storyApi.getStoryRunState(bookId, versionId)
                }
            } else {
                flowOf(QueryState.Loading)
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val endingsState: StateFlow<QueryState<StoryEndingsData>> = versionIdFlow
        .flatMapLatest { versionId ->
            if (bookId > 0) {
                cache.observe(listOf("story", "endings", bookId, versionId)) {
                    storyApi.getStoryEndings(bookId, versionId)
                }
            } else {
                flowOf(QueryState.Loading)
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    // 与 React 的 useStoryCataloguePage 一致：即使页面不展示数据，也发起并保持这两个查询，
    // 让 switchVersion 的 invalidate(['story']) 能一并失效/重拉。
    val capacitiesState: StateFlow<QueryState<List<JsonElement>>> = versionIdFlow
        .flatMapLatest { versionId ->
            if (bookId > 0) {
                cache.observe(listOf("story", "capacities", bookId, versionId)) {
                    storyApi.getStoryCapacities(bookId, versionId)
                }
            } else {
                flowOf<QueryState<List<JsonElement>>>(QueryState.Loading)
            }
        }
        .stateIn(viewModelScope, SharingStarted.Eagerly, QueryState.Loading)

    val tasksState: StateFlow<QueryState<List<JsonElement>>> = versionIdFlow
        .flatMapLatest { versionId ->
            if (bookId > 0) {
                cache.observe(listOf("story", "tasks", bookId, versionId)) {
                    storyApi.getStoryTasks(bookId, versionId)
                }
            } else {
                flowOf<QueryState<List<JsonElement>>>(QueryState.Loading)
            }
        }
        .stateIn(viewModelScope, SharingStarted.Eagerly, QueryState.Loading)

    private val _showVersions = MutableStateFlow(false)
    val showVersions: StateFlow<Boolean> = _showVersions.asStateFlow()

    private val _showEndings = MutableStateFlow(false)
    val showEndings: StateFlow<Boolean> = _showEndings.asStateFlow()

    private val _switchPending = MutableStateFlow(false)
    val switchPending: StateFlow<Boolean> = _switchPending.asStateFlow()

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()
    private var toastJob: Job? = null

    private fun onlineChapters(state: QueryState<StoryBookDetail?>): List<ChapterBrief> {
        val data = (state as? QueryState.Success)?.data ?: (state as? QueryState.Error)?.data
        return data?.chapters?.filter { it.isOnline } ?: emptyList()
    }

    fun selectChapter(index: Int) {
        selectedChapterIndex.value = index
    }

    fun openVersions() {
        _showVersions.value = true
    }

    fun closeVersions() {
        _showVersions.value = false
    }

    fun openEndings() {
        _showEndings.value = true
    }

    fun closeEndings() {
        _showEndings.value = false
    }

    fun retry() {
        cache.invalidate(listOf("story", "book", bookId))
        cache.invalidate(listOf("story", "versions", bookId))
    }

    fun switchVersion(versionId: Long) {
        if (_switchPending.value) return
        graph.mutationScope.launch {
            _switchPending.value = true
            try {
                storyApi.switchStoryVersion(bookId, versionId)
                selectedChapterIndex.value = null
                _showVersions.value = false
                showToast("已切换版本")
                cache.invalidate(listOf("story"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("版本切换失败，请重试")
            } finally {
                _switchPending.value = false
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
}
