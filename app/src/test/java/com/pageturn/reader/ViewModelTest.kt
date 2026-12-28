package com.pageturn.reader

import com.pageturn.reader.app.Bookshelf
import com.pageturn.reader.app.HomeStory
import com.pageturn.reader.app.Mine
import com.pageturn.reader.app.Recommend
import com.pageturn.reader.app.StoryCatalogue
import com.pageturn.reader.app.isTabDeepLinkRoute
import com.pageturn.reader.app.shouldNavigateWarmHome
import com.pageturn.reader.app.shouldReplaceWithHomeStory
import com.pageturn.reader.app.shouldRestoreTabState
import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.prefs.AppPrefs
import com.pageturn.reader.core.prefs.ReaderSettings
import com.pageturn.reader.core.prefs.ReaderSettingsController
import com.pageturn.reader.core.prefs.StoryProgressStore
import com.pageturn.reader.core.prefs.StoryProgressWriter
import com.pageturn.reader.core.prefs.storyProgressKey
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModelStore
import com.pageturn.reader.core.query.QueryCache
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.core.update.resolveTrustedApkUrl
import com.pageturn.reader.core.update.sha256File
import com.pageturn.reader.core.update.sha256Hex
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.StoryApi
import com.pageturn.reader.data.WordsApi
import com.pageturn.reader.feature.reader.ReaderViewModel
import com.pageturn.reader.feature.reader.ReadingTimer
import com.pageturn.reader.feature.story.StoryStageViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import okhttp3.Request
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

@OptIn(ExperimentalCoroutinesApi::class)
class ViewModelTest {

    private class FakeProgressStore(
        initial: Map<Pair<Long, Long>, Long> = emptyMap(),
    ) : StoryProgressStore {
        val values = initial.toMutableMap()
        val cleared = mutableListOf<Pair<Long, Long>>()
        override fun get(articleId: Long, versionId: Long): Long? = values[articleId to versionId]
        override fun save(articleId: Long, versionId: Long, pageId: Long) {
            values[articleId to versionId] = pageId
        }

        override fun clear(articleId: Long, versionId: Long) {
            cleared += articleId to versionId
            values.remove(articleId to versionId)
        }
    }

    private class FakeSettingsController : ReaderSettingsController {
        private val _settings = MutableStateFlow(ReaderSettings())
        override val settings: StateFlow<ReaderSettings> = _settings
        var lastFontSize = 16
        var adjusted = 0
        override fun setFontSize(size: Int) {
            lastFontSize = size
        }

        override fun adjustFontSize(delta: Int) {
            adjusted += delta
        }

        override fun toggleDarkMode() = Unit
        override fun toggleTranslation() = Unit
    }

    private fun actionOf(request: Request): String =
        request.url.encodedPath.removePrefix(ApiClient.API_PREFIX + "/")

    @Test
    fun appPrefsResolveApiBaseReleaseIgnoresExternalAndDebugAccepts() {
        assertEquals(
            AppPrefs.DEFAULT_API_BASE,
            AppPrefs.resolveApiBaseValue(false, "http://example.invalid", "http://10.0.2.2:8787"),
        )
        assertEquals(
            "http://192.168.1.2:8787",
            AppPrefs.resolveApiBaseValue(true, " http://192.168.1.2:8787/ ", null),
        )
        assertEquals(
            AppPrefs.DEFAULT_API_BASE,
            AppPrefs.resolveApiBaseValue(true, null, AppPrefs.LEGACY_API_BASE),
        )
        assertEquals(
            "https://reader.example/mint",
            AppPrefs.resolveApiBaseValue(true, "https://reader.example/mint/", null),
        )
        assertEquals(
            "http://127.0.0.1:8787",
            AppPrefs.resolveApiBaseValue(true, "file:///tmp/no-api", "http://127.0.0.1:8787"),
        )
    }

    @Test
    fun navigationHelpersMatchRules() {
        assertTrue(isTabDeepLinkRoute(Bookshelf))
        assertTrue(isTabDeepLinkRoute(Mine))
        assertTrue(isTabDeepLinkRoute(HomeStory))
        assertFalse(isTabDeepLinkRoute(StoryCatalogue(201)))
        assertFalse(shouldRestoreTabState(Recommend))
        assertTrue(shouldRestoreTabState(Bookshelf))
        assertTrue(shouldReplaceWithHomeStory(previousIsRecommend = true, fallback = HomeStory))
        assertFalse(shouldReplaceWithHomeStory(previousIsRecommend = false, fallback = HomeStory))
        assertFalse(shouldReplaceWithHomeStory(previousIsRecommend = true, fallback = Recommend))
        assertTrue(shouldNavigateWarmHome(Recommend, deepLinkToken = 1))
        assertFalse(shouldNavigateWarmHome(Recommend, deepLinkToken = 0))
        assertFalse(shouldNavigateWarmHome(Bookshelf, deepLinkToken = 1))
    }

