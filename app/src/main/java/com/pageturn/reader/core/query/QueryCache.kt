package com.pageturn.reader.core.query

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * 轻量服务端数据缓存，对应 React 侧 TanStack Query 的默认配置：
 * retry = 1、staleTime = 30s、refetchOnWindowFocus = false。
 * key 与 React 版保持一致，invalidate(prefix) 按前缀失效并刷新活跃查询。
 * 刷新失败时保留上一次成功的数据（state = Error(message, data)）。
 */
class QueryCache(
    private val scope: CoroutineScope,
    private val staleTimeMs: Long = 30_000L,
    private val retryCount: Int = 1,
    private val retryDelayMs: Long = 80L,
) {
    /** 每次请求完成都递增 revision，使结构相同的 Success 也能被直接收集者观察到（对齐 React Query 的 refetch 语义）。 */
    private data class Versioned(
        val state: QueryState<Any?>,
        val revision: Long,
    )

    private class Entry(
        val key: List<Any?>,
        val fetcher: suspend () -> Any?,
        val state: MutableStateFlow<Versioned>,
        val staleTimeMs: Long,
    ) {
        var revision: Long = 0L
        var lastFetchedAt: Long = 0L
        var lastData: Any? = null
        var hasData: Boolean = false
        var inFlight: Job? = null
        var subscribers: Int = 0
    }

    private val entries = linkedMapOf<List<Any?>, Entry>()
    private val lock = Any()

    fun <T> observe(
        key: List<Any?>,
        staleTimeMs: Long? = null,
        fetcher: suspend () -> T,
    ): Flow<QueryState<T>> = flow {
        val entry = synchronized(lock) {
            entries.getOrPut(key) {
                @Suppress("UNCHECKED_CAST")
                Entry(
                    key = key,
                    fetcher = { fetcher() as Any? },
                    state = MutableStateFlow(Versioned(QueryState.Loading, 0L)),
                    staleTimeMs = staleTimeMs ?: this@QueryCache.staleTimeMs,
                )
            }
        }
        synchronized(lock) { entry.subscribers++ }
        val stale = entry.lastFetchedAt == 0L || System.currentTimeMillis() - entry.lastFetchedAt > entry.staleTimeMs
        if (stale || entry.state.value.state is QueryState.Error<*>) {
            trigger(entry, force = false)
        }
        try {
            entry.state.collect { versioned ->
                @Suppress("UNCHECKED_CAST")
                emit(versioned.state as QueryState<T>)
            }
        } finally {
            synchronized(lock) { entry.subscribers-- }
        }
    }

    private fun trigger(entry: Entry, force: Boolean) {
        synchronized(lock) {
            if (!force && entry.inFlight?.isActive == true) return
            entry.inFlight?.cancel()
            entry.inFlight = scope.launch {
                var attempt = 0
                while (true) {
                    try {
                        val result = entry.fetcher()
                        entry.lastFetchedAt = System.currentTimeMillis()
                        entry.lastData = result
                        entry.hasData = true
                        entry.revision += 1
                        entry.state.value = Versioned(QueryState.Success(result), entry.revision)
                        return@launch
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        if (attempt < retryCount) {
                            attempt++
                            delay(retryDelayMs)
                            continue
                        }
                        entry.revision += 1
                        entry.state.value = Versioned(
                            QueryState.Error(
                                message = e.message ?: "加载失败，请稍后重试",
                                data = if (entry.hasData) entry.lastData else null,
                            ),
                            entry.revision,
                        )
                        return@launch
                    }
                }
            }
        }
    }

    fun invalidate(prefix: List<Any?>) {
        val targets = synchronized(lock) {
            entries.values.filter { entry ->
                entry.key.size >= prefix.size && entry.key.subList(0, prefix.size) == prefix
            }
        }
        targets.forEach { entry ->
            entry.lastFetchedAt = 0L
            if (synchronized(lock) { entry.subscribers } > 0) {
                trigger(entry, force = true)
            }
        }
    }

    /** 仅用于测试：清空全部缓存。 */
    fun clear() {
        synchronized(lock) {
            entries.values.forEach { it.inFlight?.cancel() }
            entries.clear()
        }
    }
}
