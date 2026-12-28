package com.pageturn.reader

import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.data.BookApi
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.StoryApi
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Read-only checks for the complete 2026-12-17 snapshot, separate from the writable demo tests. */
class LibraryContractTest {
    @Test
    fun readFullCatalogAndLookUpWords() {
        val base = System.getenv("MINT_LIBRARY_API_BASE").orEmpty()
        assumeTrue("Requires a full library test server", base.isNotEmpty())
        require(Regex("http://127[.]0[.]0[.]1:[0-9]+").matches(base) || base == "https://193.112.22.24/mint")
        val http = OkHttpClient.Builder().followRedirects(false).build()
        val client = ApiClient(http, { base }, debugBuild = true)
        val books = BookApi(client)
        val reader = ReaderApi(client)
        val story = StoryApi(client)
        try {
            runBlocking {
                val catalog = books.getEveryBook().pageItems
                assertEquals(836, catalog.size)
                assertTrue(catalog.all { it.bookId > 0 && (it.title.isNotBlank() || it.titleCn.isNotBlank()) })
                val interactive = catalog.filter { it.readingMode == 1L }.map { it.bookId }.toSet()
                assertEquals(20, interactive.size)
                assertEquals(interactive, story.getStoryBooks().books.map { it.bookId }.toSet())
                val packs = books.getBookPackages()
                assertEquals(250, packs.size)
                val lastPack = packs.last()
                assertTrue(lastPack.bookCount > 0)
                val detail = requireNotNull(books.getBookPackageInfo(lastPack.packageId))
                assertEquals(lastPack.bookCount, detail.books.size.toLong())

                val chapters = requireNotNull(books.getBookDetail(1473)).chapters
                assertEquals(16, chapters.size)
                assertTrue(chapters.all { it.isOnline })
                assertEquals(16, requireNotNull(story.getStoryBookDetail(1473)).chapters.count { it.isOnline })
                val last = requireNotNull(story.getStoryArticle(chapters.last().chapterId))
                assertTrue(last.pages.any { it.id == last.startPageId })
                val lesson = requireNotNull(reader.getArticleData(350))
                assertTrue(requireNotNull(lesson.book).chapters.any { it.chapterId == lesson.articleId && it.isOnline })
                assertTrue(lesson.paragraphs.flatMap { it.sentences }.any { it.words.isNotEmpty() })
                val keyword = lesson.titleCn.ifBlank { lesson.title }.trim()
                assertTrue(keyword.isNotEmpty())
                assertTrue(books.getEveryArticle(keyword).pageItems.any { it.articleId == lesson.articleId })
                val entry = reader.queryWordDict("Meticulous")
                assertTrue(entry.isValid && entry.phonetic.isNotBlank() && entry.means.first().means.isNotBlank())
                assertTrue(reader.queryWordDict("“Look   up!”").means.size > 1)
            }
        } finally {
            http.connectionPool.evictAll()
        }
    }
}
