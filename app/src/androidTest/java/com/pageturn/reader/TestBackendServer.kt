package com.pageturn.reader

import android.content.Context
import java.io.ByteArrayOutputStream
import java.net.ServerSocket
import java.net.Socket
import java.util.Collections
import kotlin.concurrent.thread
import org.json.JSONObject

/** androidTest 用的极简本地 HTTP 后端：按 action 返回 ui/src/api/__fixtures__ 里的 fixture。 */
class TestBackendServer(
    private val context: Context,
    initialStarWords: List<String> = emptyList(),
) {
    private val server = ServerSocket(0)
    val issued = java.util.concurrent.atomic.AtomicInteger()
    val authenticatedStatus = java.util.concurrent.atomic.AtomicInteger()
    private val starWords = initialStarWords.associateWithTo(linkedMapOf()) { "{}" }
    @Volatile private var inShelf = false
    @Volatile var failBookInfo = false
    @Volatile var failArticleSearch = false
    @Volatile var pagedLibrary = false
    @Volatile var persistStoryProgress = true
    private val recordedPages = Collections.synchronizedList(mutableListOf<Long>())

    fun hasRecordedPage(pageId: Long): Boolean =
        synchronized(recordedPages) { pageId in recordedPages }

    fun seedStarWords(words: List<String>) {
        synchronized(starWords) {
            words.forEach { starWords.putIfAbsent(it, "{}") }
        }
    }
    val port: Int get() = server.localPort
    val baseUrl: String get() = "http://127.0.0.1:$port"

    fun start() {
        thread(name = "test-backend", isDaemon = true) {
            while (!server.isClosed) {
                try {
                    val socket = server.accept()
                    thread(isDaemon = true) { handle(socket) }
                } catch (_: Exception) {
                    if (server.isClosed) break
                }
            }
        }
    }

    fun stop() {
        runCatching { server.close() }
    }

    private fun fixture(name: String): String =
        context.assets.open(name).bufferedReader().use { it.readText() }

    private fun success() = """{"code":1,"message":"success","data":{}}"""

    private fun handle(socket: Socket) {
        try {
            socket.use { s ->
                val input = s.getInputStream().buffered()
                val headerOut = ByteArrayOutputStream()
                var matched = 0
                while (true) {
                    val b = input.read()
                    if (b < 0) return
                    headerOut.write(b)
                    when {
                        b == '\r'.code && (matched == 0 || matched == 2) -> matched += 1
                        b == '\n'.code && (matched == 1 || matched == 3) -> {
                            matched += 1
                            if (matched == 4) break
                        }
                        else -> matched = 0
                    }
                    if (headerOut.size() > 64 * 1024) return
                }
                val headerText = headerOut.toString("ISO-8859-1")
                val lines = headerText.split("\r\n")
                val requestLine = lines.firstOrNull() ?: return
                val parts = requestLine.split(" ")
                val method = parts.getOrElse(0) { "GET" }
                val fullPath = parts.getOrElse(1) { "/" }
                var contentLength = 0
                for (line in lines.drop(1)) {
                    if (line.startsWith("Content-Length:", ignoreCase = true)) {
                        contentLength = line.substringAfter(':').trim().toIntOrNull() ?: 0
                    }
                }
                val bodyBytes = ByteArray(contentLength)
                var off = 0
                while (off < contentLength) {
                    val n = input.read(bodyBytes, off, contentLength - off)
                    if (n < 0) break
                    off += n
                }
                val body = String(bodyBytes, 0, off, Charsets.UTF_8)
                val path = fullPath.substringBefore('?')
                val query = fullPath.substringAfter('?', "")
                val action = path.removePrefix("/api/ireading/new_reading/")
                if (action == "reader/session") issued.incrementAndGet()
                val authorized = lines.any { it.equals("Authorization: Bearer ${"T".repeat(43)}", true) }
                val denied = (action == "reader/status" || action == "reader/pair") && !authorized
                if (action == "reader/status" && authorized) authenticatedStatus.incrementAndGet()
                val failed = (action == "get_book_info" && failBookInfo) ||
                    (action == "get_all_articles" && failArticleSearch)
                val response = if (denied) {
                    """{"code":401,"message":"missing device","data":null}"""
                } else if (failed) {
                    """{"code":503,"message":"unavailable","data":null}"""
                } else {
                    route(action, query, method, body)
                }
                val bytes = response.toByteArray(Charsets.UTF_8)
                val statusLine = when {
                    denied -> "HTTP/1.1 401 Unauthorized"
                    failed -> "HTTP/1.1 503 Service Unavailable"
                    else -> "HTTP/1.1 200 OK"
                }
                val out = s.getOutputStream()
                out.write(
                    ("$statusLine\r\n" +
                        "Content-Type: application/json; charset=utf-8\r\n" +
                        "Content-Length: ${bytes.size}\r\n" +
                        "Connection: close\r\n\r\n").toByteArray(Charsets.US_ASCII),
                )
                out.write(bytes)
                out.flush()
            }
        } catch (_: Exception) {
        }
    }

    private fun route(action: String, query: String, method: String, body: String): String {
        return when (action) {
            "reader/session" -> """{"code":1,"data":{"readerId":10,"token":"${"T".repeat(43)}"}}"""
            "reader/status" -> """{"code":1,"data":{"readerId":10,"devices":1}}"""
            "reader/pair" -> """{"code":1,"data":{"code":"32FA1345CDAB7800","expiresIn":300}}"""
            "home/today_commend" -> fixture("home__today_commend.json")
            "home/hot_read_books" -> fixture("home__hot_read_books.json")
            "home/daily_quote" -> fixture("home__daily_quote.json")
            "home/daily_free_book" -> fixture("home__daily_free_book.json")
            "get_article_data" -> if (query.contains("article_id=3001")) {
                fixture("get_article_data__article_id-3001.json")
            } else {
                fixture("get_article_data__article_id-1005_book_id-103.json")
            }
            "get_knowledge_cards" -> fixture("get_knowledge_cards__article_id-1005.json")
            "get_notes" -> fixture("get_notes__article_id-1005.json")
            "query_word_dict" -> if (query.split('&').contains("word=crow")) {
                """{"code":1,"data":{"origin_word":"crow","is_valid":1,"ukPhonetic":{"accent":"/krəʊ/"},
                    "mean_info":[{"type":"n. ","means":"乌鸦"},{"type":"v. ","means":"啼叫"}]}}"""
            } else {
                fixture("query_word_dict__word-gift.json")
            }
            "add_star_word" -> {
                val request = JSONObject(body)
                synchronized(starWords) {
                    starWords[request.getString("word")] = request.getString("word_attr")
                }
                success()
            }
            "star_words" -> {
                val list = synchronized(starWords) { starWords.toList() }
                val items = list.mapIndexed { index, (word, attr) ->
                    JSONObject().put("id", index + 1).put("word", word).put("word_attr", attr)
                }.joinToString(",")
                """{"code":1,"message":"success","data":{"star_words_count":${list.size},"new_star_words_count":0,"statistic_overall":{"learned":0,"learning":0,"not_learned":${list.size}},"statistic_by_exam":[],"star_words_list":[$items]}}"""
            }
            "batch_del_star_words" -> {
                val removed = JSONObject(body).getJSONArray("words")
                synchronized(starWords) {
                    for (index in 0 until removed.length()) starWords.remove(removed.getString(index))
                }
                success()
            }
            "interactive_story/books" -> fixture("interactive_story__books.json")
            "interactive_story/version_list" -> fixture("interactive_story__version_list__book_id-201.json")
            "interactive_story/path_detail" -> {
                val pages = if (persistStoryProgress) {
                    synchronized(recordedPages) { recordedPages.toList() }
                } else {
                    emptyList()
                }
                if (pages.isEmpty()) {
                    fixture("interactive_story__path_detail__book_id-201.json")
                } else {
                    val nodes = pages.joinToString(",") { "{\"pageId\":$it}" }
                    """{"code":1,"message":"success","data":{"storyEntry":null,"pathNodes":[$nodes],"storyPath":{"isComplete":false}}}"""
                }
            }
            "interactive_story/current_run_state" -> fixture("interactive_story__current_run_state__book_id-201.json")
            "interactive_story/summary" -> fixture("interactive_story__summary__article_id-3001.json")
            "interactive_story/record_node" -> {
                val pageId = Regex("\"pageId\"\\s*:\\s*(\\d+)").find(body)?.groupValues?.get(1)?.toLongOrNull()
                if (pageId != null) synchronized(recordedPages) {
                    recordedPages.remove(pageId)
                    recordedPages.add(pageId)
                }
                success()
            }
            "interactive_story/record_jump_entry", "interactive_story/switch_version" -> success()
            "interactive_story/replay" -> {
                synchronized(recordedPages) { recordedPages.clear() }
                success()
            }
            "get_book_info" -> if (pagedLibrary && query.contains("book_id=101")) {
                // The legacy service filtered out the missing chapters, but retained the source flags.
                """{"code":1,"data":{"book_id":101,"name":"Stars","name_cn":"第二页读本","readable":true,
                    "buy_status":1,"chapter_count":7,"chapter_simple_info":[
                      {"chapter_id":1005,"chapter_num":1,"chapter_title_cn":"本地章节","is_online":0}
                    ]}}"""
            } else if (query.contains("book_id=201")) {
                """{"code":1,"message":"success","data":{"book_id":201,"name":"The Lantern Keeper","name_cn":"守灯人","author":"原创","reading_mode":1,"chapter_count":1,"intro":"互动故事","cover_img":"/static/cover/201.svg","chapter_simple_info":[{"chapter_id":3001,"chapter_num":1,"chapter_title":"Chapter 1","chapter_title_cn":"守灯人","is_online":1,"words_count":51}]}}"""
            } else {
                fixture("get_book_info__book_id-101.json").let { raw ->
                    if (inShelf) raw.replace("\"is_in_bookshelf\": false", "\"is_in_bookshelf\": true") else raw
                }
            }
            "get_book_comments" -> """{"code":1,"message":"success","data":[]}"""
            "add_bookshelf/books" -> {
                inShelf = true
                success()
            }
            "cancel_bookshelf/books" -> {
                inShelf = false
                success()
            }
            "get_my_bookshelf" -> fixture("get_my_bookshelf.json")
            "user_stat_data" -> fixture("user_stat_data.json")
            "user_stat_detail/week" -> fixture("user_stat_detail__week.json")
            "user_stat_detail_total" -> fixture("user_stat_detail_total.json")
            "get_user_info" -> fixture("get_user_info.json")
            "get_settings" -> fixture("get_settings.json")
            "get_tags" -> fixture("get_tags.json")
            "get_grades" -> fixture("get_grades.json")
            "get_book_packages" -> when {
                !pagedLibrary -> fixture("get_book_packages.json")
                query.split('&').contains("page=2") ->
                    """{"code":1,"data":{"page_items":[{"pack_id":12,"name":"第二页精选","book_count":1}],"page_over":true}}"""
                else -> """{"code":1,"data":{"page_items":[{"pack_id":11,"name":"首页精选","book_count":1}],"page_over":false}}"""
            }
            "get_books" -> when {
                !pagedLibrary -> fixture("get_books.json")
                query.split('&').contains("last_book_id=102") ->
                    """{"code":1,"data":{"page_items":[{"book_id":101,"name_cn":"第二页读本","name":"Stars","tags":["astronomy"]}],"page_over":true}}"""
                else -> """{"code":1,"data":{"page_items":[{"book_id":102,"name_cn":"首页读本","name":"Rivers","tags":["nature"]}],"page_over":false}}"""
            }
            "get_all_articles" -> fixture("get_all_articles.json")
            else -> success()
        }
    }
}
