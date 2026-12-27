package com.pageturn.reader

import com.pageturn.reader.core.prefs.StoryProgressStore
import com.pageturn.reader.core.prefs.StoryProgressWriter
import org.junit.Assert.assertEquals
import org.junit.Test

class ReviewerReentryTest {
    private class MemoryStore : StoryProgressStore {
        var page: Long? = null
        override fun get(articleId: Long, versionId: Long) = page
        override fun save(articleId: Long, versionId: Long, pageId: Long) { page = pageId }
        override fun clear(articleId: Long, versionId: Long) { page = null }
    }

    @Test fun responseFromClosedReaderCannotUndoNewerProgressAfterReopening() {
        val store = MemoryStore()
        // 每次打开章节都有新的 StoryStageViewModel，旧请求仍在应用级作用域中。
        val closedReader = StoryProgressWriter(store)
        val old = closedReader.begin()
        val reopenedReader = StoryProgressWriter(store)
        val latest = reopenedReader.begin()
        reopenedReader.commit(latest, 3001L, 1L, 42726L)
        assertEquals(42726L, store.get(3001L, 1L))
        closedReader.commit(old, 3001L, 1L, 42725L)
        assertEquals(42726L, store.get(3001L, 1L))
    }

    @Test fun replayFromAnotherInstanceInvalidatesInFlightOldResponseAcrossWriters() {
        val store = MemoryStore().also { it.page = 42726L }
        val closedReader = StoryProgressWriter(store)
        val old = closedReader.begin()
        val reopenedReader = StoryProgressWriter(store)
        reopenedReader.clear(3001L, 1L)
        closedReader.commit(old, 3001L, 1L, 42726L)
        assertEquals(null, store.get(3001L, 1L))
        val newToken = reopenedReader.begin()
        reopenedReader.commit(newToken, 3001L, 1L, 42725L)
        assertEquals(42725L, store.get(3001L, 1L))
    }
}
