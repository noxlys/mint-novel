package com.pageturn.reader.data.model

import kotlinx.serialization.Serializable

@Serializable
data class BookChapter(
    val chapterId: Long,
    val chapterNum: Long,
    val title: String,
    val titleCn: String,
    val wordsCount: Long,
    val isOnline: Boolean,
)

@Serializable
data class BookDetail(
    val bookId: Long,
    val bookVersionId: Long,
    val name: String,
    val nameCn: String,
    val title: String,
    val titleCn: String,
    val author: String,
    val authorEn: String,
    val nationality: String,
    val coverImg: String,
    val thumbnailImg: String,
    val introDetail: String,
    val intro: String,
    val tags: List<String>,
    val optionTags: List<String>,
    val grade: Long,
    val gradeShowName: String,
    val doubanScore: String,
    val recommendPercent: Long,
    val chapterCount: Long,
    val wordCount: Long,
    val readingMode: Long,
    val isInBookshelf: Boolean,
    val readDoneArticleIds: List<Long>,
    val chapters: List<BookChapter>,
)

@Serializable
data class BookComment(
    val id: Long,
    val content: String,
    val userName: String,
    val createdAt: String,
)

@Serializable
data class TagItem(
    val id: String,
    val name: String,
)

@Serializable
data class GradeItem(
    val id: String,
    val name: String,
)

@Serializable
data class BookPackageBrief(
    val packageId: Long,
    val name: String,
    val nameCn: String,
    val coverImg: String,
    val intro: String,
    val bookCount: Long,
    val books: List<BookBrief>,
)

@Serializable
data class MyDoneArticlesResult(
    val totalCount: Long,
    val pageItems: List<ArticleBrief>,
    val pageOver: Boolean,
)
