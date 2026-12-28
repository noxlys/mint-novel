package com.pageturn.reader

import androidx.lifecycle.ViewModelStore
import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.ReaderSessions
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.nio.file.Files
import com.pageturn.reader.core.prefs.StoryProgressStore
import com.pageturn.reader.core.query.QueryCache
import com.pageturn.reader.data.BookApi
import com.pageturn.reader.data.HomeApi
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.ShelfApi
import com.pageturn.reader.data.StoryApi
import com.pageturn.reader.data.UserApi
import com.pageturn.reader.data.WordsApi
import com.pageturn.reader.feature.story.StoryEngine
import com.pageturn.reader.feature.story.StoryStageViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test

/** The server runner supplies a disposable database and an ephemeral loopback port. */
@OptIn(ExperimentalCoroutinesApi::class)
class PostgresContractTest {
    @Test
    fun readerAndStoryUseRealHttp() {
        val base = System.getenv("MINT_TEST_API_BASE").orEmpty()
        assumeTrue("Run npm run test:android in server", base.isNotEmpty())
        require(Regex("http://127[.]0[.]0[.]1:[0-9]+").matches(base))
        val http = OkHttpClient.Builder().followRedirects(false).build()
        val dir = Files.createTempDirectory("mint-test-credential").toFile()
        fun device() = ApiClient(http, { base }, debugBuild = true, ioDispatcher = Dispatchers.Unconfined,
            sessions = ReaderSessions(dir, http))
        runTest {
            Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
            try {
                val client = device()
                client.request("reader/accept", body = buildJsonObject {
                    put("code", requireNotNull(System.getenv("MINT_TEST_PAIR_CODE")))
                })
                readChapter(client)
                // A new client instance must restore the paired credential.
                playStory(device())
            } finally {
                Dispatchers.resetMain()
                http.connectionPool.evictAll()
                dir.deleteRecursively()
            }
        }
    }

    private suspend fun readChapter(client: ApiClient) {
        val user = UserApi(client)
        val home = HomeApi(client)
        val books = BookApi(client)
        val shelf = ShelfApi(client)
        val reader = ReaderApi(client)
        val words = WordsApi(client)
        assertTrue(user.getUserInfo().userId > 0)
        assertTrue(home.getTodayCommend().todayArticle.first().articleId > 0)
        assertTrue(books.getBooks().pageItems.any { it.bookId == 101L })
        val chapter = requireNotNull(books.getBookDetail(101)).chapters.first()
        assertEquals(1001L, chapter.chapterId)
        shelf.addBookshelfBook(101)
        assertTrue(shelf.getMyBookshelf().pageItems.any { it.bookId == 101L })
        assertTrue(requireNotNull(books.getBookDetail(101)).isInBookshelf)
        val article = requireNotNull(reader.getArticleData(chapter.chapterId, 101))
        assertFalse(article.isDone)
        val sentence = article.paragraphs.first().sentences.first()
        assertTrue(sentence.text.isNotBlank())
        assertTrue(reader.getKnowledgeCards(1001).isNotEmpty())
        val missing = reader.queryWordDict("unlisted-example")
        assertFalse(missing.isValid)
        assertTrue(missing.means.single().means.contains("未收录"))
        val orbit = reader.queryWordDict("Orbit’s,")
        assertTrue(orbit.isValid)
        assertEquals("/ɔːbɪt/", orbit.phonetic)
        assertEquals(listOf("轨道", "绕行"), orbit.means.map { it.means })
        assertEquals(listOf("抬头看", "查阅"), reader.queryWordDict("Look   up!").means.map { it.means })
        val word = reader.queryWordDict("dollar")
        assertTrue(word.isValid)
        assertEquals("美元", word.means.single().means)
        reader.recordLookup(1001, word.word)
        words.addStarWord(word.word, word.phonetic, word.means, sentence.text, sentence.translate, 1001)
        val readStats = requireNotNull(client.request("get_article_read_result", query = mapOf("article_id" to 1001)))
            .jsonObject["read_stat"]!!.jsonObject
        assertEquals("1", readStats["star_words_count"]?.jsonPrimitive?.content)
        assertEquals("1", readStats["word_searched_count"]?.jsonPrimitive?.content)
        assertEquals("dollar", words.getStarWords().starWordsList.single().word)
        assertEquals(listOf("dollar"), reader.getArticleData(1001)?.userStarWords)
        words.delStarWord("dollar")
        assertEquals(0L, words.getStarWords().starWordsCount)

        repeat(101) { reader.addNote(1001, sentence.id.toString(), "笔记 $it") }
        val notes = reader.getMyNotes()
        assertEquals(101, notes.size)
        assertEquals("笔记 100", notes.first().content)
        assertEquals("笔记 0", notes.last().content)
        reader.delNote(notes.last().id)
        assertEquals(100, reader.getNotes(1001).size)
        assertEquals(100, reader.getMyNotes().size)
        assertEquals(100L, user.getUserStatData().totalNoteCount)

        repeat(4) { reader.updateReadingTime(1001, 30) }
        assertEquals(2L, user.getUserStatData().totalReadMinutes)
        assertTrue(user.getWeeklyStatDetail().readDaysInfos.any { it.isDaka })
        assertEquals(2, article.problems.size)
        reader.submitArticleAnswer(1001, article.problems.reversed().map { q ->
            q.id to q.options.indexOfFirst { it.isRight }
        })
        val result = client.request("get_article_read_result", query = mapOf("article_id" to 1001))
        val answers = result!!.jsonObject["article_result"]!!.jsonObject["user_answers"]!!.jsonArray
        assertEquals(listOf("1", "1"), answers.map { it.jsonObject["problem_result"]!!.jsonPrimitive.content })
        assertEquals(mapOf(41L to 0, 72L to 1), reader.getArticleData(1001)?.savedAnswers)
        reader.submitArticleDone(1001)
        assertTrue(requireNotNull(reader.getArticleData(1001)).isDone)
        assertTrue(books.getMyDoneArticles().pageItems.any { it.articleId == 1001L && it.isReadDone })
        assertTrue(books.getMyReadBooks().pageItems.any { it.bookId == 101L })
        shelf.cancelBookshelfBook(101)
        assertTrue(shelf.getMyBookshelf().pageItems.none { it.bookId == 101L })
    }

