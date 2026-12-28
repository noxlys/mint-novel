package com.pageturn.reader

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.ApiJson
import com.pageturn.reader.data.StoryApi
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.Request
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class K3ApiTest {

    private fun bodyJson(request: Request): JsonObject {
        val buffer = Buffer()
        request.body?.writeTo(buffer)
        return ApiJson.parseToJsonElement(buffer.readUtf8()).jsonObject
    }

    private fun apiWithBody(body: String): Pair<StoryApi, MutableList<Request>> {
        val captured = mutableListOf<Request>()
        val client = ApiClient(TestFixtures.okClientWithBody(body, captured), { "http://test.local" })
        return StoryApi(client) to captured
    }

    @Test
    fun switchVersionSendsQueryAndBody() = runBlocking {
        val (api, captured) = apiWithBody("""{"code":1,"message":"success","data":{}}""")
        api.switchStoryVersion(201, 2)
        val req = captured.single()
        assertTrue(req.url.toString().contains("/interactive_story/switch_version"))
        assertEquals("POST", req.method)
        assertEquals("201", req.url.queryParameter("bookId"))
        assertEquals("2", req.url.queryParameter("versionId"))
        val body = bodyJson(req)
        assertEquals(201, body["bookId"]?.jsonPrimitive?.int)
        assertEquals(2, body["versionId"]?.jsonPrimitive?.int)
    }

    @Test
    fun replayStoryOmitsNullFieldsAndKeepsEmptyContent() = runBlocking {
        val (api, captured) = apiWithBody("""{"code":1,"message":"success","data":{}}""")
        api.replayStory(articleId = 3001, versionId = 1, fromPageId = 200, toPageId = 100, content = "")
        val body = bodyJson(captured[0])
        assertEquals(3001, body["articleId"]?.jsonPrimitive?.int)
        assertEquals(1, body["versionId"]?.jsonPrimitive?.int)
        assertEquals(200, body["fromPageId"]?.jsonPrimitive?.int)
        assertEquals(100, body["toPageId"]?.jsonPrimitive?.int)
        assertEquals("", body["content"]?.jsonPrimitive?.content)
        assertFalse(body.containsKey("replayComponentId"))
    }

    @Test
    fun advanceSendsZeroBasedChoiceAndReadsTheResolvedChapter() = runBlocking {
        val (api, captured) = apiWithBody("""{"code":1,"data":{"nextArticleId":8103,"nextPageId":303}}""")
        val saved = api.advanceStory(8102, 902, 1, 202, 55, 0)
        assertEquals(8103L, saved?.nextArticleId)
        assertEquals(303L, saved?.nextPageId)
        val body = bodyJson(captured.single())
        assertEquals("advance", body["mode"]?.jsonPrimitive?.content)
        assertEquals("0", body["content"]?.jsonPrimitive?.content)
        assertEquals(55, body["replayComponentId"]?.jsonPrimitive?.int)
        assertFalse(body.containsKey("toPageId"))
    }

    @Test
    fun advanceRequiresAnAcknowledgementBeforeUsingLocalFallback() = runBlocking {
        for (data in listOf("null", """{"success":false}""", """{"nextPageId":101}""", """{"nextArticleId":3001}""")) {
            val (api, _) = apiWithBody("""{"code":1,"data":$data}""")
            assertTrue(runCatching { api.advanceStory(3001, 201, 1, 100) }.isFailure)
        }
        val (legacy, _) = apiWithBody("""{"code":1,"data":{"success":true}}""")
        assertNull(legacy.advanceStory(3001, 201, 1, 100))
    }

    @Test
    fun recordNodeAndJumpEntrySendExpectedFields() = runBlocking {
        val (api, captured) = apiWithBody("""{"code":1,"message":"success","data":{}}""")
        api.recordStoryNode(articleId = 3001, bookId = 201, versionId = 1, pageId = 42725, lessonId = 26928)
        val node = bodyJson(captured[0])
        assertEquals(3001, node["articleId"]?.jsonPrimitive?.int)
        assertEquals(201, node["bookId"]?.jsonPrimitive?.int)
        assertEquals(1, node["versionId"]?.jsonPrimitive?.int)
        assertEquals(42725, node["pageId"]?.jsonPrimitive?.int)
        assertEquals(26928, node["lessonId"]?.jsonPrimitive?.int)
        assertEquals(0, node["fromPageId"]?.jsonPrimitive?.int)

        api.recordStoryJumpEntry(
            bookId = 201,
            versionId = 1,
            articleId = 3001,
            sourcePageId = 10,
            sourceType = "OPTION_SELECT",
            targetLessonId = 2,
            targetPageId = 99,
        )
        val jump = bodyJson(captured[1])
        assertEquals(201, jump["bookId"]?.jsonPrimitive?.int)
        assertEquals(10, jump["sourcePageId"]?.jsonPrimitive?.int)
        assertEquals("OPTION_SELECT", jump["sourceType"]?.jsonPrimitive?.content)
        assertEquals(2, jump["targetLessonId"]?.jsonPrimitive?.int)
        assertEquals(99, jump["targetPageId"]?.jsonPrimitive?.int)
    }

    @Test
    fun pathDetailPreservesNodesAndFallsBackToId() = runBlocking {
        val data = """
            {"code":1,"message":"success","data":{
              "storyEntry":{"targetPageId":101},
              "pathNodes":[{"id":101},{"pageId":102,"extra":true}],
              "storyPath":{"isComplete":1}
            }}
        """.trimIndent()
        val (api, captured) = apiWithBody(data)
        val path = api.getStoryPathDetail(3001, 2)
        assertEquals("3001", captured[0].url.queryParameter("articleId"))
        assertEquals("2", captured[0].url.queryParameter("versionId"))
        assertEquals(101L, path.storyEntry?.targetPageId)
        assertEquals(2, path.pathNodes.size)
        assertEquals(101, path.pathNodes[0]["pageId"]?.jsonPrimitive?.int)
        assertEquals(102, path.pathNodes[1]["pageId"]?.jsonPrimitive?.int)
        assertTrue(path.pathNodes[1]["extra"]?.jsonPrimitive?.boolean == true)
        assertTrue(path.storyPath.isComplete)
    }

    @Test
    fun endingsArrayAndObjectShapes() = runBlocking {
        val (arrayApi, _) = apiWithBody("""{"code":1,"message":"success","data":[1,2,3]}""")
        val arrayResult = arrayApi.getStoryEndings(201, 1)
        assertEquals(0, arrayResult.endings.size)
        assertEquals(3L, arrayResult.outcomesTotalNumber)
        assertNull(arrayResult.currentRunStoryEndKey)

        val objData = """
            {"code":1,"message":"success","data":{
              "endings":[{"storyEndKey":"k1","endingContent":{"titleCn":"灯亮着","contentCn":"正文"},"titleCn":"旧标题"}],
              "outcomesTotalNumber":2,
              "currentRunStoryEndKey":"k1"
            }}
        """.trimIndent()
        val (objApi, _) = apiWithBody(objData)
        val objResult = objApi.getStoryEndings(201, 1)
        assertEquals(1, objResult.endings.size)
        assertEquals("灯亮着", objResult.endings[0].titleCn)
        assertEquals("正文", objResult.endings[0].contentCn)
        assertEquals(2L, objResult.outcomesTotalNumber)
        assertEquals("k1", objResult.currentRunStoryEndKey)
    }

    @Test
    fun versionsActiveFallbackAndNullSemantics() = runBlocking {
        val (api, _) = apiWithBody(
            """{"code":1,"message":"success","data":{"versions":[{"versionId":5,"originVersion":1,"name":"v5"}],"activeVersionId":null}}""",
        )
        // TS: num(data.activeVersionId) 中 Number(null) = 0
        assertEquals(0L, api.getStoryVersions(201).activeVersionId)

        val (api2, _) = apiWithBody(
            """{"code":1,"message":"success","data":{"versions":[{"versionId":5,"originVersion":1,"name":"v5"}]}}""",
        )
        assertEquals(5L, api2.getStoryVersions(201).activeVersionId)
        assertEquals("默认版本", (run {
            val (api3, _) = apiWithBody("""{"code":1,"message":"success","data":{"versions":[{}]}}""")
            api3.getStoryVersions(201)
        }).versions[0].name)
    }
}
