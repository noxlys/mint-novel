package com.pageturn.reader.feature.mynotes

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.NoteItem
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class MyNotesViewModel(private val graph: AppGraph) : ViewModel() {
    val notesState: StateFlow<QueryState<List<NoteItem>>> =
        graph.queryCache.observe(listOf("notes", "mine")) { graph.readerApi.getMyNotes() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _deletePending = MutableStateFlow(false)
    val deletePending: StateFlow<Boolean> = _deletePending.asStateFlow()

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()
    private var toastJob: Job? = null

    fun retry() = graph.queryCache.invalidate(listOf("notes", "mine"))

    fun deleteNote(id: Long) {
        if (_deletePending.value) return
        graph.mutationScope.launch {
            _deletePending.value = true
            try {
                graph.readerApi.delNote(id)
                showToast("笔记已删除")
                graph.queryCache.invalidate(listOf("notes"))
                graph.queryCache.invalidate(listOf("user", "stat"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("删除失败，请重试")
            } finally {
                _deletePending.value = false
            }
        }
    }

    private fun showToast(text: String) {
        _toast.value = text
        toastJob?.cancel()
        toastJob = viewModelScope.launch {
            delay(2200)
            _toast.value = ""
        }
    }
}
