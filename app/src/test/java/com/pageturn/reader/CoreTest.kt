package com.pageturn.reader

import com.pageturn.reader.app.BookDetail
import com.pageturn.reader.app.BookGroupDetail
import com.pageturn.reader.app.BookMall
import com.pageturn.reader.app.Bookshelf
import com.pageturn.reader.app.DailyArticle
import com.pageturn.reader.app.HomeStory
import com.pageturn.reader.app.Mine
import com.pageturn.reader.app.MyFile
import com.pageturn.reader.app.MyNotes
import com.pageturn.reader.app.MyReadBooks
import com.pageturn.reader.app.Recommend
import com.pageturn.reader.app.Reader
import com.pageturn.reader.app.RouteParser
import com.pageturn.reader.app.Search
import com.pageturn.reader.app.Setting
import com.pageturn.reader.app.StoryCatalogue
import com.pageturn.reader.app.StoryStage
import com.pageturn.reader.app.WordsBook
import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.ApiException
import com.pageturn.reader.core.network.AssetUrls
import com.pageturn.reader.core.network.OnlineWriteGuard
import com.pageturn.reader.core.query.QueryCache
import com.pageturn.reader.core.query.QueryState
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class CoreTest {

    private fun clientReturning(
        status: Int,
        body: String,
        captured: MutableList<Request>? = null,
    ): OkHttpClient = OkHttpClient.Builder()
        .addInterceptor { chain ->
            val request = chain.request()
            captured?.add(request)
            Response.Builder()
                .request(request)
                .protocol(Protocol.HTTP_1_1)
                .code(status)
                .message("OK")
                .body(body.toResponseBody("application/json; charset=utf-8".toMediaType()))
                .build()
        }
        .build()

    // ---------- AssetUrls ----------

    @Test
    fun assetUrlsRewritesLegacyAndAbsoluteStatic() {
        val base = "http://10.0.2.2:8787"
        assertEquals("/static/cover/101.svg", AssetUrls.resolve("/h5/static/cover/101.svg", base).removePrefix(base))
        assertEquals("$base/static/cover/201.svg", AssetUrls.resolve("http://reading.baicizhan.com/h5/static/cover/201.svg", base))
        assertEquals("https://example.com/a.png", AssetUrls.resolve("https://example.com/a.png", base))
        assertEquals("data:image/png;base64,xx", AssetUrls.resolve("data:image/png;base64,xx", base))
        assertEquals("$base/avatar.svg", AssetUrls.resolve("avatar.svg", base))
        assertEquals("", AssetUrls.resolve("", base))
    }

    // ---------- ApiClient ----------

    @Test
    fun apiClientReturnsDataAndNull() = runBlocking {
        val captured = mutableListOf<Request>()
        val ok = ApiClient(clientReturning(200, """{"code":1,"message":"success","data":{"a":1}}""", captured), { "http://host" })
        assertEquals("""{"a":1}""", ok.request("get_user_info", mapOf("x" to null, "y" to 2)).toString())
        val request = captured.first()
        assertTrue(request.url.toString().startsWith("http://host/api/ireading/new_reading/get_user_info?y=2"))
        assertEquals("GET", request.method)

        val nullData = ApiClient(clientReturning(200, """{"code":1,"message":"success","data":null}"""), { "http://host" })
        assertNull(nullData.request("not_implemented"))
    }

    @Test
    fun apiClientPostsJsonBodyAndSendsHeaders() = runBlocking {
        val captured = mutableListOf<Request>()
        val api = ApiClient(clientReturning(200, """{"code":1,"message":"success","data":{}}""", captured), { "http://host" })
        api.request("submit", mapOf("collectable_id" to 103), buildJsonObject { put("book_id", JsonPrimitive(103)) })
        val request = captured.first()
        assertEquals("POST", request.method)
        assertEquals(103L.toString(), request.url.queryParameter("collectable_id"))
        assertEquals("application/json; charset=utf-8", request.body?.contentType().toString())
        val raw = request.body?.let { body -> Buffer().also { buf -> body.writeTo(buf) }.readUtf8() }
        assertEquals("""{"book_id":103}""", raw)
    }

    @Test
    fun apiClientErrorsMatchClientTs() = runBlocking {
        val badCode = ApiClient(clientReturning(200, """{"code":0,"message":"bad request","data":null}"""), { "http://host" })
        val err1 = runCatching { badCode.request("bad_action") }.exceptionOrNull()
        assertTrue(err1 is ApiException && err1.message == "bad request" && err1.action == "bad_action")

        val msgFallback = ApiClient(clientReturning(200, """{"code":0,"msg":"msg fallback","data":null}"""), { "http://host" })
        assertEquals("msg fallback", runCatching { msgFallback.request("a") }.exceptionOrNull()?.message)

        val httpError = ApiClient(clientReturning(500, "oops"), { "http://host" })
        assertEquals("HTTP 500", runCatching { httpError.request("a") }.exceptionOrNull()?.message)
    }

    @Test
    fun onlineWriteGuardBlocksOnlyDebugWritesToProd() {
        assertTrue(OnlineWriteGuard.shouldBlock("http://193.112.22.24:8787", true, true))
        assertTrue(OnlineWriteGuard.shouldBlock("http://193.112.22.24:8787", false, true))
        assertTrue(OnlineWriteGuard.shouldBlock(OnlineWriteGuard.PRODUCTION_BASE, true, true))
        assertTrue(!OnlineWriteGuard.shouldBlock(OnlineWriteGuard.PRODUCTION_BASE, true, true, authenticated = true))
        assertTrue(!OnlineWriteGuard.shouldBlock("http://193.112.22.24:8787", true, false))
        assertTrue(!OnlineWriteGuard.shouldBlock("http://10.0.2.2:8787", true, true))
    }

    // ---------- RouteParser ----------

    @Test
    fun routeParserParsesAllRoutes() {
        assertEquals(Recommend, RouteParser.parse("/free-read/recommend"))
        assertEquals(Recommend, RouteParser.parse("/"))
        assertEquals(HomeStory, RouteParser.parse("#/free-read/interactive-fiction"))
        assertEquals(Bookshelf, RouteParser.parse("/my-reading"))
        assertEquals(Mine, RouteParser.parse("/my"))
        assertEquals(Reader(1005, 103), RouteParser.parse("/reading-article?articleId=1005&bookId=103"))
        assertEquals(Reader(1005, 0), RouteParser.parse("/reading-article?articleId=1005"))
        assertEquals(WordsBook, RouteParser.parse("/words-book"))
        assertEquals(StoryCatalogue(201), RouteParser.parse("/interactive-fiction/catalogue/201"))
        assertEquals(
            StoryStage(3001, 201, 12),
            RouteParser.parse("/interactive-fiction/stage/3001?bookId=201&pageId=12"),
        )
        assertEquals(BookMall("分类", "标签"), RouteParser.parse("/book-mall?activeCategory=%E5%88%86%E7%B1%BB&tags=%E6%A0%87%E7%AD%BE"))
        assertEquals(BookMall(), RouteParser.parse("/book-mall"))
        assertEquals(BookDetail(103), RouteParser.parse("/book-detail?bookId=103"))
        assertEquals(BookGroupDetail(5), RouteParser.parse("/book-group-detail?packageId=5"))
        assertEquals(DailyArticle, RouteParser.parse("/daily-article"))
        assertEquals(MyFile, RouteParser.parse("/my-file"))
        assertEquals(MyNotes, RouteParser.parse("/my-notes"))
        assertEquals(MyReadBooks("books"), RouteParser.parse("/my-read-books?showTab=books"))
        assertEquals(Setting, RouteParser.parse("/setting"))
        assertEquals(Search("fox"), RouteParser.parse("/search?keyword=fox"))
        assertNull(RouteParser.parse("/unknown/path"))
        assertNull(RouteParser.parse(""))
    }

    @Test
    fun routeParserFirstDuplicateQueryKeyWins() {
        assertEquals(Search("one"), RouteParser.parse("/search?keyword=one&keyword=two"))
        assertEquals(BookDetail(1), RouteParser.parse("/book-detail?bookId=1&bookId=2"))
    }

    @Test
    fun routeParserRoundTrips() {
        val routes = listOf(
            Recommend, HomeStory, Bookshelf, Mine, Reader(1005, 103), WordsBook,
            StoryCatalogue(201), StoryStage(3001, 0, 7), BookMall("a", "b"), BookDetail(103),
            BookGroupDetail(5), DailyArticle, MyFile, MyNotes, MyReadBooks("articles"), Setting, Search("fox"),
        )
        for (route in routes) {
            assertEquals(route, RouteParser.parse(RouteParser.toPath(route)))
        }
    }

    // ---------- QueryCache ----------

    private fun testCache(
        scope: kotlinx.coroutines.CoroutineScope,
        staleTimeMs: Long = 60_000L,
        retryCount: Int = 0,
        retryDelayMs: Long = 1_000L,
        gcTimeMs: Long = 5 * 60_000L,
        nowMs: () -> Long = { System.currentTimeMillis() },
    ) = QueryCache(
        scope = scope,
        staleTimeMs = staleTimeMs,
        retryCount = retryCount,
        retryDelayMs = retryDelayMs,
        gcTimeMs = gcTimeMs,
        fetchDispatcher = Dispatchers.Unconfined,
        nowMs = nowMs,
    )

    @Test
    fun queryCacheCachesDeduplicatesAndInvalidates() = runTest {
        var calls = 0
        val cache = testCache(this)
        val flow = cache.observe(listOf("home", "x")) { calls++; "v$calls" }

        val first = async { flow.first { it is QueryState.Success } }
        runCurrent()
        assertEquals("v1", (first.await() as QueryState.Success).data)
        assertEquals(1, calls)

        val second = async { flow.first { it is QueryState.Success } }
        runCurrent()
        assertEquals("v1", (second.await() as QueryState.Success).data)
        assertEquals(1, calls)

        val seen = mutableListOf<String>()
        val job = launch {
            cache.observe(listOf("home", "x")) { calls++; "v$calls" }
                .collect { if (it is QueryState.Success) seen += it.data }
        }
        runCurrent()
        cache.invalidate(listOf("home"))
        runCurrent()
        assertTrue("应该收到刷新后的 v2，实际：$seen", seen.contains("v2"))
        assertEquals(2, calls)
        job.cancel()
    }

    @Test
    fun backendChangeDoesNotExposeCachedDataIfTheNewServerIsOffline() = runTest {
        val cache = testCache(this)
        var value: String? = "old server"
        val seen = mutableListOf<QueryState<String>>()
        val job = launch {
            cache.observe(listOf("notes")) { value ?: error("offline") }.collect { seen += it }
        }
        runCurrent()
        assertEquals("old server", (seen.last() as QueryState.Success).data)
        value = null
        cache.invalidate(emptyList(), discardData = true)
        runCurrent()
        val failed = seen.last()
        assertTrue(failed is QueryState.Error && failed.data == null)
        value = "new server"
        cache.invalidate(listOf("notes"))
        runCurrent()
        assertEquals("new server", (seen.last() as QueryState.Success).data)
        job.cancel()
    }

    @Test
    fun queryCacheKeepsLastDataWhenRefreshFails() = runTest {
        var calls = 0
        var fail = false
        val cache = testCache(this)
        val seen = mutableListOf<QueryState<String>>()
        val job = launch {
            cache.observe(listOf("keep")) {
                calls++
                if (fail) error("boom") else "v$calls"
            }.collect { seen += it }
        }
        runCurrent()
        assertEquals("v1", (seen.last() as QueryState.Success).data)

        fail = true
        cache.invalidate(listOf("keep"))
        runCurrent()
        val last = seen.last()
        assertTrue(last is QueryState.Error && last.message == "boom" && last.data == "v1")
        job.cancel()
    }

    @Test
    fun queryCacheStructuralSharingSkipsEqualResultEmission() = runTest {
        val cache = testCache(this)
        val hits = mutableListOf<Int>()
        var calls = 0
        val job = launch {
            cache.observe(listOf("same")) { calls++; listOf("a") }
                .collect { if (it is QueryState.Success) hits += calls }
        }
        runCurrent()
        assertEquals(1, hits.size)

        cache.invalidate(listOf("same"))
        runCurrent()
        assertEquals("refetch 返回相等数据时沿用旧对象，不应重复发射 Success", 1, hits.size)
        assertEquals(2, calls)
        job.cancel()
    }

    @Test
    fun queryCacheRetryDelayAndLoadingWithoutData() = runTest {
        val states = mutableListOf<QueryState<String>>()
        val cache = testCache(this, retryCount = 1, retryDelayMs = 1_000L)
        var calls = 0
        val job = launch {
            cache.observe(listOf("retry")) {
                calls++
                error("boom")
            }.collect { states += it }
        }
        runCurrent()
        assertEquals(1, calls)
        assertTrue("没有旧数据时重试期间应保持 Loading", states.last() is QueryState.Loading)

        advanceTimeBy(999)
        runCurrent()
        assertEquals(1, calls)
        advanceTimeBy(1)
        runCurrent()
        assertEquals(2, calls)
        val last = states.last()
        assertTrue(last is QueryState.Error && last.message == "boom")
        job.cancel()
    }

    @Test
    fun queryCacheGcRemovesIdleEntry() = runTest {
        var calls = 0
        val cache = testCache(this, gcTimeMs = 1_000L)
        val key = listOf("gc")

        var job = launch {
            cache.observe(key) { calls++; "v$calls" }.collect { }
        }
        runCurrent()
        assertEquals(1, calls)
        job.cancel()
        runCurrent()

        advanceTimeBy(500)
        runCurrent()
        job = launch {
            cache.observe(key) { calls++; "v$calls" }.collect { }
        }
        runCurrent()
        assertEquals("gcTime 未到且未过期时应复用缓存", 1, calls)
        job.cancel()
        runCurrent()

        advanceTimeBy(1_001)
        runCurrent()
        job = launch {
            cache.observe(key) { calls++; "v$calls" }.collect { }
        }
        runCurrent()
        assertEquals("订阅者归零超过 gcTime 后条目应被清理并重新请求", 2, calls)
        job.cancel()
    }

    @Test
    fun queryCacheUsesLatestSubscriberFetcher() = runTest {
        val cache = testCache(this)
        var callsA = 0
        var callsB = 0
        val first = launch {
            cache.observe(listOf("latest")) { callsA++; "fromA" }.collect { }
        }
        runCurrent()
        val seen = mutableListOf<String>()
        val second = launch {
            cache.observe(listOf("latest")) { callsB++; "fromB" }.collect {
                if (it is QueryState.Success) seen += it.data
            }
        }
        runCurrent()
        cache.invalidate(listOf("latest"))
        runCurrent()
        assertEquals("应使用最新订阅者的 fetcher", "fromB", seen.last())
        assertEquals(1, callsA)
        assertEquals(1, callsB)
        first.cancel()
        second.cancel()
    }

    @Test
    fun queryCacheInvalidateCancelsInFlightAndRefetches() = runTest {
        val cache = testCache(this)
        val gate = CompletableDeferred<String>()
        var calls = 0
        val seen = mutableListOf<String>()
        val job = launch {
            cache.observe(listOf("inflight")) {
                calls++
                if (calls == 1) gate.await() else "v2"
            }.collect { if (it is QueryState.Success) seen += it.data }
        }
        runCurrent()
        assertEquals(1, calls)
        cache.invalidate(listOf("inflight"))
        runCurrent()
        assertEquals(2, calls)
        assertEquals(listOf("v2"), seen)
        job.cancel()
    }

    @Test
    fun queryCacheSkipsStaleOnceAfterForeground() = runTest {
        var now = 0L
        var calls = 0
        val cache = testCache(this, staleTimeMs = 30_000L, gcTimeMs = 600_000L, nowMs = { now })
        val key = listOf("fg")

        var job = launch {
            cache.observe(key) { calls++; "v$calls" }.collect { }
        }
        runCurrent()
        assertEquals(1, calls)
        job.cancel()
        runCurrent()

        now = 40_000L
        cache.onAppForeground()
        job = launch {
            cache.observe(key) { calls++; "v$calls" }.collect { }
        }
        runCurrent()
        assertEquals("从后台回来的第一次重新订阅不做过期检查", 1, calls)
        job.cancel()
        runCurrent()

        job = launch {
            cache.observe(key) { calls++; "v$calls" }.collect { }
        }
        runCurrent()
        assertEquals("同一前台周期内再次订阅应按 staleTime 刷新", 2, calls)
        job.cancel()
    }

    @Test
    fun queryCacheRetriesOnceThenErrors() = runTest {
        var calls = 0
        val cache = testCache(this, retryCount = 1, retryDelayMs = 1)
        val result = async {
            cache.observe(listOf("err")) { calls++; error("boom") }.first { it is QueryState.Error }
        }
        advanceUntilIdle()
        assertEquals(2, calls)
        assertEquals("boom", (result.await() as QueryState.Error).message)
    }

    @Test
    fun shelfInvalidatedWhileClosedMustRefetchOnFirstVisitAfterResume() = runTest {
        val cache = QueryCache(
            backgroundScope,
            fetchDispatcher = StandardTestDispatcher(testScheduler),
            nowMs = { 100_000L },
        )
        var serverCount = 0
        var calls = 0
        val key = listOf("shelf")
        val seen = mutableListOf<Int>()
        fun visitShelf() = backgroundScope.launch {
            cache.observe(key) { calls++; serverCount }.collect {
                if (it is QueryState.Success) seen += it.data
            }
        }
        val firstVisit = visitShelf()
        runCurrent()
        assertEquals(listOf(0), seen)
        firstVisit.cancel()
        runCurrent()
        serverCount = 1
        cache.invalidate(key)
        cache.onAppForeground()
        visitShelf()
        runCurrent()
        assertEquals("After explicit invalidation: calls=$calls, rendered=$seen", 1, seen.last())
    }
}
