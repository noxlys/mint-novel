package com.pageturn.reader.data.model

import kotlinx.serialization.Serializable

@Serializable
data class MintDailyLevel(
    val readLevel: String,
    val displayName: String,
    val order: Long,
)

@Serializable
data class TodayCommend(
    val currentTime: String,
    val readLevelAssessment: String,
    val curMintDailyLevel: String,
    val mintDailyLevels: List<MintDailyLevel>,
    val todayArticle: List<ArticleBrief>,
)

@Serializable
data class DailyQuote(
    val onlineDate: String,
    val sentence: String,
    val translate: String,
    val editorNote: String,
    val bookId: Long,
    val titleCn: String,
    val title: String,
    val author: String,
    val coverImg: String,
    val backgroundColor: String,
)

@Serializable
data class DailyFreeBook(
    val freeDate: String,
    val title: String,
    val bookId: Long,
    val coverImg: String,
    val bookIntro: String,
    val backgroundColor: String,
    val editorNote: String,
    val author: String,
    val nationality: String,
)
