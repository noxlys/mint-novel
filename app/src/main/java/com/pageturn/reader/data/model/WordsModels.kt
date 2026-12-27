package com.pageturn.reader.data.model

import kotlinx.serialization.Serializable

@Serializable
data class WordStatistic(
    val learned: Long,
    val learning: Long,
    val notLearned: Long,
)

@Serializable
data class WordExamStatistic(
    val exam: String,
    val learned: Long,
    val learning: Long,
    val notLearned: Long,
)

@Serializable
data class StarWord(
    val id: Long,
    val word: String,
    val phonetic: String,
    val means: List<WordMean>,
    val sentence: String,
    val translate: String,
    val createdAt: String,
)

@Serializable
data class StarWordsData(
    val starWordsCount: Long,
    val newStarWordsCount: Long,
    val statisticOverall: WordStatistic,
    val statisticByExam: List<WordExamStatistic>,
    val starWordsList: List<StarWord>,
)

@Serializable
data class CollectWordsStatistics(
    val starWordsCount: Long,
    val statisticOverall: WordStatistic,
)
