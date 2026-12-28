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
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class SearchViewModel(
    private val graph: AppGraph,
    initialKeyword: String?,
    private val savedStateHandle: SavedStateHandle = SavedStateHandle(),
) : ViewModel() {
    private val cache = graph.queryCache

    private val _keyword = MutableStateFlow(
        (savedStateHandle[KEY_KEYWORD] as? String) ?: (initialKeyword ?: "").trim(),
    )
    val keyword: StateFlow<String> = _keyword.asStateFlow()

    val booksState: StateFlow<QueryState<PageResult<BookBrief>>> =
        keyword.flatMapLatest { term ->
            if (term.isEmpty()) flowOf(QueryState.Loading)
            else cache.observe(listOf("book-mall", "books")) { graph.bookApi.getEveryBook() }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val articlesState: StateFlow<QueryState<PageResult<ArticleBrief>>> =
        keyword.flatMapLatest { term ->
            if (term.isEmpty()) flowOf(QueryState.Loading)
            else cache.observe(listOf("search", "articles", term), staleTimeMs = 5 * 60_000L) {
                graph.bookApi.getEveryArticle(term)
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    fun setKeyword(next: String) {
        val value = next.trim()
        savedStateHandle[KEY_KEYWORD] = value
        _keyword.value = value
    }

    fun retry() {
        if (booksState.value is QueryState.Error) cache.invalidate(listOf("book-mall", "books"))
        if (articlesState.value is QueryState.Error) cache.invalidate(listOf("search", "articles", keyword.value))
    }

    companion object {
        private const val KEY_KEYWORD = "search_keyword"
    }
}
