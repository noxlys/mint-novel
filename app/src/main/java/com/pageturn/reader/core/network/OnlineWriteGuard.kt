package com.pageturn.reader.core.network

object OnlineWriteGuard {
    const val PRODUCTION_HOST = "193.112.22.24"
    const val PRODUCTION_BASE = "https://193.112.22.24/mint"
    const val MESSAGE = "请使用已开启用户隔离的 HTTPS 阅读服务"

    fun shouldBlock(apiBase: String, debugBuild: Boolean, isWrite: Boolean, authenticated: Boolean = false): Boolean {
        if (!isWrite || !apiBase.contains(PRODUCTION_HOST)) return false
        if (apiBase.trimEnd('/') == PRODUCTION_BASE) return !authenticated
        return debugBuild || !apiBase.startsWith("https://")
    }
}
