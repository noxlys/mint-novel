package com.pageturn.reader

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.ApiException
import com.pageturn.reader.core.network.ReaderSessions
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class ReaderSessionsTest {
    @get:Rule val files = TemporaryFolder()
    private val base = "https://example.test/mint"

    private fun server(route: (Request) -> Pair<Int, String>) = OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        val (status, response) = route(request)
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(status).message("test")
            .body(response.toResponseBody()).build()
    }.build()

    @Test
    fun parallelRequestsCreateOneCredentialPerBaseAndRestoreAfterRestart() = runBlocking {
        val sessions = AtomicInteger()
        val http = server { request ->
            if (request.url.encodedPath.endsWith("/reader/session")) {
                assertNull(request.header("Authorization"))
                val id = sessions.incrementAndGet()
                200 to """{"code":1,"data":{"token":"${id.toString().repeat(43)}","readerId":$id}}"""
            } else {
                assertFalse(request.url.toString().contains("Bearer"))
                assertEquals("Bearer " + "1".repeat(43), request.header("Authorization"))
                200 to """{"code":1,"data":{}}"""
            }
        }
        val store = ReaderSessions(files.root, http)
        val api = ApiClient(http, { base }, sessions = store)
        List(10) { async(Dispatchers.IO) { api.request("get_my_notes") } }.awaitAll()
        assertEquals(1, sessions.get())
        val restored = ReaderSessions(files.root, http)
        ApiClient(http, { base }, sessions = restored).request("get_my_notes")
        assertEquals("$base#reader=1", restored.scope(base))
        assertEquals(2L, restored.credential("$base/other")?.readerId)
        assertNull(restored.credential("http://example.test/mint"))
        assertEquals(2, sessions.get())
    }

    @Test
    fun revokedCredentialsClearTheirOwnScopeAndNeverReplayWrites() = runBlocking {
        val writes = AtomicInteger()
        val changes = AtomicInteger()
        val http = server { request ->
            when (request.url.encodedPath.substringAfterLast('/')) {
                "session" -> 200 to """{"code":1,"data":{"token":"${"a".repeat(43)}","readerId":2}}"""
                "accept" -> 200 to """{"code":1,"data":{"readerId":1,"devices":2}}"""
                else -> {
                    writes.incrementAndGet()
                    401 to """{"code":401,"reason":"invalid_device","message":"revoked"}"""
                }
            }
        }
        val store = ReaderSessions(files.root, http) { changes.incrementAndGet() }
        val api = ApiClient(http, { base }, sessions = store)
        api.request("reader/accept", body = JsonObject(emptyMap()))
        assertEquals("$base#reader=1", store.scope(base))
        assertEquals(1L, ReaderSessions(files.root, http).credential(base)?.readerId)
        val result = runCatching { api.request("add_note", body = JsonObject(emptyMap())) }
        val denied = result.exceptionOrNull() as ApiException
        assertEquals(401, denied.status)
        assertTrue(denied.deviceInvalid)
        assertEquals(1, writes.get())
        assertEquals(2, changes.get())
        assertTrue(files.root.listFiles().orEmpty().isEmpty())
    }

    @Test
    fun maintenanceAndGatewayFailuresPreserveTheOriginalDevice() = runBlocking {
        val issued = AtomicInteger()
        val calls = AtomicInteger()
        val http = server { request ->
            if (request.url.encodedPath.endsWith("/reader/session")) {
                issued.incrementAndGet()
                200 to """{"code":1,"data":{"token":"${"a".repeat(43)}","readerId":9}}"""
            } else {
                assertEquals("Bearer " + "a".repeat(43), request.header("Authorization"))
                when (calls.incrementAndGet()) {
                    1 -> 503 to """{"code":503,"message":"maintenance"}"""
                    2 -> 401 to "<html>gateway unavailable</html>"
                    3 -> 401 to """{"code":401,"message":"reader credential required"}"""
                    else -> 200 to """{"code":1,"data":{"readerId":9,"devices":1}}"""
                }
            }
        }
        repeat(3) {
            val store = ReaderSessions(files.root, http)
            val api = ApiClient(http, { base }, sessions = store)
            val failure = runCatching { api.request("add_note", body = JsonObject(emptyMap())) }
            assertFalse((failure.exceptionOrNull() as ApiException).deviceInvalid)
            assertEquals("$base#reader=9", store.scope(base))
        }
        val restored = ReaderSessions(files.root, http)
        ApiClient(http, { base }, sessions = restored).request("reader/status")
        assertEquals(1, issued.get())
        assertEquals(4, calls.get())
    }

    @Test
    fun aConflictDuringPairingKeepsTheDeviceAndDoesNotRetryTheOldWrite() = runBlocking {
        val token = "p".repeat(43)
        val issued = AtomicInteger()
        val writes = AtomicInteger()
        val http = server { request ->
            if (request.url.encodedPath.endsWith("/reader/session")) {
                issued.incrementAndGet()
                200 to """{"code":1,"data":{"token":"$token","readerId":2}}"""
            } else {
                assertEquals("Bearer $token", request.header("Authorization"))
                if (request.url.encodedPath.endsWith("/reader/status")) {
                    200 to """{"code":1,"data":{"readerId":1,"devices":2}}"""
                } else {
                    writes.incrementAndGet()
                    409 to """{"code":409,"message":"阅读身份已切换，请刷新"}"""
                }
            }
        }
        val api = ApiClient(http, { base }, sessions = ReaderSessions(files.root, http))
        val result = runCatching { api.request("add_note", body = JsonObject(emptyMap())) }
        val failure = result.exceptionOrNull() as ApiException
        assertEquals(409, failure.status)
        assertFalse(failure.deviceInvalid)
        // Simulate a restart before the acceptance response reached the receiver.
        val restored = ReaderSessions(files.root, http)
        ApiClient(http, { base }, sessions = restored).request("reader/status")
        assertEquals("$base#reader=1", restored.scope(base))
        assertEquals(1, issued.get())
        assertEquals(1, writes.get())
    }

    @Test
    fun lateNoteResponsesCannotCrossAReaderChange() = runBlocking {
        val started = CompletableDeferred<Unit>()
        val release = CountDownLatch(1)
        val http = server { request ->
            when (request.url.encodedPath.substringAfterLast('/')) {
                "session" -> 200 to """{"code":1,"data":{"token":"${"b".repeat(43)}","readerId":2}}"""
                "accept" -> 200 to """{"code":1,"data":{"readerId":1,"devices":2}}"""
                else -> {
                    started.complete(Unit)
                    check(release.await(10, TimeUnit.SECONDS))
                    200 to """{"code":1,"data":{"content":"previous"}}"""
                }
            }
        }
        val store = ReaderSessions(files.root, http)
        val api = ApiClient(http, { base }, sessions = store)
        val old = async(Dispatchers.IO) { runCatching { api.request("get_my_notes") } }
        try {
            kotlinx.coroutines.withTimeout(10_000) { started.await() }
            api.request("reader/accept", body = JsonObject(emptyMap()))
        } finally {
            release.countDown()
        }
        assertEquals("阅读身份已切换，请刷新", old.await().exceptionOrNull()?.message)
        assertEquals("$base#reader=1", store.scope(base))
    }

    @Test
    fun aFailedBootstrapOrEscapingActionDoesNotSendTheBusinessRequest() = runBlocking {
        val calls = AtomicInteger()
        val http = server { request ->
            calls.incrementAndGet()
            assertTrue(request.url.encodedPath.endsWith("/reader/session"))
            503 to "{}"
        }
        val api = ApiClient(http, { base }, sessions = ReaderSessions(files.root, http))
        for (name in listOf("../other", "reader/session", "https://other.test", "add_note")) {
            assertTrue(runCatching { api.request(name, body = JsonObject(emptyMap())) }.isFailure)
        }
        assertEquals(1, calls.get())
    }
}
