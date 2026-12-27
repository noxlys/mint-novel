package com.pageturn.reader.data

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.asObjectOrEmpty
import com.pageturn.reader.core.network.jsBoolean
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.PageResult
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class ShelfApi(private val client: ApiClient) {

    suspend fun getMyBookshelf(): PageResult<BookBrief> {
        val data = client.request("get_my_bookshelf").asObjectOrEmpty()
        val items = (data["page_items"] as? JsonArray)?.mapNotNull { element ->
            val item = element as? JsonObject ?: return@mapNotNull null
            val book = (item["book"] as? JsonObject) ?: item
            HomeApi.mapBookBrief(book)
        } ?: emptyList()
        val pageOverElement = data["page_over"]
        val pageOver = if (pageOverElement == null || pageOverElement is JsonNull) {
            true
        } else {
            pageOverElement.jsBoolean()
        }
        return PageResult(pageItems = items, pageOver = pageOver)
    }

    suspend fun addBookshelfBook(bookId: Long) {
        client.request(
            action = "add_bookshelf/books",
            query = mapOf("collectable_id" to bookId, "book_id" to bookId),
            body = buildJsonObject {
                put("book_id", bookId)
                put("collectable_id", bookId)
            },
        )
    }

    suspend fun cancelBookshelfBook(bookId: Long) {
        client.request(
            action = "cancel_bookshelf/books",
            query = mapOf("collectable_id" to bookId, "book_id" to bookId),
            body = buildJsonObject {
                put("book_id", bookId)
                put("collectable_id", bookId)
            },
        )
    }

    suspend fun addBookshelfPackage(packageId: Long) {
        client.request(
            action = "add_bookshelf/book_packages",
            query = mapOf("collectable_id" to packageId),
            body = buildJsonObject { put("collectable_id", packageId) },
        )
    }

    suspend fun cancelBookshelfPackage(packageId: Long) {
        client.request(
            action = "cancel_bookshelf/book_packages",
            query = mapOf("collectable_id" to packageId),
            body = buildJsonObject { put("collectable_id", packageId) },
        )
    }

    suspend fun addBookshelfArticle(articleId: Long) {
        client.request(
            action = "add_bookshelf/articles",
            query = mapOf("collectable_id" to articleId),
            body = buildJsonObject { put("collectable_id", articleId) },
        )
    }

    suspend fun cancelBookshelfArticle(articleId: Long) {
        client.request(
            action = "cancel_bookshelf/articles",
            query = mapOf("collectable_id" to articleId),
            body = buildJsonObject { put("collectable_id", articleId) },
        )
    }
}
