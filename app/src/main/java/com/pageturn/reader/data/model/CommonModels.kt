package com.pageturn.reader.data.model

import kotlinx.serialization.Serializable

@Serializable
data class BookBrief(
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
    val chapterCount: Long? = null,
    val tags: List<String>? = null,
    val optionTags: List<String>? = null,
    val grade: Long? = null,
    val gradeShowName: String? = null,
    val doubanScore: String? = null,
    val recommendPercent: Long? = null,
    val isInBookshelf: Boolean,
    val readingMode: Long,
    val articleId: Long? = null,
)

@Serializable
data class ArticleBrief(
    val articleId: Long,
    val bookId: Long,
    val bookVersionId: Long,
    val title: String,
    val titleCn: String,
    val author: String,
    val thumbnail: String,
    val coverImg: String,
    val wordsCount: Long,
    val onlineTime: String,
    val isReadDone: Boolean,
    val readCount: Long,
    val commentCount: Long,
    val tags: List<String>,
    val grade: Long,
    val gradeShowName: String,
)

@Serializable
data class PageResult<T>(
    val pageItems: List<T>,
    val pageOver: Boolean,
)
