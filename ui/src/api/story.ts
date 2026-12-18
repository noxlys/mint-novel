import { request } from './client'

export interface StoryBook {
  bookId: number
  bookVersionId: number
  name: string
  nameCn: string
  title: string
  titleCn: string
  coverImg: string
  thumbnailImg: string
  intro: string
  author: string
  tags: string[]
  optionTags: string[]
  chapterCount: number
  isReadOver: boolean
  grade: number
  gradeShowName: string
  doubanScore: string
  recommendPercent: number
}

export interface StoryBooksData {
  books: StoryBook[]
  tags: string[]
  boughtBookIds: number[]
}

export function getStoryBooks(): Promise<StoryBooksData> {
  return request<Record<string, unknown>>('interactive_story/books').then((raw) => {
    const data = raw ?? {}
    const books = Array.isArray(data.books) ? (data.books as Record<string, unknown>[]) : []
    return {
      books: books.map((b) => ({
        bookId: Number(b.book_id ?? 0),
        bookVersionId: Number(b.book_version_id ?? b.book_id ?? 0),
        name: String(b.name ?? b.title ?? ''),
        nameCn: String(b.name_cn ?? b.title_cn ?? b.name ?? ''),
        title: String(b.title ?? b.name ?? ''),
        titleCn: String(b.title_cn ?? b.name_cn ?? b.title ?? ''),
        coverImg: String(b.cover_img ?? b.thumbnail_img ?? ''),
        thumbnailImg: String(b.thumbnail_img ?? b.cover_img ?? ''),
        intro: String(b.intro ?? b.intro_detail ?? ''),
        author: String(b.author ?? ''),
        tags: Array.isArray(b.tags) ? b.tags.map(String) : [],
        optionTags: Array.isArray(b.option_tags) ? b.option_tags.map(String) : [],
        chapterCount: Number(b.chapter_count ?? 0),
        isReadOver: Boolean(b.is_read_over),
        grade: Number(b.grade ?? 0),
        gradeShowName: String(b.grade_show_name ?? ''),
        doubanScore: String(b.douban_score ?? ''),
        recommendPercent: Number(b.recommend_percent ?? 0),
      })),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      boughtBookIds: Array.isArray(data.bought_book_ids)
        ? data.bought_book_ids.map(Number)
        : [],
    }
  })
}
