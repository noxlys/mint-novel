package com.pageturn.reader

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.ApiJson
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.WordsApi
import com.pageturn.reader.data.model.WordMean
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.Request
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class K2ApiTest {

    private fun bodyText(request: Request): String {
        val body = request.body ?: return ""
        val buffer = Buffer()
        body.writeTo(buffer)
        return buffer.readUtf8()
    }

    private fun bodyJson(request: Request): JsonObject =
        ApiJson.parseToJsonElement(bodyText(request)).jsonObject

    private fun capturedApi(body: String = """{"code":1,"message":"success","data":{}}"""): Pair<ApiClient, MutableList<Request>> {
        val captured = mutableListOf<Request>()
        val client = ApiClient(TestFixtures.okClientWithBody(body, captured), { "http://test.local" })
        return client to captured
    }

    @Test
    fun addStarWordSendsWordAttrJsonString() = runBlocking {
        val (client, captured) = capturedApi()
        val api = WordsApi(client)
        api.addStarWord(
            word = "cheese",
            phonetic = "/tʃiːz/",
            means = listOf(WordMean("n. ", "奶酪")),
            sentence = "A piece of cheese.",
            translate = "一块奶酪。",
        )
        val request = captured.single()
        assertTrue(request.url.toString().contains("/add_star_word"))
        assertEquals("POST", request.method)
        val body = bodyJson(request)
        assertEquals("cheese", body["word"]?.jsonPrimitive?.content)
        assertEquals("A piece of cheese.", body["sentence"]?.jsonPrimitive?.content)
        assertEquals("一块奶酪。", body["translate"]?.jsonPrimitive?.content)
        val attr = ApiJson.parseToJsonElement(body["word_attr"]!!.jsonPrimitive.content).jsonObject
        assertEquals("/tʃiːz/", attr["phonetic"]?.jsonPrimitive?.content)
        val means = attr["means"]!!.jsonArray[0].jsonObject
        assertEquals("n. ", means["type"]?.jsonPrimitive?.content)
        assertEquals("奶酪", means["means"]?.jsonPrimitive?.content)
    }

    @Test
    fun deleteWordAndBatchDeleteBodies() = runBlocking {
        val (client, captured) = capturedApi()
        val api = WordsApi(client)
        api.delStarWord("cheese")
        api.batchDelStarWords(listOf("a", "b"))
        val delReq = captured[0]
        assertEquals("cheese", delReq.url.queryParameter("word"))
        assertEquals("POST", delReq.method)
        assertEquals("cheese", bodyJson(delReq)["word"]?.jsonPrimitive?.content)
        val batchReq = captured[1]
        val words = bodyJson(batchReq)["words"]!!.jsonArray.map { it.jsonPrimitive.content }
        assertEquals(listOf("a", "b"), words)
    }

    @Test
    fun repeatedNoteCursorStopsWithoutDuplicateItems() = runBlocking {
        val (client, captured) = capturedApi(
            """{"code":1,"data":{"page_over":false,"user_comments":[{"cid":9,"article_id":1,"content":"hello"}]}}""",
        )
        val notes = ReaderApi(client).getMyNotes()
        assertEquals("hello", notes.single().content)
        assertEquals(2, captured.size)
        assertEquals("9", captured.last().url.queryParameter("last_comment_id"))
    }

    @Test
    fun readerWriteEndpointsSendExpectedShape() = runBlocking {
        val (client, captured) = capturedApi()
        val api = ReaderApi(client)
        api.addNote(1005, null, "hello")
        api.addNote(1005, "11", "world")
        api.delNote(7)
        api.updateReadingTime(1005, 30)
        api.submitArticleAnswer(1005, listOf(1L to 0, 2L to 1))
        api.submitArticleDone(1005)
        api.setReadMode(1)

        val noteNoSentence = bodyJson(captured[0])
        assertFalse(noteNoSentence.containsKey("sentence_id"))
        assertEquals(1005, noteNoSentence["article_id"]?.jsonPrimitive?.int)
        assertEquals("hello", noteNoSentence["content"]?.jsonPrimitive?.content)

        val noteWithSentence = bodyJson(captured[1])
        assertEquals("11", noteWithSentence["sentence_id"]?.jsonPrimitive?.content)

        val delNote = captured[2]
        assertEquals("7", delNote.url.queryParameter("cid"))
        val delNoteBody = bodyJson(delNote)
        assertEquals(7, delNoteBody["cid"]?.jsonPrimitive?.int)
        assertEquals(7, delNoteBody["id"]?.jsonPrimitive?.int)

        val timeBody = bodyJson(captured[3])
        assertEquals(1005, timeBody["article_id"]?.jsonPrimitive?.int)
        assertEquals(30_000, timeBody["reading_time"]?.jsonPrimitive?.int)

        val answers = bodyJson(captured[4])["answers"]!!.jsonArray
        assertEquals(2, answers.size)
        assertEquals(1, answers[0].jsonObject["id"]?.jsonPrimitive?.int)
        assertEquals(0, answers[0].jsonObject["answer"]?.jsonPrimitive?.int)
        assertEquals(1, answers[1].jsonObject["answer"]?.jsonPrimitive?.int)

        assertEquals(1005, bodyJson(captured[5])["article_id"]?.jsonPrimitive?.int)
        assertEquals(1, bodyJson(captured[6])["reading_mode"]?.jsonPrimitive?.int)
    }

    @Test
    fun getArticleDataQueryOmitsZeroBookId() = runBlocking {
        val captured = mutableListOf<Request>()
        val client = ApiClient(TestFixtures.okClient("get_article_data__article_id-1005_book_id-103.json", captured), { "http://test.local" })
        val api = ReaderApi(client)
        api.getArticleData(1005)
        assertEquals("1005", captured[0].url.queryParameter("article_id"))
        assertNull(captured[0].url.queryParameter("book_id"))
        api.getArticleData(1005, 103)
        assertEquals("103", captured[1].url.queryParameter("book_id"))
    }

    @Test
    fun queryWordDictNullDataFallsBackToPlaceholderMean() = runBlocking {
        val (client, _) = capturedApi("""{"code":1,"message":"success","data":null}""")
        val result = ReaderApi(client).queryWordDict("unknown")
        assertEquals("unknown", result.word)
        assertEquals("", result.phonetic)
        assertFalse(result.isValid)
        assertEquals(listOf(WordMean("", "本地词典暂未收录")), result.means)
    }

    @Test
    fun getArticleDataNullReturnsNull() = runBlocking {
        val (client, _) = capturedApi("""{"code":1,"message":"success","data":null}""")
        assertNull(ReaderApi(client).getArticleData(1005, 103))
    }

    @Test
    fun parseProblemsHandlesAnswerArrayCorrectFlagsAndAnalysis() {
        val raw = ApiJson.parseToJsonElement(
            """
            {
              "content": {
                "questions": [
                  {
                    "id": 9,
                    "title": "Q1",
                    "answer": ["1"],
                    "options": [{"text": "A"}, {"en": "B"}, {"content": "C"}],
                    "analysis": ["line1", "line2"]
                  },
                  {
                    "a": 0,
                    "question": {"en": "Fallback title"},
                    "question_tag": "细节",
                    "options": [{"text": "x", "correct": 1}, {"text": "y", "correct": 0}],
                    "analysis": "single"
                  }
                ]
              }
            }
            """.trimIndent(),
        )
        val problems = ReaderApi.parseProblems(raw)
        assertEquals(2, problems.size)
        val first = problems[0]
        assertEquals(9L, first.id)
        assertEquals("Q1", first.title)
        assertEquals(listOf(false, true, false), first.options.map { it.isRight })
        assertEquals("B", first.options[1].text)
        assertEquals("line1\nline2", first.analysis)
        val second = problems[1]
        assertEquals(2L, second.id)
        assertEquals("Fallback title", second.title)
        assertEquals("细节", second.questionTag)
        assertEquals(listOf(true, false), second.options.map { it.isRight })
        assertEquals("single", second.analysis)
    }

    @Test
    fun stripHtmlMatchesReact() {
        assertEquals("a\nb\nc", ReaderApi.stripHtml("<p>a</p><p>b</p>c"))
        assertEquals("hello", ReaderApi.stripHtml("<b>hello</b>"))
    }
}
