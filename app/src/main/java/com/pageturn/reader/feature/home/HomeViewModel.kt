package com.pageturn.reader.feature.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.DailyFreeBook
import com.pageturn.reader.data.model.DailyQuote
import com.pageturn.reader.data.model.TodayCommend
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class HomeViewModel(private val graph: AppGraph) : ViewModel() {
    private val cache = graph.queryCache

    val commendState: StateFlow<QueryState<TodayCommend>> =
        cache.observe(listOf("home", "today-commend")) { graph.homeApi.getTodayCommend() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val hotState: StateFlow<QueryState<List<BookBrief>>> =
        cache.observe(listOf("home", "hot-read-books")) { graph.homeApi.getHotReadBooks() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val quoteState: StateFlow<QueryState<DailyQuote?>> =
        cache.observe(listOf("home", "daily-quote")) { graph.homeApi.getDailyQuote() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val freeBookState: StateFlow<QueryState<DailyFreeBook?>> =
        cache.observe(listOf("home", "daily-free-book")) { graph.homeApi.getDailyFreeBook() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val quote: StateFlow<DailyQuote?> = quoteState
        .map { (it as? QueryState.Success)?.data ?: (it as? QueryState.Error)?.data }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val freeBook: StateFlow<DailyFreeBook?> = freeBookState
        .map { (it as? QueryState.Success)?.data ?: (it as? QueryState.Error)?.data }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    private val _switchPending = MutableStateFlow(false)
    val switchPending: StateFlow<Boolean> = _switchPending.asStateFlow()

    fun switchLevel(readLevel: String) {
        if (_switchPending.value) return
        graph.mutationScope.launch {
            _switchPending.value = true
            try {
                graph.homeApi.switchMintDailyLevel(readLevel)
                cache.invalidate(listOf("home", "today-commend"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // React 版 mutation 错误未展示，保持一致
            } finally {
                _switchPending.value = false
            }
        }
    }

    fun retryCommend() = cache.invalidate(listOf("home", "today-commend"))

    fun retryHot() = cache.invalidate(listOf("home", "hot-read-books"))
}
