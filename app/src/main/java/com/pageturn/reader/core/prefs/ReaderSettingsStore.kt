package com.pageturn.reader.core.prefs

import androidx.datastore.preferences.core.MutablePreferences
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.CoroutineScope
import androidx.datastore.preferences.core.Preferences
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import java.io.IOException

private val Context.readerSettingsDataStore by preferencesDataStore(
    name = "reader_settings",
    corruptionHandler = ReplaceFileCorruptionHandler { emptyPreferences() },
)

data class ReaderSettings(
    val fontSize: Int = 16,
    val darkMode: Boolean = false,
    val showTranslation: Boolean = false,
)

interface ReaderSettingsController {
    val settings: StateFlow<ReaderSettings>
    fun setFontSize(size: Int)
    fun adjustFontSize(delta: Int)
    fun toggleDarkMode()
    fun toggleTranslation()
}

/** 对应 ui/src/stores/readerSettings.ts：字号 16（14–24），夜间与译文默认关闭。 */
class ReaderSettingsStore(context: Context, private val scope: CoroutineScope) : ReaderSettingsController {
    private val dataStore = context.applicationContext.readerSettingsDataStore

    private fun Preferences.toSettings(): ReaderSettings = ReaderSettings(
        fontSize = (this[FONT_SIZE] ?: 16).coerceIn(14, 24),
        darkMode = this[DARK_MODE] ?: false,
        showTranslation = this[SHOW_TRANSLATION] ?: false,
    )

    // 同步读一次已保存的值作为 StateFlow 初值，避免首帧先渲染默认 16px/浅色再跳变。
    private val initialSettings: ReaderSettings = runCatching {
        runBlocking { dataStore.data.first().toSettings() }
    }.getOrDefault(ReaderSettings())

    override val settings: StateFlow<ReaderSettings> = dataStore.data
        .catch { error ->
            if (error is IOException) emit(emptyPreferences()) else throw error
        }
        .map { it.toSettings() }
        .stateIn(scope, SharingStarted.Eagerly, initialSettings)

    override fun setFontSize(size: Int) {
        scope.launch {
            update { prefs -> prefs[FONT_SIZE] = size.coerceIn(14, 24) }
        }
    }

    /** 基于 DataStore 里的最新值做加减，避免连点 A+/A- 时用旧值覆盖丢步。 */
    override fun adjustFontSize(delta: Int) {
        scope.launch {
            update { prefs ->
                val current = (prefs[FONT_SIZE] ?: 16).coerceIn(14, 24)
                prefs[FONT_SIZE] = (current + delta).coerceIn(14, 24)
            }
        }
    }

    override fun toggleDarkMode() {
        scope.launch {
            update { prefs -> prefs[DARK_MODE] = !(prefs[DARK_MODE] ?: false) }
        }
    }

    override fun toggleTranslation() {
        scope.launch {
            update { prefs -> prefs[SHOW_TRANSLATION] = !(prefs[SHOW_TRANSLATION] ?: false) }
        }
    }

    private suspend fun update(transform: (MutablePreferences) -> Unit) {
        try {
            dataStore.edit { transform(it) }
        } catch (_: IOException) {
            // 磁盘已满等情况：本次修改丢弃，保持原设置
        }
    }

    private companion object {
        val FONT_SIZE = intPreferencesKey("font_size")
        val DARK_MODE = booleanPreferencesKey("dark_mode")
        val SHOW_TRANSLATION = booleanPreferencesKey("show_translation")
    }
}
