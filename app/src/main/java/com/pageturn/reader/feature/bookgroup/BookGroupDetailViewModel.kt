package com.pageturn.reader.feature.bookgroup

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.BookPackageBrief
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class BookGroupDetailViewModel(
    private val graph: AppGraph,
    private val packageId: Long,
) : ViewModel() {
    private val cache = graph.queryCache

    val packageState: StateFlow<QueryState<BookPackageBrief?>> =
        if (packageId > 0) {
            cache.observe(listOf("book", "package", packageId)) { graph.bookApi.getBookPackageInfo(packageId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            flowOf<QueryState<BookPackageBrief?>>(QueryState.Loading)
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        }

    private val _addPending = MutableStateFlow(false)
    val addPending: StateFlow<Boolean> = _addPending.asStateFlow()

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()
    private var toastJob: Job? = null

    fun retry() = cache.invalidate(listOf("book", "package", packageId))

    fun addPackage() {
        if (_addPending.value) return
        viewModelScope.launch {
            _addPending.value = true
            try {
                graph.shelfApi.addBookshelfPackage(packageId)
                showToast("已收藏书单")
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("收藏失败，请重试")
            } finally {
                _addPending.value = false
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
