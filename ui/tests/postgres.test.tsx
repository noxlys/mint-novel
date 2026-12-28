import { initializeReader } from '../src/api/readerSession'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { request } from '../src/api/client'
import {
  addNote, delNote, getArticleData, getMyNotes, queryWordDict, recordLookup,
  submitArticleAnswer, submitArticleDone, updateReadingTime,
} from '../src/api/reader'
import { getMyBookshelf } from '../src/api/shelf'
import { getStoryEndings, getStoryPathDetail } from '../src/api/story'
import { getUserStatData } from '../src/api/user'
import { addStarWord, delStarWord, getStarWords } from '../src/api/words'
import { useBookDetailPage } from '../src/pages/BookDetailPage/useBookDetailPage'
import { useStoryStagePage } from '../src/pages/StoryStagePage/useStoryStagePage'

const base = process.env.MINT_TEST_API_BASE

// Run via server's test:web command, never against a configured reader account.
it.runIf(base)('reads, writes and replays against a disposable PostgreSQL backend', async () => {
  expect(base).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
  window.__READER_API_BASE__ = base
  initializeReader()
  await request('reader/accept', { method: 'POST', body: { code: process.env.MINT_TEST_PAIR_CODE } })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )
  try {
    const book = renderHook(() => useBookDetailPage(101), { wrapper })
    try {
      await waitFor(() => expect(book.result.current.bookQuery.data?.bookId).toBe(101))
      await act(async () => { await book.result.current.addShelf.mutateAsync() })
      await waitFor(() => expect(book.result.current.isInBookshelf).toBe(true))
      expect((await getMyBookshelf()).pageItems.some((b) => b.bookId === 101)).toBe(true)
      await act(async () => { await book.result.current.removeShelf.mutateAsync() })
      await waitFor(() => expect(book.result.current.isInBookshelf).toBe(false))
      expect((await getMyBookshelf()).pageItems.some((b) => b.bookId === 101)).toBe(false)
    } finally {
      book.unmount()
    }
    const article = await getArticleData({ article_id: 1001, book_id: 101 })
    expect(article?.problems).toHaveLength(2)
    const orbit = await queryWordDict('Orbit’s,')
    expect(orbit).toMatchObject({ isValid: true, phonetic: '/ɔːbɪt/' })
    expect(orbit.means.map((m) => m.means)).toEqual(['轨道', '绕行'])
    const phrase = await queryWordDict('Look   up!')
    expect(phrase.means.map((m) => m.means)).toEqual(['抬头看', '查阅'])
    const word = await queryWordDict('dollar')
    expect(word.isValid).toBe(true)
    await recordLookup(1001, word.word)
    await addStarWord({ ...word, articleId: 1001 })
    expect((await getArticleData({ article_id: 1001 }))?.userStarWords).toEqual(['dollar'])
    const stats = await request<{ read_stat: { star_words_count: number; word_searched_count: number } }>(
      'get_article_read_result', { query: { article_id: 1001 } },
    )
    expect(stats?.read_stat).toMatchObject({ star_words_count: 1, word_searched_count: 1 })
    await delStarWord(word.word)
    expect((await getStarWords()).starWordsCount).toBe(0)
    await submitArticleAnswer({
      article_id: 1001,
      answers: article!.problems.map((q) => ({ id: q.id, answer: q.options.findIndex((o) => o.isRight) })),
    })
    expect((await getArticleData({ article_id: 1001 }))?.savedAnswers).toEqual({ 41: 0, 72: 1 })
    for (let i = 0; i < 101; ++i) await addNote({ article_id: 1001, content: '笔记 ' + i })
    const notes = await getMyNotes()
    expect(notes).toHaveLength(101)
    expect(notes.at(-1)?.content).toBe('笔记 0')
    await delNote(notes[0].id)
    expect(await getMyNotes()).toHaveLength(100)
    await updateReadingTime(1001, 120)
    await submitArticleDone(1001)
    expect((await getUserStatData()).totalReadMinutes).toBe(2)

    const { result, unmount } = renderHook(() => useStoryStagePage(3001, 201, null), { wrapper })
    const atPage = (id: number) =>
      waitFor(() => expect(result.current.currentPage?.id).toBe(id), { timeout: 5000 })
    try {
      await atPage(42725)
      for (const index of [0, 1]) {
        if (index === 1) {
          await act(async () => { await result.current.replay.mutateAsync() })
          await atPage(42725)
          await waitFor(() => expect(result.current.versionId).toBe(2))
        }
        act(() => result.current.advanceItemOrPage())
        await atPage(42726)
        act(() => result.current.handleAdvance())
        const choice = result.current.currentItem
        if (choice?.kind !== 'choice') throw new Error('Expected the choice after narration')
        act(() => result.current.handleChooseOption(choice.options[index]))
        await atPage(42727 + index)
        act(() => result.current.handleContinueAfterEnding())
        await waitFor(() => expect(result.current.showSummary).toBe(true))
        expect((await getStoryPathDetail(3001, index + 1)).storyPath.isComplete).toBe(true)
      }
      expect((await getStoryPathDetail(3001, 1)).storyPath.resumePageId).toBe(42727)
      expect((await getStoryEndings(201, 2)).endings).toHaveLength(2)
    } finally {
      unmount()
    }
  } finally {
    client.clear()
    delete window.__READER_API_BASE__
  }
}, 30000)
