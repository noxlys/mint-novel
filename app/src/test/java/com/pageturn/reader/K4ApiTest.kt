package com.pageturn.reader

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.ApiJson
import com.pageturn.reader.data.BookApi
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.ShelfApi
import com.pageturn.reader.data.StoryApi
import com.pageturn.reader.data.UserApi
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class K4ApiTest {

    private fun bodyJson(request: Request): JsonObject {
        val buffer = Buffer()
        request.body?.writeTo(buffer)
        return ApiJson.parseToJsonElement(buffer.readUtf8()).jsonObject
    }

    private fun api(body: String): Pair<ApiClient, MutableList<Request>> {
        val captured = mutableListOf<Request>()
        return ApiClient(TestFixtures.okClientWithBody(body, captured), { "http://test.local" }) to captured
    }

    @Test
    fun getBooksQueryAndPageOverShapes() = runBlocking {
        val (client, captured) = api("""{"code":1,"message":"success","data":{"page_items":[{"book_id":102,"name_cn":"快乐王子"}],"page_over":false}}""")
        val result = BookApi(client).getBooks(tags = "童话", grade = 600)
        val url = captured[0].url
        assertEquals("100", url.queryParameter("page_size"))
        assertEquals("童话", url.queryParameter("tags"))
        assertEquals("600", url.queryParameter("grade"))
        assertEquals(1, result.pageItems.size)
        assertEquals(102L, result.pageItems[0].bookId)
        assertFalse(result.pageOver)

        val (client2, _) = api("""{"code":1,"message":"success","data":[{"book_id":101,"name":"The Gift of the Magi","name_cn":"麦琪的礼物","author":"欧·亨利","tags":["小说"]}]}""")
        val arrayResult = BookApi(client2).getBooks()
        assertEquals(101L, arrayResult.pageItems[0].bookId)
        assertEquals("麦琪的礼物", arrayResult.pageItems[0].titleCn)
        assertEquals("欧·亨利", arrayResult.pageItems[0].author)
        assertTrue(arrayResult.pageOver)
    }

    @Test
    fun localChapterListsUseTheBodiesReturnedByTheLegacyServer() = runBlocking {
        val book = """{"book_id":101,"readable":true,"buy_status":1,"chapter_count":7,
            "chapter_simple_info":[{"chapter_id":13,"is_online":0},{"chapter_id":14,"is_online":1}]}"""
        val (client, _) = api("""{"code":1,"data":$book}""")
        val detail = requireNotNull(BookApi(client).getBookDetail(101))
        assertEquals(2L, detail.chapterCount)
        assertEquals(2, detail.chapters.count { it.isOnline })
        assertEquals(2, requireNotNull(StoryApi(client).getStoryBookDetail(101)).chapters.count { it.isOnline })
        val (lesson, _) = api("""{"code":1,"data":{"id":13,"book":$book}}""")
        val article = requireNotNull(ReaderApi(lesson).getArticleData(13))
        assertEquals(2, requireNotNull(article.book).chapters.count { it.isOnline })
        val locked = book.replace("true", "false")
        val (lockedClient, _) = api("""{"code":1,"data":$locked}""")
        assertTrue(requireNotNull(BookApi(lockedClient).getBookDetail(101)).chapters.none { it.isOnline })
        val (other, _) = api("""{"code":1,"data":{"chapter_simple_info":[{"chapter_id":13,"is_online":0}]}}""")
        assertFalse(requireNotNull(BookApi(other).getBookDetail(101)).chapters.single().isOnline)
    }

    @Test
    fun everyBookAndArticleFollowsCursorsUntilPageOver() = runBlocking {
        val captured = mutableListOf<Request>()
        val timeouts = mutableListOf<Int>()
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val url = chain.request().url
            timeouts.add(chain.readTimeoutMillis())
            captured.add(chain.request())
            val first = url.queryParameter("last_book_id") == null && url.queryParameter("last_article_id") == null
            val id = if (first) 2 else 1
            val body = """{"code":1,"message":"success","data":{"page_items":[{"book_id":$id,"article_id":$id}],"page_over":${!first}}}"""
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body(body.toResponseBody("application/json".toMediaType())).build()
        }.build()
        val api = BookApi(ApiClient(client, { "http://test.local" }))
        assertEquals(listOf(2L, 1L), api.getEveryBook().pageItems.map { it.bookId })
        assertEquals("2", captured[1].url.queryParameter("last_book_id"))
        assertEquals(listOf(2L, 1L), api.getEveryArticle("轨道").pageItems.map { it.articleId })
        assertEquals("轨道", captured[2].url.queryParameter("keyword"))
        assertEquals("2", captured[3].url.queryParameter("last_article_id"))
        assertEquals("轨道", captured[3].url.queryParameter("keyword"))
        assertEquals(listOf(10_000, 10_000, 45_000, 10_000), timeouts)
    }

    @Test
    fun bookPackagesFollowPageNumbersAndStopOnRepeatedPages() = runBlocking {
        val pages = mutableListOf<String?>()
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val page = chain.request().url.queryParameter("page")
            pages.add(page)
            val id = if (page == "1") 77 else 88
            val body = """{"code":1,"data":{"page_items":[{"pack_id":$id,"book_count":3}],"page_over":false}}"""
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body(body.toResponseBody("application/json".toMediaType())).build()
        }.build()
        val packages = BookApi(ApiClient(client, { "http://test.local" })).getBookPackages()
        assertEquals(listOf(77L, 88L), packages.map { it.packageId })
        assertEquals(listOf("1", "2", "3"), pages)
    }

    @Test
    fun tagsGradesAndPackagesListShapes() = runBlocking {
        val (tagClient, _) = api("""{"code":1,"message":"success","data":{"page_items":[{"id":"寓言","name":"寓言"},{"id":2,"title":"经典"}]}}""")
        val tags = BookApi(tagClient).getTags()
        assertEquals(2, tags.size)
        assertEquals("寓言", tags[0].id)
        assertEquals("经典", tags[1].name)

        val (mallClient, captured) = api("""{"code":1,"message":"success","data":[{"id":1,"name":"小说"}]}""")
        val mallApi = BookApi(mallClient)
        val mallTags = mallApi.getBookMallTags("1")
        assertEquals("1", captured[0].url.queryParameter("tag_id"))
        assertEquals("1", mallTags[0].id)
        mallApi.getBookMallTags()
        assertNull(captured[1].url.queryParameter("tag_id"))

        val (gradeClient, _) = api("""{"code":1,"message":"success","data":[{"id":1,"display_name":"高阶"},{"grade":"500","label":"中阶"}]}""")
        val grades = BookApi(gradeClient).getGrades()
        assertEquals("1", grades[0].id)
        assertEquals("高阶", grades[0].name)
        assertEquals("500", grades[1].id)
        assertEquals("中阶", grades[1].name)

        val (pkgClient, _) = api("""{"code":1,"message":"success","data":[{"id":7,"title":"精选","book_count":3}]}""")
        val packages = BookApi(pkgClient).getBookPackages()
        assertEquals(7L, packages[0].packageId)
        assertEquals("精选", packages[0].name)
        assertEquals(3L, packages[0].bookCount)
    }

    @Test
    fun commentsShapesAndFallbacks() = runBlocking {
        val (arrayClient, _) = api("""{"code":1,"message":"success","data":[{"content":"很好","nickname":"小王","created_at":"2026-01-01"}]}""")
        val fromArray = BookApi(arrayClient).getBookComments(103)
        assertEquals(1L, fromArray[0].id)
        assertEquals("很好", fromArray[0].content)
        assertEquals("小王", fromArray[0].userName)

        val (objClient, _) = api("""{"code":1,"message":"success","data":{"book_comments":[{"id":5,"comment":"不错","user_name":"读者A"}]}}""")
        val fromObj = BookApi(objClient).getBookComments(103)
        assertEquals(5L, fromObj[0].id)
        assertEquals("不错", fromObj[0].content)
        assertEquals("读者A", fromObj[0].userName)
    }

    @Test
    fun doneArticlesTotalFallbackAndNullDetail() = runBlocking {
        val (client, _) = api("""{"code":1,"message":"success","data":{"page_items":[{"article_id":1005,"book_id":103,"title":"The Fox"}],"page_over":false}}""")
        val result = BookApi(client).getMyDoneArticles()
        assertEquals(1L, result.totalCount)
        assertFalse(result.pageOver)
        assertEquals("The Fox", result.pageItems[0].title)

        val (nullClient, _) = api("""{"code":1,"message":"success","data":null}""")
        assertNull(BookApi(nullClient).getBookDetail(103))
    }

    @Test
    fun addBookshelfBookSendsCollectableQueryAndBody() = runBlocking {
        val (client, captured) = api("""{"code":1,"message":"success","data":{}}""")
        ShelfApi(client).addBookshelfBook(103)
        val req = captured.single()
        assertTrue(req.url.toString().contains("add_bookshelf/books"))
        assertEquals("POST", req.method)
        assertEquals("103", req.url.queryParameter("collectable_id"))
        assertEquals("103", req.url.queryParameter("book_id"))
        val body = bodyJson(req)
        assertEquals(103, body["book_id"]?.jsonPrimitive?.int)
        assertEquals(103, body["collectable_id"]?.jsonPrimitive?.int)
    }

    @Test
    fun addBookshelfPackageAndSubmitSettingBodies() = runBlocking {
        val (client, captured) = api("""{"code":1,"message":"success","data":{}}""")
        ShelfApi(client).addBookshelfPackage(5)
        assertEquals("5", captured[0].url.queryParameter("collectable_id"))
        assertEquals(5, bodyJson(captured[0])["collectable_id"]?.jsonPrimitive?.int)

        val (userClient, userCaptured) = api("""{"code":1,"message":"success","data":{}}""")
        UserApi(userClient).submitSetting("提醒", 0, "每日提醒")
        val body = bodyJson(userCaptured[0])
        assertEquals("提醒", body["button_name"]?.jsonPrimitive?.content)
        assertEquals(0, body["button_status"]?.jsonPrimitive?.int)
        assertEquals("每日提醒", body["setting_detail"]?.jsonPrimitive?.content)
    }
}
