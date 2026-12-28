import { native } from '../lib/native'
import { readerScope } from '../api/readerSession'

/**
 * 设备上的互动小说已确认进度：
 * - 只在 record_node 请求成功后写入（服务端已确认访问该页）；
 * - 按服务（apiBase）+ 章节（articleId）+ 版本（versionId）隔离；
 * - 服务端 path_detail 没有有效 pathNodes 时兜底，重玩成功时清理。
 */
const PREFIX = 'mint-story-progress'

function serviceKey(): string {
  return readerScope() || (native.apiBase() || '').trim().replace(/\/+$/, '')
}

function storageKey(articleId: number, versionId: number): string {
  return `${PREFIX}:${encodeURIComponent(serviceKey())}:${articleId}:${versionId}`
}

export function getSavedStoryProgress(articleId: number, versionId: number): number | null {
  if (!(articleId > 0) || !(versionId > 0)) return null
  try {
    const raw = window.localStorage.getItem(storageKey(articleId, versionId))
    if (!raw) return null
    const pageId = Number(raw)
    return Number.isFinite(pageId) && pageId > 0 ? pageId : null
  } catch {
    return null
  }
}

export function saveStoryProgress(articleId: number, versionId: number, pageId: number): void {
  if (!(articleId > 0) || !(versionId > 0) || !(pageId > 0)) return
  try {
    window.localStorage.setItem(storageKey(articleId, versionId), String(pageId))
  } catch {
    // 隐私模式或存储不可用时忽略，不影响主流程
  }
}

export function clearStoryProgress(articleId: number, versionId: number): void {
  if (!(articleId > 0) || !(versionId > 0)) return
  try {
    window.localStorage.removeItem(storageKey(articleId, versionId))
  } catch {
    // ignore
  }
}

/**
 * 按「服务 + 章节 + 版本」共享的进度写入协调状态（与 Kotlin StoryProgressWriter 一致）：
 * - token 由模块级递增序列生成，跨 writer 实例（关闭再打开章节）也保持先后顺序；
 * - commit() 只有 token 大于该 scope 已提交的 token 才写入，旧实例迟到响应不会覆盖新进度；
 * - clear() 在重玩成功后把该 scope 的 token 下界抬到当前序列，使所有在途旧响应失效，
 *   同时清除旧进度；之后新 begin() 的 token 更大，可正常保存。
 */
const progressTokenSequence = { value: 0 }
const lastCommittedTokens = new Map<string, number>()

export class StoryProgressWriter {
  begin(): number {
    progressTokenSequence.value += 1
    return progressTokenSequence.value
  }

  commit(token: number, articleId: number, versionId: number, pageId: number): void {
    if (!(articleId > 0) || !(versionId > 0) || !(pageId > 0)) return
    const scope = storageKey(articleId, versionId)
    const last = lastCommittedTokens.get(scope) ?? 0
    if (token <= last) return
    lastCommittedTokens.set(scope, token)
    saveStoryProgress(articleId, versionId, pageId)
  }

  clear(articleId: number, versionId: number): void {
    if (!(articleId > 0) || !(versionId > 0)) return
    const scope = storageKey(articleId, versionId)
    const floor = Math.max(lastCommittedTokens.get(scope) ?? 0, progressTokenSequence.value)
    lastCommittedTokens.set(scope, floor)
    clearStoryProgress(articleId, versionId)
  }
}