    private suspend fun TestScope.playStory(client: ApiClient) {
        val api = StoryApi(client)
        val book = api.getStoryBooks().books.first { it.bookId == 201L }
        val id = requireNotNull(api.getStoryBookDetail(book.bookId)).chapters.first().chapterId
        val article = requireNotNull(api.getStoryArticle(id))
        assertEquals(false, api.getStoryPathDetail(id, 1).storyPath.hasProgress)
        val local = mutableMapOf<Long, Long>()
        val store = object : StoryProgressStore {
            override fun get(articleId: Long, versionId: Long) = local[versionId]
            override fun save(articleId: Long, versionId: Long, pageId: Long) { local[versionId] = pageId }
            override fun clear(articleId: Long, versionId: Long) { local.remove(versionId) }
        }
        val cache = QueryCache(this, retryCount = 0, fetchDispatcher = Dispatchers.Unconfined)
        val vm = StoryStageViewModel(cache, api, store, this, id, book.bookId, null)
        val holder = ViewModelStore().also { it.put("stage", vm) }
        val job = backgroundScope.launch { vm.articleState.collect() }
        try {
            vm.setVisible(true)
            advanceUntilIdle()
            assertEquals(42725L, vm.engineState.value.currentPageId)
            for ((index, target) in listOf(42727L, 42728L).withIndex()) {
                if (index == 1) {
                    vm.replay()
                    advanceUntilIdle()
                    assertEquals(2L, api.getStoryVersions(201).activeVersionId)
                    assertEquals(42725L, vm.engineState.value.currentPageId)
                }
                val version = index + 1L
                vm.advancePage()
                advanceUntilIdle()
                val path = api.getStoryPathDetail(id, version)
                assertEquals(true, path.storyPath.hasProgress)
                assertEquals(id, api.getStoryVersions(book.bookId).versions.first { it.versionId == version }.resumeArticleId)
                assertEquals(42726L, StoryEngine.initialPageId(article, null, path))
                vm.advance()
                val choice = requireNotNull(StoryEngine.currentItem(article, vm.engineState.value))
                assertEquals("choice", choice.kind)
                vm.chooseOption(requireNotNull(choice.options)[index].id)
                advanceUntilIdle()
                assertEquals(target, vm.engineState.value.currentPageId)
                assertEquals(target, local[version])
                vm.continueAfterEnding()
                advanceUntilIdle()
                assertTrue(vm.engineState.value.showSummary)
                assertTrue(api.getStoryPathDetail(id, version).storyPath.isComplete)
                assertTrue(api.getStoryRunState(201, version).isEnded)
                assertEquals(listOf("6101"), api.getStorySummary(id, version).cultureCardIds)
            }
            assertEquals(2, api.getStoryEndings(201, 2).endings.size)
            assertEquals(42727L, api.getStoryPathDetail(id, 1).storyPath.resumePageId)
            assertEquals(2L, UserApi(client).getUserStatData().doneCount)
        } finally {
            job.cancel()
            holder.clear()
            cache.clear()
        }
    }
}
