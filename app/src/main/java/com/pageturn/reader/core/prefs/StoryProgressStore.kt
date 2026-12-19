package com.pageturn.reader.core.prefs

import android.content.Context
import java.util.concurrent.atomic.AtomicLong

/**
 * 设备上的互动小说已确认进度（对应 React 的 localStorage storyProgress）：
 * - 只在服务端 record_node 成功后写入；
 * - key 隔离服务（apiBase 规范化后）+ 章节（articleId）+ 版本（versionId）；
 * - 服务端 path_detail 没有有效 pathNodes 时作为续读兜底，重玩成功时清理。
 */
interface StoryProgressStore {
    fun get(articleId: Long, versionId: Long): Long?
    fun save(articleId: Long, versionId: Long, pageId: Long)
    fun clear(articleId: Long, versionId: Long)

    /** 跨 StoryProgressWriter 实例共享协调状态的 scope；默认实现供测试用 store，生产 store 覆盖为含服务的 key。 */
    fun scopeKey(articleId: Long, versionId: Long): String = "|$articleId|$versionId"
}

internal fun storyProgressKey(serviceBase: String, articleId: Long, versionId: Long): String {
    val service = serviceBase.trim().trimEnd('/')
    return "$service|$articleId|$versionId"
}

/**
 * 按「服务 + 章节 + 版本」共享的进度写入协调状态：
 * - token 由进程级递增序列生成，跨 StoryStageViewModel / Writer 实例（关闭再打开章节）仍保持先后；
 * - commit() 只有 token 大于该 scope 已提交 token 才写入，旧实例迟到响应不会覆盖新进度；
 * - clear() 在重玩成功后把该 scope 的 token 下界抬到当前序列，使在途旧响应失效并清除旧进度；
 *   之后新 begin() 的 token 更大，可正常保存。
 */
internal class StoryProgressWriter(private val store: StoryProgressStore) {
    companion object {
        private val lock = Any()
        private val sequence = AtomicLong(0L)
        private val lastCommittedTokens = HashMap<String, Long>()
    }

    fun begin(): Long = sequence.incrementAndGet()

    fun commit(token: Long, articleId: Long, versionId: Long, pageId: Long) {
        if (articleId <= 0L || versionId <= 0L || pageId <= 0L) return
        synchronized(lock) {
            val scope = store.scopeKey(articleId, versionId)
            val last = lastCommittedTokens[scope] ?: 0L
            if (token <= last) return
            lastCommittedTokens[scope] = token
            store.save(articleId, versionId, pageId)
        }
    }

    fun clear(articleId: Long, versionId: Long) {
        if (articleId <= 0L || versionId <= 0L) return
        synchronized(lock) {
            val scope = store.scopeKey(articleId, versionId)
            val floor = maxOf(lastCommittedTokens[scope] ?: 0L, sequence.get())
            lastCommittedTokens[scope] = floor
            store.clear(articleId, versionId)
        }
    }
}

class LocalStoryProgressStore(
    context: Context,
    private val apiBase: () -> String,
) : StoryProgressStore {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override fun scopeKey(articleId: Long, versionId: Long): String =
        storyProgressKey(apiBase(), articleId, versionId)

    override fun get(articleId: Long, versionId: Long): Long? {
        if (articleId <= 0L || versionId <= 0L) return null
        val raw = prefs.getString(storyProgressKey(apiBase(), articleId, versionId), null) ?: return null
        return raw.toLongOrNull()?.takeIf { it > 0L }
    }

    override fun save(articleId: Long, versionId: Long, pageId: Long) {
        if (articleId <= 0L || versionId <= 0L || pageId <= 0L) return
        // 异步写入，避免在主线程同步等待磁盘 IO
        prefs.edit().putString(storyProgressKey(apiBase(), articleId, versionId), pageId.toString()).apply()
    }

    override fun clear(articleId: Long, versionId: Long) {
        if (articleId <= 0L || versionId <= 0L) return
        prefs.edit().remove(storyProgressKey(apiBase(), articleId, versionId)).apply()
    }

    private companion object {
        const val PREFS_NAME = "story_progress"
    }
}
