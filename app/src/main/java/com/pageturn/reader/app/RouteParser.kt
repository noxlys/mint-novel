package com.pageturn.reader.app

import java.net.URLDecoder
import java.net.URLEncoder

/** 字符串路径与原生路由的双向转换，路径与 H5 完全一致。 */
object RouteParser {

    fun parse(raw: String?): AppRoute? {
        if (raw.isNullOrBlank()) return null
        var text = raw.trim()
        if (text.startsWith("#")) text = text.removePrefix("#")
        if (text.startsWith("http://") || text.startsWith("https://")) {
            val uri = runCatching { java.net.URI(text) }.getOrNull() ?: return null
            text = uri.rawPath ?: "/"
            if (!uri.rawQuery.isNullOrEmpty()) text += "?" + uri.rawQuery
        }
        val queryIndex = text.indexOf('?')
        val rawPath = if (queryIndex >= 0) text.substring(0, queryIndex) else text
        val query = if (queryIndex >= 0) parseQuery(text.substring(queryIndex + 1)) else emptyMap()
        val path = rawPath.trimEnd('/').ifEmpty { "/" }

        return when {
            path == "/" || path == "/free-read/recommend" -> Recommend
            path == "/free-read/interactive-fiction" -> HomeStory
            path == "/my-reading" -> Bookshelf
            path == "/my" -> Mine
            path == "/reading-article" -> Reader(
                articleId = query["articleId"].toLongOrZero(),
                bookId = query["bookId"].toLongOrZero(),
            )
            path == "/words-book" -> WordsBook
            CATALOGUE.matchEntire(path) != null -> StoryCatalogue(
                bookId = CATALOGUE.matchEntire(path)!!.groupValues[1].toLongOrZero(),
            )
            STAGE.matchEntire(path) != null -> StoryStage(
                articleId = STAGE.matchEntire(path)!!.groupValues[1].toLongOrZero(),
                bookId = query["bookId"].toLongOrZero(),
                pageId = query["pageId"]?.toLongOrNull(),
            )
            path == "/book-mall" -> BookMall(
                activeCategory = query["activeCategory"]?.takeIf { it.isNotEmpty() },
                tags = query["tags"]?.takeIf { it.isNotEmpty() },
            )
            path == "/book-detail" -> BookDetail(query["bookId"].toLongOrZero())
            path == "/book-group-detail" -> BookGroupDetail(query["packageId"].toLongOrZero())
            path == "/daily-article" -> DailyArticle
            path == "/my-file" -> MyFile
            path == "/my-notes" -> MyNotes
            path == "/my-read-books" -> MyReadBooks(showTab = query["showTab"]?.takeIf { it.isNotEmpty() })
            path == "/setting" -> Setting
            path == "/search" -> Search(keyword = query["keyword"])
            else -> null
        }
    }

    fun toPath(route: AppRoute): String = when (route) {
        Recommend -> "/free-read/recommend"
        HomeStory -> "/free-read/interactive-fiction"
        Bookshelf -> "/my-reading"
        Mine -> "/my"
        is Reader -> buildString {
            append("/reading-article?articleId=").append(route.articleId)
            if (route.bookId > 0) append("&bookId=").append(route.bookId)
        }
        WordsBook -> "/words-book"
        is StoryCatalogue -> "/interactive-fiction/catalogue/${route.bookId}"
        is StoryStage -> buildString {
            append("/interactive-fiction/stage/").append(route.articleId)
            val params = mutableListOf<String>()
            if (route.bookId > 0) params += "bookId=${route.bookId}"
            route.pageId?.let { params += "pageId=$it" }
            if (params.isNotEmpty()) append("?").append(params.joinToString("&"))
        }
        is BookMall -> buildString {
            val params = mutableListOf<String>()
            route.activeCategory?.let { params += "activeCategory=${encode(it)}" }
            route.tags?.let { params += "tags=${encode(it)}" }
            append("/book-mall")
            if (params.isNotEmpty()) append("?").append(params.joinToString("&"))
        }
        is BookDetail -> "/book-detail?bookId=${route.bookId}"
        is BookGroupDetail -> "/book-group-detail?packageId=${route.packageId}"
        DailyArticle -> "/daily-article"
        MyFile -> "/my-file"
        MyNotes -> "/my-notes"
        is MyReadBooks -> buildString {
            append("/my-read-books")
            route.showTab?.let { append("?showTab=").append(encode(it)) }
        }
        Setting -> "/setting"
        is Search -> buildString {
            append("/search")
            route.keyword?.let { append("?keyword=").append(encode(it)) }
        }
    }

    private fun parseQuery(raw: String): Map<String, String> {
        if (raw.isEmpty()) return emptyMap()
        val result = linkedMapOf<String, String>()
        for (pair in raw.split('&')) {
            if (pair.isEmpty()) continue
            val idx = pair.indexOf('=')
            val key = decode(if (idx >= 0) pair.substring(0, idx) else pair)
            val value = if (idx >= 0) decode(pair.substring(idx + 1)) else ""
            if (!result.containsKey(key)) result[key] = value
        }
        return result
    }

    private fun decode(value: String): String {
        return runCatching { URLDecoder.decode(value, "UTF-8") }.getOrDefault(value)
    }

    private fun encode(value: String): String {
        return runCatching { URLEncoder.encode(value, "UTF-8") }.getOrDefault(value)
    }

    private fun String?.toLongOrZero(): Long = this?.trim()?.toLongOrNull() ?: 0L

    private val CATALOGUE = Regex("^/interactive-fiction/catalogue/([^/]+)$")
    private val STAGE = Regex("^/interactive-fiction/stage/([^/]+)$")
}
