import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import BookMallPage from '../src/pages/BookMallPage/BookMallPage'
import SearchPage from '../src/pages/SearchPage/SearchPage'
import SettingPage from '../src/pages/SettingPage/SettingPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.title = ''
})

it('shows the application name from the web entry point in Settings', () => {
  document.title = '彗星英语'
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(['settings'], [])
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><SettingPage /></MemoryRouter>
    </QueryClientProvider>,
  )
  expect(screen.getByText('应用名称').parentElement).toHaveTextContent(document.title)
})

it('filters later books while a failed package page can be retried independently', async () => {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let bookCalls = 0
  let failSecondPackagePage = true
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const { pathname, searchParams } = new URL(url)
    const page = (page_items: unknown[], page_over = true) => ({
      ok: true, json: async () => ({ code: 1, data: { page_items, page_over } }),
    })
    if (pathname.endsWith('/get_books')) {
      bookCalls++
      return searchParams.get('last_book_id') === '102'
        ? page([{ book_id: 101, name: 'Stars', name_cn: '第二页读本', tags: ['astronomy'] }])
        : page([{ book_id: 102, name: 'Rivers', name_cn: '首页读本', tags: ['nature'] }], false)
    }
    if (pathname.endsWith('/get_book_packages')) {
      if (searchParams.get('page') === '1') return page([{ pack_id: 11, name: '首页精选' }], false)
      if (failSecondPackagePage) return { ok: false, status: 503 }
      return page([{ pack_id: 12, name: '第二页精选', book_count: 7 }])
    }
    return page([])
  }))
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/book-mall?tags=astronomy']}><BookMallPage /></MemoryRouter>
    </QueryClientProvider>,
  )
  expect(await screen.findByText('第二页读本')).toBeVisible()
  expect(screen.queryByText('首页读本')).not.toBeInTheDocument()
  expect(await screen.findByRole('alert')).toHaveTextContent('书单加载失败')
  failSecondPackagePage = false
  await user.click(screen.getByRole('button', { name: '重试' }))
  expect(await screen.findByText('第二页精选')).toBeVisible()
  expect(screen.getByText('7 本')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '全部' }))
  expect(screen.getByText('首页读本')).toBeVisible()
  expect(bookCalls).toBe(2)
})

it('shows books while article search is pending and only retries the failed search', async () => {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let books = 0
  let articles = 0
  let failSearch!: () => void
  const pending = new Promise<void>((resolve) => { failSearch = resolve })
  const page = (page_items: unknown[]) => ({
    ok: true, json: async () => ({ code: 1, data: { page_items, page_over: true } }),
  })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (new URL(url).pathname.endsWith('/get_books')) {
      books++
      return page([{ book_id: 101, name: 'Stars', name_cn: '星空读本' }])
    }
    if (++articles === 1) {
      await pending
      return { ok: false, status: 503 }
    }
    return page([{ article_id: 1005, title: 'Stars at night', title_cn: '夜空中的星星' }])
  }))
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/search?keyword=Stars']}><SearchPage /></MemoryRouter>
    </QueryClientProvider>,
  )
  expect(await screen.findByText('星空读本')).toBeVisible()
  failSearch()
  expect(await screen.findByRole('alert')).toHaveTextContent('文章搜索失败')
  expect(screen.getByText('星空读本')).toBeVisible()
  await user.click(screen.getByRole('button', { name: '重新加载' }))
  expect(await screen.findByText('夜空中的星星')).toBeVisible()
  expect(screen.getByText('星空读本')).toBeVisible()
  expect(books).toBe(1)
  expect(articles).toBe(2)
})

it('releases focus on search submission and keeps the results when refocused', async () => {
  const user = userEvent.setup()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const fetcher = vi.fn(async (url: string) => {
    const query = new URL(url).searchParams
    const items = query.get('keyword') === 'fox'
      ? [{ article_id: 1005, title: 'The Fox and the Crow', title_cn: '狐狸和乌鸦', tags: [], author: '伊索' }]
      : []
    return { ok: true, json: async () => ({ code: 1, data: { page_items: items, page_over: true } }) }
  })
  vi.stubGlobal('fetch', fetcher)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><SearchPage /></MemoryRouter>
    </QueryClientProvider>,
  )
  const field = screen.getByRole('searchbox')
  await user.type(field, 'fox')
  expect(fetcher).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  expect(field).not.toHaveFocus()
  expect(await screen.findByText('The Fox and the Crow')).toBeVisible()
  await user.click(field)
  expect(field).toHaveValue('fox')
  expect(screen.getByText('The Fox and the Crow')).toBeVisible()
  expect(fetcher).toHaveBeenCalledTimes(2)
})
