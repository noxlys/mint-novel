package com.pageturn.reader.data

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.asObjectOrEmpty
import com.pageturn.reader.core.network.jsBoolean
import com.pageturn.reader.core.network.jsLong
import com.pageturn.reader.core.network.strictString
import com.pageturn.reader.core.network.strList
import com.pageturn.reader.data.model.StoryBook
import com.pageturn.reader.data.model.StoryBooksData
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject

class StoryApi(private val client: ApiClient) {

    suspend fun getStoryBooks(): StoryBooksData {
        val data = client.request("interactive_story/books").asObjectOrEmpty()
        val books = (data["books"] as? JsonArray)?.mapNotNull { (it as? JsonObject)?.let(::mapStoryBook) } ?: emptyList()
        val tags = data.strList("tags") ?: emptyList()
        val boughtBookIds = (data["bought_book_ids"] as? JsonArray)?.map { it.jsLong() } ?: emptyList()
        return StoryBooksData(books = books, tags = tags, boughtBookIds = boughtBookIds)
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
    }
}
