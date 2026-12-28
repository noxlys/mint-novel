import { expect, it } from 'vitest'
import {
  getBookDetail, getBookPackageInfo, getBookPackages, getEveryArticle, getEveryBook,
} from '../src/api/book'
import { getArticleData, queryWordDict } from '../src/api/reader'
import { getStoryArticle, getStoryBookDetail, getStoryBooks } from '../src/api/story'

const base = process.env.MINT_LIBRARY_API_BASE

// Read only. The 2026-12-17 library is never included in the client or CI fixtures.
it.runIf(base)('maps the complete book catalog, late chapters and full dictionary', async () => {
  expect(base === 'https://193.112.22.24/mint' || /^http:\/\/127\.0\.0\.1:\d+$/.test(base!)).toBe(true)
  window.__READER_API_BASE__ = base
  try {
    const books = (await getEveryBook()).pageItems
    expect(books).toHaveLength(836)
    expect(books.every((b) => b.bookId > 0 && (b.title || b.titleCn))).toBe(true)
    const interactive = new Set(books.filter((b) => b.readingMode === 1).map((b) => b.bookId))
    expect(interactive.size).toBe(20)
    expect(new Set((await getStoryBooks()).books.map((b) => b.bookId))).toEqual(interactive)
    const packs = await getBookPackages()
    expect(packs).toHaveLength(250)
    const end = packs[packs.length - 1]
    expect(end.bookCount).toBeGreaterThan(0)
    expect((await getBookPackageInfo(end.packageId))?.books).toHaveLength(end.bookCount)

    const book = await getBookDetail(1473)
    expect(book?.chapters).toHaveLength(16)
    expect(book?.chapters.every((ch) => ch.isOnline)).toBe(true)
    expect((await getStoryBookDetail(1473))?.chapters.filter((ch) => ch.isOnline)).toHaveLength(16)
    const last = await getStoryArticle(book!.chapters[15].chapterId)
    expect(last?.pages.some((page) => page.id === last.startPageId)).toBe(true)
    const lesson = await getArticleData({ article_id: 350 })
    expect(lesson?.book?.chapters.some((ch) => ch.chapterId === 350 && ch.isOnline)).toBe(true)
    expect(lesson?.paragraphs.some((p) => p.sentences.some((s) => s.words.length))).toBe(true)
    const keyword = (lesson!.titleCn || lesson!.title).trim()
    expect(keyword).not.toBe('')
    expect((await getEveryArticle(keyword)).pageItems.some((a) => a.articleId === 350)).toBe(true)
    const entry = await queryWordDict('Meticulous')
    expect(entry.isValid && entry.phonetic && entry.means[0]?.means).toBeTruthy()
    expect((await queryWordDict('“Look   up!”')).means.length).toBeGreaterThan(1)
  } finally {
    delete window.__READER_API_BASE__
  }
}, 60000)
