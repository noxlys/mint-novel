package com.pageturn.reader.feature.myreadbooks

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.MyDoneArticlesResult
import com.pageturn.reader.data.model.PageResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn

class MyReadBooksViewModel(
    private val graph: AppGraph,
    initialShowTab: String? = null,
    private val savedStateHandle: SavedStateHandle = SavedStateHandle(),
) : ViewModel() {
    val booksState: StateFlow<QueryState<PageResult<BookBrief>>> =
        graph.queryCache.observe(listOf("read", "books")) { graph.bookApi.getMyReadBooks() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val articlesState: StateFlow<QueryState<MyDoneArticlesResult>> =
        graph.queryCache.observe(listOf("read", "articles")) { graph.bookApi.getMyDoneArticles() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _tab = MutableStateFlow(
        savedStateHandle[KEY_TAB]
            ?: if (initialShowTab == "articles" || initialShowTab == "article") "articles" else "books",
    )
    val tab: StateFlow<String> = _tab.asStateFlow()

    fun selectTab(next: String) {
        val value = if (next == "articles") "articles" else "books"
        savedStateHandle[KEY_TAB] = value
        _tab.value = value
    }

    fun retryBooks() = graph.queryCache.invalidate(listOf("read", "books"))

    fun retryArticles() = graph.queryCache.invalidate(listOf("read", "articles"))

    companion object {
        private const val KEY_TAB = "my_read_books_tab"
    }
}
