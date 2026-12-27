package com.pageturn.reader.core.network

object OnlineWriteGuard {
    const val MESSAGE = "线上后端所有人共用一个用户，调试请连本地后端"

    fun shouldBlock(apiBase: String, debugBuild: Boolean, isWrite: Boolean): Boolean {
        return debugBuild && isWrite && apiBase.contains("193.112.22.24")
    }
}
