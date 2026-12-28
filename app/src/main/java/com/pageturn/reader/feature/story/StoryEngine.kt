package com.pageturn.reader.feature.story

import com.pageturn.reader.core.network.jsLong
import com.pageturn.reader.data.model.ChapterBrief
import com.pageturn.reader.data.model.StoryArticle
import com.pageturn.reader.data.model.StoryCrossChapter
import com.pageturn.reader.data.model.StoryItem
import com.pageturn.reader.data.model.StoryPage
import com.pageturn.reader.data.model.StoryPathDetail

data class StoryEngineState(
    val currentPageId: Long? = null,
    val stepIndex: Int = 0,
    val dialogueIndex: Int = 0,
    val translatedSentences: Set<Long> = emptySet(),
    val showSummary: Boolean = false,
)

sealed interface StoryAction {
    data class Initialize(val pageId: Long) : StoryAction
    data class GoToPage(val pageId: Long) : StoryAction
    data object Advance : StoryAction
    data object AdvanceItemOrPage : StoryAction
    data class ChooseOption(val optionId: Long) : StoryAction
    data class ToggleTranslation(val sentenceId: Long) : StoryAction
    data object ContinueAfterEnding : StoryAction
    data object ShowSummary : StoryAction
    data class Reset(val pageId: Long?) : StoryAction
}

sealed interface StoryEffect {
    data class RecordJump(
        val sourcePageId: Long,
        val sourceType: String,
        val targetLessonId: Long,
        val targetPageId: Long,
    ) : StoryEffect

    data class NavigateStage(
        val targetLessonId: Long,
        val targetPageId: Long,
    ) : StoryEffect
}

data class StoryReduceResult(
    val state: StoryEngineState,
    val effects: List<StoryEffect> = emptyList(),
)

data class NextPage(
    val pageId: Long? = null,
    val crossChapter: StoryCrossChapter? = null,
)

/** 纯 Kotlin 的互动小说状态机：对应 useStoryStagePage 的状态与分支逻辑。 */
object StoryEngine {
    private const val SOURCE_PAGE_NEXT = "PAGE_NEXT"
    private const val SOURCE_OPTION_SELECT = "OPTION_SELECT"

    fun catalogueIndex(chapters: List<ChapterBrief>, selected: Int?, resumeArticleId: Long?): Int {
        if (chapters.isEmpty()) return 0
        if (selected != null) return selected.coerceIn(chapters.indices)
        return chapters.indexOfFirst { it.chapterId == resumeArticleId }.coerceAtLeast(0)
    }

    fun findNextPage(article: StoryArticle, pageId: Long): NextPage? {
        val sameLesson = article.edges.firstOrNull { it.source == pageId && it.sourceLessonId == it.targetLessonId }
        if (sameLesson != null) return NextPage(pageId = sameLesson.target)
        val cross = article.edges.firstOrNull { it.source == pageId && it.sourceLessonId != it.targetLessonId }
        if (cross != null) {
            return NextPage(crossChapter = StoryCrossChapter(cross.targetLessonId, cross.target))
        }
        return null
    }

    fun initialPageId(
        article: StoryArticle,
        pageIdParam: Long?,
        path: StoryPathDetail?,
        localPageId: Long? = null,
    ): Long? {
        fun exists(id: Long) = article.pages.any { it.id == id }
        // An authoritative PostgreSQL cursor also covers a fresh replay or
        // a jump into a different chapter, which can have zero path nodes.
        path?.storyPath?.resumePageId?.takeIf(::exists)?.let { return it }
        // 1. 显式 pageId
        if (pageIdParam != null && exists(pageIdParam)) return pageIdParam
        // 2. 服务端有效进度（pathNodes 中最后一个有效页）
        if (path != null) {
            for (node in path.pathNodes.asReversed()) {
                val pageId = node["pageId"].jsLong()
                if (pageId != 0L && exists(pageId)) return pageId
            }
        }
        // 3. 设备上的已确认进度（服务端没有有效 pathNodes 时兜底；优先于章节入口）
        if (localPageId != null && exists(localPageId)) return localPageId
        // 4. 章节入口 → 起始页 → 第一页
        val entryId = path?.storyEntry?.targetPageId
        if (entryId != null && entryId != 0L && exists(entryId)) return entryId
        val startId = article.startPageId
        if (startId != null && startId != 0L && exists(startId)) return startId
        return article.pages.firstOrNull()?.id
    }

    fun currentPage(article: StoryArticle, state: StoryEngineState): StoryPage? =
        article.pages.firstOrNull { it.id == state.currentPageId }

    fun currentItem(article: StoryArticle, state: StoryEngineState): StoryItem? =
        currentPage(article, state)?.items?.getOrNull(state.stepIndex)

