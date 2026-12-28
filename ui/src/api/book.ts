import { request } from './client'
import { canOpenChapter, catalogChapterCount } from './chapters'
import { mapArticleBrief, mapBookBrief } from './home'
import type { ArticleBrief, BookBrief } from './types/common'

type Raw = Record<string, unknown>

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function toList<T>(raw: unknown, pick: (r: Raw) => T): T[] {
  if (Array.isArray(raw)) return (raw as Raw[]).map(pick)
  if (raw && typeof raw === 'object') {
    const obj = raw as Raw
    if (Array.isArray(obj.page_items)) return (obj.page_items as Raw[]).map(pick)
  }
  return []
}

/* ---------- 书城 / 书籍 ---------- */

export function getBooks(params?: {
  category?: string
  tags?: string
  grade?: number
  page_size?: number
  last_book_id?: number
}): Promise<{ pageItems: BookBrief[]; pageOver: boolean }> {
  return request<unknown>('get_books', {
    query: { page_size: 100, brief: 1, ...params },
  }).then((raw) => {
    if (Array.isArray(raw)) {
      return { pageItems: (raw as Raw[]).map(mapBookBrief), pageOver: true }
    }
    const data = (raw ?? {}) as Raw
    const items = Array.isArray(data.page_items) ? (data.page_items as Raw[]) : []
    return {
      pageItems: items.map(mapBookBrief),
      pageOver: data.page_over !== false,
    }
  })
}

async function collectPages<T>(
  getPage: (cursor: number | undefined, page: number) => Promise<{ pageItems: T[]; pageOver: boolean }>,
  idOf: (item: T) => number,
) {
  const items = new Map<number, T>()
  let cursor: number | undefined
  for (let page = 1; ; page++) {
    const before = items.size
    const result = await getPage(cursor, page)
    for (const item of result.pageItems) items.set(idOf(item), item)
    // Some older backends ignore the cursor. Don't loop on a repeated page.
    if (result.pageOver || before === items.size) break
    cursor = idOf(result.pageItems[result.pageItems.length - 1])
  }
  return { pageItems: [...items.values()], pageOver: true }
}

export function getEveryBook() {
  return collectPages((last_book_id) => getBooks({ last_book_id }), (book) => book.bookId)
}

export function getEveryArticle(keyword: string) {
  return collectPages(
    (last_article_id) => getAllArticles({ keyword, page_size: 100, last_article_id }),
    (article) => article.articleId,
  )
}

export interface BookChapter {
  chapterId: number
  chapterNum: number
  title: string
  titleCn: string
  wordsCount: number
  isOnline: boolean
}

export interface BookDetail {
  bookId: number
  bookVersionId: number
  name: string
  nameCn: string
  title: string
  titleCn: string
  author: string
  authorEn: string
  nationality: string
  coverImg: string
  intro: string
  tags: string[]
  optionTags: string[]
  grade: number
  gradeShowName: string
  doubanScore: string
  recommendPercent: number
  chapterCount: number
  wordCount: number
  readingMode: number
  isInBookshelf: boolean
  readDoneArticleIds: number[]
  chapters: BookChapter[]
}

export function getBookDetail(bookId: number): Promise<BookDetail | null> {
  return request<Raw>('get_book_info', { query: { book_id: bookId } }).then((raw) => {
    if (!raw) return null
    const brief = mapBookBrief(raw)
    const meta = raw
    return {
      ...brief,
      bookVersionId: num(meta.book_version_id, brief.bookVersionId),
      authorEn: str(meta.author_en),
      nationality: str(meta.nationality),
      intro: str(meta.intro_detail, str(meta.intro, brief.introDetail)),
      tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
      optionTags: Array.isArray(meta.option_tags) ? meta.option_tags.map(String) : [],
      grade: num(meta.grade),
      gradeShowName: str(meta.grade_show_name),
      doubanScore: str(meta.douban_score),
      recommendPercent: num(meta.recommend_percent),
      chapterCount: catalogChapterCount(meta),
      wordCount: num(meta.word_count, num(meta.words_count)),
      readingMode: num(meta.reading_mode),
      isInBookshelf: Boolean(meta.is_in_bookshelf),
      readDoneArticleIds: Array.isArray(meta.read_done_article_ids)
        ? meta.read_done_article_ids.map(Number)
        : [],
      chapters: (Array.isArray(meta.chapter_simple_info)
        ? (meta.chapter_simple_info as Raw[])
        : []
      ).map((c) => ({
        chapterId: num(c.chapter_id),
        chapterNum: num(c.chapter_num),
        title: str(c.chapter_title),
        titleCn: str(c.chapter_title_cn, str(c.chapter_title)),
        wordsCount: num(c.words_count),
        isOnline: canOpenChapter(meta, c),
      })),
    }
  })
}

/** 兼容旧调用：返回原始对象 */
export function getBookInfo(bookId: number): Promise<Record<string, unknown> | null> {
  return request<Record<string, unknown>>('get_book_info', { query: { book_id: bookId } })
}

export interface BookComment {
  id: number
  content: string
  userName: string
  createdAt: string
}

