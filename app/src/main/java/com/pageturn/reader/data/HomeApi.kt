package com.pageturn.reader.data

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.arrayOrNull
import com.pageturn.reader.core.network.asObjectOrEmpty
import com.pageturn.reader.core.network.firstNotNull
import com.pageturn.reader.core.network.jsBoolean
import com.pageturn.reader.core.network.strictLong
import com.pageturn.reader.core.network.strictString
import com.pageturn.reader.core.network.strList
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.DailyFreeBook
import com.pageturn.reader.data.model.DailyQuote
import com.pageturn.reader.data.model.MintDailyLevel
import com.pageturn.reader.data.model.TodayCommend
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class HomeApi(private val client: ApiClient) {

    suspend fun getTodayCommend(query: Map<String, Any?> = emptyMap()): TodayCommend {
        val data = client.request("home/today_commend", query = query).asObjectOrEmpty()
        val levels = data.arrayOrNull("mint_daily_levels") ?: JsonArray(emptyList())
        val articles = data.arrayOrNull("today_article") ?: JsonArray(emptyList())
        return TodayCommend(
            currentTime = data["current_time"].strictString(),
            readLevelAssessment = data["read_level_assessment"].strictString(),
            curMintDailyLevel = data["cur_mint_daily_level"].strictString(),
            mintDailyLevels = levels.mapNotNull { (it as? JsonObject)?.let(::mapMintDailyLevel) },
            todayArticle = articles.mapNotNull { (it as? JsonObject)?.let(::mapArticleBrief) },
        )
    }

    suspend fun switchMintDailyLevel(readLevel: String) {
        client.request(
            action = "home/switch_mint_daily_level",
            body = buildJsonObject { put("read_level", readLevel) },
        )
    }

    private suspend fun listBooks(action: String, query: Map<String, Any?> = emptyMap()): List<BookBrief> {
        val raw = client.request(action, query = query) as? JsonArray ?: return emptyList()
        return raw.mapNotNull { (it as? JsonObject)?.let(::mapBookBrief) }
    }

    suspend fun getHotReadBooks(): List<BookBrief> = listBooks("home/hot_read_books")

    suspend fun getRecommendNovels(): List<BookBrief> = listBooks("home/recommend_novels")

    suspend fun getMonthlyTopNovels(): List<BookBrief> = listBooks("home/monthly_top_novels")

    suspend fun getBookFriendRecommend(): List<BookBrief> = listBooks("home/book_friend_recommend")

    suspend fun getDailyQuote(): DailyQuote? {
        val element = client.request("home/daily_quote") ?: return null
        val raw = element.asObjectOrEmpty()
        return DailyQuote(
            onlineDate = raw["online_date"].strictString(),
            sentence = raw["sentence"].strictString(),
            translate = raw["translate"].strictString(),
            editorNote = raw["editor_note"].strictString(),
            bookId = raw["book_id"].strictLong(),
            titleCn = raw.firstNotNull("title_cn", "name_cn").strictString(),
            title = raw["title"].strictString(),
            author = raw["author"].strictString(),
            coverImg = raw["cover_img"].strictString(),
            backgroundColor = raw["background_color"].strictString("#F2E7D5"),
        )
    }

    suspend fun getDailyFreeBook(): DailyFreeBook? {
        val element = client.request("home/daily_free_book") ?: return null
        val raw = element.asObjectOrEmpty()
        return DailyFreeBook(
            freeDate = raw["free_date"].strictString(),
            title = raw["title"].strictString(),
            bookId = raw["book_id"].strictLong(),
            coverImg = raw["cover_img"].strictString(),
            bookIntro = raw["book_intro"].strictString(),
            backgroundColor = raw["background_color"].strictString("#D3AF73"),
            editorNote = raw["editor_note"].strictString(),
            author = raw["author"].strictString(),
            nationality = raw["nationality"].strictString(),
        )
    }

    suspend fun getAdvMaterial(advId: Long): JsonElement? {
        return client.request("adv_material/get", query = mapOf("advId" to advId))
    }

    companion object {
        fun mapMintDailyLevel(raw: JsonObject): MintDailyLevel = MintDailyLevel(
            readLevel = raw["read_level"].strictString(),
            displayName = raw["display_name"].strictString(),
            order = raw["order"].strictLong(),
        )

        fun mapBookBrief(raw: JsonObject): BookBrief {
            val nameFallback = raw.firstNotNull("name", "title").strictString()
            val titleFallback = raw.firstNotNull("title", "name").strictString()
            return BookBrief(
                bookId = raw.firstNotNull("book_id", "bookId").strictLong(),
                bookVersionId = raw.firstNotNull("book_version_id", "bookId").strictLong(),
                name = nameFallback,
                nameCn = raw.firstNotNull("name_cn", "title_cn").strictString(nameFallback),
                title = titleFallback,
                titleCn = raw.firstNotNull("title_cn", "name_cn").strictString(titleFallback),
                author = raw["author"].strictString(),
                authorEn = raw["author_en"].strictString(),
                nationality = raw["nationality"].strictString(),
                coverImg = raw.firstNotNull("cover_img", "thumbnail_img").strictString(),
                thumbnailImg = raw.firstNotNull("thumbnail_img", "cover_img").strictString(),
                introDetail = raw.firstNotNull("intro_detail", "book_intro", "intro").strictString(),
                chapterCount = raw["chapter_count"].strictLong().takeIf { it != 0L },
                tags = raw.strList("tags"),
                optionTags = raw.strList("option_tags"),
                grade = raw["grade"].strictLong().takeIf { it != 0L },
                gradeShowName = raw["grade_show_name"].strictString().takeIf { it.isNotEmpty() },
                doubanScore = raw["douban_score"].strictString().takeIf { it.isNotEmpty() },
                recommendPercent = raw["recommend_percent"].strictLong().takeIf { it != 0L },
                isInBookshelf = raw["is_in_bookshelf"].jsBoolean(),
                readingMode = raw["reading_mode"].strictLong(),
                articleId = raw["article_id"].strictLong().takeIf { it != 0L },
            )
        }

        fun mapArticleBrief(raw: JsonObject): ArticleBrief = ArticleBrief(
            articleId = raw.firstNotNull("article_id", "articleId").strictLong(),
            bookId = raw.firstNotNull("book_id", "bookId").strictLong(),
            bookVersionId = raw.firstNotNull("book_version_id", "bookId").strictLong(),
            title = raw["title"].strictString(),
            titleCn = raw["title_cn"].strictString(),
            author = raw["author"].strictString(),
            thumbnail = raw.firstNotNull("thumbnail", "cover_img").strictString(),
            coverImg = raw.firstNotNull("cover_img", "thumbnail").strictString(),
            wordsCount = raw["words_count"].strictLong(),
            onlineTime = raw["online_time"].strictString(),
            isReadDone = raw["is_read_done"].jsBoolean(),
            readCount = raw["read_count"].strictLong(),
            commentCount = raw["comment_count"].strictLong(),
            tags = raw.strList("tags") ?: emptyList(),
            grade = raw["grade"].strictLong(),
            gradeShowName = raw["grade_show_name"].strictString(),
        )
    }
}
