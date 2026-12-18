package com.pageturn.reader.feature.myreadbooks

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.MyDoneArticlesResult
import com.pageturn.reader.data.model.PageResult
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn

class MyReadBooksViewModel(private val graph: AppGraph) : ViewModel() {
    val booksState: StateFlow<QueryState<PageResult<BookBrief>>> =
        graph.queryCache.observe(listOf("read", "books")) { graph.bookApi.getMyReadBooks() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val articlesState: StateFlow<QueryState<MyDoneArticlesResult>> =
        graph.queryCache.observe(listOf("read", "articles")) { graph.bookApi.getMyDoneArticles() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    fun retryBooks() = graph.queryCache.invalidate(listOf("read", "books"))

    fun retryArticles() = graph.queryCache.invalidate(listOf("read", "articles"))
}