    @Test
    fun updateSecurityValidatesHostAndSha256() {
        assertEquals(
            "https://reader.example/mint/apk",
            resolveTrustedApkUrl("https://reader.example/mint/", "/apk"),
        )
        assertEquals(
            "http://test.local:8787/apk",
            resolveTrustedApkUrl("http://test.local:8787", "/apk"),
        )
        assertEquals(
            "http://test.local:8787/apk",
            resolveTrustedApkUrl("http://test.local:8787", "http://test.local:8787/apk"),
        )
        assertEquals(null, resolveTrustedApkUrl("http://test.local:8787", "http://evil.example/apk"))
        assertEquals(null, resolveTrustedApkUrl("http://test.local:8787", "https://evil.example/apk"))
        assertEquals(null, resolveTrustedApkUrl("http://test.local:8787", "//evil.example/apk"))
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            sha256Hex("abc".toByteArray()),
        )
        val tmp = File.createTempFile("update-sha", ".apk")
        try {
            tmp.writeBytes("abc".toByteArray())
            assertEquals(
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
                sha256File(tmp),
            )
        } finally {
            tmp.delete()
        }
    }

    @Test
    fun storyStageInvalidArticleIdIsEmptyState() = runTest {
        Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
        try {
            val requests = mutableListOf<Request>()
            val api = StoryApi(ApiClient(TestFixtures.routingClient(emptyMap(), emptyMap(), requests), { "http://test.local" }))
            val cache = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
            val vm = StoryStageViewModel(cache, api, FakeProgressStore(), this, articleId = 0, bookIdParam = 0, pageIdParam = null)
            advanceUntilIdle()
            val state = vm.articleState.value
            assertTrue(state is QueryState.Success && state.data == null)
            assertTrue(requests.isEmpty())
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun storyStageRecordsOnlyWhenVisibleAndInvalidatesPath() = runTest {
        Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
        try {
            val requests = mutableListOf<Request>()
            val routes = mapOf(
                "get_article_data" to TestFixtures.readResource("get_article_data__article_id-3001.json"),
                "interactive_story/version_list" to TestFixtures.readResource("interactive_story__version_list__book_id-201.json"),
                "interactive_story/path_detail" to TestFixtures.readResource("interactive_story__path_detail__book_id-201.json"),
                "interactive_story/current_run_state" to TestFixtures.readResource("interactive_story__current_run_state__book_id-201.json"),
                "interactive_story/record_node" to """{"code":1,"message":"success","data":{}}""",
            )
            val client = TestFixtures.routingClient(
                routes,
                mapOf("interactive_story/record_node" to "POST"),
                requests,
            )
            val api = StoryApi(ApiClient(client, { "http://test.local" }, ioDispatcher = Dispatchers.Unconfined))
            val cache = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
            val progress = FakeProgressStore()
            val vm = StoryStageViewModel(cache, api, progress, this, articleId = 3001, bookIdParam = 201, pageIdParam = null)
            val store = ViewModelStore().also { it.put("vm", vm) }
            val job = backgroundScope.launch { vm.articleState.collect { } }
            runCurrent()
            advanceUntilIdle()
            assertTrue("隐藏状态不应上报 record_node", requests.none { actionOf(it) == "interactive_story/record_node" })

            vm.setVisible(true)
            advanceUntilIdle()
            val recordCount = requests.count { actionOf(it) == "interactive_story/record_node" }
            assertEquals("requests=${requests.map { actionOf(it) }} engine=${vm.engineState.value}", 1, recordCount)
            val recordIndex = requests.indexOfFirst { actionOf(it) == "interactive_story/record_node" }
            val pathAfter = requests.drop(recordIndex + 1).any { actionOf(it) == "interactive_story/path_detail" }
            assertTrue("record_node 成功后应重新拉取 path_detail", pathAfter)
            assertEquals("record_node 成功后应保存已确认进度", 101L, progress.get(3001L, 1L))
            job.cancel()
            store.clear()
        } finally {
            Dispatchers.resetMain()
        }
    }

    private fun storyRoutes(pathDetailJson: String? = null): Map<String, String> = mapOf(
        "get_article_data" to TestFixtures.readResource("get_article_data__article_id-3001.json"),
        "interactive_story/version_list" to TestFixtures.readResource("interactive_story__version_list__book_id-201.json"),
        "interactive_story/path_detail" to (
            pathDetailJson ?: TestFixtures.readResource("interactive_story__path_detail__book_id-201.json")
            ),
        "interactive_story/current_run_state" to TestFixtures.readResource("interactive_story__current_run_state__book_id-201.json"),
        "interactive_story/record_node" to """{"code":1,"message":"success","data":{}}""",
        "interactive_story/replay" to """{"code":1,"message":"success","data":{}}""",
    )

    @Test
    fun storyStageUsesDeviceProgressOnlyWhenServerHasNoValidProgress() = runTest {
        Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
        try {
            val routes = storyRoutes()
            val api = StoryApi(
                ApiClient(
                    TestFixtures.routingClient(routes, mapOf("interactive_story/record_node" to "POST"), null),
                    { "http://test.local" },
                    ioDispatcher = Dispatchers.Unconfined,
                ),
            )
            val cache = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
            val progress = FakeProgressStore(mapOf((3001L to 1L) to 103L))
            val vm = StoryStageViewModel(cache, api, progress, this, articleId = 3001, bookIdParam = 201, pageIdParam = null)
            val store = ViewModelStore().also { it.put("vm", vm) }
            val job = backgroundScope.launch { vm.articleState.collect { } }
            advanceUntilIdle()
            assertEquals("服务端 pathNodes 为空时用设备已确认进度兜底", 103L, vm.engineState.value.currentPageId)
            job.cancel()
            store.clear()
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun storyStagePriorityExplicitAndServerOverDeviceProgress() = runTest {
        Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
        try {
            val serverPath = """{"code":1,"message":"success","data":{"storyEntry":{"targetPageId":101},"pathNodes":[{"pageId":104}],"storyPath":{"isComplete":false}}}"""
            val routes = storyRoutes(serverPath)
            val api = StoryApi(
                ApiClient(
                    TestFixtures.routingClient(routes, mapOf("interactive_story/record_node" to "POST"), null),
                    { "http://test.local" },
                    ioDispatcher = Dispatchers.Unconfined,
                ),
            )
            val cache = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
            val progress = FakeProgressStore(mapOf((3001L to 1L) to 103L))
            val vm = StoryStageViewModel(cache, api, progress, this, articleId = 3001, bookIdParam = 201, pageIdParam = null)
            val store = ViewModelStore().also { it.put("vm", vm) }
            val job = backgroundScope.launch { vm.articleState.collect { } }
            advanceUntilIdle()
            assertEquals("服务端有效 pathNodes 优先于设备进度", 104L, vm.engineState.value.currentPageId)
            job.cancel()

            val cache2 = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
            val progress2 = FakeProgressStore(mapOf((3001L to 1L) to 103L))
            val vmExplicit = StoryStageViewModel(cache2, api, progress2, this, articleId = 3001, bookIdParam = 201, pageIdParam = 102L)
            store.put("vm2", vmExplicit)
            val job2 = backgroundScope.launch { vmExplicit.articleState.collect { } }
            advanceUntilIdle()
            assertEquals("显式 pageId 最优先", 102L, vmExplicit.engineState.value.currentPageId)
            job2.cancel()
            store.clear()
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun storyStageRestoredPageBeatsRoutePageAfterProcessDeath() = runTest {
        Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
        try {
            val api = StoryApi(
                ApiClient(
                    TestFixtures.routingClient(storyRoutes(), mapOf("interactive_story/record_node" to "POST"), null),
                    { "http://test.local" },
                    ioDispatcher = Dispatchers.Unconfined,
                ),
            )
            val cache = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
            val saved = SavedStateHandle(mapOf(StoryStageViewModel.KEY_PAGE_ID to 103L))
            val vm = StoryStageViewModel(cache, api, FakeProgressStore(), this, 3001, 201, 102L, saved)
            val store = ViewModelStore().also { it.put("vm", vm) }
            val job = backgroundScope.launch { vm.articleState.collect { } }
            advanceUntilIdle()
            assertEquals(103L, vm.engineState.value.currentPageId)
            job.cancel()
            store.clear()
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun storyProgressKeyIsolatesServiceChapterAndVersion() {
        val a = storyProgressKey("http://service-a:8787/", 3001, 1)
        val b = storyProgressKey("http://service-b:8787", 3001, 1)
        val c = storyProgressKey("http://service-a:8787", 3002, 1)
        val d = storyProgressKey("http://service-a:8787", 3001, 2)
        assertEquals(storyProgressKey("http://service-a:8787", 3001, 1), a)
        assertTrue(setOf(a, b, c, d).size == 4)
    }

    @Test
    fun storyProgressWriterIgnoresLateOldResponse() {
        val store = FakeProgressStore()
        val writer = StoryProgressWriter(store)
        val oldToken = writer.begin()
        val newToken = writer.begin()
        // 后续页先确认，旧页响应迟到
        writer.commit(newToken, 3001L, 1L, 42726L)
        writer.commit(oldToken, 3001L, 1L, 42725L)
        assertEquals(42726L, store.get(3001L, 1L))
    }

    @Test
    fun storyProgressWriterClearInvalidatesInFlightOldResponse() {
        val store = FakeProgressStore(mapOf((3001L to 1L) to 42726L))
        val writer = StoryProgressWriter(store)
        val oldToken = writer.begin()
        // 重玩成功先清理并让在途旧请求失效
        writer.clear(3001L, 1L)
        writer.commit(oldToken, 3001L, 1L, 42726L)
        assertEquals(null, store.get(3001L, 1L))
        // 重玩后的新页请求可正常写入
        val newToken = writer.begin()
        writer.commit(newToken, 3001L, 1L, 42725L)
        assertEquals(42725L, store.get(3001L, 1L))
    }

    @Test
    fun storyStageReplayClearsDeviceProgress() = runTest {
        Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
        try {
            val routes = storyRoutes()
            val client = TestFixtures.routingClient(
                routes,
                mapOf(
                    "interactive_story/record_node" to "POST",
                    "interactive_story/replay" to "POST",
                ),
                null,
            )
            val api = StoryApi(ApiClient(client, { "http://test.local" }, ioDispatcher = Dispatchers.Unconfined))
            val cache = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
            val progress = FakeProgressStore(mapOf((3001L to 1L) to 101L))
            val vm = StoryStageViewModel(cache, api, progress, this, articleId = 3001, bookIdParam = 201, pageIdParam = null)
            val store = ViewModelStore().also { it.put("vm", vm) }
            val job = backgroundScope.launch { vm.articleState.collect { } }
            advanceUntilIdle()
            vm.setVisible(true)
            advanceUntilIdle()
            vm.replay()
            advanceUntilIdle()
            assertTrue("重玩成功应清理设备旧进度", (3001L to 1L) in progress.cleared)
            job.cancel()
            store.clear()
        } finally {
            Dispatchers.resetMain()
        }
    }

    @Test
    fun readingTimerIgnoresBackgroundAndRepeatedLifecycleEvents() {
        var elapsed = 0L
        val times = mutableListOf<Long>()
        val timer = ReadingTimer(clock = { elapsed }) { times += it }
        elapsed += 10_000
        timer.flush()
        timer.resume()
        elapsed += 10_000
        timer.resume()
        elapsed += 20_000
        timer.flush()
        elapsed += 5_000
        timer.pause()
        elapsed += 120_000
        timer.pause()
        timer.resume()
        elapsed += 7_000
        timer.pause()
        assertEquals(listOf(30L, 5L, 7L), times)
    }

    @Test
    fun readerViewModelInvalidArticleIdAndTransientReset() = runTest {
        Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
        try {
            val requests = mutableListOf<Request>()
            val client = ApiClient(TestFixtures.routingClient(emptyMap(), emptyMap(), requests), { "http://test.local" }, ioDispatcher = Dispatchers.Unconfined)
            val cache = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
            val settings = FakeSettingsController()
            val vm = ReaderViewModel(
                cache = cache,
                readerApi = ReaderApi(client),
                wordsApi = WordsApi(client),
                settingsStore = settings,
                mutationScope = this,
                articleId = 0,
                bookId = 0,
            )
            val store = ViewModelStore().also { it.put("vm", vm) }
            val article = vm.articleState.value
            val notes = vm.notesState.value
            val cards = vm.cardsState.value
            assertTrue(article is QueryState.Success && article.data == null)
            assertTrue(notes is QueryState.Success && notes.data == emptyList<Any>() )
            assertTrue(cards is QueryState.Success && cards.data == emptyList<Any>())

            vm.toggleSentence(10)
            vm.resetTransientState()
            assertTrue(vm.expandedSentences.value.isEmpty())
            vm.setFontSize(20)
            vm.stepFontSize(1)
            assertEquals(20, settings.lastFontSize)
            assertEquals(1, settings.adjusted)
            assertTrue(requests.isEmpty())
            store.clear()
        } finally {
            Dispatchers.resetMain()
        }
    }
}
