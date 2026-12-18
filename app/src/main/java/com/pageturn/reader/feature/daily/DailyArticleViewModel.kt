package com.pageturn.reader.feature.daily

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.data.model.PageResult
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn

class DailyArticleViewModel(private val graph: AppGraph) : ViewModel() {
    val dailyState: StateFlow<QueryState<PageResult<ArticleBrief>>> =
        graph.queryCache.observe(listOf("daily", "list")) { graph.bookApi.getDailyList(pageSize = 50) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    fun retry() = graph.queryCache.invalidate(listOf("daily", "list"))
}
