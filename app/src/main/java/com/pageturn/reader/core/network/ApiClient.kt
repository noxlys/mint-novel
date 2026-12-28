package com.pageturn.reader.core.network

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * 对应 ui/src/api/client.ts 的 request()：
 * 返回 envelope.data；data 为 null 时返回 null。
 */
class ApiClient(
    http: OkHttpClient,
    private val apiBase: () -> String,
    private val debugBuild: Boolean = false,
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    private val sessions: ReaderSessions? = null,
) {
    // Never replay a private request at a redirected URL (even on the same host).
    private val http = http.newBuilder().followRedirects(false).followSslRedirects(false).build()
    // Older full-library servers build the article index on the first search.
    // Share the connection pool and keep the normal timeout on subsequent pages.
    private val firstSearchHttp by lazy {
        if (this.http.readTimeoutMillis in 1 until 45_000) {
            this.http.newBuilder().readTimeout(45, TimeUnit.SECONDS).build()
        } else this.http
    }

    suspend fun request(
        action: String,
        query: Map<String, Any?> = emptyMap(),
        body: JsonObject? = null,
    ): JsonElement? = withContext(ioDispatcher) {
        require(ACTION.matches(action) && action != "reader/session")
        val base = apiBase().trimEnd('/')
        val urlBuilder = "${base}$API_PREFIX/$action".toHttpUrlOrNull()?.newBuilder()
            ?: throw ApiException("网络请求失败", action)
        for ((key, value) in query) {
            if (value != null) urlBuilder.addQueryParameter(key, value.toString())
        }
        val url = urlBuilder.build()

        val credential = try {
            sessions?.credential(base)
        } catch (_: IOException) {
            throw ApiException("无法建立阅读身份，请检查网络后重试", action)
        }
        if (OnlineWriteGuard.shouldBlock(base, debugBuild, body != null, credential != null)) {
            throw ApiException(OnlineWriteGuard.MESSAGE, action)
        }

        val requestBuilder = Request.Builder().url(url)
        if (credential != null) requestBuilder.header("Authorization", "Bearer ${credential.token}")
        if (body != null) {
            val payload = ApiJson.encodeToString(JsonObject.serializer(), body)
            requestBuilder.post(payload.toRequestBody(JSON_MEDIA_TYPE))
        } else {
            requestBuilder.get()
        }

        val firstArticleSearch = action == "get_all_articles" && body == null &&
            query["keyword"] != null && query["last_article_id"] == null
        val transport = if (firstArticleSearch) firstSearchHttp else http
        val response = try {
            transport.newCall(requestBuilder.build()).execute()
        } catch (e: IOException) {
            throw ApiException(e.message ?: "网络请求失败", action)
        }

        response.use { res ->
            if (res.code == 401 && credential != null) {
                val invalid = runCatching {
                    ApiJson.parseToJsonElement(res.body.string()).jsonObject["reason"]?.jsonPrimitive?.content == "invalid_device"
                }.getOrDefault(false)
                // A gateway can also return 401. Keep the only copy of the device
                // credential until the reading service explicitly rejects it.
                if (!invalid || sessions?.isCurrent(base, credential) != true) {
                    throw ApiException("暂时无法验证阅读身份，请稍后重试", action, 401)
                }
                sessions.changeReader(base, credential, null)
                throw ApiException("此设备已解除同步，请重新打开书架", action, 401, deviceInvalid = true)
            }
            if (res.code == 503 && credential != null) {
                throw ApiException("阅读服务暂不可用，请稍后重试", action, 503)
            }
            if (!res.isSuccessful) {
                val error = if (action.startsWith("reader/")) runCatching {
                    ApiJson.parseToJsonElement(res.body.string()).jsonObject["message"]?.jsonPrimitive?.content
                }.getOrNull() else null
                throw ApiException(error ?: "HTTP ${res.code}", action, res.code)
            }
            val raw = try {
                res.body.string()
            } catch (e: IOException) {
                throw ApiException(e.message ?: "网络请求失败", action)
            }
            val envelope = try {
                ApiJson.parseToJsonElement(raw).jsonObject
            } catch (e: Exception) {
                throw ApiException("接口返回异常", action)
            }
            val code = envelope["code"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: 0.0
            if (code != 1.0) {
                val message = (envelope["message"] as? kotlinx.serialization.json.JsonPrimitive)
                    ?.takeIf { it.isString }?.content?.takeIf { it.isNotEmpty() }
                    ?: (envelope["msg"] as? kotlinx.serialization.json.JsonPrimitive)
                        ?.takeIf { it.isString }?.content?.takeIf { it.isNotEmpty() }
                    ?: "接口返回异常"
                throw ApiException(message, action)
            }
            // A request can finish after a different response paired or revoked this device.
            if (base != apiBase().trimEnd('/') || (credential != null && sessions?.isCurrent(base, credential) != true)) {
                throw ApiException("阅读身份已切换，请刷新", action)
            }
            val data = envelope["data"]
            if (credential != null && (action == "reader/accept" || action == "reader/status")) {
                val id = (data as? JsonObject)?.get("readerId")?.jsonPrimitive?.longOrNull
                if (id != null && id > 0) sessions?.changeReader(base, credential, id)
            }
            if (data == null || data is JsonNull) null else data
        }
    }

    companion object {
        const val API_PREFIX = "/api/ireading/new_reading"
        private val ACTION = Regex("[a-zA-Z0-9_]+(?:/[a-zA-Z0-9_]+)*")
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
