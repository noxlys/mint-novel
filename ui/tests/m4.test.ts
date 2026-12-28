import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getBookDetail,
  getBookMallTags,
  getBooks,
  getBookPackages,
  getEveryBook,
  getEveryArticle,
  getMyDoneArticles,
  getTags,
} from '../src/api/book'
import { addBookshelfBook } from '../src/api/shelf'
import { getArticleData } from '../src/api/reader'
import { getStoryBookDetail } from '../src/api/story'
import { getSettings, submitSetting } from '../src/api/user'

function stubFetch(data: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 1, message: 'success', data }),
    }),
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('book api (M4)', () => {
  it('normalizes get_books array and page object shapes', async () => {
    stubFetch([
      {
        book_id: 101,
        name: 'The Gift of the Magi',
        name_cn: '麦琪的礼物',
        author: '欧·亨利',
        tags: ['小说'],
      },
    ])
    const fromArray = await getBooks()
    expect(fromArray.pageItems[0]).toMatchObject({
      bookId: 101,
      titleCn: '麦琪的礼物',
      author: '欧·亨利',
    })
    expect(fromArray.pageOver).toBe(true)

    stubFetch({ page_items: [{ book_id: 102, name_cn: '快乐王子' }], page_over: false })
    const fromObject = await getBooks()
    expect(fromObject.pageItems).toHaveLength(1)
    expect(fromObject.pageOver).toBe(false)
  })

  it('follows book and article cursors, page numbers and a repeated final page', async () => {
    const urls: URL[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const parsed = new URL(url)
      urls.push(parsed)
      const q = parsed.searchParams
      const pack = parsed.pathname.endsWith('/get_book_packages')
      const first = pack ? q.get('page') === '1' : !q.has('last_book_id') && !q.has('last_article_id')
      const id = first ? 22 : 11
      const data = { page_items: [{ book_id: id, article_id: id, pack_id: id }], page_over: !first && !pack }
      return { ok: true, json: async () => ({ code: 1, data }) }
    }))
    expect((await getEveryBook()).pageItems.map((i) => i.bookId)).toEqual([22, 11])
    expect(urls[1].searchParams.get('last_book_id')).toBe('22')
    expect((await getEveryArticle('轨道')).pageItems.map((i) => i.articleId)).toEqual([22, 11])
    expect(urls[3].searchParams.get('last_article_id')).toBe('22')
    expect(urls[3].searchParams.get('keyword')).toBe('轨道')
    expect((await getBookPackages()).map((i) => i.packageId)).toEqual([22, 11])
    expect(urls.slice(4).map((url) => url.searchParams.get('page'))).toEqual(['1', '2', '3'])
  })

  it('maps book detail chapters', async () => {
    stubFetch({
      book_id: 103,
      book_version_id: 103,
      name: "Aesop's Fables",
      name_cn: '伊索寓言',
      author: '伊索',
      reading_mode: 0,
      tags: ['寓言'],
      is_in_bookshelf: true,
      chapter_simple_info: [
        { chapter_id: 1005, chapter_num: 1, chapter_title: 'The Fox', chapter_title_cn: '狐狸', words_count: 51, is_online: 1 },
      ],
    })
    const detail = await getBookDetail(103)
    expect(detail?.readingMode).toBe(0)
    expect(detail?.isInBookshelf).toBe(true)
    expect(detail?.chapters[0]).toMatchObject({ chapterId: 1005, titleCn: '狐狸', wordsCount: 51 })
  })

  it('uses local chapter availability for older servers and preserves locked books', async () => {
    const book = {
      book_id: 101, readable: true, buy_status: 1, chapter_count: 7,
      chapter_simple_info: [{ chapter_id: 13, is_online: 0 }, { chapter_id: 14, is_online: 1 }],
    }
    stubFetch(book)
    const detail = await getBookDetail(101)
    expect(detail?.chapterCount).toBe(2)
    expect(detail?.chapters.filter((c) => c.isOnline)).toHaveLength(2)
    expect((await getStoryBookDetail(101))?.chapters.filter((c) => c.isOnline)).toHaveLength(2)
    stubFetch({ book, id: 13 })
    expect((await getArticleData({ article_id: 13 }))?.book?.chapters.filter((c) => c.isOnline)).toHaveLength(2)
    stubFetch({ ...book, readable: false })
    expect((await getBookDetail(101))?.chapters.some((c) => c.isOnline)).toBe(false)
    stubFetch({ chapter_simple_info: book.chapter_simple_info })
    expect((await getBookDetail(101))?.chapters.map((c) => c.isOnline)).toEqual([false, true])
  })

  it('normalizes tags from array and page_items', async () => {
    stubFetch([{ id: 1, name: '小说' }])
    expect(await getTags()).toEqual([{ id: '1', name: '小说' }])

    stubFetch({ page_items: [{ id: '寓言', name: '寓言' }] })
    expect(await getBookMallTags()).toEqual([{ id: '寓言', name: '寓言' }])
  })

  it('maps done articles response', async () => {
    stubFetch({
      total_count: 1,
      page_items: [{ article_id: 1005, book_id: 103, title: 'The Fox', title_cn: '狐狸和乌鸦' }],
      page_over: true,
    })
    const data = await getMyDoneArticles()
    expect(data.totalCount).toBe(1)
    expect(data.pageItems[0]).toMatchObject({ articleId: 1005, titleCn: '狐狸和乌鸦' })
  })
})

describe('shelf & settings api (M4)', () => {
  it('sends collectable_id as query for add_bookshelf/books', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 1, message: 'success', data: {} }),
    })
    vi.stubGlobal('fetch', fetchMock)
    await addBookshelfBook(103)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('add_bookshelf/books')
    expect(String(url)).toContain('collectable_id=103')
    expect(init.method).toBe('POST')
  })

  it('maps settings and posts submit_setting body', async () => {
    stubFetch([{ button_name: '提醒', button_status: 1, setting_detail: '每日提醒' }])
    expect(await getSettings()).toEqual([
      { buttonName: '提醒', buttonStatus: 1, settingDetail: '每日提醒' },
    ])

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ code: 1, message: 'success', data: {} }),
    })
    vi.stubGlobal('fetch', fetchMock)
    await submitSetting({ buttonName: '提醒', buttonStatus: 0, settingDetail: '每日提醒' })
    const init = fetchMock.mock.calls[0][1]
    expect(JSON.parse(init.body)).toEqual({
      button_name: '提醒',
      button_status: 0,
      setting_detail: '每日提醒',
    })
  })
})
