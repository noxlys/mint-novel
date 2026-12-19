import { native } from '../lib/native'

/**
 * 设备上的互动小说已确认进度：
 * - 只在 record_node 请求成功后写入（服务端已确认访问该页）；
 * - 按服务（apiBase）+ 章节（articleId）+ 版本（versionId）隔离；
 * - 服务端 path_detail 没有有效 pathNodes 时兜底，重玩成功时清理。
 */
const PREFIX = 'mint-story-progress'

function serviceKey(): string {
  return (native.apiBase() || '').trim().replace(/\/+$/, '')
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
 * 按请求先后顺序保护设备进度写入（与 Kotlin StoryProgressWriter 一致）：
 * - begin() 在 record_node 请求开始时取递增 token；
 * - commit() 只有 token 仍是最新才写入，旧响应迟到不会覆盖后续页；
 * - clear() 在重玩成功后让所有在途旧响应失效并清除旧进度。
 */
export class StoryProgressWriter {
  private sequence = 0

  begin(): number {
    this.sequence += 1
    return this.sequence
  }

  commit(token: number, articleId: number, versionId: number, pageId: number): void {
    if (this.sequence === token) {
      saveStoryProgress(articleId, versionId, pageId)
    }
  }

  clear(articleId: number, versionId: number): void {
    this.sequence += 1
    clearStoryProgress(articleId, versionId)
  }
}
