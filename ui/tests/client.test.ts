import { afterEach, describe, expect, it, vi } from 'vitest'
import { assetUrl, request } from '../src/api/client'

describe('assetUrl', () => {
  it('rewrites legacy /h5/static/ prefix to /static/', () => {
    expect(assetUrl('/h5/static/cover/101.svg')).toBe('/static/cover/101.svg')
  })

  it('keeps absolute urls untouched', () => {
    expect(assetUrl('https://example.com/a.png')).toBe('https://example.com/a.png')
  })
})

describe('request', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    delete window.__READER_API_BASE__
    delete window.__MINT_API_BASE__
  })

  it('prefers __READER_API_BASE__ over legacy __MINT_API_BASE__', async () => {
    window.__MINT_API_BASE__ = 'http://legacy.example'
    window.__READER_API_BASE__ = 'http://reader.example'
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 1, message: 'success', data: null }),
    })
    vi.stubGlobal('fetch', fetchMock)
    await request('get_user_info')
    expect(String(fetchMock.mock.calls[0][0])).toContain('http://reader.example/api/')
  })

  it('returns data on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ code: 1, message: 'success', data: { a: 1 } }),
      }),
    )
    await expect(request<{ a: number }>('get_user_info')).resolves.toEqual({ a: 1 })
  })

  it('returns null when backend returns data: null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ code: 1, message: 'success', data: null }),
      }),
    )
    await expect(request('not_implemented')).resolves.toBeNull()
  })

  it('throws with message when code !== 1', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ code: 0, message: 'bad request', data: null }),
      }),
    )
    await expect(request('bad_action')).rejects.toThrow('bad request')
  })
})
