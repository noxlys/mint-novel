package com.pageturn.reader

import com.pageturn.reader.core.query.QueryCache
import com.pageturn.reader.core.query.QueryState
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class LateShelfResponseTest {
    @Test fun lateResponseCannotClearInvalidationWhileShelfIsClosed() = runTest {
        val cache = QueryCache(backgroundScope, fetchDispatcher = StandardTestDispatcher(testScheduler),
            nowMs = { 100_000L + testScheduler.currentTime })
        val key = listOf("shelf")
        val oldResponse = CompletableDeferred<Unit>()
        var serverCount = 0
        var calls = 0
        val seen = mutableListOf<Int>()
        fun openShelf() = backgroundScope.launch {
            cache.observe(key) {
                val snapshot = serverCount
                calls++
                if (calls == 1) oldResponse.await()
                snapshot
            }.collect { if (it is QueryState.Success) seen += it.data }
        }

        val first = openShelf()
        runCurrent()
        assertEquals(1, calls)
        first.cancel()
        runCurrent()
        // 用户已经离开书架。详情页加书成功，旧的查询此时还没返回。
        serverCount = 1
        cache.invalidate(key)
        oldResponse.complete(Unit)
        runCurrent()
        cache.onAppForeground()
        openShelf()
        runCurrent()
        assertEquals("calls=$calls, displayed=$seen", 1, seen.lastOrNull())
    }

    @Test fun resubscribeBeforeOldResponseCompletesStillRefetches() = runTest {
        val cache = QueryCache(backgroundScope, fetchDispatcher = StandardTestDispatcher(testScheduler),
            nowMs = { 100_000L + testScheduler.currentTime })
        val key = listOf("shelf")
        val oldResponse = CompletableDeferred<Unit>()
        var serverCount = 0
        var calls = 0
        val seen = mutableListOf<Int>()
        fun openShelf() = backgroundScope.launch {
            cache.observe(key) {
                val snapshot = serverCount
                calls++
                if (calls == 1) oldResponse.await()
                snapshot
            }.collect { if (it is QueryState.Success) seen += it.data }
        }

        val first = openShelf()
        runCurrent()
        assertEquals(1, calls)
        first.cancel()
        runCurrent()
        serverCount = 1
        cache.invalidate(key)
        // 重新订阅发生在旧响应返回之前
        val second = openShelf()
        runCurrent()
        oldResponse.complete(Unit)
        runCurrent()
        assertEquals("calls=$calls, displayed=$seen", 1, seen.lastOrNull())
        assertEquals(1, serverCount)
        second.cancel()
    }
}
