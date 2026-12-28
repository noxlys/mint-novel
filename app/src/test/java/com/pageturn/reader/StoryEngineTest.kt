package com.pageturn.reader

import com.pageturn.reader.data.StoryApi
import com.pageturn.reader.data.model.ArticleParagraph
import com.pageturn.reader.data.model.ArticleSentence
import com.pageturn.reader.data.model.ChapterBrief
import com.pageturn.reader.data.model.StoryArticle
import com.pageturn.reader.data.model.StoryCrossChapter
import com.pageturn.reader.data.model.StoryDialogue
import com.pageturn.reader.data.model.StoryEdge
import com.pageturn.reader.data.model.StoryEnding
import com.pageturn.reader.data.model.StoryEntry
import com.pageturn.reader.data.model.StoryItem
import com.pageturn.reader.data.model.StoryOption
import com.pageturn.reader.data.model.StoryPage
import com.pageturn.reader.data.model.StoryPath
import com.pageturn.reader.data.model.StoryPathDetail
import com.pageturn.reader.feature.story.NextPage
import com.pageturn.reader.feature.story.StoryAction
import com.pageturn.reader.feature.story.StoryEffect
import com.pageturn.reader.feature.story.StoryEngine
import com.pageturn.reader.feature.story.StoryEngineState
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StoryEngineTest {

    private fun sentence(id: Long, text: String) = ArticleSentence(id, text, "", "", emptyList())
    private fun paragraph(id: Long, text: String) = ArticleParagraph(id, listOf(sentence(id * 10, text)))

    private fun page(id: Long, lessonId: Long, items: List<StoryItem>) = StoryPage(id, lessonId, 1, "", items)
    private fun edge(source: Long, target: Long, sourceLesson: Long = 1, targetLesson: Long = 1) =
        StoryEdge(source, target, sourceLesson, targetLesson, "pageToPage")

    private fun article(pages: List<StoryPage>, edges: List<StoryEdge>, startPageId: Long? = pages.firstOrNull()?.id) =
        StoryArticle(
            articleId = 3001,
            bookId = 201,
            title = "T",
            titleCn = "T",
            author = "",
            pages = pages,
            edges = edges,
            startPageId = startPageId,
            bookName = "B",
            bookNameCn = "B",
        )

    private fun fixtureArticle(): StoryArticle = runBlocking {
        StoryApi(TestFixtures.apiClient("get_article_data__article_id-3001.json", "get_article_data")).getStoryArticle(3001)!!
    }

    @Test
    fun catalogueDefaultsToSavedChapterUntilTheReaderChoosesAnother() {
        val chapters = listOf(8101L, 8102L).map { ChapterBrief(it, 1, "", "", true) }
        assertEquals(1, StoryEngine.catalogueIndex(chapters, null, 8102L))
        assertEquals(0, StoryEngine.catalogueIndex(chapters, 0, 8102L))
        assertEquals(0, StoryEngine.catalogueIndex(chapters, null, 9999L))
        assertEquals(0, StoryEngine.catalogueIndex(emptyList(), 1, 8102L))
    }

    @Test
    fun fixtureArticlePlaysThroughToEnding() {
        val article = fixtureArticle()
        assertEquals(101L, article.startPageId)
        assertEquals(4, article.pages.size)
        assertEquals(NextPage(pageId = 102), StoryEngine.findNextPage(article, 101))
        assertEquals(NextPage(pageId = 103), StoryEngine.findNextPage(article, 102))
        assertNull(StoryEngine.findNextPage(article, 104))

        var state = StoryEngineState()
        state = StoryEngine.reduce(state, StoryAction.Initialize(101), article).state
        assertEquals(101L, state.currentPageId)
        var result = StoryEngine.reduce(state, StoryAction.Advance, article)
        assertEquals(102L, result.state.currentPageId)
        assertEquals(0, result.state.stepIndex)

        result = StoryEngine.reduce(result.state, StoryAction.Advance, article)
        assertEquals(103L, result.state.currentPageId)

        // 选择页不响应 Advance
        result = StoryEngine.reduce(result.state, StoryAction.Advance, article)
        assertEquals(103L, result.state.currentPageId)

        result = StoryEngine.reduce(result.state, StoryAction.ChooseOption(0), article)
        assertEquals(104L, result.state.currentPageId)
        assertEquals(
            listOf(StoryEffect.RecordJump(103, "OPTION_SELECT", 1, 104)),
            result.effects,
        )

        // 结局页不响应 Advance；继续进入总结
        result = StoryEngine.reduce(result.state, StoryAction.Advance, article)
        assertEquals(104L, result.state.currentPageId)
        result = StoryEngine.reduce(result.state, StoryAction.ContinueAfterEnding, article)
        assertTrue(result.state.showSummary)

        result = StoryEngine.reduce(result.state, StoryAction.Reset(101), article)
        assertEquals(101L, result.state.currentPageId)
        assertEquals(false, result.state.showSummary)
        assertEquals(0, result.state.stepIndex)
    }

    @Test
    fun secondOptionJumpsBackToPage102() {
        val article = fixtureArticle()
        val state = StoryEngineState(currentPageId = 103)
        val result = StoryEngine.reduce(state, StoryAction.ChooseOption(1), article)
        assertEquals(102L, result.state.currentPageId)
        assertEquals(listOf(StoryEffect.RecordJump(103, "OPTION_SELECT", 1, 102)), result.effects)
    }

    @Test
    fun dialogueStepsThenAdvancesItem() {
        val dialogueItem = StoryItem(
            id = 1,
            kind = "dialogue",
            dialogues = listOf(
                StoryDialogue("甲", listOf(paragraph(1, "one")), ""),
                StoryDialogue("乙", listOf(paragraph(2, "two")), ""),
            ),
        )
        val asideItem = StoryItem(id = 2, kind = "aside", paragraphs = listOf(paragraph(3, "aside")), bgImg = "")
        val article = article(listOf(page(1, 1, listOf(dialogueItem, asideItem))), emptyList())

        var state = StoryEngineState(currentPageId = 1, stepIndex = 0, dialogueIndex = 0)
        state = StoryEngine.reduce(state, StoryAction.Advance, article).state
        assertEquals(0, state.stepIndex)
        assertEquals(1, state.dialogueIndex)

        state = StoryEngine.reduce(state, StoryAction.Advance, article).state
        assertEquals(1, state.stepIndex)
        assertEquals(0, state.dialogueIndex)

        // 没有下一页也没有跨章：直接进入总结
        val result = StoryEngine.reduce(state, StoryAction.Advance, article)
        assertTrue(result.state.showSummary)
        assertTrue(result.effects.isEmpty())
    }

    @Test
    fun advanceAcrossChapterEmitsRecordAndNavigate() {
        val article = article(
            pages = listOf(page(10, 1, listOf(StoryItem(id = 1, kind = "aside", paragraphs = listOf(paragraph(1, "x")), bgImg = "")))),
            edges = listOf(edge(10, 99, sourceLesson = 1, targetLesson = 2)),
        )
        val state = StoryEngineState(currentPageId = 10)
        val result = StoryEngine.reduce(state, StoryAction.Advance, article)
        assertEquals(
            listOf(
                StoryEffect.RecordJump(10, "PAGE_NEXT", 2, 99),
                StoryEffect.NavigateStage(2, 99),
            ),
            result.effects,
        )
        assertEquals(10L, result.state.currentPageId)
    }

    @Test
    fun choiceOptionCrossChapterAndJump() {
        val choice = StoryItem(
            id = 1,
            kind = "choice",
            stem = listOf(paragraph(1, "?")),
            options = listOf(
                StoryOption(0, "cross", listOf(paragraph(2, "cross")), crossChapter = StoryCrossChapter(2, 201)),
                StoryOption(1, "jump", listOf(paragraph(3, "jump")), jumpToPageId = 20),
                StoryOption(2, "plain", listOf(paragraph(4, "plain"))),
            ),
            bgImg = "",
        )
        val next = StoryItem(id = 2, kind = "ending", ending = StoryEnding("", "", ""))
        val article = article(
            pages = listOf(page(10, 1, listOf(choice)), page(20, 1, listOf(next))),
            edges = listOf(edge(10, 20)),
        )
        val state = StoryEngineState(currentPageId = 10)

        val cross = StoryEngine.reduce(state, StoryAction.ChooseOption(0), article)
        assertEquals(10L, cross.state.currentPageId)
        assertEquals(
            listOf(
                StoryEffect.RecordJump(10, "OPTION_SELECT", 2, 201),
                StoryEffect.NavigateStage(2, 201),
            ),
            cross.effects,
        )

        val jump = StoryEngine.reduce(state, StoryAction.ChooseOption(1), article)
        assertEquals(20L, jump.state.currentPageId)
        assertEquals(listOf(StoryEffect.RecordJump(10, "OPTION_SELECT", 1, 20)), jump.effects)

        // 普通选项没有跳转也没有下一页时：进入总结
        val plain = StoryEngine.reduce(StoryEngineState(currentPageId = 10), StoryAction.ChooseOption(2), article)
        // 该选项会走 advanceItemOrPage：choice 是唯一 item，findNextPage(10) 指向 20
        assertEquals(20L, plain.state.currentPageId)
    }

    @Test
    fun initialPagePriority() {
        val article = fixtureArticle()
        assertEquals(102L, StoryEngine.initialPageId(article, 102, null))
        assertEquals(101L, StoryEngine.initialPageId(article, 999, null))

        val pathNodes = listOf(
            buildJsonObject { put("pageId", JsonPrimitive(103L)) },
            buildJsonObject { put("pageId", JsonPrimitive(999L)) },
        )
        val path = StoryPathDetail(storyEntry = StoryEntry(101), pathNodes = pathNodes, storyPath = StoryPath(false))
        assertEquals(103L, StoryEngine.initialPageId(article, null, path))

        val entryPath = StoryPathDetail(storyEntry = StoryEntry(104), pathNodes = emptyList(), storyPath = StoryPath(false))
        assertEquals(104L, StoryEngine.initialPageId(article, null, entryPath))

        val emptyPath = StoryPathDetail(storyEntry = StoryEntry(999), pathNodes = emptyList(), storyPath = StoryPath(false))
        assertEquals(101L, StoryEngine.initialPageId(article, null, emptyPath))

        val noStart = article.copy(startPageId = null)
        assertEquals(101L, StoryEngine.initialPageId(noStart, null, null))
        assertEquals(102L, StoryEngine.initialPageId(noStart, null, path.copy(pathNodes = listOf(buildJsonObject { put("id", JsonPrimitive(102L)); put("pageId", JsonPrimitive(102L)) }))))

        // 设备已确认进度：服务端无有效 pathNodes 时优先于章节入口/起始页
        val emptyNodesWithEntry = StoryPathDetail(storyEntry = StoryEntry(101), pathNodes = emptyList(), storyPath = StoryPath(false))
        assertEquals(103L, StoryEngine.initialPageId(article, null, emptyNodesWithEntry, localPageId = 103L))
        assertEquals(103L, StoryEngine.initialPageId(article, null, null, localPageId = 103L))
        // 无效设备页忽略，回退章节入口
        assertEquals(101L, StoryEngine.initialPageId(article, null, emptyNodesWithEntry, localPageId = 999L))
        // 显式页优先于设备进度
        assertEquals(102L, StoryEngine.initialPageId(article, 102L, emptyNodesWithEntry, localPageId = 103L))
        // 服务端有效 pathNodes 优先于设备进度
        assertEquals(103L, StoryEngine.initialPageId(article, null, path, localPageId = 104L))
    }

    @Test
    fun toggleTranslationAndResetWithoutPage() {
        var state = StoryEngineState(currentPageId = 1, showSummary = true)
        state = StoryEngine.reduce(state, StoryAction.ToggleTranslation(11)).state
        assertEquals(setOf(11L), state.translatedSentences)
        state = StoryEngine.reduce(state, StoryAction.ToggleTranslation(11)).state
        assertTrue(state.translatedSentences.isEmpty())
        val reset = StoryEngine.reduce(state, StoryAction.Reset(null)).state
        assertEquals(false, reset.showSummary)
    }
}
