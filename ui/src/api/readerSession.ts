import { native } from '../lib/native'

interface Credential {
  token: string
  readerId: number
}

interface Pending {
  resolve: (data: unknown) => void
  reject: (error: Error) => void
  timeout: number
}

let enabled = false
let nextId = 0
let portReady: Promise<MessagePort> | undefined
let androidScope = ''
const pending = new Map<number, Pending>()
const sessions = new Map<string, Promise<Credential | null>>()
const prefix = 'mint-reader-v1:'

/** Installed before React renders. Android transfers a port only to the bundled top-level document. */
export function initializeReader() {
  if (enabled) return
  enabled = true
  if (!window.__MINT_NATIVE_API__) {
    window.addEventListener('storage', (event) => {
      if (event.key === prefix + endpoint() && event.oldValue) window.location.reload()
    })
    return
  }
  portReady = new Promise((resolve) => {
    const receive = (event: MessageEvent) => {
      if (event.data !== 'mint-reader-api' || !event.ports[0]) return
      window.removeEventListener('message', receive)
      const port = event.ports[0]
      port.onmessage = (message) => {
        const reply = JSON.parse(message.data)
        const waiting = pending.get(reply.id)
        if (!waiting) return
        pending.delete(reply.id)
        window.clearTimeout(waiting.timeout)
        if (reply.scope) androidScope = reply.scope
        if (reply.error) {
          waiting.reject(new Error(reply.error))
          if (reply.deviceInvalid === true) window.location.reload()
        } else waiting.resolve(reply.data)
      }
      resolve(port)
    }
    window.addEventListener('message', receive)
  })
}

export function nativeRequest<T>(action: string, query: unknown, body: unknown): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const id = ++nextId
    const timeout = window.setTimeout(() => {
      pending.delete(id)
      reject(new Error('阅读服务响应超时，请重试'))
    }, 60_000)
    pending.set(id, { resolve: (value) => resolve(value as T | null), reject, timeout })
    void portReady?.then((port) => {
      if (pending.has(id)) port.postMessage(JSON.stringify({ id, action, query, body }))
    })
  })
}

function endpoint() {
  return new URL(native.apiBase() || '/', window.location.origin).href.replace(/\/+$/, '')
}

function saved(base: string): Credential | null {
  const raw = localStorage.getItem(prefix + base)
  if (!raw) return null
  const data = JSON.parse(raw)
  if (!valid(data)) throw new Error('本机阅读凭证损坏')
  return data
}

function valid(value: unknown): value is Credential {
  const item = value as Partial<Credential> | undefined
  return typeof item?.token === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(item.token) &&
    typeof item.readerId === 'number' && Number.isSafeInteger(item.readerId) && item.readerId > 0
}

function trusted(url: URL) {
  return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
}

async function establish(base: string): Promise<Credential | null> {
  const existing = saved(base)
  if (existing) return existing
  const response = await fetch(base + '/api/ireading/new_reading/reader/session', {
    method: 'POST', redirect: 'error', credentials: 'omit',
    headers: { 'Content-Type': 'application/json' }, body: '{}',
  })
  const result = response.ok ? await response.json() : null
  // Legacy SQLite has no device endpoint. A failed network request or an
  // invalid session must never turn a private write into a shared write.
  if ((response.status === 404 || (result?.code === 1 && result.data === null)) &&
      new URL(base).hostname !== '193.112.22.24') return null
  if (!valid(result?.data)) throw new Error('无法建立阅读身份，请重试')
  const credential = saved(base) ?? result.data
  localStorage.setItem(prefix + base, JSON.stringify(credential))
  return credential
}

export async function browserCredential(base: string) {
  if (!enabled || window.__MINT_NATIVE_API__) return null
  if (!trusted(new URL(base)) || !trusted(new URL(window.location.href))) return null
  if (!sessions.has(base)) {
    const create = () => establish(base)
    const result = navigator.locks ? navigator.locks.request(prefix + base, create) : create()
    sessions.set(base, result.catch((error) => {
      sessions.delete(base)
      throw error
    }))
  }
  return sessions.get(base)
}

export function isCurrentReader(base: string, credential: Credential) {
  const current = saved(base)
  return current?.token === credential.token && current.readerId === credential.readerId && endpoint() === base
}

export function updateReader(base: string, credential: Credential, id: number | null) {
  if (!isCurrentReader(base, credential) || credential.readerId === id) return
  if (id === null) {
    sessions.delete(base)
    localStorage.removeItem(prefix + base)
    window.location.reload()
  } else if (Number.isSafeInteger(id) && id > 0) {
    const next = { token: credential.token, readerId: id }
    localStorage.setItem(prefix + base, JSON.stringify(next))
    sessions.set(base, Promise.resolve(next))
  }
}

export function readerScope() {
  if (!enabled) return ''
  if (window.__MINT_NATIVE_API__) return androidScope
  const base = endpoint()
  const readerId = saved(base)?.readerId
  return readerId ? base + '#reader=' + readerId : ''
}
