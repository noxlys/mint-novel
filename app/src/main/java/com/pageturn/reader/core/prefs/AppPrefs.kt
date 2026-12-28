package com.pageturn.reader.core.prefs

import android.content.Context
import com.pageturn.reader.BuildConfig
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/**
 * 与 WebView 外壳（WebShellActivity.java）共用 SharedPreferences `reader`：
 * - api_base：后端地址。release 包忽略外部传入的 api_base，只使用默认地址；
 *   debug 包接受外部传入并持久化，便于模拟器本地联调。
 * - ui：版本开关（web | native），K5 前默认 web
 */
class AppPrefs(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun resolveApiBase(intentApiBase: String?): String {
        val stored = prefs.getString(KEY_API_BASE, null)
        val base = resolveApiBaseValue(BuildConfig.DEBUG, intentApiBase, stored)
        // release 包只使用默认地址，但不能覆盖旧版本保存的自建后端地址
        if (BuildConfig.DEBUG) {
            val edit = prefs.edit()
            if (base == DEFAULT_API_BASE) edit.remove(KEY_API_BASE) else edit.putString(KEY_API_BASE, base)
            edit.apply()
        }
        return base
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
        const val DEFAULT_API_BASE = BuildConfig.READER_API_BASE
        const val LEGACY_API_BASE = "http://193.112.22.24:8787"
        const val UI_WEB = "web"
        const val UI_NATIVE = "native"

        /** 纯函数便于单测：release 忽略外部 api_base，debug 接受外部传入并迁移旧地址。 */
        fun resolveApiBaseValue(debugBuild: Boolean, intentApiBase: String?, stored: String?): String {
            if (!debugBuild) return DEFAULT_API_BASE
            return normalizedBase(intentApiBase)
                ?: normalizedBase(stored)?.takeUnless { it == LEGACY_API_BASE }
                ?: DEFAULT_API_BASE
        }

        private fun normalizedBase(value: String?): String? {
            val url = value?.trim()?.toHttpUrlOrNull() ?: return null
            if (url.username.isNotEmpty() || url.password.isNotEmpty() ||
                url.query != null || url.fragment != null
            ) return null
            return url.toString().trimEnd('/')
        }
    }
}
