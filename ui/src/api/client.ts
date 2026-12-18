import { native } from '../lib/native'

const API_PREFIX = '/api/ireading/new_reading'

/**
 * 静态资源地址（封面等）。
 * 统一输出同源相对路径 /static/...，避免 https 页面请求 http 图片被 WebView 拦截；
 * 开发环境走 Vite 代理，Android v2 外壳会把 /static/ 代理到 apiBase。
 */
export function assetUrl(path: string): string {
  if (!path) return ''
  if (path.startsWith('data:')) return path
  if (/^https?:\/\//.test(path)) {
    try {
      const url = new URL(path)
      const match = url.pathname.match(/^(?:\/h5)?(\/static\/.*)$/)
      if (!match) return path
      return match[1] + url.search
    } catch {
      return path
    }
  }
  const normalized = path.replace(/^\/h5\/static\//, '/static/')
  return normalized.startsWith('/') ? normalized : `/${normalized}`
}

/** 图片资源在其他接口里可能以相对路径给出 */
export function toAbsoluteUrl(path: string): string {
  return assetUrl(path)
}

export interface ApiEnvelope<T> {
  code: number
  message?: string
  msg?: string
  data: T
}

export class ApiError extends Error {
  readonly action: string

  constructor(message: string, action: string) {
    super(message)
    this.name = 'ApiError'
    this.action = action
  }
}

type QueryValue = string | number | boolean | null | undefined

export interface RequestOptions {
  method?: 'GET' | 'POST'
  query?: Record<string, QueryValue>
  body?: unknown
}

/**
 * 调用后端接口：{apiBase}/api/ireading/new_reading/<action>
 * 返回 envelope.data；data 为 null 时原样返回 null，由领域层兜底为空数据。
 */
export async function request<T>(
  action: string,
  options: RequestOptions = {},
): Promise<T | null> {
  const { method = 'GET', query, body } = options
  const url = new URL(`${native.apiBase()}${API_PREFIX}/${action}`, window.location.origin)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value))
    }
  }

  const init: RequestInit = { method }
  if (method !== 'GET') {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body ?? {})
  }

  let res: Response
  try {
    res = await fetch(url.toString(), init)
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : '网络请求失败', action)
  }
  if (!res.ok) {
    throw new ApiError(`HTTP ${res.status}`, action)
  }
  const envelope = (await res.json()) as ApiEnvelope<T>
  if (envelope.code !== 1) {
    throw new ApiError(envelope.message || envelope.msg || '接口返回异常', action)
  }
  return envelope.data ?? null
}
