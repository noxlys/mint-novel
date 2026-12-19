package com.pageturn.reader

import android.content.Intent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.pageturn.reader.app.MainActivity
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
    fun homeArticleWordbookFlow() {
        launch(null)
        waitForText("开始阅读")
        composeRule.onNodeWithText("开始阅读").performClick()

        waitForText("The Fox and the Crow")
        composeRule.onNode(hasText("A crow found", substring = true)).performTouchInput {
            click(Offset(width * 0.60f, height * 0.16f))
        }
        waitForText("查词")
        composeRule.onNodeWithText("加入生词本").performClick()
        waitForText("已加入单词本")

        composeRule.onNodeWithText("×").performClick()
        composeRule.onNodeWithContentDescription("返回").performClick()
        waitForText("单词本")
        composeRule.onNodeWithText("单词本").performClick()

        waitForText("gift")
        composeRule.onNodeWithText("移除").performClick()
        composeRule.onNodeWithText("gift").performClick()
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
}