export function getBookComments(bookId: number): Promise<BookComment[]> {
  return request<unknown>('get_book_comments', { query: { book_id: bookId } }).then((raw) => {
    let list: Raw[] = []
    if (Array.isArray(raw)) list = raw as Raw[]
    else if (raw && typeof raw === 'object' && Array.isArray((raw as Raw).book_comments)) {
      list = (raw as Raw).book_comments as Raw[]
    }
    return list.map((c, index) => ({
      id: num(c.id, index + 1),
      content: str(c.content, str(c.comment)),
      userName: str(c.user_name, str(c.nickname, '读者')),
      createdAt: str(c.created_at),
    }))
  })
}

export interface TagItem {
  id: string
  name: string
}

function mapTags(raw: unknown): TagItem[] {
  return toList(raw, (t) => ({
    id: String(t.id ?? t.name ?? ''),
    name: String(t.name ?? t.title ?? ''),
  })).filter((t) => t.name)
}

export function getTags(): Promise<TagItem[]> {
  return request<unknown>('get_tags').then(mapTags)
}

export function getBookMallTags(tagId?: string): Promise<TagItem[]> {
  return request<unknown>('get_book_mall_tags', { query: { tag_id: tagId } }).then(mapTags)
}

export interface GradeItem {
  id: string
  name: string
}

export function getGrades(): Promise<GradeItem[]> {
  return request<unknown>('get_grades').then((raw) =>
    toList(raw, (g) => ({
      id: String(g.id ?? g.grade ?? g.value ?? ''),
      name: String(g.name ?? g.display_name ?? g.label ?? ''),
    })).filter((g) => g.name),
  )
}

export interface BookPackageBrief {
  packageId: number
  name: string
  nameCn: string
  coverImg: string
  intro: string
  bookCount: number
  books: BookBrief[]
}

function mapPackage(raw: Raw): BookPackageBrief {
  const books = (Array.isArray(raw.books) ? (raw.books as Raw[]) : []).map(mapBookBrief)
  return {
    packageId: num(raw.book_package_id ?? raw.pack_id ?? raw.package_id ?? raw.id),
    name: str(raw.book_package_name ?? raw.name ?? raw.title),
    nameCn: str(raw.name_cn ?? raw.book_package_name ?? raw.name ?? raw.title),
    coverImg: str(raw.cover_img ?? raw.thumbnail_img),
    intro: str(raw.intro_detail ?? raw.intro ?? raw.description),
    bookCount: books.length || num(raw.book_count),
    books,
  }
}

export async function getBookPackages(): Promise<BookPackageBrief[]> {
  const result = await collectPages(async (_, page) => {
    const raw = await request<unknown>('get_book_packages', {
      query: { page_size: 100, page, brief: 1 },
    })
    return { pageItems: toList(raw, mapPackage), pageOver: (raw as Raw | null)?.page_over !== false }
  }, (item) => item.packageId)
  return result.pageItems
}

export function getBookPackageInfo(packageId: number): Promise<BookPackageBrief | null> {
  return request<Raw>('get_book_package_info', {
    query: { package_id: packageId, book_package_id: packageId },
  }).then((raw) => (raw ? mapPackage(raw) : null))
}

export function getAllArticles(params?: {
  keyword?: string
  last_article_id?: number
  page_size?: number
}): Promise<{ pageItems: ArticleBrief[]; pageOver: boolean }> {
  return request<unknown>('get_all_articles', { query: params }).then((raw) => {
    if (Array.isArray(raw)) {
      return { pageItems: (raw as Raw[]).map(mapArticleBrief), pageOver: true }
    }
    const data = (raw ?? {}) as Raw
    const items = Array.isArray(data.page_items) ? (data.page_items as Raw[]) : []
    return { pageItems: items.map(mapArticleBrief), pageOver: data.page_over !== false }
  })
}

/* ---------- 往期 / 已读 ---------- */

export function getDailyList(params?: {
  page_size?: number
  last_article_id?: number
}): Promise<{ pageItems: ArticleBrief[]; pageOver: boolean }> {
  return request<Raw>('get_daily_list', { query: params }).then((raw) => {
    const items = raw && Array.isArray(raw.page_items) ? (raw.page_items as Raw[]) : []
    return {
      pageItems: items.map(mapArticleBrief),
      pageOver: raw?.page_over !== false,
    }
  })
}

export function getMyReadBooks(): Promise<{ pageItems: BookBrief[]; pageOver: boolean }> {
  return request<Raw>('get_my_read_books').then((raw) => {
    const items = raw && Array.isArray(raw.page_items) ? (raw.page_items as Raw[]) : []
    return {
      pageItems: items.map(mapBookBrief),
      pageOver: raw?.page_over !== false,
    }
  })
}

export function getMyDoneArticles(): Promise<{
  totalCount: number
  pageItems: ArticleBrief[]
  pageOver: boolean
}> {
  return request<Raw>('get_my_done_articles').then((raw) => {
    const items = raw && Array.isArray(raw.page_items) ? (raw.page_items as Raw[]) : []
    return {
      totalCount: num(raw?.total_count, items.length),
      pageItems: items.map(mapArticleBrief),
      pageOver: raw?.page_over !== false,
    }
  })
}
