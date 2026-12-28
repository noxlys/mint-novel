package com.pageturn.reader.core.network

import android.net.Uri
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebView
import com.pageturn.reader.app.AppGraph
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/** The bundled top-level page can use ApiClient, never read its credential. */
class WebReaderBridge(private val graph: AppGraph, private val base: String) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var port: WebMessagePort? = null

    fun attach(view: WebView, url: String) {
        if (port != null || url.substringBefore('#') != "$ORIGIN/web-v2/index.html") return
        val (local, remote) = view.createWebMessageChannel()
        port = local
        local.setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
            override fun onMessage(port: WebMessagePort, message: WebMessage) {
                val input = runCatching { ApiJson.parseToJsonElement(message.data.orEmpty()).jsonObject }.getOrNull() ?: return
                val id = input["id"]?.jsonPrimitive?.longOrNull ?: return
                scope.launch {
                    val result = try {
                        check(base == graph.prefs.apiBase())
                        val action = input.getValue("action").jsonPrimitive.content
                        val query = (input["query"] as? JsonObject)?.mapValues { it.value.jsonPrimitive.contentOrNull }.orEmpty()
                        val data = graph.apiClient.request(action, query, input["body"] as? JsonObject)
                        buildJsonObject {
                            put("id", id)
                            put("scope", graph.readerSessions.scope(base))
                            put("data", data ?: JsonNull)
                        }
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (error: Exception) {
                        buildJsonObject {
                            put("id", id)
                            put("deviceInvalid", (error as? ApiException)?.deviceInvalid == true)
                            put("error", (error as? ApiException)?.message ?: "网络请求失败")
                        }
                    }
                    if (this@WebReaderBridge.port === port) port.postMessage(WebMessage(result.toString()))
                }
            }
        })
        view.postWebMessage(WebMessage("mint-reader-api", arrayOf(remote)), Uri.parse(ORIGIN))
    }

    fun detach() {
        port?.close()
        port = null
    }

    fun destroy() {
        detach()
        scope.cancel()
    }

    private companion object {
        const val ORIGIN = "https://appassets.androidplatform.net"
    }
}
