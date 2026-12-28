package com.pageturn.reader.data

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.asObjectOrEmpty
import com.pageturn.reader.core.network.firstNotNull
import com.pageturn.reader.core.network.jsBoolean
import com.pageturn.reader.core.network.jsLong
import com.pageturn.reader.core.network.strictString
import com.pageturn.reader.core.network.strList
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.BookChapter
import com.pageturn.reader.data.model.BookComment
import com.pageturn.reader.data.model.BookDetail
import com.pageturn.reader.data.model.BookPackageBrief
import com.pageturn.reader.data.model.GradeItem
import com.pageturn.reader.data.model.MyDoneArticlesResult
import com.pageturn.reader.data.model.PageResult
import com.pageturn.reader.data.model.TagItem
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

class BookApi(private val client: ApiClient) {

    suspend fun getBooks(
        category: String? = null,
        tags: String? = null,
        grade: Long? = null,
        pageSize: Long? = null,
        lastBookId: Long? = null,
    ): PageResult<BookBrief> {
        val query = linkedMapOf<String, Any?>("page_size" to 100L, "brief" to 1)
        if (category != null) query["category"] = category
        if (tags != null) query["tags"] = tags
        if (grade != null) query["grade"] = grade
        if (pageSize != null) query["page_size"] = pageSize
        if (lastBookId != null) query["last_book_id"] = lastBookId
        val raw = client.request("get_books", query = query)
        if (raw is JsonArray) {
            return PageResult(
                pageItems = raw.mapNotNull { (it as? JsonObject)?.let(HomeApi::mapBookBrief) },
                pageOver = true,
            )
        }
        val data = raw.asObjectOrEmpty()
        val items = data["page_items"] as? JsonArray ?: JsonArray(emptyList())
        return PageResult(
            pageItems = items.mapNotNull { (it as? JsonObject)?.let(HomeApi::mapBookBrief) },
            pageOver = !isJsonFalse(data["page_over"]),
        )
    }

    suspend fun getBookDetail(bookId: Long): BookDetail? {
        val raw = client.request("get_book_info", query = mapOf("book_id" to bookId))?.asObjectOrEmpty() ?: return null
        val brief = HomeApi.mapBookBrief(raw)
        return BookDetail(
            bookId = brief.bookId,
            bookVersionId = raw["book_version_id"].jsLong(brief.bookVersionId),
            name = brief.name,
            nameCn = brief.nameCn,
            title = brief.title,
            titleCn = brief.titleCn,
            author = brief.author,
            authorEn = raw["author_en"].strictString(),
            nationality = raw["nationality"].strictString(),
            coverImg = brief.coverImg,
            thumbnailImg = brief.thumbnailImg,
            introDetail = brief.introDetail,
            intro = raw["intro_detail"].strictString(raw["intro"].strictString(brief.introDetail)),
            tags = raw.strList("tags") ?: emptyList(),
            optionTags = raw.strList("option_tags") ?: emptyList(),
            grade = raw["grade"].jsLong(),
            gradeShowName = raw["grade_show_name"].strictString(),
            doubanScore = raw["douban_score"].strictString(),
            recommendPercent = raw["recommend_percent"].jsLong(),
            chapterCount = raw.catalogChapterCount(),
            wordCount = raw["word_count"].jsLong(raw["words_count"].jsLong()),
            readingMode = raw["reading_mode"].jsLong(),
            isInBookshelf = raw["is_in_bookshelf"].jsBoolean(),
            readDoneArticleIds = (raw["read_done_article_ids"] as? JsonArray)?.map { it.jsLong() } ?: emptyList(),
            chapters = (raw["chapter_simple_info"] as? JsonArray)?.mapNotNull { element ->
                val c = element as? JsonObject ?: return@mapNotNull null
                BookChapter(
                    chapterId = c["chapter_id"].jsLong(),
                    chapterNum = c["chapter_num"].jsLong(),
                    title = c["chapter_title"].strictString(),
                    titleCn = c["chapter_title_cn"].strictString(c["chapter_title"].strictString()),
                    wordsCount = c["words_count"].jsLong(),
                    isOnline = raw.canOpenChapter(c),
                )
            } ?: emptyList(),
        )
    }

