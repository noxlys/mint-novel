package com.pageturn.reader.feature.bookdetail

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookComment
import com.pageturn.reader.data.model.BookDetail
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class BookDetailViewModel(
    private val graph: AppGraph,
    private val bookId: Long,
) : ViewModel() {
    private val cache = graph.queryCache

    val bookState: StateFlow<QueryState<BookDetail?>> =
        if (bookId > 0) {
            cache.observe(listOf("book", "detail", bookId)) { graph.bookApi.getBookDetail(bookId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            MutableStateFlow<QueryState<BookDetail?>>(QueryState.Success(null)).asStateFlow()
        }

    val commentsState: StateFlow<QueryState<List<BookComment>>> =
        if (bookId > 0) {
            cache.observe(listOf("book", "comments", bookId)) { graph.bookApi.getBookComments(bookId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            MutableStateFlow<QueryState<List<BookComment>>>(QueryState.Success(emptyList())).asStateFlow()
        }

    private val _shelfPending = MutableStateFlow(false)
    val shelfPending: StateFlow<Boolean> = _shelfPending.asStateFlow()

    /** 已确认成功的写操作结果，详情刷新失败/旧数据时优先展示；刷新成功后与服务端对齐清空。 */
    private val _confirmedShelf = MutableStateFlow<Boolean?>(null)
    val confirmedShelf: StateFlow<Boolean?> = _confirmedShelf.asStateFlow()

    init {
        viewModelScope.launch {
            bookState.collect { state ->
                if (state is QueryState.Success) {
                    _confirmedShelf.value = null
                }
            }
        }
    }

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()
    private var toastJob: Job? = null

    fun showToast(text: String) {
        _toast.value = text
        toastJob?.cancel()
        toastJob = viewModelScope.launch {
            delay(2200)
            _toast.value = ""
        }
    }

    fun retryBook() = cache.invalidate(listOf("book", "detail", bookId))

    fun retryComments() = cache.invalidate(listOf("book", "comments", bookId))

    fun addShelf() {
        if (_shelfPending.value) return
        graph.mutationScope.launch {
            _shelfPending.value = true
            try {
                graph.shelfApi.addBookshelfBook(bookId)
                _confirmedShelf.value = true
                showToast("已加入书架")
                cache.invalidate(listOf("book", "detail", bookId))
                cache.invalidate(listOf("shelf"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("加入书架失败，请重试")
            } finally {
                _shelfPending.value = false
            }
        }
    }

    fun removeShelf() {
        if (_shelfPending.value) return
        graph.mutationScope.launch {
            _shelfPending.value = true
            try {
                graph.shelfApi.cancelBookshelfBook(bookId)
                _confirmedShelf.value = false
                showToast("已移出书架")
                cache.invalidate(listOf("book", "detail", bookId))
                cache.invalidate(listOf("shelf"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("移出书架失败，请重试")
            } finally {
                _shelfPending.value = false
            }
        }
    }
}