    fun reduce(
        state: StoryEngineState,
        action: StoryAction,
        article: StoryArticle? = null,
    ): StoryReduceResult = when (action) {
        is StoryAction.Initialize -> {
            if (state.currentPageId == null) {
                StoryReduceResult(state.copy(currentPageId = action.pageId))
            } else {
                StoryReduceResult(state)
            }
        }
        is StoryAction.GoToPage -> StoryReduceResult(goToPage(state, action.pageId))
        is StoryAction.ToggleTranslation -> {
            val next = if (action.sentenceId in state.translatedSentences) {
                state.translatedSentences - action.sentenceId
            } else {
                state.translatedSentences + action.sentenceId
            }
            StoryReduceResult(state.copy(translatedSentences = next))
        }
        StoryAction.ContinueAfterEnding, StoryAction.ShowSummary -> StoryReduceResult(state.copy(showSummary = true))
        is StoryAction.Reset -> {
            if (action.pageId != null) {
                StoryReduceResult(goToPage(state, action.pageId).copy(showSummary = false))
            } else {
                StoryReduceResult(state.copy(showSummary = false))
            }
        }
        StoryAction.AdvanceItemOrPage -> {
            if (article == null) StoryReduceResult(state) else advanceItemOrPage(state, article)
        }
        StoryAction.Advance -> advance(state, article)
        is StoryAction.ChooseOption -> chooseOption(state, action.optionId, article)
    }

    private fun goToPage(state: StoryEngineState, pageId: Long): StoryEngineState = state.copy(
        currentPageId = pageId,
        stepIndex = 0,
        dialogueIndex = 0,
        translatedSentences = emptySet(),
    )

    private fun advance(state: StoryEngineState, article: StoryArticle?): StoryReduceResult {
        if (article == null) return StoryReduceResult(state)
        val item = currentItem(article, state) ?: return StoryReduceResult(state)
        return when (item.kind) {
            "dialogue" -> {
                val count = item.dialogues?.size ?: 0
                if (state.dialogueIndex + 1 < count) {
                    StoryReduceResult(state.copy(dialogueIndex = state.dialogueIndex + 1))
                } else {
                    advanceItemOrPage(state.copy(dialogueIndex = 0), article)
                }
            }
            "aside" -> advanceItemOrPage(state, article)
            else -> StoryReduceResult(state)
        }
    }

    private fun advanceItemOrPage(state: StoryEngineState, article: StoryArticle): StoryReduceResult {
        val page = currentPage(article, state) ?: return StoryReduceResult(state)
        if (state.stepIndex + 1 < page.items.size) {
            return StoryReduceResult(
                state.copy(
                    stepIndex = state.stepIndex + 1,
                    dialogueIndex = 0,
                    translatedSentences = emptySet(),
                ),
            )
        }
        val next = findNextPage(article, page.id)
        val nextPageId = next?.pageId
        if (nextPageId != null && nextPageId != 0L && article.pages.any { it.id == nextPageId }) {
            return StoryReduceResult(goToPage(state, nextPageId))
        }
        val cross = next?.crossChapter
        if (cross != null) {
            return StoryReduceResult(
                state = state,
                effects = listOf(
                    StoryEffect.RecordJump(
                        sourcePageId = page.id,
                        sourceType = SOURCE_PAGE_NEXT,
                        targetLessonId = cross.targetLessonId,
                        targetPageId = cross.targetPageId,
                    ),
                    StoryEffect.NavigateStage(cross.targetLessonId, cross.targetPageId),
                ),
            )
        }
        return StoryReduceResult(state.copy(showSummary = true))
    }

    private fun chooseOption(state: StoryEngineState, optionId: Long, article: StoryArticle?): StoryReduceResult {
        if (article == null) return StoryReduceResult(state)
        val page = currentPage(article, state) ?: return StoryReduceResult(state)
        val item = currentItem(article, state) ?: return StoryReduceResult(state)
        if (item.kind != "choice") return StoryReduceResult(state)
        val option = item.options?.firstOrNull { it.id == optionId } ?: return StoryReduceResult(state)

        val cross = option.crossChapter
        if (cross != null) {
            return StoryReduceResult(
                state = state,
                effects = listOf(
                    StoryEffect.RecordJump(
                        sourcePageId = page.id,
                        sourceType = SOURCE_OPTION_SELECT,
                        targetLessonId = cross.targetLessonId,
                        targetPageId = cross.targetPageId,
                    ),
                    StoryEffect.NavigateStage(cross.targetLessonId, cross.targetPageId),
                ),
            )
        }
        val jump = option.jumpToPageId
        if (jump != null && jump != 0L && article.pages.any { it.id == jump }) {
            return StoryReduceResult(
                state = goToPage(state, jump),
                effects = listOf(
                    StoryEffect.RecordJump(
                        sourcePageId = page.id,
                        sourceType = SOURCE_OPTION_SELECT,
                        targetLessonId = page.lessonId,
                        targetPageId = jump,
                    ),
                ),
            )
        }
        return advanceItemOrPage(state, article)
    }
}
