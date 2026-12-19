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
}

internal fun storyProgressKey(serviceBase: String, articleId: Long, versionId: Long): String {
    val service = serviceBase.trim().trimEnd('/')
    return "$service|$articleId|$versionId"
}

/**
 * 按请求先后顺序保护设备进度写入：
 * - 每次 record_node 请求开始时 begin() 取一个递增 token；
 * - 只有 token 仍是最新时 commit 才写入，旧响应迟到不会覆盖后续页；
 * - 重玩成功调用 clear()，同时让所有在途旧响应失效，避免其迟到覆盖重玩后的进度。
 */
internal class StoryProgressWriter(private val store: StoryProgressStore) {
    private val sequence = AtomicLong(0L)

    fun begin(): Long = sequence.incrementAndGet()

    fun commit(token: Long, articleId: Long, versionId: Long, pageId: Long) {
        if (sequence.get() == token) {
            store.save(articleId, versionId, pageId)
        }
    }

    fun clear(articleId: Long, versionId: Long) {
        sequence.incrementAndGet()
        store.clear(articleId, versionId)
    }
}

class LocalStoryProgressStore(
    context: Context,
    private val apiBase: () -> String,
) : StoryProgressStore {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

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
