package com.pageturn.reader.core.network

import java.net.URI

/**
 * 静态资源地址解析（对应 React 的 assetUrl，但原生端直接拼成可加载的绝对地址）：
 * 1. `/h5/static/` 统一成 `/static/`；
 * 2. 绝对地址中路径是 `/static/...` 的，也改为指向 apiBase；
 * 3. 最终拼成 `{apiBase}/static/...`。
 */
object AssetUrls {
    private val absoluteStatic = Regex("^(?:/h5)?(/static/.*)$")

    fun resolve(path: String, apiBase: String): String {
        if (path.isEmpty()) return ""
        if (path.startsWith("data:")) return path
        val base = apiBase.trimEnd('/')

        if (path.startsWith("http://") || path.startsWith("https://")) {
            val uri = runCatching { URI(path) }.getOrNull() ?: return path
            val rawPath = uri.rawPath ?: return path
            val match = absoluteStatic.find(rawPath) ?: return path
            val query = uri.rawQuery?.let { "?$it" } ?: ""
            return base + match.groupValues[1] + query
        }

        val normalized = if (path.startsWith("/h5/static/")) {
            "/static/" + path.removePrefix("/h5/static/")
        } else {
            path
        }
        val withSlash = if (normalized.startsWith("/")) normalized else "/$normalized"
        return base + withSlash
    }
}
