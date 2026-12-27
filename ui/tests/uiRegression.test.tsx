import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import SearchPage from '../src/pages/SearchPage/SearchPage'
import SettingPage from '../src/pages/SettingPage/SettingPage'

afterEach(() => {
  cleanup()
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

it('releases focus on search submission and keeps the results when refocused', async () => {
  const user = userEvent.setup()
  const client = new QueryClient()
  client.setQueryData(['search', 'books'], { pageItems: [] })
  client.setQueryData(['search', 'articles'], {
    pageItems: [{ articleId: 1005, title: 'The Fox and the Crow', titleCn: '狐狸和乌鸦', tags: [], author: '伊索' }],
  })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><SearchPage /></MemoryRouter>
    </QueryClientProvider>,
  )
  const field = screen.getByRole('searchbox')
  await user.type(field, 'fox{Enter}')
  expect(field).not.toHaveFocus()
  await user.click(field)
  expect(field).toHaveValue('fox')
  expect(screen.getByText('The Fox and the Crow')).toBeVisible()
})
