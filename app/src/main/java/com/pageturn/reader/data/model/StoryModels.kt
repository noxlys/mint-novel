package com.pageturn.reader.data.model

import kotlinx.serialization.Serializable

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
