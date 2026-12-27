import { request } from './client'
import type { ArticleBrief, BookBrief } from './types/common'

export interface MintDailyLevel {
  readLevel: string
  displayName: string
  order: number
}

export interface TodayCommend {
  currentTime: string
  readLevelAssessment: string
  curMintDailyLevel: string
  mintDailyLevels: MintDailyLevel[]
  todayArticle: ArticleBrief[]
}

export interface DailyQuote {
  onlineDate: string
  sentence: string
  translate: string
  editorNote: string
  bookId: number
  titleCn: string
  title: string
  author: string
  coverImg: string
  backgroundColor: string
}

export interface DailyFreeBook {
  freeDate: string
  title: string
  bookId: number
  coverImg: string
  bookIntro: string
  backgroundColor: string
  editorNote: string
  author: string
  nationality: string
}

type Raw = Record<string, unknown>

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' ? v : fallback
}

export function mapBookBrief(raw: Raw): BookBrief {
  return {
    bookId: num(raw.book_id ?? raw.bookId),
    bookVersionId: num(raw.book_version_id ?? raw.bookId),
    name: str(raw.name ?? raw.title),
    nameCn: str(raw.name_cn ?? raw.title_cn, str(raw.name ?? raw.title)),
    title: str(raw.title ?? raw.name),
    titleCn: str(raw.title_cn ?? raw.name_cn, str(raw.title ?? raw.name)),
    author: str(raw.author),
    authorEn: str(raw.author_en),
    nationality: str(raw.nationality),
    coverImg: str(raw.cover_img ?? raw.thumbnail_img),
    thumbnailImg: str(raw.thumbnail_img ?? raw.cover_img),
    introDetail: str(raw.intro_detail ?? raw.book_intro ?? raw.intro),
    chapterCount: num(raw.chapter_count) || undefined,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : undefined,
    optionTags: Array.isArray(raw.option_tags) ? raw.option_tags.map(String) : undefined,
    grade: num(raw.grade) || undefined,
    gradeShowName: str(raw.grade_show_name) || undefined,
    doubanScore: str(raw.douban_score) || undefined,
    recommendPercent: num(raw.recommend_percent) || undefined,
    isInBookshelf: Boolean(raw.is_in_bookshelf),
    readingMode: num(raw.reading_mode),
    articleId: num(raw.article_id) || undefined,
  }
}

export function mapArticleBrief(raw: Raw): ArticleBrief {
  return {
    articleId: num(raw.article_id ?? raw.articleId),
    bookId: num(raw.book_id ?? raw.bookId),
    bookVersionId: num(raw.book_version_id ?? raw.bookId),
    title: str(raw.title),
    titleCn: str(raw.title_cn),
    author: str(raw.author),
    thumbnail: str(raw.thumbnail ?? raw.cover_img),
    coverImg: str(raw.cover_img ?? raw.thumbnail),
    wordsCount: num(raw.words_count),
    onlineTime: str(raw.online_time),
    isReadDone: Boolean(raw.is_read_done),
    readCount: num(raw.read_count),
    commentCount: num(raw.comment_count),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    grade: num(raw.grade),
    gradeShowName: str(raw.grade_show_name),
  }
}

export function getTodayCommend(query?: { read_level?: string }): Promise<TodayCommend> {
  return request<Raw>('home/today_commend', { query }).then((raw) => {
    const data = raw ?? {}
    const levels = Array.isArray(data.mint_daily_levels) ? (data.mint_daily_levels as Raw[]) : []
    const articles = Array.isArray(data.today_article) ? (data.today_article as Raw[]) : []
    return {
      currentTime: str(data.current_time),
      readLevelAssessment: str(data.read_level_assessment),
      curMintDailyLevel: str(data.cur_mint_daily_level),
      mintDailyLevels: levels.map((l) => ({
        readLevel: str(l.read_level),
        displayName: str(l.display_name),
        order: num(l.order),
      })),
      todayArticle: articles.map(mapArticleBrief),
    }
  })
}

export function switchMintDailyLevel(readLevel: string): Promise<void> {
  return request<unknown>('home/switch_mint_daily_level', {
    method: 'POST',
    body: { read_level: readLevel },
  }).then(() => undefined)
}

function listBooks(action: string, query?: Record<string, string | number>): Promise<BookBrief[]> {
  return request<Raw[]>(action, { query }).then((list) =>
    (list ?? []).map(mapBookBrief),
  )
}

export const getHotReadBooks = () => listBooks('home/hot_read_books')
export const getRecommendNovels = () => listBooks('home/recommend_novels')
export const getMonthlyTopNovels = () => listBooks('home/monthly_top_novels')
export const getBookFriendRecommend = () => listBooks('home/book_friend_recommend')

export function getDailyQuote(): Promise<DailyQuote | null> {
  return request<Raw>('home/daily_quote').then((raw) => {
    if (!raw) return null
    return {
      onlineDate: str(raw.online_date),
      sentence: str(raw.sentence),
      translate: str(raw.translate),
      editorNote: str(raw.editor_note),
      bookId: num(raw.book_id),
      titleCn: str(raw.title_cn ?? raw.name_cn),
      title: str(raw.title),
      author: str(raw.author),
      coverImg: str(raw.cover_img),
      backgroundColor: str(raw.background_color, '#F2E7D5'),
    }
  })
}

export function getDailyFreeBook(): Promise<DailyFreeBook | null> {
  return request<Raw>('home/daily_free_book').then((raw) => {
    if (!raw) return null
    return {
      freeDate: str(raw.free_date),
      title: str(raw.title),
      bookId: num(raw.book_id),
      coverImg: str(raw.cover_img),
      bookIntro: str(raw.book_intro),
      backgroundColor: str(raw.background_color, '#D3AF73'),
      editorNote: str(raw.editor_note),
      author: str(raw.author),
      nationality: str(raw.nationality),
    }
  })
}

export function getAdvMaterial(advId: number): Promise<unknown> {
  return request<unknown>('adv_material/get', { query: { advId } })
}
