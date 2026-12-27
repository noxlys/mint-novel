package com.pageturn.reader.feature.homeStory

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.StoryBooksData
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn

class HomeStoryViewModel(private val graph: AppGraph) : ViewModel() {
    val storyState: StateFlow<QueryState<StoryBooksData>> =
        graph.queryCache.observe(listOf("story", "books")) { graph.storyApi.getStoryBooks() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    fun retry() = graph.queryCache.invalidate(listOf("story", "books"))
}
