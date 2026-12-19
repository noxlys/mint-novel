package com.pageturn.reader.feature.setting

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.prefs.ReaderSettings
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.SettingItem
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class SettingViewModel(private val graph: AppGraph) : ViewModel() {
    val settingsState: StateFlow<QueryState<List<SettingItem>>> =
        graph.queryCache.observe(listOf("settings")) { graph.userApi.getSettings() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    val readerSettings: StateFlow<ReaderSettings> = graph.readerSettingsStore.settings

    private val _updatePending = MutableStateFlow(false)
    val updatePending: StateFlow<Boolean> = _updatePending.asStateFlow()

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()
    private var toastJob: Job? = null

    fun retry() = graph.queryCache.invalidate(listOf("settings"))

    fun toggleTranslation() = graph.readerSettingsStore.toggleTranslation()

    fun toggleDarkMode() = graph.readerSettingsStore.toggleDarkMode()

    fun updateSetting(item: SettingItem) {
        if (_updatePending.value) return
        graph.mutationScope.launch {
            _updatePending.value = true
            try {
                graph.userApi.submitSetting(
                    buttonName = item.buttonName,
                    buttonStatus = if (item.buttonStatus == 1L) 0L else 1L,
                    settingDetail = item.settingDetail,
                )
                showToast("设置已保存")
                graph.queryCache.invalidate(listOf("settings"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("保存失败，请重试")
            } finally {
                _updatePending.value = false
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
