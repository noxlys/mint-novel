package com.pageturn.reader.core.prefs

import android.content.Context
import com.pageturn.reader.BuildConfig

/**
 * 与 WebView 外壳（WebShellActivity.java）共用 SharedPreferences `reader`：
 * - api_base：后端地址。release 包忽略外部传入的 api_base，只使用默认地址；
 *   debug 包接受外部传入并持久化，便于模拟器本地联调。
 * - ui：版本开关（web | native），K5 前默认 web
 */
class AppPrefs(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun resolveApiBase(intentApiBase: String?): String {
        if (!BuildConfig.DEBUG) {
            prefs.edit().putString(KEY_API_BASE, DEFAULT_API_BASE).apply()
            return DEFAULT_API_BASE
        }
        var base: String
        if (!intentApiBase.isNullOrBlank()) {
            base = intentApiBase.trim()
            prefs.edit().putString(KEY_API_BASE, base).apply()
        } else {
            base = prefs.getString(KEY_API_BASE, DEFAULT_API_BASE) ?: DEFAULT_API_BASE
            if (base == LEGACY_API_BASE) {
                base = DEFAULT_API_BASE
                prefs.edit().putString(KEY_API_BASE, base).apply()
            }
        }
        return base.trimEnd('/')
    }

    /** 读取当前已保存的后端地址；旧值迁移只在启动解析（resolveApiBase）时做一次。 */
    fun apiBase(): String {
        if (!BuildConfig.DEBUG) return DEFAULT_API_BASE
        val base = prefs.getString(KEY_API_BASE, DEFAULT_API_BASE) ?: DEFAULT_API_BASE
        return base.trimEnd('/')
    }

    fun setUiVersion(version: String) {
        prefs.edit().putString(KEY_UI, version).apply()
    }

    fun uiVersion(): String = prefs.getString(KEY_UI, UI_WEB) ?: UI_WEB

    companion object {
        const val PREFS_NAME = "reader"
        const val KEY_API_BASE = "api_base"
        const val KEY_UI = "ui"
        const val DEFAULT_API_BASE = "http://193.112.22.24:8787"
        const val LEGACY_API_BASE = "http://10.0.2.2:8787"
        const val UI_WEB = "web"
        const val UI_NATIVE = "native"
    }
}
