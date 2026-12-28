package com.pageturn.reader.data

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.asObjectOrEmpty
import com.pageturn.reader.core.network.firstNotNull
import com.pageturn.reader.core.network.jsBoolean
import com.pageturn.reader.core.network.jsLong
import com.pageturn.reader.core.network.strictString
import com.pageturn.reader.core.network.strList
import com.pageturn.reader.data.model.ArticleParagraph
import com.pageturn.reader.data.model.ChapterBrief
import com.pageturn.reader.data.model.StoryAdvance
import com.pageturn.reader.data.model.StoryArticle
import com.pageturn.reader.data.model.StoryBook
import com.pageturn.reader.data.model.StoryBookDetail
import com.pageturn.reader.data.model.StoryBooksData
import com.pageturn.reader.data.model.StoryCrossChapter
import com.pageturn.reader.data.model.StoryDialogue
import com.pageturn.reader.data.model.StoryEdge
import com.pageturn.reader.data.model.StoryEnding
import com.pageturn.reader.data.model.StoryEndingItem
import com.pageturn.reader.data.model.StoryEndingsData
import com.pageturn.reader.data.model.StoryEntry
import com.pageturn.reader.data.model.StoryItem
import com.pageturn.reader.data.model.StoryOption
import com.pageturn.reader.data.model.StoryPage
import com.pageturn.reader.data.model.StoryPath
import com.pageturn.reader.data.model.StoryPathDetail
import com.pageturn.reader.data.model.StoryRunState
import com.pageturn.reader.data.model.StorySummary
import com.pageturn.reader.data.model.StorySummaryMean
import com.pageturn.reader.data.model.StorySummaryWord
import com.pageturn.reader.data.model.StoryVersion
import com.pageturn.reader.data.model.StoryVersions
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class StoryApi(private val client: ApiClient) {

    suspend fun getStoryBooks(): StoryBooksData {
        val data = client.request("interactive_story/books").asObjectOrEmpty()
        val books = (data["books"] as? JsonArray)?.mapNotNull { (it as? JsonObject)?.let(::mapStoryBook) } ?: emptyList()
        val tags = data.strList("tags") ?: emptyList()
        val boughtBookIds = (data["bought_book_ids"] as? JsonArray)?.map { it.jsLong() } ?: emptyList()
        return StoryBooksData(books = books, tags = tags, boughtBookIds = boughtBookIds)
    }

    suspend fun getStoryBookDetail(bookId: Long): StoryBookDetail? {
        val raw = client.request("get_book_info", query = mapOf("book_id" to bookId))?.asObjectOrEmpty() ?: return null
        val cover = raw["cover_img"].strictString(raw["thumbnail_img"].strictString())
        return StoryBookDetail(
            bookId = raw["book_id"].jsLong(bookId),
            name = raw["name"].strictString(),
            nameCn = raw["name_cn"].strictString(raw["name"].strictString()),
            author = raw["author"].strictString(),
            coverImg = cover.ifEmpty { "/static/cover/$bookId.svg" },
            intro = raw["intro_detail"].strictString(raw["intro"].strictString()),
            chapterCount = raw.catalogChapterCount(),
            chapters = (raw["chapter_simple_info"] as? JsonArray)?.mapNotNull { element ->
                val c = element as? JsonObject ?: return@mapNotNull null
                ChapterBrief(
                    chapterId = c["chapter_id"].jsLong(),
                    chapterNum = c["chapter_num"].jsLong(),
                    chapterTitle = c["chapter_title"].strictString(),
                    chapterTitleCn = c["chapter_title_cn"].strictString(),
                    isOnline = raw.canOpenChapter(c),
                )
            } ?: emptyList(),
        )
    }

    suspend fun getStoryVersions(bookId: Long): StoryVersions {
        val data = client.request("interactive_story/version_list", query = mapOf("bookId" to bookId)).asObjectOrEmpty()
        val versions = (data["versions"] as? JsonArray)?.mapNotNull { element ->
            val v = element as? JsonObject ?: return@mapNotNull null
            StoryVersion(
                versionId = v["versionId"].jsLong(1L),
                originVersion = v["originVersion"].jsBoolean(),
                name = v["name"].strictString("默认版本"),
                resumeArticleId = v["resumeArticleId"].jsLong().takeIf { it > 0 },
            )
        } ?: emptyList()
        return StoryVersions(
            versions = versions,
            activeVersionId = data["activeVersionId"].jsLong(versions.firstOrNull()?.versionId ?: 1L),
        )
    }

    suspend fun getStoryPathDetail(articleId: Long, versionId: Long? = null): StoryPathDetail {
        val query = linkedMapOf<String, Any?>("articleId" to articleId)
        if (versionId != null) query["versionId"] = versionId
        val data = client.request("interactive_story/path_detail", query = query).asObjectOrEmpty()
        val entry = data["storyEntry"] as? JsonObject
        val entryOut = entry?.firstNotNull("targetPageId")?.let { StoryEntry(it.jsLong()) }
        val pathNodes = (data["pathNodes"] as? JsonArray)?.mapNotNull { element ->
            val n = element as? JsonObject ?: return@mapNotNull null
            val pageId = n.firstNotNull("pageId", "toPageId", "fromPageId", "id").jsLong()
            JsonObject(n + ("pageId" to JsonPrimitive(pageId)))
        } ?: emptyList()
        val storyPathObj = data["storyPath"] as? JsonObject ?: JsonObject(emptyMap())
        return StoryPathDetail(
            storyEntry = entryOut,
            pathNodes = pathNodes,
            storyPath = StoryPath(
                isComplete = storyPathObj["isComplete"].jsBoolean(),
                resumePageId = storyPathObj["resumePageId"].jsLong().takeIf { it > 0 },
                hasProgress = storyPathObj["hasProgress"]?.jsBoolean(),
            ),
        )
    }

    suspend fun getStoryRunState(bookId: Long, versionId: Long? = null): StoryRunState {
        val query = linkedMapOf<String, Any?>("bookId" to bookId)
        if (versionId != null) query["versionId"] = versionId
        val data = client.request("interactive_story/current_run_state", query = query).asObjectOrEmpty()
        return StoryRunState(
            isEnded = data["isEnded"].jsBoolean(),
            endingChapter = data["endingChapter"].let { if (it == null || it is JsonNull) null else it.jsLong() },
            endingArticleId = data["endingArticleId"].let { if (it == null || it is JsonNull) null else it.jsLong() },
        )
    }

    suspend fun getStoryEndings(bookId: Long, versionId: Long? = null): StoryEndingsData {
        val query = linkedMapOf<String, Any?>("bookId" to bookId)
        if (versionId != null) query["versionId"] = versionId
        val raw = client.request("interactive_story/story_endings", query = query)
        if (raw is JsonArray) {
            return StoryEndingsData(endings = emptyList(), outcomesTotalNumber = raw.size.toLong(), currentRunStoryEndKey = null)
        }
        val data = raw.asObjectOrEmpty()
        val endings = (data["endings"] as? JsonArray)?.mapNotNull { element ->
            val e = element as? JsonObject ?: return@mapNotNull null
            val content = e["endingContent"] as? JsonObject ?: JsonObject(emptyMap())
            StoryEndingItem(
                storyEndKey = e["storyEndKey"].strictString(),
                titleCn = content["titleCn"].strictString(e["titleCn"].strictString()),
                contentCn = content["contentCn"].strictString(e["contentCn"].strictString()),
            )
        } ?: emptyList()
        val endKey = data["currentRunStoryEndKey"].let { if (it == null || it is JsonNull) null else jsString(it) }
        return StoryEndingsData(
            endings = endings,
            outcomesTotalNumber = data["outcomesTotalNumber"].jsLong(),
            currentRunStoryEndKey = endKey,
        )
    }

    suspend fun switchStoryVersion(bookId: Long, versionId: Long) {
        client.request(
            action = "interactive_story/switch_version",
            query = mapOf("bookId" to bookId, "versionId" to versionId),
            body = buildJsonObject {
                put("bookId", bookId)
                put("versionId", versionId)
            },
        )
    }

    suspend fun replayStory(
        articleId: Long,
        versionId: Long? = null,
        fromPageId: Long? = null,
        toPageId: Long? = null,
        content: String? = null,
        replayComponentId: Long? = null,
        restart: Boolean = false,
    ): Long? {
        val result = client.request(
            action = "interactive_story/replay",
            body = buildJsonObject {
                if (restart) put("mode", "restart")
                put("articleId", articleId)
                versionId?.let { put("versionId", it) }
                fromPageId?.let { put("fromPageId", it) }
                toPageId?.let { put("toPageId", it) }
                content?.let { put("content", it) }
                replayComponentId?.let { put("replayComponentId", it) }
            },
        )
        require(result is JsonObject && result["success"] != JsonPrimitive(false)) { "重玩未确认" }
        return result["versionId"].jsLong().takeIf { it > 0 }
    }

    /** PostgreSQL resolves the destination and commits the whole page in one request.
     * A legacy SQLite success response has no destination, so the local reducer applies. */
    suspend fun advanceStory(
        articleId: Long,
        bookId: Long,
        versionId: Long,
        fromPageId: Long,
        componentId: Long? = null,
        optionIndex: Long? = null,
    ): StoryAdvance? {
        val result = client.request(
            action = "interactive_story/record_node",
            body = buildJsonObject {
                put("mode", "advance")
                put("articleId", articleId)
                put("bookId", bookId)
                put("versionId", versionId)
                put("fromPageId", fromPageId)
                if (optionIndex != null) {
                    put("replayComponentId", requireNotNull(componentId))
                    put("content", optionIndex.toString())
                }
            },
        )
        require(result is JsonObject && result["success"] != JsonPrimitive(false)) { "进度未确认" }
        if (!result.containsKey("nextArticleId") && !result.containsKey("nextPageId")) return null
        val target = result["nextArticleId"].jsLong()
        require(target > 0 && result.containsKey("nextPageId"))
        val page = result["nextPageId"]?.takeUnless { it is JsonNull }?.jsLong()
        require(page == null || page > 0)
        return StoryAdvance(target, page)
    }

    suspend fun recordStoryNode(
        articleId: Long,
        bookId: Long,
        versionId: Long,
        pageId: Long,
        lessonId: Long,
    ) {
        client.request(
            action = "interactive_story/record_node",
            body = buildJsonObject {
                put("articleId", articleId)
                put("bookId", bookId)
                put("versionId", versionId)
                put("pageId", pageId)
                put("lessonId", lessonId)
                put("fromPageId", 0)
            },
        )
    }

    suspend fun recordStoryJumpEntry(
        bookId: Long,
        versionId: Long,
        articleId: Long,
        sourcePageId: Long,
        sourceType: String,
        targetLessonId: Long,
        targetPageId: Long,
    ) {
        client.request(
            action = "interactive_story/record_jump_entry",
            body = buildJsonObject {
                put("bookId", bookId)
                put("versionId", versionId)
                put("articleId", articleId)
                put("sourcePageId", sourcePageId)
                put("sourceType", sourceType)
                put("targetLessonId", targetLessonId)
                put("targetPageId", targetPageId)
            },
        )
    }

    suspend fun getStoryCapacities(bookId: Long, versionId: Long? = null): List<JsonElement> {
        val query = linkedMapOf<String, Any?>("bookId" to bookId)
        if (versionId != null) query["versionId"] = versionId
        val raw = client.request("interactive_story/book_capacities", query = query)
        return (raw.asObjectOrEmpty()["capacities"] as? JsonArray)?.toList() ?: emptyList()
    }

    suspend fun getStoryTasks(bookId: Long, versionId: Long? = null): List<JsonElement> {
        val query = linkedMapOf<String, Any?>("bookId" to bookId)
        if (versionId != null) query["versionId"] = versionId
        val raw = client.request("interactive_story/book_tasks", query = query)
        return (raw.asObjectOrEmpty()["tasks"] as? JsonArray)?.toList() ?: emptyList()
    }

    suspend fun getStorySummary(articleId: Long, versionId: Long? = null): StorySummary {
        val query = linkedMapOf<String, Any?>("articleId" to articleId)
        if (versionId != null) query["versionId"] = versionId
        val data = client.request("interactive_story/summary", query = query).asObjectOrEmpty()
        return StorySummary(
            cultureCardIds = data.strList("cultureCardIds") ?: emptyList(),
            wordCount = data["wordCount"].jsLong(),
            lineCount = data["lineCount"].jsLong(),
            starWordCount = data["starWordCount"].jsLong(),
            queryWordList = (data["queryWordList"] as? JsonArray)?.mapNotNull { element ->
                val w = element as? JsonObject ?: return@mapNotNull null
                StorySummaryWord(
                    word = w["word"].strictString(),
                    phonetic = w["accentUsa"].strictString(w["accent"].strictString()),
                    exams = w.strList("exams") ?: emptyList(),
                    means = (w["means"] as? JsonArray)?.mapNotNull { mEl ->
                        val m = mEl as? JsonObject ?: return@mapNotNull null
                        StorySummaryMean(
                            type = m["meanTypeStr"].strictString(m["type"].strictString()),
                            mean = m["mean"].strictString(m["means"].strictString()),
                        )
                    } ?: emptyList(),
                )
            } ?: emptyList(),
        )
    }

    suspend fun getStoryArticle(articleId: Long): StoryArticle? {
        val raw = client.request("get_article_data", query = mapOf("article_id" to articleId))?.asObjectOrEmpty() ?: return null
        val info = raw["article_info"] as? JsonObject ?: JsonObject(emptyMap())
        val graphMap = info["graphMap"] as? JsonObject ?: JsonObject(emptyMap())
        val nodes = (graphMap["nodes"] as? JsonArray)?.mapNotNull { it as? JsonObject } ?: emptyList()
        val edges = (graphMap["edges"] as? JsonArray)?.mapNotNull { element ->
            val e = element as? JsonObject ?: return@mapNotNull null
            StoryEdge(
                source = e["source"].jsLong(),
                target = e["target"].jsLong(),
                sourceLessonId = e["sourceLessonId"].jsLong(),
                targetLessonId = e["targetLessonId"].jsLong(),
                type = e["type"].strictString(),
            )
        } ?: emptyList()
        val pages = (info["pages"] as? JsonArray)?.mapNotNull { element ->
            val p = element as? JsonObject ?: return@mapNotNull null
            val lessonId = p["lessonId"].jsLong()
            val items = (p["items"] as? JsonArray)?.mapNotNull { itemEl ->
                (itemEl as? JsonObject)?.let { parseStoryItem(it, lessonId) }
            } ?: emptyList()
            StoryPage(
                id = p["id"].jsLong(),
                lessonId = lessonId,
                seqNo = p["seqNo"].jsLong(),
                name = p["name"].strictString(),
                items = items,
            )
        } ?: emptyList()
        val startNode = nodes.firstOrNull { it["pageIsChapterStartPoint"].jsBoolean() }
        val book = raw["book"] as? JsonObject ?: JsonObject(emptyMap())
        val startPageId: Long? = if (startNode != null) {
            startNode["id"].jsLong()
        } else {
            pages.firstOrNull()?.id
        }
        return StoryArticle(
            articleId = raw["id"].jsLong(articleId),
            bookId = raw["book_id"].jsLong(book["book_id"].jsLong()),
            title = raw["title"].strictString(),
            titleCn = raw["title_cn"].strictString(raw["title"].strictString()),
            author = raw["author"].strictString(),
            pages = pages,
            edges = edges,
            startPageId = startPageId,
            bookName = book["name"].strictString(),
            bookNameCn = book["name_cn"].strictString(book["name"].strictString()),
        )
    }

    companion object {
        fun mapStoryBook(b: JsonObject): StoryBook {
            val nameFallback = b["name"].strictString(b["title"].strictString())
            val nameCnFallback = b["name_cn"].strictString(b["title_cn"].strictString(b["name"].strictString()))
            val titleFallback = b["title"].strictString(b["name"].strictString())
            val titleCnFallback = b["title_cn"].strictString(b["name_cn"].strictString(b["title"].strictString()))
            return StoryBook(
                bookId = b["book_id"].jsLong(),
                bookVersionId = b["book_version_id"].jsLong(b["book_id"].jsLong()),
                name = nameFallback,
                nameCn = nameCnFallback,
                title = titleFallback,
                titleCn = titleCnFallback,
                coverImg = b["cover_img"].strictString(b["thumbnail_img"].strictString()),
                thumbnailImg = b["thumbnail_img"].strictString(b["cover_img"].strictString()),
                intro = b["intro"].strictString(b["intro_detail"].strictString()),
                author = b["author"].strictString(),
                tags = b.strList("tags") ?: emptyList(),
                optionTags = b.strList("option_tags") ?: emptyList(),
                chapterCount = b["chapter_count"].jsLong(),
                isReadOver = b["is_read_over"].jsBoolean(),
                grade = b["grade"].jsLong(),
                gradeShowName = b["grade_show_name"].strictString(),
                doubanScore = b["douban_score"].strictString(),
                recommendPercent = b["recommend_percent"].jsLong(),
            )
        }

        fun parseStoryItem(item: JsonObject, pageLessonId: Long): StoryItem? {
            val id = item["id"].jsLong()
            val comName = item["comName"].strictString()
            val bgImg = item["componentBgImg"].strictString()

            if (comName == "ending") {
                val imgs = item["img"] as? JsonArray ?: JsonArray(emptyList())
                val firstUrl = (imgs.firstOrNull() as? JsonObject)?.get("url").strictString()
                return StoryItem(
                    id = id,
                    kind = "ending",
                    ending = StoryEnding(
                        titleCn = item["titleCn"].strictString(),
                        contentCn = item["contentCn"].strictString(),
                        img = firstUrl,
                    ),
                )
            }

            val selectData = item["selectData"] as? JsonObject
            if (selectData != null) {
                val stemContent = selectData["stemContent"] as? JsonObject ?: JsonObject(emptyMap())
                val options = (selectData["options"] as? JsonArray)?.mapIndexedNotNull { index, element ->
                    val opt = element as? JsonObject ?: return@mapIndexedNotNull null
                    val content = opt["content"] as? JsonObject ?: JsonObject(emptyMap())
                    val paragraphs = ReaderApi.mapParagraphs(content["paragraphs"])
                    val nextPage = opt["nextPage"].jsLong()
                    val nextPageItems = opt["nextPageItems"] as? JsonArray
                    var jumpToPageId: Long? = if (nextPage > 0) nextPage else null
                    var crossChapter: StoryCrossChapter? = null
                    if (nextPageItems != null && nextPageItems.size >= 2) {
                        val targetLessonId = nextPageItems[0].jsLong()
                        val targetPageId = nextPageItems[1].jsLong()
                        if (targetLessonId != 0L && targetLessonId != pageLessonId) {
                            crossChapter = StoryCrossChapter(targetLessonId, targetPageId)
                            jumpToPageId = null
                        } else if (jumpToPageId == null && targetPageId > 0L) {
                            jumpToPageId = targetPageId
                        }
                    }
                    StoryOption(
                        id = index.toLong(),
                        label = flattenParagraphs(paragraphs).ifEmpty { "选项 ${index + 1}" },
                        paragraphs = paragraphs,
                        jumpToPageId = jumpToPageId,
                        crossChapter = crossChapter,
                    )
                } ?: emptyList()
                return StoryItem(
                    id = id,
                    kind = "choice",
                    stem = ReaderApi.mapParagraphs(stemContent["paragraphs"]),
                    options = options,
                    bgImg = bgImg,
                )
            }

            val dialogueData = item["dialogueData"] as? JsonObject
            if (dialogueData != null) {
                val dialogues = (dialogueData["dialogueOptions"] as? JsonArray)?.mapNotNull { element ->
                    val opt = element as? JsonObject ?: return@mapNotNull null
                    val npc = opt["relateNpc"] as? JsonObject ?: JsonObject(emptyMap())
                    val content = opt["content"] as? JsonObject ?: JsonObject(emptyMap())
                    StoryDialogue(
                        npcName = npc["labelName"].strictString(opt["customNpcName"].strictString("神秘人")),
                        paragraphs = ReaderApi.mapParagraphs(content["paragraphs"]),
                        bgImg = opt["componentBgImg"].strictString(),
                    )
                } ?: emptyList()
                if (dialogues.isEmpty()) return null
                return StoryItem(id = id, kind = "dialogue", dialogues = dialogues)
            }

            val asideData = item["asideData"] as? JsonObject
            if (asideData != null) {
                val content = asideData["content"] as? JsonObject ?: JsonObject(emptyMap())
                return StoryItem(
                    id = id,
                    kind = "aside",
                    paragraphs = ReaderApi.mapParagraphs(content["paragraphs"]),
                    bgImg = bgImg,
                )
            }

            return null
        }

        fun flattenParagraphs(paragraphs: List<ArticleParagraph>): String {
            return paragraphs
                .flatMap { p -> p.sentences.map { it.text } }
                .joinToString(" ")
                .replace(Regex("\\s+"), " ")
                .trim()
        }

        private fun jsString(element: JsonElement): String = when (element) {
            is JsonNull -> "null"
            is JsonPrimitive -> element.content
            is JsonArray -> element.joinToString(",") { jsString(it) }
            is JsonObject -> "[object Object]"
        }
    }
}
