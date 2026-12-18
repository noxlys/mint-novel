package com.pageturn.reader.core.prefs

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.IOException

private val Context.readerSettingsDataStore by preferencesDataStore(name = "reader_settings")

data class ReaderSettings(
    val fontSize: Int = 16,
    val darkMode: Boolean = false,
    val showTranslation: Boolean = false,
)

/** 对应 ui/src/stores/readerSettings.ts：字号 16（14–24），夜间与译文默认关闭。 */
class ReaderSettingsStore(context: Context, private val scope: CoroutineScope) {
    private val dataStore = context.applicationContext.readerSettingsDataStore

    val settings: StateFlow<ReaderSettings> = dataStore.data
        .catch { error ->
            if (error is IOException) emit(emptyPreferences()) else throw error
        }
        .map { prefs ->
            ReaderSettings(
                fontSize = (prefs[FONT_SIZE] ?: 16).coerceIn(14, 24),
                darkMode = prefs[DARK_MODE] ?: false,
                showTranslation = prefs[SHOW_TRANSLATION] ?: false,
            )
        }
        .stateIn(scope, SharingStarted.Eagerly, ReaderSettings())

    fun setFontSize(size: Int) {
        scope.launch {
            dataStore.edit { prefs -> prefs[FONT_SIZE] = size.coerceIn(14, 24) }
        }
    }

    fun toggleDarkMode() {
        scope.launch {
            dataStore.edit { prefs -> prefs[DARK_MODE] = !(prefs[DARK_MODE] ?: false) }
        }
    }

    fun toggleTranslation() {
        scope.launch {
            dataStore.edit { prefs -> prefs[SHOW_TRANSLATION] = !(prefs[SHOW_TRANSLATION] ?: false) }
        }
    }

    private companion object {
        val FONT_SIZE = intPreferencesKey("font_size")
        val DARK_MODE = booleanPreferencesKey("dark_mode")
        val SHOW_TRANSLATION = booleanPreferencesKey("show_translation")
    }
}
