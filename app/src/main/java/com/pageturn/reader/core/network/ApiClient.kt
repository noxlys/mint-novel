package com.pageturn.reader.core.network

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException

/**
 * 对应 ui/src/api/client.ts 的 request()：
 * 返回 envelope.data；data 为 null 时返回 null。
 */
class ApiClient(
    private val http: OkHttpClient,
    private val apiBase: () -> String,
    private val debugBuild: Boolean = false,
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
) {
    suspend fun request(
        action: String,
        query: Map<String, Any?> = emptyMap(),
        body: JsonObject? = null,
    ): JsonElement? = withContext(ioDispatcher) {
        val base = apiBase().trimEnd('/')
        val urlBuilder = "${base}$API_PREFIX/$action".toHttpUrlOrNull()?.newBuilder()
            ?: throw ApiException("网络请求失败", action)
        for ((key, value) in query) {
            if (value != null) urlBuilder.addQueryParameter(key, value.toString())
        }
        val url = urlBuilder.build()

        if (OnlineWriteGuard.shouldBlock(base, debugBuild, body != null)) {
            throw ApiException(OnlineWriteGuard.MESSAGE, action)
        }

        val requestBuilder = Request.Builder().url(url)
        if (body != null) {
            val payload = ApiJson.encodeToString(JsonObject.serializer(), body)
            requestBuilder.post(payload.toRequestBody(JSON_MEDIA_TYPE))
        } else {
            requestBuilder.get()
        }

        val response = try {
            http.newCall(requestBuilder.build()).execute()
        } catch (e: IOException) {
            throw ApiException(e.message ?: "网络请求失败", action)
        }

        response.use { res ->
            if (!res.isSuccessful) {
                throw ApiException("HTTP ${res.code}", action)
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
            val data = envelope["data"]
            if (data == null || data is JsonNull) null else data
        }
    }

    companion object {
        const val API_PREFIX = "/api/ireading/new_reading"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
