package com.pageturn.reader.feature.bookshelf

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.PageResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class BookshelfViewModel(private val graph: AppGraph) : ViewModel() {
    val shelfState: StateFlow<QueryState<PageResult<BookBrief>>> =
        graph.queryCache.observe(listOf("shelf")) { graph.shelfApi.getMyBookshelf() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _removePending = MutableStateFlow(false)
    val removePending: StateFlow<Boolean> = _removePending.asStateFlow()

    fun retry() = graph.queryCache.invalidate(listOf("shelf"))

    fun removeBook(bookId: Long) {
        if (_removePending.value) return
        graph.mutationScope.launch {
            _removePending.value = true
            try {
                graph.shelfApi.cancelBookshelfBook(bookId)
                graph.queryCache.invalidate(listOf("shelf"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
            } finally {
                _removePending.value = false
            }
        }
    }
}
