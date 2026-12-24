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

    /** 按 action 路由的假接口：未知 action 或请求方法不符会直接失败，避免写错接口名也通过。 */
    fun routingClient(
        routes: Map<String, String>,
        allowedMethods: Map<String, String>,
        captured: MutableList<Request>? = null,
    ): OkHttpClient {
        return OkHttpClient.Builder()
            .addInterceptor { chain ->
                val request = chain.request()
                captured?.add(request)
                val prefix = "/api/ireading/new_reading/"
                val path = request.url.encodedPath
                val action = if (path.startsWith(prefix)) path.removePrefix(prefix) else error("非法接口路径：$path")
                val body = routes[action]
                    ?: throw AssertionError("未预期的接口 action：$action（请求路径 $path）")
                val expectedMethod = allowedMethods[action] ?: "GET"
                if (request.method != expectedMethod) {
                    throw AssertionError("接口 $action 方法应为 $expectedMethod，实际 ${request.method}")
                }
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
        action: String,
        apiBase: String = "http://test.local",
        captured: MutableList<Request>? = null,
        method: String = "GET",
    ): ApiClient = ApiClient(
        routingClient(mapOf(action to readResource(fixture)), mapOf(action to method), captured),
        { apiBase },
    )
}
