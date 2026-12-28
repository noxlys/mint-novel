import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import StoryCataloguePage from '../src/pages/StoryCataloguePage/StoryCataloguePage'
import '../src/styles/global.css'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderCatalogue(id: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/interactive-fiction/catalogue/' + id]}>
        <Routes>
          <Route path="/interactive-fiction/catalogue/:bookId" element={<StoryCataloguePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it.each(['0', '-1', 'abc', '1.5', 'Infinity', '1e2', '9007199254740993'])(
  'shows the missing story without requesting an invalid catalogue id (%s)',
  (id) => {
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    renderCatalogue(id)
    expect(screen.getByText('互动小说不存在')).toBeVisible()
    expect(screen.getByRole('button', { name: '返回' })).toBeVisible()
    expect(request).not.toHaveBeenCalled()
  },
)

it('waits for a valid catalogue query before showing a missing story', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ code: 1, data: null }))
  renderCatalogue('999')
  expect(screen.queryByText('互动小说不存在')).not.toBeInTheDocument()
  expect(await screen.findByText('互动小说不存在')).toBeVisible()
})

it('keeps request errors distinct from a missing story', async () => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
  renderCatalogue('201')
  expect(await screen.findByText('加载失败')).toBeVisible()
  expect(screen.queryByText('互动小说不存在')).not.toBeInTheDocument()
})

it('resumes a cross-chapter entry without nodes and keeps a manual chapter selection', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const route = new URL(url)
    const action = route.pathname.split('/').pop() ?? ''
    const second = route.searchParams.get('articleId') === '8102'
    const payload: Record<string, unknown> = {
      get_book_info: {
        name_cn: '渡口',
        chapter_simple_info: [
          { chapter_id: 8101, chapter_num: 1, chapter_title_cn: '起航', is_online: true },
          { chapter_id: 8102, chapter_num: 2, chapter_title_cn: '远方', is_online: true },
        ],
      },
      version_list: { activeVersionId: 2, versions: [{ versionId: 2, name: '重塑版', resumeArticleId: 8102 }] },
      path_detail: {
        pathNodes: [],
        storyPath: { isComplete: false, hasProgress: second, resumePageId: second ? 202 : 101 },
      },
    }
    return Response.json({ code: 1, data: payload[action] ?? null })
  })
  const user = userEvent.setup()
  renderCatalogue('902')
  expect(await screen.findByText('远方')).toBeVisible()
  expect(await screen.findByRole('button', { name: '继续故事' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: '上一章' }))
  expect(await screen.findByText('起航')).toBeVisible()
  expect(await screen.findByRole('button', { name: '进入故事' })).toBeVisible()
})

it.each([
  ['初次记忆版', '选择版本'],
  ['结局', '结局收集'],
])('keeps the %s sheet title readable on its light background', async (button, title) => {
  vi.stubGlobal('fetch', async (url: string) => {
    const action = new URL(url).pathname.split('/').pop() ?? ''
    const data: Record<string, unknown> = {
      get_book_info: {
        name_cn: '守灯人',
        chapter_simple_info: [{ chapter_id: 3001, chapter_num: 1, is_online: true }],
      },
      version_list: { versions: [{ versionId: 1, name: '初次记忆版' }] },
    }
    return Response.json({ code: 1, data: data[action] ?? null })
  })
  const user = userEvent.setup()
  renderCatalogue('201')
  const book = await screen.findByRole('heading', { name: '守灯人' })
  expect(getComputedStyle(book).color).toBe('rgb(242, 244, 245)')
  await user.click(await screen.findByRole('button', { name: button }))
  const sheet = screen.getByRole('dialog', { name: title })
  expect(getComputedStyle(sheet).backgroundColor).toBe('rgb(255, 255, 255)')
  expect(getComputedStyle(within(sheet).getByText(title)).color).toBe('rgb(40, 40, 40)')
})
