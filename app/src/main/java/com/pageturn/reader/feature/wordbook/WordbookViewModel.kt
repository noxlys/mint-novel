package com.pageturn.reader.feature.wordbook

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.StarWordsData
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class WordbookViewModel(private val graph: AppGraph) : ViewModel() {
    val wordsState: StateFlow<QueryState<StarWordsData>> =
        graph.queryCache.observe(listOf("words", "star")) { graph.wordsApi.getStarWords() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _selecting = MutableStateFlow(false)
    val selecting: StateFlow<Boolean> = _selecting.asStateFlow()

    private val _selected = MutableStateFlow<Set<String>>(emptySet())
    val selected: StateFlow<Set<String>> = _selected.asStateFlow()

    private val _batchPending = MutableStateFlow(false)
    val batchPending: StateFlow<Boolean> = _batchPending.asStateFlow()

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()
    private var toastJob: Job? = null

    fun retry() = graph.queryCache.invalidate(listOf("words", "star"))

    fun toggleSelecting() {
        if (_selecting.value) {
            _selected.value = emptySet()
        }
        _selecting.value = !_selecting.value
    }

    fun toggleWord(word: String) {
        val current = _selected.value
        _selected.value = if (word in current) current - word else current + word
    }

    fun removeSelected() {
        val words = _selected.value.toList()
        if (words.isEmpty() || _batchPending.value) return
        graph.mutationScope.launch {
            _batchPending.value = true
            try {
                graph.wordsApi.batchDelStarWords(words)
                showToast("已移除选中单词")
                _selected.value = emptySet()
                _selecting.value = false
                graph.queryCache.invalidate(listOf("words"))
                graph.queryCache.invalidate(listOf("user", "stat"))
                graph.queryCache.invalidate(listOf("article"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("移除失败，请重试")
            } finally {
                _batchPending.value = false
            }
        }
    }

    fun showToast(text: String) {
        _toast.value = text
        toastJob?.cancel()
        toastJob = viewModelScope.launch {
            delay(2200)
            _toast.value = ""
        }
    }
}
