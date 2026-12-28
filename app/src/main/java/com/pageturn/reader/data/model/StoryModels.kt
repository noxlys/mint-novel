package com.pageturn.reader.data.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable
data class StoryBook(
    val bookId: Long,
    val bookVersionId: Long,
    val name: String,
    val nameCn: String,
    val title: String,
    val titleCn: String,
    val coverImg: String,
    val thumbnailImg: String,
    val intro: String,
    val author: String,
    val tags: List<String>,
    val optionTags: List<String>,
    val chapterCount: Long,
    val isReadOver: Boolean,
    val grade: Long,
    val gradeShowName: String,
    val doubanScore: String,
    val recommendPercent: Long,
)

@Serializable
data class StoryBooksData(
    val books: List<StoryBook>,
    val tags: List<String>,
    val boughtBookIds: List<Long>,
)

@Serializable
data class StoryBookDetail(
    val bookId: Long,
    val name: String,
    val nameCn: String,
    val author: String,
    val coverImg: String,
    val intro: String,
    val chapterCount: Long,
    val chapters: List<ChapterBrief>,
)

@Serializable
data class StoryVersion(
    val versionId: Long,
    val originVersion: Boolean,
    val name: String,
    val resumeArticleId: Long? = null,
)

@Serializable
data class StoryVersions(
    val versions: List<StoryVersion>,
    val activeVersionId: Long,
)

@Serializable
data class StoryEntry(
    val targetPageId: Long,
)

@Serializable
data class StoryPath(
    val isComplete: Boolean,
    val resumePageId: Long? = null,
    val hasProgress: Boolean? = null,
)

data class StoryAdvance(val nextArticleId: Long, val nextPageId: Long?)

@Serializable
data class StoryPathDetail(
    val storyEntry: StoryEntry? = null,
    val pathNodes: List<JsonObject>,
    val storyPath: StoryPath,
)

@Serializable
data class StoryRunState(
    val isEnded: Boolean,
    val endingChapter: Long? = null,
    val endingArticleId: Long? = null,
)

@Serializable
data class StoryEndingItem(
    val storyEndKey: String,
    val titleCn: String,
    val contentCn: String,
)

@Serializable
data class StoryEndingsData(
    val endings: List<StoryEndingItem>,
    val outcomesTotalNumber: Long,
    val currentRunStoryEndKey: String? = null,
)

@Serializable
data class StoryCrossChapter(
    val targetLessonId: Long,
    val targetPageId: Long,
)

@Serializable
data class StoryDialogue(
    val npcName: String,
    val paragraphs: List<ArticleParagraph>,
    val bgImg: String,
)

@Serializable
data class StoryOption(
    val id: Long,
    val label: String,
    val paragraphs: List<ArticleParagraph>,
    val jumpToPageId: Long? = null,
    val crossChapter: StoryCrossChapter? = null,
)

@Serializable
data class StoryEnding(
    val titleCn: String,
    val contentCn: String,
    val img: String,
)

@Serializable
data class StoryItem(
    val id: Long,
    val kind: String,
    val dialogues: List<StoryDialogue>? = null,
    val paragraphs: List<ArticleParagraph>? = null,
    val bgImg: String? = null,
    val stem: List<ArticleParagraph>? = null,
    val options: List<StoryOption>? = null,
    val ending: StoryEnding? = null,
)

@Serializable
data class StoryPage(
    val id: Long,
    val lessonId: Long,
    val seqNo: Long,
    val name: String,
    val items: List<StoryItem>,
)

@Serializable
data class StoryEdge(
    val source: Long,
    val target: Long,
    val sourceLessonId: Long,
    val targetLessonId: Long,
    val type: String,
)

@Serializable
data class StoryArticle(
    val articleId: Long,
    val bookId: Long,
    val title: String,
    val titleCn: String,
    val author: String,
    val pages: List<StoryPage>,
    val edges: List<StoryEdge>,
    val startPageId: Long? = null,
    val bookName: String,
    val bookNameCn: String,
)

@Serializable
data class StorySummaryMean(
    val type: String,
    val mean: String,
)

@Serializable
data class StorySummaryWord(
    val word: String,
    val phonetic: String,
    val exams: List<String>,
    val means: List<StorySummaryMean>,
)

@Serializable
data class StorySummary(
    val cultureCardIds: List<String>,
    val wordCount: Long,
    val lineCount: Long,
    val starWordCount: Long,
    val queryWordList: List<StorySummaryWord>,
)
