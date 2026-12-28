import { native } from '../lib/native'
import { browserCredential, isCurrentReader, nativeRequest, updateReader } from './readerSession'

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
  if (!/^[a-zA-Z0-9_]+(?:\/[a-zA-Z0-9_]+)*$/.test(action) || action === 'reader/session') {
    throw new ApiError('无效的阅读接口', action)
  }
  if (window.__MINT_NATIVE_API__) {
    return nativeRequest<T>(action, query, method === 'POST' ? body ?? {} : undefined)
  }
  const service = new URL(native.apiBase() || '/', window.location.origin)
  if (service.search || service.hash || service.username || service.password) throw new ApiError('无效的服务地址', action)
  const base = service.href.replace(/\/+$/, '')
  const url = new URL(`${base}${API_PREFIX}/${action}`)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value))
    }
  }

  const credential = await browserCredential(base)
  const headers: Record<string, string> = {}
  if (credential) headers.Authorization = 'Bearer ' + credential.token
  const init: RequestInit = { method, headers, redirect: 'error', credentials: 'omit' }
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body ?? {})
  }

  let res: Response
  try {
    res = await fetch(url.toString(), init)
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : '网络请求失败', action)
  }
  if (!res.ok) {
    const failure = res.status === 401 || action.startsWith('reader/') ? await res.json().catch(() => null) : null
    if (res.status === 401 && credential) {
      if (failure?.reason === 'invalid_device') updateReader(base, credential, null)
      throw new ApiError('暂时无法验证阅读身份，请稍后重试', action)
    }
    if (res.status === 503 && credential) throw new ApiError('阅读服务暂不可用，请稍后重试', action)
    throw new ApiError(failure?.message || `HTTP ${res.status}`, action)
  }
  const envelope = (await res.json()) as ApiEnvelope<T>
  if (credential && !isCurrentReader(base, credential)) {
    throw new ApiError('阅读身份已切换，请刷新', action)
  }
  if (envelope.code !== 1) {
    throw new ApiError(envelope.message || envelope.msg || '接口返回异常', action)
  }
  if (credential && (action === 'reader/accept' || action === 'reader/status')) {
    updateReader(base, credential, Number((envelope.data as { readerId?: number })?.readerId))
  }
  return envelope.data ?? null
}
