import { afterEach, describe, expect, it, vi } from 'vitest'

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify({ code: status === 200 ? 1 : status, data }), {
    status, headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  delete window.__READER_API_BASE__
  delete window.__MINT_NATIVE_API__
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('device credentials', () => {
  it('bootstraps once on concurrent reads, scopes storage and never puts the bearer in a URL', async () => {
    window.__READER_API_BASE__ = 'https://books.example/one'
    const count = { issued: 0, reads: 0 }
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      expect(init.redirect).toBe('error')
      expect(init.credentials).toBe('omit')
      expect(url).not.toContain('1'.repeat(43))
      const auth = new Headers(init.headers).get('Authorization')
      if (url.endsWith('/reader/session')) {
        expect(auth).toBeNull()
        const id = ++count.issued
        return reply({ readerId: id, token: String(id).repeat(43) })
      }
      count.reads++
      expect(auth).toBe('Bearer ' + (url.includes('/one/') ? '1' : '2').repeat(43))
      return reply({})
    })
    vi.stubGlobal('fetch', fetcher)
    const session = await import('../src/api/readerSession')
    session.initializeReader()
    const { request } = await import('../src/api/client')
    await Promise.all([request('get_my_notes'), request('get_settings')])
    expect(session.readerScope()).toBe('https://books.example/one#reader=1')
    window.__READER_API_BASE__ = 'https://books.example/two'
    await request('get_settings')
    expect(session.readerScope()).toBe('https://books.example/two#reader=2')
    vi.resetModules()
    ;(await import('../src/api/readerSession')).initializeReader()
    await (await import('../src/api/client')).request('get_my_notes')
    expect(count).toEqual({ issued: 2, reads: 4 })
  })

  it('drops a response from the previous reader even though pairing retains the device token', async () => {
    window.__READER_API_BASE__ = 'https://books.example'
    const started = Promise.withResolvers<void>()
    const delayed = Promise.withResolvers<Response>()
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/reader/session')) return reply({ readerId: 2, token: 'b'.repeat(43) })
      if (url.endsWith('/reader/accept')) return reply({ readerId: 1, devices: 2 })
      started.resolve()
      return delayed.promise
    })
    const session = await import('../src/api/readerSession')
    session.initializeReader()
    const { request } = await import('../src/api/client')
    const old = request('get_my_notes')
    await started.promise
    await request('reader/accept', { method: 'POST', body: { code: '0123456789ABCDEF' } })
    delayed.resolve(reply({ content: 'previous' }))
    await expect(old).rejects.toThrow('阅读身份已切换')
    expect(session.readerScope()).toBe('https://books.example#reader=1')
  })

  it('retains its original device through maintenance and a gateway 401 without resending writes', async () => {
    window.__READER_API_BASE__ = 'https://books.example'
    let issued = 0
    let calls = 0
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.endsWith('/reader/session')) {
        issued++
        return reply({ readerId: 9, token: 'c'.repeat(43) })
      }
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + 'c'.repeat(43))
      calls++
      if (calls === 1) return reply(null, 503)
      if (calls === 2) return new Response('gateway', { status: 401 })
      if (calls === 3) return reply(null, 401)
      return reply({ readerId: 9, devices: 1 })
    })
    const session = await import('../src/api/readerSession')
    session.initializeReader()
    const { request } = await import('../src/api/client')
    for (let i = 0; i < 3; i++) {
      await expect(request('add_note', { method: 'POST', body: { content: 'memo' } })).rejects.toThrow()
      expect(session.readerScope()).toBe('https://books.example#reader=9')
    }
    vi.resetModules()
    ;(await import('../src/api/readerSession')).initializeReader()
    await (await import('../src/api/client')).request('reader/status')
    expect({ issued, calls }).toEqual({ issued: 1, calls: 4 })
  })

  it('keeps the same device after a pairing conflict and never replays the old write', async () => {
    window.__READER_API_BASE__ = 'https://books.example'
    const token = 'p'.repeat(43)
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push(url.slice(url.lastIndexOf('/') + 1))
      if (url.endsWith('/reader/session')) return reply({ readerId: 2, token })
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + token)
      if (url.endsWith('/reader/status')) return reply({ readerId: 1, devices: 2 })
      return reply(null, 409)
    })
    const original = await import('../src/api/readerSession')
    original.initializeReader()
    const { request } = await import('../src/api/client')
    await expect(request('add_note', { method: 'POST', body: { content: 'private' } })).rejects.toThrow()
    vi.resetModules()
    const restored = await import('../src/api/readerSession')
    restored.initializeReader()
    await (await import('../src/api/client')).request('reader/status')
    expect(restored.readerScope()).toBe('https://books.example#reader=1')
    expect(calls).toEqual(['session', 'add_note', 'status'])
  })

  it('does not submit data if creating a session failed or an action leaves the API', async () => {
    window.__READER_API_BASE__ = 'https://books.example'
    const fetcher = vi.fn(async () => reply(null, 503))
    vi.stubGlobal('fetch', fetcher)
    ;(await import('../src/api/readerSession')).initializeReader()
    const { request } = await import('../src/api/client')
    await expect(request('add_note', { method: 'POST', body: { content: 'private' } })).rejects.toThrow()
    await expect(request('../outside')).rejects.toThrow()
    await expect(request('reader/session')).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(fetcher.mock.calls)).not.toContain('private')
  })

  it('sends Android requests over the page port and never stores or fetches a credential in JS', async () => {
    window.__MINT_NATIVE_API__ = true
    window.__READER_API_BASE__ = 'https://books.example'
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    const session = await import('../src/api/readerSession')
    session.initializeReader()
    const { request } = await import('../src/api/client')
    const pending = request('add_note', { method: 'POST', body: { content: 'memo' } })
    const port = {
      onmessage: (_message: { data: string }) => {},
      postMessage(text: string) {
        const sent = JSON.parse(text)
        expect(sent).toEqual({ id: 1, action: 'add_note', body: { content: 'memo' } })
        this.onmessage({ data: JSON.stringify({ id: sent.id, scope: 'https://books.example#reader=8', data: { cid: 7 } }) })
      },
    }
    const event = new MessageEvent('message', { data: 'mint-reader-api' })
    Object.defineProperty(event, 'ports', { value: [port] })
    window.dispatchEvent(event)
    expect(await pending).toEqual({ cid: 7 })
    expect(session.readerScope()).toBe('https://books.example#reader=8')
    expect(fetcher).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })
})
