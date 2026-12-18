package com.pageturn.reader

import com.pageturn.reader.core.network.ApiClient
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody

/** 测试共用：直接读取 ui/src/api/__fixtures__ 与 __golden__（Gradle 已加入测试资源目录）。 */
object TestFixtures {
    fun readResource(name: String): String {
        val stream = TestFixtures::class.java.classLoader?.getResourceAsStream(name)
            ?: error("找不到测试资源：$name")
        return stream.bufferedReader().use { it.readText() }
    }

    fun okClient(fixture: String, captured: MutableList<Request>? = null): OkHttpClient {
        return okClientWithBody(readResource(fixture), captured)
    }

    fun okClientWithBody(body: String, captured: MutableList<Request>? = null): OkHttpClient {
        return OkHttpClient.Builder()
            .addInterceptor { chain ->
                val request = chain.request()
                captured?.add(request)
                Response.Builder()
                    .request(request)
                    .protocol(Protocol.HTTP_1_1)
                    .code(200)
                    .message("OK")
                    .body(body.toResponseBody("application/json; charset=utf-8".toMediaType()))
                    .build()
            }
            .build()
    }

    fun apiClient(
        fixture: String,
        apiBase: String = "http://test.local",
        captured: MutableList<Request>? = null,
    ): ApiClient = ApiClient(okClient(fixture, captured), { apiBase })
}
