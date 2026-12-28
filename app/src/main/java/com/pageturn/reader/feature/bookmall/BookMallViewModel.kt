package com.pageturn.reader.feature.bookmall

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.BookPackageBrief
import com.pageturn.reader.data.model.GradeItem
import com.pageturn.reader.data.model.PageResult
import com.pageturn.reader.data.model.TagItem
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn

class BookMallViewModel(
    private val graph: AppGraph,
    initialTag: String,
    private val savedStateHandle: SavedStateHandle = SavedStateHandle(),
) : ViewModel() {
    private val cache = graph.queryCache

    val booksState: StateFlow<QueryState<PageResult<BookBrief>>> =
        cache.observe(listOf("book-mall", "books")) { graph.bookApi.getEveryBook() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val tagsState: StateFlow<QueryState<List<TagItem>>> =
        cache.observe(listOf("book-mall", "tags")) { graph.bookApi.getTags() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val gradesState: StateFlow<QueryState<List<GradeItem>>> =
        cache.observe(listOf("book-mall", "grades")) { graph.bookApi.getGrades() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val packagesState: StateFlow<QueryState<List<BookPackageBrief>>> =
        cache.observe(listOf("book-mall", "packages")) { graph.bookApi.getBookPackages() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _selectedTag = MutableStateFlow(savedStateHandle[KEY_TAG] ?: initialTag)
    val selectedTag: StateFlow<String> = _selectedTag.asStateFlow()

    fun selectTag(tag: String) {
        savedStateHandle[KEY_TAG] = tag
        _selectedTag.value = tag
    }

    fun retryTags() = cache.invalidate(listOf("book-mall", "tags"))

    fun retryBooks() = cache.invalidate(listOf("book-mall", "books"))

    fun retryPackages() = cache.invalidate(listOf("book-mall", "packages"))

    companion object {
        private const val KEY_TAG = "book_mall_selected_tag"
    }
}
