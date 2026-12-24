package com.pageturn.reader.data.model

import kotlinx.serialization.Serializable

@Serializable
data class UserInfo(
    val id: Long,
    val userId: Long,
    val nickname: String,
    val name: String,
    val wordLevel: String,
    val level: String,
    val avatar: String,
)

@Serializable
data class SettingItem(
    val buttonName: String,
    val buttonStatus: Long,
    val settingDetail: String,
)

@Serializable
data class UserStatData(
    val weekReadMinutes: Long,
    val weekReadWordCount: Long,
    val weekReadDays: Long,
    val todayReadWordsCount: Long,
    val totalReadMinutes: Long,
    val totalReadWordCount: Long,
    val totalReadDays: Long,
    val maxContinuousDays: Long,
    val starWordCount: Long,
    val totalNoteCount: Long,
    val favorArticleCount: Long,
    val favorBookPackageCount: Long,
    val doneCount: Long,
    val doneBookCount: Long,
    val userCredit: Long,
)

@Serializable
data class ReadDayInfo(
    val date: String,
    val readMinutes: Long,
    val isDaka: Boolean,
)

@Serializable
data class WeeklyStatDetail(
    val weekReadMinutes: Long,
    val weekReadDays: Long,
    val readDaysInfos: List<ReadDayInfo>,
)
