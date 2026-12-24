package com.pageturn.reader.feature.search

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.PageResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn

class SearchViewModel(
    private val graph: AppGraph,
    initialKeyword: String?,
    private val savedStateHandle: SavedStateHandle = SavedStateHandle(),
) : ViewModel() {
    private val cache = graph.queryCache

    val booksState: StateFlow<QueryState<PageResult<BookBrief>>> =
        cache.observe(listOf("search", "books"), staleTimeMs = 5 * 60_000L) { graph.bookApi.getBooks(pageSize = 100) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val articlesState: StateFlow<QueryState<PageResult<ArticleBrief>>> =
        cache.observe(listOf("search", "articles"), staleTimeMs = 5 * 60_000L) { graph.bookApi.getAllArticles(pageSize = 100) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _keyword = MutableStateFlow(
        (savedStateHandle[KEY_KEYWORD] as? String) ?: (initialKeyword ?: "").trim(),
    )
    val keyword: StateFlow<String> = _keyword.asStateFlow()

    fun setKeyword(next: String) {
        val value = next.trim()
        savedStateHandle[KEY_KEYWORD] = value
        _keyword.value = value
    }

    fun retry() {
        cache.invalidate(listOf("search", "books"))
        cache.invalidate(listOf("search", "articles"))
    }

    companion object {
        private const val KEY_KEYWORD = "search_keyword"
    }
}