    suspend fun getBookInfo(bookId: Long): JsonObject? {
        val raw = client.request("get_book_info", query = mapOf("book_id" to bookId)) ?: return null
        return raw as? JsonObject
    }

    suspend fun getBookComments(bookId: Long): List<BookComment> {
        val raw = client.request("get_book_comments", query = mapOf("book_id" to bookId))
        val list: JsonArray = when {
            raw is JsonArray -> raw
            raw is JsonObject && raw["book_comments"] is JsonArray -> raw["book_comments"] as JsonArray
            else -> JsonArray(emptyList())
        }
        return list.mapIndexedNotNull { index, element ->
            val c = element as? JsonObject ?: return@mapIndexedNotNull null
            BookComment(
                id = c["id"].jsLong((index + 1).toLong()),
                content = c["content"].strictString(c["comment"].strictString()),
                userName = c["user_name"].strictString(c["nickname"].strictString("读者")),
                createdAt = c["created_at"].strictString(),
            )
        }
    }

    suspend fun getTags(): List<TagItem> {
        return mapTags(client.request("get_tags"))
    }

    suspend fun getBookMallTags(tagId: String? = null): List<TagItem> {
        val query = if (tagId != null) mapOf("tag_id" to tagId) else emptyMap()
        return mapTags(client.request("get_book_mall_tags", query = query))
    }

    suspend fun getGrades(): List<GradeItem> {
        return toList(client.request("get_grades")).mapNotNull { g ->
            val name = jsString(g.firstNotNull("name", "display_name", "label") ?: JsonPrimitive(""))
            if (name.isEmpty()) return@mapNotNull null
            GradeItem(
                id = jsString(g.firstNotNull("id", "grade", "value") ?: JsonPrimitive("")),
                name = name,
            )
        }
    }

    suspend fun getBookPackages(): List<BookPackageBrief> {
        val packages = linkedMapOf<Long, BookPackageBrief>()
        var page = 1
        while (true) {
            val raw = client.request(
                "get_book_packages",
                query = mapOf("page_size" to 100, "page" to page, "brief" to 1),
            )
            val before = packages.size
            toList(raw).map(::mapPackage).forEach { packages[it.packageId] = it }
            if (packages.size == before || !isJsonFalse((raw as? JsonObject)?.get("page_over"))) break
            page++
        }
        return packages.values.toList()
    }

    suspend fun getBookPackageInfo(packageId: Long): BookPackageBrief? {
        val raw = client.request(
            "get_book_package_info",
            query = mapOf("package_id" to packageId, "book_package_id" to packageId),
        ) ?: return null
        val obj = raw as? JsonObject ?: return null
        return mapPackage(obj)
    }

    /** 按游标翻页取全部书籍；搜索和书城在客户端过滤，只取首页会漏结果。 */
    suspend fun getEveryBook(): PageResult<BookBrief> =
        collectPages({ it.bookId }) { cursor -> getBooks(pageSize = 100, lastBookId = cursor) }

    suspend fun getEveryArticle(keyword: String? = null): PageResult<ArticleBrief> =
        collectPages({ it.articleId }) { cursor ->
            getAllArticles(pageSize = 100, lastArticleId = cursor, keyword = keyword)
        }

    private suspend fun <T> collectPages(
        idOf: (T) -> Long,
        fetch: suspend (Long?) -> PageResult<T>,
    ): PageResult<T> {
        val items = LinkedHashMap<Long, T>()
        var cursor: Long? = null
        while (true) {
            val page = fetch(cursor)
            val before = items.size
            page.pageItems.forEach { items[idOf(it)] = it }
            // 没有新条目时停止，避免服务端忽略游标造成死循环
            if (page.pageOver || items.size == before) break
            cursor = idOf(page.pageItems.last())
        }
        return PageResult(pageItems = items.values.toList(), pageOver = true)
    }

