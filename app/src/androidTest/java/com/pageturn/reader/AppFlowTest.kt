package com.pageturn.reader

import android.content.Intent
import android.webkit.WebView
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import com.pageturn.reader.app.MainActivity
import com.pageturn.reader.app.ReaderApp
import java.util.concurrent.atomic.AtomicBoolean
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AppFlowTest {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    private lateinit var server: TestBackendServer
    private var scenario: ActivityScenario<MainActivity>? = null

    @Before
    fun setUp() {
        val assetsContext = InstrumentationRegistry.getInstrumentation().context
        // 同一测试进程共享 Application/QueryCache：每个用例前清空，避免缓存污染
        val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as ReaderApp
        app.graph.queryCache.clear()
        InstrumentationRegistry.getInstrumentation().targetContext
            .getSharedPreferences("story_progress", android.content.Context.MODE_PRIVATE)
            .edit().clear().commit()
        server = TestBackendServer(assetsContext)
        server.start()
    }

    @After
    fun tearDown() {
        scenario?.close()
        server.stop()
    }

    private fun launch(route: String?) {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra("api_base", server.baseUrl)
            if (route != null) putExtra("start_hash", route)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        scenario = ActivityScenario.launch(intent)
    }

    private fun waitForText(text: String, substring: Boolean = false, timeout: Long = 10_000L) {
        composeRule.waitUntil(timeout) {
            composeRule.onAllNodes(hasText(text, substring = substring)).fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun nativeAndBundledWebUseOneDevice() {
        launch("/setting")
        // A cold, software-emulated device can spend more than a minute verifying
        // Compose classes. Wait for the actual status call before looking at UI nodes.
        composeRule.waitUntil(timeoutMillis = 180_000) { server.authenticatedStatus.get() > 0 }
        waitForText("生成配对码", timeout = 60_000)
        composeRule.onNodeWithText("生成配对码").performClick()
        waitForText("32FA 1345 CDAB 7800", timeout = 60_000)
        check(server.issued.get() == 1 && server.authenticatedStatus.get() >= 1)
        scenario?.close()
        scenario = null
        val before = server.authenticatedStatus.get()
        launchWebSettings().use { web ->
            composeRule.waitUntil(timeoutMillis = 180_000) { server.authenticatedStatus.get() > before }
            // A fallback to native also requests status. Only the rendered DOM proves
            // that the bundled React page received its response over the message port.
            val rendered = AtomicBoolean()
            val inFlight = AtomicBoolean()
            composeRule.waitUntil(timeoutMillis = 60_000) {
                if (!rendered.get() && inFlight.compareAndSet(false, true)) {
                    web.onActivity { activity ->
                        activity.findViewById<WebView>(R.id.reader_web_view).evaluateJavascript(
                            "document.body.innerText.includes('生成配对码')",
                        ) { answer ->
                            rendered.set(answer == "true")
                            inFlight.set(false)
                        }
                    }
                }
                rendered.get()
            }
            check(server.issued.get() == 1)
        }
    }

    private fun launchWebSettings(): ActivityScenario<WebShellActivity> {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        return ActivityScenario.launch(Intent(context, WebShellActivity::class.java).apply {
            putExtra("force_web", true)
            putExtra("api_base", server.baseUrl)
            putExtra("start_hash", "/setting")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        })
    }

    @Test
    @SdkSuppress(minSdkVersion = 29)
    fun rendererExitReturnsToNativeSettingsWithSameDevice() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        launchWebSettings().use { web ->
            composeRule.waitUntil(timeoutMillis = 180_000) { server.authenticatedStatus.get() > 0 }
            val before = server.authenticatedStatus.get()
            var stopped = false
            web.onActivity { activity ->
                val view = activity.findViewById<WebView>(R.id.reader_web_view)
                stopped = view.webViewRenderProcess?.terminate() == true
            }
            org.junit.Assume.assumeTrue("Requires a separate renderer", stopped)
            try {
                composeRule.waitUntil(timeoutMillis = 180_000) { server.authenticatedStatus.get() > before }
                waitForText("生成配对码", timeout = 60_000)
                check(server.issued.get() == 1)
            } finally {
                instrumentation.runOnMainSync {
                    ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                        .filterIsInstance<MainActivity>().forEach { it.finish() }
                }
            }
        }
    }

    @Test
    fun settingsShowsApplicationLabel() {
        launch("/setting")
        waitForText("应用名称")
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        composeRule.onNodeWithText(context.getString(R.string.app_name)).assertExists()
    }

    @Test
    fun bookMallFiltersAcrossPagesAndLoadsLaterPackages() {
        server.pagedLibrary = true
        launch("/book-mall?tags=astronomy")
        waitForText("第二页读本")
        waitForText("第二页精选")
        composeRule.onNodeWithText("首页读本").assertDoesNotExist()
        composeRule.onNodeWithText("全部").performClick()
        waitForText("首页读本")
        composeRule.onNodeWithText("第二页读本").performClick()
        waitForText("本地章节")
        composeRule.onNodeWithText("开始阅读").performClick()
        waitForText("The Fox and the Crow")
    }

    @Test
    fun bookSearchSurvivesArticleFailureAndRetry() {
        server.pagedLibrary = true
        server.failArticleSearch = true
        launch("/search?keyword=Stars")
        waitForText("文章搜索失败")
        waitForText("第二页读本")
        server.failArticleSearch = false
        composeRule.onNodeWithText("重新加载").performClick()
        composeRule.waitUntil(10_000) {
            composeRule.onAllNodesWithText("文章搜索失败").fetchSemanticsNodes().isEmpty()
        }
        composeRule.onNodeWithText("第二页读本").performClick()
        waitForText("本地章节")
    }

    @Test
    fun searchReleasesFocusAndAllowsClearingAndResubmission() {
        launch("/search")
        waitForText("输入书名、文章名或作者开始搜索")
        val input = composeRule.onNode(hasSetTextAction())
        input.performClick().performTextInput("fox")
        input.performImeAction()
        waitForText("狐狸和乌鸦")
        input.assertIsNotFocused()
        input.performClick()
        composeRule.onNodeWithContentDescription("清空搜索").performClick()
        input.performTextInput("hare")
        composeRule.onNode(hasText("搜索") and hasClickAction()).performClick()
        waitForText("龟兔赛跑")
        input.assertIsNotFocused()
    }

    @Test
    fun firstShelfTapAfterDetailBackReachesTab() {
        launch("/book-detail?bookId=101")
        waitForText("加入书架")
        composeRule.waitForIdle()
        // 用真实触摸命中测试检查退出中的详情页是否仍挡住底栏。
        composeRule.mainClock.autoAdvance = false
        try {
            pressBack()
            composeRule.mainClock.advanceTimeBy(350)
            composeRule.onNodeWithText("书架").performTouchInput { click() }
        } finally {
            composeRule.mainClock.autoAdvance = true
        }
        waitForText("喜欢的书籍、收藏的文章都会放在书架这里哦，查阅更方便")
    }

    @Test
    fun homeArticleWordbookFlow() {
        launch(null)
        waitForText("开始阅读")
        composeRule.onNodeWithText("开始阅读").performClick()

        waitForText("The Fox and the Crow")
        // Use the rendered glyph position so wrapping and font scaling cannot change the tapped word.
        val text = composeRule.onNode(hasText("A crow found", substring = true))
        val layouts = mutableListOf<TextLayoutResult>()
        text.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
        val layout = layouts.single()
        val index = layout.layoutInput.text.text.indexOf("crow")
        require(index >= 0)
        text.performTouchInput {
            click(layout.getBoundingBox(index + 1).center)
        }
        waitForText("查词")
        waitForText("/krəʊ/")
        composeRule.onNodeWithText("n. 乌鸦").assertExists()
        composeRule.onNodeWithText("v. 啼叫").assertExists()
        composeRule.onNodeWithText("加入生词本").performClick()
        waitForText("已加入单词本")

        composeRule.onNodeWithText("×").performClick()
        composeRule.onNodeWithContentDescription("返回").performClick()
        waitForText("单词本")
        composeRule.onNodeWithText("单词本").performClick()

        waitForText("crow")
        composeRule.onNodeWithText("n. 乌鸦；v. 啼叫").assertExists()
        composeRule.onNodeWithText("移除").performClick()
        composeRule.onNodeWithText("crow").performClick()
        waitForText("移除选中 (1)")
        composeRule.onNodeWithText("移除选中 (1)").performClick()
        waitForText("还没有收藏的单词，去阅读中查词加入吧")
    }

    @Test
    fun interactiveStoryPlayThroughFlow() {
        launch("/interactive-fiction/stage/3001?bookId=201")
        waitForText("Hello", substring = true)

        composeRule.onNodeWithContentDescription("继续").performClick()
        waitForText("A letter", substring = true)
        composeRule.onNodeWithContentDescription("继续").performClick()
        waitForText("What now?", substring = true)
        composeRule.onNode(hasText("Open it", substring = true)).performClick()

        waitForText("灯亮着")
        composeRule.onNodeWithText("继续").performClick()
        waitForText("阅读总结")
        waitForText("返回目录")
        composeRule.onNodeWithText("重玩本章").performClick()
        waitForText("Hello", substring = true)
    }

    @Test
    fun bookshelfAddAndRemoveFlow() {
        launch("/book-detail?bookId=101")
        waitForText("加入书架")
        composeRule.onNodeWithText("加入书架").performClick()
        waitForText("移出书架")
        composeRule.onNodeWithText("移出书架").performClick()
        waitForText("加入书架")
    }

    private fun sendWarmDeepLink(route: String) {
        scenario?.onActivity { activity ->
            val intent = Intent(activity, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra("api_base", server.baseUrl)
                putExtra("start_hash", route)
            }
            activity.startActivity(intent)
        }
    }

    private fun pressBack() {
        scenario?.onActivity { it.onBackPressedDispatcher.onBackPressed() }
    }

    @Test
    fun wordbookHeroScrollAndDeleteFlow() {
        server.seedStarWords(listOf("hero", "alpha") + (1..24).map { "word$it" })
        launch("/words-book")
        waitForText("单词列表")

        composeRule.onNode(hasScrollAction()).performScrollToNode(hasText("hero"))
        waitForText("hero")
        composeRule.onNodeWithText("移除").performClick()
        composeRule.onNode(hasScrollAction()).performScrollToNode(hasText("hero"))
        composeRule.onNodeWithText("hero").performClick()
        waitForText("移除选中 (1)")
        composeRule.onNodeWithText("移除选中 (1)").performClick()
        composeRule.waitUntil(10_000L) {
            composeRule.onAllNodesWithText("hero").fetchSemanticsNodes().isEmpty()
        }
        composeRule.onNode(hasScrollAction()).performScrollToNode(hasText("alpha"))
        waitForText("alpha")
    }

    @Test
    fun bookDetailRefreshFailureKeepsContentFlow() {
        launch("/book-detail?bookId=101")
        waitForText("加入书架")
        composeRule.onNodeWithText("开始阅读").assertExists()

        server.failBookInfo = true
        composeRule.onNodeWithText("加入书架").performClick()
        waitForText("加载失败，请稍后重试", timeout = 15_000L)
        composeRule.onNodeWithText("开始阅读").assertExists()
        composeRule.onNodeWithText("目录").assertExists()
        // 已确认成功的书架写入优先于刷新失败时保留的旧数据
        composeRule.onNodeWithText("移出书架").assertExists()
        composeRule.waitUntil(5_000L) {
            composeRule.onAllNodesWithText("加入书架").fetchSemanticsNodes().isEmpty()
        }

        // 重试成功后以服务端数据对齐，按钮仍为移出书架
        server.failBookInfo = false
        composeRule.onNodeWithText("重新加载").performClick()
        composeRule.waitUntil(10_000L) {
            composeRule.onAllNodesWithText("加载失败，请稍后重试").fetchSemanticsNodes().isEmpty()
        }
        composeRule.onNodeWithText("移出书架").assertExists()
    }

    @Test
    fun warmRecommendDeepLinkSwitchesHomeFlow() {
        launch("/my-reading")
        waitForText("喜欢的书籍、收藏的文章都会放在书架这里哦，查阅更方便")

        sendWarmDeepLink("/free-read/recommend")
        waitForText("MintDaily")

        composeRule.onNodeWithText("书架").performClick()
        waitForText("喜欢的书籍、收藏的文章都会放在书架这里哦，查阅更方便")

        sendWarmDeepLink("/")
        waitForText("MintDaily")
    }

    @Test
    fun storyResumeFromProgressSavingBackendFlow() {
        launch("/interactive-fiction/catalogue/201")
        waitForText("进入故事")
        composeRule.onNodeWithText("进入故事").performClick()

        waitForText("Hello", substring = true)
        composeRule.onNodeWithContentDescription("继续").performClick()
        waitForText("A letter", substring = true)
        composeRule.waitUntil(10_000L) { server.hasRecordedPage(102L) }
        // 清除设备进度，确保本用例验证的是服务端保存进度时的续读
        val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as ReaderApp
        app.graph.storyProgressStore.clear(3001L, 1L)

        pressBack()
        waitForText("继续故事")
        composeRule.onNodeWithText("继续故事").performClick()
        waitForText("A letter", substring = true)
        composeRule.waitUntil(5_000L) {
            composeRule.onAllNodes(hasText("Hello", substring = true)).fetchSemanticsNodes().isEmpty()
        }
    }

    @Test
    fun storyResumeWithNonPersistingServerUsesDeviceProgressFlow() {
        // 模拟项目自带 server.js：record_node 成功但 path_detail 永远返回空 pathNodes
        server.persistStoryProgress = false
        launch("/interactive-fiction/catalogue/201")
        waitForText("进入故事")
        composeRule.onNodeWithText("进入故事").performClick()

        waitForText("Hello", substring = true)
        composeRule.onNodeWithContentDescription("继续").performClick()
        waitForText("A letter", substring = true)
        composeRule.waitUntil(10_000L) { server.hasRecordedPage(102L) }

        pressBack()
        waitForText("继续故事")
        composeRule.onNodeWithText("继续故事").performClick()
        waitForText("A letter", substring = true)

        // 模拟应用重启：销毁 Activity 并清空内存缓存，本地已确认进度仍在
        scenario?.close()
        scenario = null
        val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as ReaderApp
        app.graph.queryCache.clear()
        launch("/interactive-fiction/catalogue/201")
        waitForText("继续故事")
        composeRule.onNodeWithText("继续故事").performClick()
        waitForText("A letter", substring = true)
    }
}
