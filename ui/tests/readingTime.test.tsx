import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { useReaderPage } from '../src/pages/ReaderPage/useReaderPage'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('reports only visible reading in milliseconds and flushes once on exit', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  let hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  const reports: number[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/update_reading_time')) reports.push(JSON.parse(String(init.body)).reading_time)
    return Response.json({ code: 1, data: {} })
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['article', 1001], { articleId: 1001, userStarWords: [] })
  client.setQueryData(['notes', 1001], [])
  client.setQueryData(['cards', 1001], [])
  const { unmount } = renderHook(() => useReaderPage(1001, 101), {
    wrapper: ({ children }: { children: ReactNode }) =>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(35_000)
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(120_000)
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(7_000)
    window.dispatchEvent(new Event('pagehide'))
  })
  unmount()
  client.clear()
  expect(reports).toEqual([30_000, 5_000, 7_000])
})
