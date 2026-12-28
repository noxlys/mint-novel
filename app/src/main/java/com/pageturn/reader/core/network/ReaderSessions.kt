package com.pageturn.reader.core.network

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/** One opaque device credential per service. Only called from the IO dispatcher. */
class ReaderSessions(
    private val directory: File,
    http: OkHttpClient,
    private val debugBuild: Boolean = false,
    private val onReaderChanged: () -> Unit = {},
) {
    private val transport = http.newBuilder().followRedirects(false).followSslRedirects(false).build()
    private val active = ConcurrentHashMap<String, Credential>()
    private val legacy = mutableSetOf<String>()

    // No generated toString() containing the bearer.
    class Credential(val token: String, val readerId: Long)

    fun scope(base: String): String = active[base]?.let { "$base#reader=${it.readerId}" } ?: base

    internal fun isCurrent(base: String, value: Credential): Boolean = active[base] === value

    private fun file(base: String): File {
        val id = MessageDigest.getInstance("SHA-256").digest(base.toByteArray())
            .joinToString("") { "%02x".format(it) }
        return File(directory, "reader-$id")
    }

    private fun persist(base: String, value: Credential) {
        directory.mkdirs()
        val tmp = File.createTempFile("reader-", ".tmp", directory)
        try {
            tmp.writeText("${value.token}\n${value.readerId}")
            Files.move(tmp.toPath(), file(base).toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            active[base] = value
        } finally {
            tmp.delete()
        }
    }

    @Synchronized
    fun credential(base: String): Credential? {
        active[base]?.let { return it }
        val url = base.toHttpUrlOrNull() ?: return null
        if (!url.isHttps && url.host !in setOf("localhost", "127.0.0.1", "::1") &&
            !(debugBuild && url.host == "10.0.2.2")) return null
        if (base in legacy) return null
        val saved = file(base)
        if (saved.isFile) {
            val lines = saved.readLines()
            val id = lines.getOrNull(1)?.toLongOrNull()
            if (id == null || id <= 0 || !tokenPattern.matches(lines.firstOrNull().orEmpty())) {
                throw ApiException("本机阅读凭证损坏", "reader/session")
            }
            return Credential(lines.first(), id).also { active[base] = it }
        }
        val action = "reader/session"
        val request = Request.Builder().url("$base${ApiClient.API_PREFIX}/$action")
            .post("{}".toRequestBody("application/json".toMediaType())).build()
        transport.newCall(request).execute().use { response ->
            val envelope = if (response.isSuccessful) {
                runCatching { ApiJson.parseToJsonElement(response.body.string()).jsonObject }.getOrNull()
            } else null
            val data = envelope?.get("data")
            // Older single-user SQLite endpoints have no session operation.
            if ((response.code == 404 || (data is JsonNull && envelope["code"]?.jsonPrimitive?.content == "1")) &&
                url.host != OnlineWriteGuard.PRODUCTION_HOST) {
                legacy.add(base)
                return null
            }
            val token = (data as? JsonObject)?.get("token")?.jsonPrimitive?.contentOrNull.orEmpty()
            val id = (data as? JsonObject)?.get("readerId")?.jsonPrimitive?.longOrNull
            if (id == null || id <= 0 || !tokenPattern.matches(token)) throw ApiException("无法建立阅读身份，请重试", action)
            return Credential(token, id).also { persist(base, it) }
        }
    }

    @Synchronized
    fun changeReader(base: String, credential: Credential, readerId: Long?) {
        if (active[base] !== credential || readerId == credential.readerId) return
        if (readerId == null) {
            Files.deleteIfExists(file(base).toPath())
            active.remove(base)
        } else {
            require(readerId > 0)
            persist(base, Credential(credential.token, readerId))
        }
        onReaderChanged()
    }

    private companion object {
        val tokenPattern = Regex("[a-zA-Z0-9_-]{43}")
    }
}