    suspend fun getAllArticles(
        pageSize: Long? = null,
        lastArticleId: Long? = null,
        keyword: String? = null,
    ): PageResult<ArticleBrief> {
        val query = linkedMapOf<String, Any?>()
        if (pageSize != null) query["page_size"] = pageSize
        if (lastArticleId != null) query["last_article_id"] = lastArticleId
        if (!keyword.isNullOrBlank()) query["keyword"] = keyword
        val raw = client.request("get_all_articles", query = query)
        if (raw is JsonArray) {
            return PageResult(
                pageItems = raw.mapNotNull { (it as? JsonObject)?.let(HomeApi::mapArticleBrief) },
                pageOver = true,
            )
        }
        val data = raw.asObjectOrEmpty()
        val items = data["page_items"] as? JsonArray ?: JsonArray(emptyList())
        return PageResult(
            pageItems = items.mapNotNull { (it as? JsonObject)?.let(HomeApi::mapArticleBrief) },
            pageOver = !isJsonFalse(data["page_over"]),
        )
    }

    suspend fun getDailyList(pageSize: Long? = null, lastArticleId: Long? = null): PageResult<ArticleBrief> {
        val query = linkedMapOf<String, Any?>()
        if (pageSize != null) query["page_size"] = pageSize
        if (lastArticleId != null) query["last_article_id"] = lastArticleId
        val raw = client.request("get_daily_list", query = query)
        val data = raw as? JsonObject
        val items = data?.get("page_items") as? JsonArray ?: JsonArray(emptyList())
        return PageResult(
            pageItems = items.mapNotNull { (it as? JsonObject)?.let(HomeApi::mapArticleBrief) },
            pageOver = !isJsonFalse(data?.get("page_over")),
        )
    }

    suspend fun getMyReadBooks(): PageResult<BookBrief> {
        val data = client.request("get_my_read_books") as? JsonObject
        val items = data?.get("page_items") as? JsonArray ?: JsonArray(emptyList())
        return PageResult(
            pageItems = items.mapNotNull { (it as? JsonObject)?.let(HomeApi::mapBookBrief) },
            pageOver = !isJsonFalse(data?.get("page_over")),
        )
    }

    suspend fun getMyDoneArticles(): MyDoneArticlesResult {
        val data = client.request("get_my_done_articles") as? JsonObject
        val items = data?.get("page_items") as? JsonArray ?: JsonArray(emptyList())
        val mapped = items.mapNotNull { (it as? JsonObject)?.let(HomeApi::mapArticleBrief) }
        return MyDoneArticlesResult(
            totalCount = data?.get("total_count").jsLong(mapped.size.toLong()),
            pageItems = mapped,
            pageOver = !isJsonFalse(data?.get("page_over")),
        )
    }

    private fun mapTags(raw: JsonElement?): List<TagItem> {
        return toList(raw).mapNotNull { t ->
            val name = jsString(t.firstNotNull("name", "title") ?: JsonPrimitive(""))
            if (name.isEmpty()) return@mapNotNull null
            TagItem(
                id = jsString(t.firstNotNull("id", "name") ?: JsonPrimitive("")),
                name = name,
            )
        }
    }

    private fun toList(raw: JsonElement?): List<JsonObject> {
        val array = when (raw) {
            is JsonArray -> raw
            is JsonObject -> raw["page_items"] as? JsonArray
            else -> null
        } ?: return emptyList()
        return array.mapNotNull { it as? JsonObject }
    }

    private fun mapPackage(raw: JsonObject): BookPackageBrief {
        val books = (raw["books"] as? JsonArray)?.mapNotNull { (it as? JsonObject)?.let(HomeApi::mapBookBrief) } ?: emptyList()
        return BookPackageBrief(
            packageId = raw.firstNotNull("book_package_id", "pack_id", "package_id", "id").jsLong(),
            name = raw.firstNotNull("book_package_name", "name", "title").strictString(),
            nameCn = raw.firstNotNull("name_cn", "book_package_name", "name", "title").strictString(),
            coverImg = raw.firstNotNull("cover_img", "thumbnail_img").strictString(),
            intro = raw.firstNotNull("intro_detail", "intro", "description").strictString(),
            bookCount = if (books.isNotEmpty()) books.size.toLong() else raw["book_count"].jsLong(),
            books = books,
        )
    }

    private fun isJsonFalse(element: JsonElement?): Boolean {
        if (element is JsonNull || element == null) return false
        return element is JsonPrimitive && !element.isString && element.content == "false"
    }

    private fun jsString(element: JsonElement): String = when (element) {
        is JsonNull -> "null"
        is JsonPrimitive -> element.content
        is JsonArray -> element.joinToString(",") { jsString(it) }
        is JsonObject -> "[object Object]"
    }
}
