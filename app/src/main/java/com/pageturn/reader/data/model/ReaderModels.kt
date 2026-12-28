package com.pageturn.reader.data.model

import kotlinx.serialization.Serializable

@Serializable
data class ArticleWord(
    val id: Long,
    val text: String,
    val type: Int,
    val exams: List<String>,
)

@Serializable
data class ArticleSentence(
    val id: Long,
    val text: String,
    val translate: String,
    val explain: String,
    val words: List<ArticleWord>,
)

@Serializable
data class ArticleParagraph(
    val id: Long,
    val sentences: List<ArticleSentence>,
)

@Serializable
data class ChapterBrief(
    val chapterId: Long,
    val chapterNum: Long,
    val chapterTitle: String,
    val chapterTitleCn: String,
    val isOnline: Boolean,
)

@Serializable
data class ArticleBook(
    val bookId: Long,
    val name: String,
    val nameCn: String,
    val author: String,
    val gradeShowName: String,
    val chapters: List<ChapterBrief>,
)

@Serializable
data class ArticleProblemOption(
    val text: String,
    val isRight: Boolean,
)

@Serializable
data class ArticleProblem(
    val id: Long,
    val title: String,
    val questionTag: String,
    val options: List<ArticleProblemOption>,
    val analysis: String,
)

@Serializable
data class ArticleDetail(
    val articleId: Long,
    val bookId: Long,
    val title: String,
    val titleCn: String,
    val author: String,
    val wordsCount: Long,
    val gradeShowName: String,
    val paragraphs: List<ArticleParagraph>,
    val book: ArticleBook? = null,
    val previousArticleId: Long? = null,
    val hasNextArticle: Boolean,
    val isDone: Boolean,
    val isInBookshelf: Boolean,
    val userStarWords: List<String>,
    val problems: List<ArticleProblem>,
    val savedAnswers: Map<Long, Int>? = null,
)

@Serializable
data class WordMean(
    val type: String,
    val means: String,
)

@Serializable
data class WordDictResult(
    val word: String,
    val phonetic: String,
    val isValid: Boolean,
    val means: List<WordMean>,
)

@Serializable
data class NoteItem(
    val id: Long,
    val articleId: Long,
    val sentenceId: String,
    val content: String,
    val createdAt: String,
)

@Serializable
data class KnowledgeCard(
    val id: Long,
    val name: String,
    val translate: String,
    val explain: String,
)
