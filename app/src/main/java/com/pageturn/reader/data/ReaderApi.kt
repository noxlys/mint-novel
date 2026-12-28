package com.pageturn.reader.data

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.asObjectOrEmpty
import com.pageturn.reader.core.network.firstNotNull
import com.pageturn.reader.core.network.jsBoolean
import com.pageturn.reader.core.network.jsNumber
import com.pageturn.reader.core.network.strictLong
import com.pageturn.reader.core.network.strictNumberOrNull
import com.pageturn.reader.core.network.strictString
import com.pageturn.reader.core.network.strList
import com.pageturn.reader.data.model.ArticleBook
import com.pageturn.reader.data.model.ArticleDetail
import com.pageturn.reader.data.model.ArticleParagraph
import com.pageturn.reader.data.model.ArticleProblem
import com.pageturn.reader.data.model.ArticleProblemOption
import com.pageturn.reader.data.model.ArticleSentence
import com.pageturn.reader.data.model.ArticleWord
import com.pageturn.reader.data.model.ChapterBrief
import com.pageturn.reader.data.model.KnowledgeCard
import com.pageturn.reader.data.model.NoteItem
import com.pageturn.reader.data.model.WordDictResult
import com.pageturn.reader.data.model.WordMean
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class ReaderApi(private val client: ApiClient) {

    suspend fun queryWordDict(word: String): WordDictResult {
        val raw = client.request("query_word_dict", query = mapOf("word" to word)).asObjectOrEmpty()
        return mapWordDict(raw, word)
    }

    suspend fun recordLookup(articleId: Long, word: String) {
        client.request("submit_query_word", body = buildJsonObject {
            put("article_id", articleId)
            put("word", word)
        })
    }

    suspend fun getArticleData(articleId: Long, bookId: Long = 0L): ArticleDetail? {
        val query = linkedMapOf<String, Any?>("article_id" to articleId)
        if (bookId != 0L) query["book_id"] = bookId
        val raw = client.request("get_article_data", query = query)?.asObjectOrEmpty() ?: return null

        val info = (raw["article_info"] as? JsonObject) ?: JsonObject(emptyMap())
        val content = (info["content"] as? JsonObject) ?: JsonObject(emptyMap())
        val paragraphs = mapParagraphs(content["paragraphs"])

        val rawBook = raw["book"] as? JsonObject
        val book: ArticleBook? = rawBook?.let { b ->
            ArticleBook(
                bookId = b["book_id"].strictLong(),
                name = b["name"].strictString(),
                nameCn = b["name_cn"].strictString(),
                author = b["author"].strictString(),
                gradeShowName = b["grade_show_name"].strictString(),
                chapters = (b["chapter_simple_info"] as? JsonArray)?.mapNotNull { element ->
                    val c = element as? JsonObject ?: return@mapNotNull null
                    ChapterBrief(
                        chapterId = c["chapter_id"].strictLong(),
                        chapterNum = c["chapter_num"].strictLong(),
                        chapterTitle = c["chapter_title"].strictString(),
                        chapterTitleCn = c["chapter_title_cn"].strictString(),
                        isOnline = b.canOpenChapter(c),
                    )
                } ?: emptyList(),
            )
        }

        val userStarWords = (raw["user_star_words"] as? JsonArray)?.mapNotNull { element ->
            val word = (element as? JsonObject)?.get("word").strictString().lowercase()
            word.takeIf { it.isNotEmpty() }
        } ?: emptyList()

        val problems = parseProblems(raw["problem_info"])
        val readInfo = (raw["user_read_info"] as? JsonObject) ?: JsonObject(emptyMap())
        val answers = (readInfo["user_answers"] as? JsonArray)?.mapNotNull { element ->
            val row = element as? JsonObject ?: return@mapNotNull null
            val index = row["problem_index"].strictLong(-1)
            if (index !in 0L until problems.size.toLong()) return@mapNotNull null
            val problem = problems[index.toInt()]
            val choice = row["problem_answer"].strictLong(-1)
            if (choice !in 0L until problem.options.size.toLong()) return@mapNotNull null
            problem.id to choice.toInt()
        }?.toMap()

        return ArticleDetail(
            articleId = raw["id"].strictNumberOrNull()?.toLong() ?: articleId,
            bookId = raw["book_id"].strictNumberOrNull()?.toLong() ?: bookId,
            title = raw["title"].strictString(),
            titleCn = raw["title_cn"].strictString(),
            author = raw["author"].strictString(),
            wordsCount = raw["words_count"].strictLong(),
            gradeShowName = raw["grade_show_name"].strictString()
                .ifEmpty { rawBook?.get("grade_show_name").strictString() },
            paragraphs = paragraphs,
            book = book,
            previousArticleId = raw["previous_article_id"].strictNumberOrNull()?.toLong(),
            hasNextArticle = raw["has_next_article"].jsBoolean(),
            isDone = readInfo["is_done"].jsBoolean(),
            isInBookshelf = raw["is_in_bookshelf"].jsBoolean(),
            userStarWords = userStarWords,
            problems = problems,
            savedAnswers = answers?.takeIf { it.isNotEmpty() },
        )
    }

    suspend fun getKnowledgeCards(articleId: Long): List<KnowledgeCard> {
        val list = client.request("get_knowledge_cards", query = mapOf("article_id" to articleId)) as? JsonArray
            ?: return emptyList()
        return list.mapNotNull { element ->
            val c = element as? JsonObject ?: return@mapNotNull null
            val attrs = (c["attrs"] as? JsonObject) ?: JsonObject(emptyMap())
            KnowledgeCard(
                id = c["id"].strictLong(),
                name = attrs["name"].strictString(),
                translate = attrs["translate"].strictString(),
                explain = stripHtml(attrs["explain"].strictString()),
            )
        }
    }

    suspend fun getNotes(articleId: Long): List<NoteItem> {
        val list = client.request("get_notes", query = mapOf("article_id" to articleId)) as? JsonArray
            ?: return emptyList()
        return list.mapNotNull { element ->
            val n = element as? JsonObject ?: return@mapNotNull null
            mapNote(n)
        }
    }

    suspend fun getMyNotes(): List<NoteItem> {
        val notes = linkedMapOf<Long, NoteItem>()
        var cursor: Long? = null
        do {
            val data = client.request(
                "get_my_notes",
                query = mapOf("page_size" to 100, "last_comment_id" to cursor),
            )
            // SQLite returns one array. PostgreSQL returns descending pages.
            val page = data as? JsonObject
            val rows = data as? JsonArray ?: page?.get("user_comments") as? JsonArray ?: break
            val items = rows.mapNotNull { (it as? JsonObject)?.let(::mapNote) }
            items.forEach { notes.putIfAbsent(it.id, it) }
            if (page?.get("page_over") != JsonPrimitive(false)) break
            val next = items.lastOrNull()?.id ?: break
            if (next <= 0 || (cursor != null && next >= cursor)) break
            cursor = next
        } while (true)
        return notes.values.toList()
    }

    suspend fun addNote(articleId: Long, sentenceId: String?, content: String) {
        client.request(
            action = "add_note",
            body = buildJsonObject {
                put("article_id", articleId)
                if (sentenceId != null) put("sentence_id", sentenceId)
                put("content", content)
            },
        )
    }

    suspend fun delNote(id: Long) {
        client.request(
            action = "del_note",
            query = mapOf("cid" to id),
            body = buildJsonObject {
                put("cid", id)
                put("id", id)
            },
        )
    }

    suspend fun updateReadingTime(articleId: Long, seconds: Long) {
        client.request(
            action = "update_reading_time",
            body = buildJsonObject {
                put("article_id", articleId)
                put("reading_time", Math.multiplyExact(seconds, 1_000L))
            },
        )
    }

    suspend fun submitArticleAnswer(articleId: Long, answers: List<Pair<Long, Int>>): JsonElement? {
        return client.request(
            action = "submit_article_answer",
            body = buildJsonObject {
                put("article_id", articleId)
                put(
                    "answers",
                    buildJsonArray {
                        answers.forEach { (id, answer) ->
                            add(
                                buildJsonObject {
                                    put("id", id)
                                    put("answer", answer)
                                },
                            )
                        }
                    },
                )
            },
        )
    }

    suspend fun submitArticleDone(articleId: Long) {
        client.request(
            action = "submit_article_done",
            body = buildJsonObject { put("article_id", articleId) },
        )
    }

    suspend fun setReadMode(mode: Int) {
        client.request(
            action = "set_read_mode",
            body = buildJsonObject { put("reading_mode", mode) },
        )
    }

    companion object {
        fun mapWordDict(raw: JsonObject, fallbackWord: String): WordDictResult {
            val means = (raw["mean_info"] as? JsonArray)?.mapNotNull { element ->
                val m = element as? JsonObject ?: return@mapNotNull null
                WordMean(type = m["type"].strictString(), means = m["means"].strictString())
            } ?: emptyList()
            val uk = (raw["ukPhonetic"] as? JsonObject) ?: JsonObject(emptyMap())
            val us = (raw["usPhonetic"] as? JsonObject) ?: JsonObject(emptyMap())
            val ukAccent = uk["accent"].strictString()
            return WordDictResult(
                word = raw["origin_word"].strictString(fallbackWord),
                phonetic = ukAccent.ifEmpty { us["accent"].strictString() },
                isValid = raw["is_valid"].jsBoolean(),
                means = means.ifEmpty { listOf(WordMean(type = "", means = "本地词典暂未收录")) },
            )
        }

        fun mapParagraphs(raw: JsonElement?): List<ArticleParagraph> {
            val array = raw as? JsonArray ?: return emptyList()
            return array.mapNotNull { element ->
                val p = element as? JsonObject ?: return@mapNotNull null
                val sentences = (p["sentences"] as? JsonArray)?.mapNotNull { sElement ->
                    val s = sElement as? JsonObject ?: return@mapNotNull null
                    ArticleSentence(
                        id = s["id"].strictLong(),
                        text = s["text"].strictString(),
                        translate = s.firstNotNull("translate", "aiTranslate").strictString(),
                        explain = s["explain"].strictString(),
                        words = (s["words"] as? JsonArray)?.mapNotNull { wElement ->
                            val w = wElement as? JsonObject ?: return@mapNotNull null
                            ArticleWord(
                                id = w["id"].strictLong(),
                                text = w["text"].strictString(),
                                type = w["type"].strictLong().toInt(),
                                exams = w.strList("exams") ?: emptyList(),
                            )
                        } ?: emptyList(),
                    )
                } ?: emptyList()
                ArticleParagraph(id = p["id"].strictLong(), sentences = sentences)
            }
        }

        fun parseProblems(raw: JsonElement?): List<ArticleProblem> {
            val obj = raw as? JsonObject ?: return emptyList()
            val info = (obj["content"] as? JsonObject) ?: obj
            val questions = info["questions"] as? JsonArray ?: return emptyList()
            return questions.mapIndexedNotNull { index, element ->
                val q = element as? JsonObject ?: return@mapIndexedNotNull null
                val answer = q.firstNotNull("answer", "a") ?: JsonPrimitive(0)
                val answerIdx: Double = if (answer is JsonArray) {
                    val first = answer.firstOrNull()
                    if (first == null || first is JsonNull) 0.0 else first.jsNumberForArray()
                } else {
                    answer.jsNumberForArray()
                }
                val question = (q["question"] as? JsonObject) ?: JsonObject(emptyMap())
                val rawOptions = (q["options"] as? JsonArray)?.mapNotNull { oElement ->
                    val o = oElement as? JsonObject ?: return@mapNotNull null
                    ArticleProblemOption(
                        text = o.firstNotNull("text", "en", "content").strictString(),
                        isRight = o["correct"]?.jsBoolean() ?: false,
                    )
                } ?: emptyList()
                val options = if (rawOptions.isNotEmpty() && rawOptions.none { it.isRight }) {
                    rawOptions.mapIndexed { optionIndex, option ->
                        option.copy(isRight = optionIndex.toDouble() == answerIdx)
                    }
                } else {
                    rawOptions
                }
                val analysisElement = q["analysis"]
                val analysis = if (analysisElement is JsonArray) {
                    analysisElement.joinToString("\n") { jsString(it) }
                } else {
                    analysisElement.strictString()
                }
                val title = q["title"].strictString().ifEmpty { question["en"].strictString() }
                ArticleProblem(
                    id = q["id"].strictNumberOrNull()?.toLong() ?: (index + 1).toLong(),
                    title = title,
                    questionTag = q.firstNotNull("questionTag", "question_tag").strictString(),
                    options = options,
                    analysis = analysis,
                )
            }
        }

        fun stripHtml(html: String): String {
            return html.replace(Regex("<[^>]+>"), "\n")
                .replace(Regex("\\n+"), "\n")
                .trim()
        }

        private fun mapNote(n: JsonObject): NoteItem = NoteItem(
            id = n.firstNotNull("id", "cid").strictLong(),
            articleId = n["article_id"].strictLong(),
            sentenceId = n["sentence_id"].strictString(),
            content = n["content"].strictString(),
            createdAt = n["created_at"].strictString(),
        )

        private fun JsonElement.jsNumberForArray(): Double = jsNumber()

        private fun jsString(element: JsonElement): String = when (element) {
            is JsonNull -> "null"
            is JsonPrimitive -> element.content
            is JsonArray -> element.joinToString(",") { jsString(it) }
            is JsonObject -> "[object Object]"
        }
    }
}
