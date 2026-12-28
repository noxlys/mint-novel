package com.pageturn.reader.data

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.ApiJson
import com.pageturn.reader.core.network.asObjectOrEmpty
import com.pageturn.reader.core.network.firstNotNull
import com.pageturn.reader.core.network.jsLong
import com.pageturn.reader.core.network.strictString
import com.pageturn.reader.data.model.CollectWordsStatistics
import com.pageturn.reader.data.model.StarWord
import com.pageturn.reader.data.model.StarWordsData
import com.pageturn.reader.data.model.WordExamStatistic
import com.pageturn.reader.data.model.WordMean
import com.pageturn.reader.data.model.WordStatistic
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class WordsApi(private val client: ApiClient) {

    suspend fun getStarWords(): StarWordsData {
        val data = client.request("star_words").asObjectOrEmpty()
        val list = data["star_words_list"] as? JsonArray ?: JsonArray(emptyList())
        val exams = data["statistic_by_exam"] as? JsonArray ?: JsonArray(emptyList())
        return StarWordsData(
            starWordsCount = data["star_words_count"].jsLong(),
            newStarWordsCount = data["new_star_words_count"].jsLong(),
            statisticOverall = mapStat(data["statistic_overall"] as? JsonObject),
            statisticByExam = exams.mapNotNull { element ->
                val e = element as? JsonObject ?: return@mapNotNull null
                val stat = mapStat(e)
                WordExamStatistic(
                    exam = jsString(e.firstNotNull("exam") ?: JsonPrimitive("")),
                    learned = stat.learned,
                    learning = stat.learning,
                    notLearned = stat.notLearned,
                )
            },
            starWordsList = list.mapNotNull { element ->
                (element as? JsonObject)?.let(::mapStarWord)
            },
        )
    }

    suspend fun addStarWord(
        word: String,
        phonetic: String = "",
        means: List<WordMean> = emptyList(),
        sentence: String = "",
        translate: String = "",
        articleId: Long? = null,
    ) {
        val wordAttr = buildJsonObject {
            put("phonetic", phonetic)
            put(
                "means",
                buildJsonArray {
                    means.forEach { mean ->
                        add(
                            buildJsonObject {
                                put("type", mean.type)
                                put("means", mean.means)
                            },
                        )
                    }
                },
            )
        }
        client.request(
            action = "add_star_word",
            body = buildJsonObject {
                put("word", word)
                articleId?.let { put("article_id", it) }
                put("word_attr", ApiJson.encodeToString(JsonElement.serializer(), wordAttr))
                put("sentence", sentence)
                put("translate", translate)
            },
        )
    }

    suspend fun delStarWord(word: String) {
        client.request(
            action = "del_star_word",
            query = mapOf("word" to word),
            body = buildJsonObject { put("word", word) },
        )
    }

    suspend fun batchDelStarWords(words: List<String>) {
        client.request(
            action = "batch_del_star_words",
            body = buildJsonObject {
                put("words", buildJsonArray { words.forEach { add(JsonPrimitive(it)) } })
            },
        )
    }

    suspend fun getCollectWordsStatistics(): CollectWordsStatistics {
        val raw = client.request("collect_words/statistics").asObjectOrEmpty()
        return CollectWordsStatistics(
            starWordsCount = raw["star_words_count"].jsLong(),
            statisticOverall = mapStat(raw["statistic_overall"] as? JsonObject),
        )
    }

    companion object {
        private fun mapStat(raw: JsonObject?): WordStatistic = WordStatistic(
            learned = raw?.get("learned").jsLong() ?: 0L,
            learning = raw?.get("learning").jsLong() ?: 0L,
            notLearned = raw?.get("not_learned").jsLong() ?: 0L,
        )

        private fun parseAttr(raw: JsonElement?): JsonObject {
            if (raw is JsonPrimitive && raw.isString) {
                val parsed = runCatching { ApiJson.parseToJsonElement(raw.content) }.getOrNull()
                return parsed as? JsonObject ?: JsonObject(emptyMap())
            }
            return raw as? JsonObject ?: JsonObject(emptyMap())
        }

        private fun mapMeans(raw: JsonElement?): List<WordMean> {
            if (raw is JsonArray) {
                return raw.map { element ->
                    val m = element as? JsonObject ?: JsonObject(emptyMap())
                    WordMean(
                        type = jsString(m.firstNotNull("type") ?: JsonPrimitive("")),
                        means = jsString(m.firstNotNull("means", "meaning") ?: JsonPrimitive("")),
                    )
                }
            }
            if (raw is JsonPrimitive && raw.isString && raw.content.isNotEmpty()) {
                return listOf(WordMean(type = "", means = raw.content))
            }
            return emptyList()
        }

        fun mapStarWord(raw: JsonObject): StarWord {
            val attr = parseAttr(raw["word_attr"])
            val meansRaw = attr.firstNotNull("means", "mean_info", "translation") ?: raw["translation"]
            return StarWord(
                id = raw.firstNotNull("id")?.jsLong() ?: 0L,
                word = jsString(raw.firstNotNull("word") ?: attr.firstNotNull("word") ?: JsonPrimitive("")),
                phonetic = jsString(
                    attr.firstNotNull("phonetic", "ukPhonetic", "usPhonetic")
                        ?: raw["phonetic"]
                        ?: JsonPrimitive(""),
                ),
                means = mapMeans(meansRaw),
                sentence = jsString(raw.firstNotNull("sentence") ?: attr.firstNotNull("sentence") ?: JsonPrimitive("")),
                translate = jsString(raw.firstNotNull("translate") ?: attr.firstNotNull("translate") ?: JsonPrimitive("")),
                createdAt = jsString(raw.firstNotNull("created_at") ?: JsonPrimitive("")),
            )
        }

        private fun jsString(element: JsonElement): String = when (element) {
            is JsonNull -> "null"
            is JsonPrimitive -> element.content
            is JsonArray -> element.joinToString(",") { jsString(it) }
            is JsonObject -> "[object Object]"
        }
    }
}
