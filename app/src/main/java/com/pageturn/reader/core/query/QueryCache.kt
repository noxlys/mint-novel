package com.pageturn.reader.core.query

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * 轻量服务端数据缓存，对应 React 侧 TanStack Query 的默认配置：
 * retry = 1（间隔 1s）、staleTime = 30s、gcTime = 5min、refetchOnWindowFocus = false、
 * structuralSharing（内容相同时保持旧对象引用）。
 * key 与 React 版保持一致，invalidate(prefix) 按前缀失效并刷新活跃查询。
 * 刷新失败时保留上一次成功的数据（state = Error(message, data)）。
 */
class QueryCache(
    private val scope: CoroutineScope,
    private val staleTimeMs: Long = 30_000L,
    private val retryCount: Int = 1,
    private val retryDelayMs: Long = 1_000L,
    private val gcTimeMs: Long = 5 * 60_000L,
    private val fetchDispatcher: CoroutineDispatcher = Dispatchers.Default,
    private val nowMs: () -> Long = { System.currentTimeMillis() },
) {
    private class Entry(
        val key: List<Any?>,
        @Volatile var fetcher: suspend () -> Any?,
        val state: MutableStateFlow<QueryState<Any?>>,
        val staleTimeMs: Long,
        var seenForegroundGeneration: Long,
    ) {
        var lastFetchedAt: Long = 0L
        var hasFetched: Boolean = false
        /** 主动失效（invalidate）后在下次刷新成功前始终保持，不受回前台跳过 stale 影响。 */
        var invalidated: Boolean = false
        var invalidationEpoch: Long = 0L
        var lastData: Any? = null
        var hasData: Boolean = false
        var inFlight: Job? = null
        var gcJob: Job? = null
        var subscribers: Int = 0
    }

    private val entries = linkedMapOf<List<Any?>, Entry>()
    private val lock = Any()

    /** 每次应用从后台回到前台递增，用于让第一次重新订阅跳过一次 staleTime 检查。 */
    private var foregroundGeneration: Long = 0L

    fun onAppForeground() {
        synchronized(lock) { foregroundGeneration++ }
    }

    fun <T> observe(
        key: List<Any?>,
        staleTimeMs: Long? = null,
        fetcher: suspend () -> T,
    ): Flow<QueryState<T>> = flow {
        val fetcherWrapper: suspend () -> Any? = { fetcher() as Any? }
        val entry = synchronized(lock) {
            val existing = entries[key]
            val entry = if (existing != null) {
                // 缓存条目可能比页面活得久：总是换成最新订阅者的 fetcher，避免持有旧 ViewModel
                existing.fetcher = fetcherWrapper
                existing.gcJob?.cancel()
                existing.gcJob = null
                existing
            } else {
                Entry(
                    key = key,
                    fetcher = fetcherWrapper,
                    state = MutableStateFlow(QueryState.Loading),
                    staleTimeMs = staleTimeMs ?: this@QueryCache.staleTimeMs,
                    seenForegroundGeneration = foregroundGeneration,
                )
            }
            entries[key] = entry
            entry.subscribers++
            entry
        }

        val shouldTrigger = synchronized(lock) {
            val firstAfterForeground = entry.seenForegroundGeneration < foregroundGeneration
            if (firstAfterForeground) entry.seenForegroundGeneration = foregroundGeneration
            val expired = !entry.hasFetched || nowMs() - entry.lastFetchedAt > entry.staleTimeMs
            val staleByTime = !entry.hasFetched || (expired && !firstAfterForeground)
            // 主动失效必须刷新：即便这是从后台回来的第一次订阅，也不能跳过
            entry.invalidated ||
                staleByTime ||
                (entry.state.value is QueryState.Error && !firstAfterForeground)
        }
        if (shouldTrigger) trigger(entry, force = false)

        try {
            entry.state.collect { state ->
                @Suppress("UNCHECKED_CAST")
                emit(state as QueryState<T>)
            }
        } finally {
            synchronized(lock) {
                entry.subscribers--
                if (entry.subscribers <= 0) {
                    entry.gcJob?.cancel()
                    entry.gcJob = scope.launch {
                        delay(gcTimeMs)
                        synchronized(lock) {
                            if (entry.subscribers <= 0 && entries[entry.key] === entry) {
                                entry.inFlight?.cancel()
                                entries.remove(entry.key)
                            }
                        }
                    }
                }
            }
        }
    }

    private fun trigger(entry: Entry, force: Boolean) {
        synchronized(lock) {
            if (!force && entry.inFlight?.isActive == true) return
            entry.inFlight?.cancel()
            if (!entry.hasData) {
                entry.state.value = QueryState.Loading
            }
            entry.inFlight = scope.launch {
                val requestEpoch = synchronized(lock) { entry.invalidationEpoch }
                var attempt = 0
                while (true) {
                    try {
                        val result = withContext(fetchDispatcher) { entry.fetcher() }
                        synchronized(lock) {
                            if (entry.invalidationEpoch != requestEpoch) return@launch
                            val value = if (entry.hasData && result == entry.lastData) {
                                entry.lastData
                            } else {
                                entry.lastData = result
                                entry.hasData = true
                                result
                            }
                            entry.lastFetchedAt = nowMs()
                            entry.hasFetched = true
                            entry.invalidated = false
                            // Publish in the same critical section as the epoch check.
                            // A concurrent reader switch must win over any old response.
                            entry.state.value = QueryState.Success(value)
                        }
                        return@launch
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        if (attempt < retryCount) {
                            attempt++
                            // 没有旧数据时，重试期间回到 loading（界面显示骨架屏而不是停在错误页）
                            synchronized(lock) {
                                if (entry.invalidationEpoch != requestEpoch) return@launch
                                if (!entry.hasData) entry.state.value = QueryState.Loading
                            }
                            delay(retryDelayMs)
                            continue
                        }
                        synchronized(lock) {
                            if (entry.invalidationEpoch != requestEpoch) return@launch
                            entry.state.value = QueryState.Error(
                                message = e.message ?: "加载失败，请稍后重试",
                                data = if (entry.hasData) entry.lastData else null,
                            )
                        }
                        return@launch
                    }
                }
            }
        }
    }

    fun invalidate(prefix: List<Any?>, discardData: Boolean = false) {
        val targets = synchronized(lock) {
            entries.values.filter { entry ->
                entry.key.size >= prefix.size && entry.key.subList(0, prefix.size) == prefix
            }
        }
        targets.forEach { entry ->
            val hasSubscribers = synchronized(lock) {
                if (discardData) {
                    // Data from the previous server must not be used as a fallback
                    // if the first request to a different server fails.
                    entry.hasFetched = false
                    entry.hasData = false
                    entry.lastData = null
                    entry.state.value = QueryState.Loading
                }
                entry.lastFetchedAt = 0L
                entry.invalidated = true
                entry.invalidationEpoch += 1
                // 旧请求已过时：即使当前没有订阅者也取消，避免它迟到后把新状态写回去
                entry.inFlight?.cancel()
                entry.inFlight = null
                entry.subscribers > 0
            }
            if (hasSubscribers) {
                trigger(entry, force = true)
            }
        }
    }

    /** 仅用于测试：清空全部缓存。 */
    fun clear() {
        synchronized(lock) {
            entries.values.forEach {
                it.inFlight?.cancel()
                it.gcJob?.cancel()
            }
            entries.clear()
        }
    }
}
