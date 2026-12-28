package com.pageturn.reader.core.update

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.io.File
import java.security.MessageDigest

/** 解析并校验更新包地址：只允许与 apiBase 同一 host。 */
internal fun resolveTrustedApkUrl(apiBase: String, apkUrl: String): String? {
    val base = apiBase.trimEnd('/').toHttpUrlOrNull() ?: return null
    if (apkUrl.isBlank() || apkUrl.startsWith("//")) return null
    val target = if (apkUrl.startsWith("http://") || apkUrl.startsWith("https://")) {
        apkUrl.toHttpUrlOrNull()
    } else {
        // A self-hosted API can share a domain under a prefix such as /mint.
        (base.toString().trimEnd('/') + "/" + apkUrl.trimStart('/')).toHttpUrlOrNull()
    } ?: return null
    if (!target.host.equals(base.host, ignoreCase = true)) return null
    return target.toString()
}

internal fun sha256Hex(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

internal fun sha256File(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
        val buffer = ByteArray(8192)
        while (true) {
            val n = input.read(buffer)
            if (n == -1) break
            digest.update(buffer, 0, n)
        }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
}
