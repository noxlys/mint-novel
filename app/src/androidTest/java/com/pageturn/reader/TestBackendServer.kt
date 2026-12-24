package com.pageturn.reader

import android.content.Context
import java.io.ByteArrayOutputStream
import java.net.ServerSocket
import java.net.Socket
import java.util.Collections
import kotlin.concurrent.thread

/** androidTest 用的极简本地 HTTP 后端：按 action 返回 ui/src/api/__fixtures__ 里的 fixture。 */
class TestBackendServer(
    private val context: Context,
    initialStarWords: List<String> = emptyList(),
) {
    private val server = ServerSocket(0)
    private val starWords = Collections.synchronizedList(initialStarWords.toMutableList())
    @Volatile private var inShelf = false
    @Volatile var failBookInfo = false
    @Volatile var persistStoryProgress = true
    private val recordedPages = Collections.synchronizedList(mutableListOf<Long>())

    fun hasRecordedPage(pageId: Long): Boolean =
        synchronized(recordedPages) { pageId in recordedPages }

    fun seedStarWords(words: List<String>) {
        synchronized(starWords) {
            words.forEach { if (it !in starWords) starWords.add(it) }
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
                val input = s.getInputStream()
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
                val failedInfo = action == "get_book_info" && failBookInfo
                val response = if (failedInfo) {
                    """{"code":503,"message":"unavailable","data":null}"""
                } else {
                    route(action, query, method, body)
                }
                val bytes = response.toByteArray(Charsets.UTF_8)
                val statusLine = if (failedInfo) "HTTP/1.1 503 Service Unavailable" else "HTTP/1.1 200 OK"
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
            "query_word_dict" -> fixture("query_word_dict__word-gift.json")
            "add_star_word" -> {
                val word = Regex("\"word\"\\s*:\\s*\"([^\"]+)\"").find(body)?.groupValues?.get(1) ?: "gift"
                synchronized(starWords) {
                    if (word !in starWords) starWords.add(word)
                }
                success()
            }
            "star_words" -> {
                val list = synchronized(starWords) { starWords.toList() }
                val attr = "{\"phonetic\":\"/ɡɪft/\",\"means\":[{\"type\":\"n.\",\"means\":\"礼物\"}]}"
                val escaped = attr.replace("\\", "\\\\").replace("\"", "\\\"")
                val items = list.mapIndexed { index, word ->
                    "{\"id\":${index + 1},\"word\":\"$word\",\"word_attr\":\"$escaped\",\"sentence\":\"\",\"translate\":\"\",\"created_at\":\"\"}"
                }.joinToString(",")
                """{"code":1,"message":"success","data":{"star_words_count":${list.size},"new_star_words_count":0,"statistic_overall":{"learned":0,"learning":0,"not_learned":${list.size}},"statistic_by_exam":[],"star_words_list":[$items]}}"""
            }
            "batch_del_star_words" -> {
                val raw = Regex("\"words\"\\s*:\\s*\\[([^\\]]*)\\]").find(body)?.groupValues?.get(1) ?: ""
                val removed = Regex("\"([^\"]+)\"").findAll(raw).map { it.groupValues[1] }.toSet()
                synchronized(starWords) {
                    if (removed.isEmpty()) starWords.clear() else starWords.removeAll { it in removed }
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
            "get_book_info" -> if (query.contains("book_id=201")) {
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
            "get_book_packages" -> fixture("get_book_packages.json")
            "get_books" -> fixture("get_books.json")
            "get_all_articles" -> fixture("get_all_articles.json")
            else -> success()
        }
    }
}
