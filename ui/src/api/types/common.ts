export interface BookBrief {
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
  thumbnailImg: string
  introDetail: string
  chapterCount?: number
  tags?: string[]
  optionTags?: string[]
  grade?: number
  gradeShowName?: string
  doubanScore?: string
  recommendPercent?: number
  isInBookshelf?: boolean
  readingMode?: number
  articleId?: number
}

export interface ArticleBrief {
  articleId: number
  bookId: number
  bookVersionId: number
  title: string
  titleCn: string
  author: string
  thumbnail: string
  coverImg: string
  wordsCount: number
  onlineTime: string
  isReadDone: boolean
  readCount: number
  commentCount: number
  tags: string[]
  grade: number
  gradeShowName: string
}

export interface PageResult<T> {
  pageItems: T[]
  pageOver: boolean
}
