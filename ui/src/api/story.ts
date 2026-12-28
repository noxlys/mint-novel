import { request } from './client'
import { canOpenChapter, catalogChapterCount } from './chapters'
import { mapParagraphs } from './reader'
import type { ArticleParagraph } from './reader'

type Raw = Record<string, unknown>

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function arr(v: unknown): Raw[] {
  return Array.isArray(v) ? (v as Raw[]) : []
}

/* ---------- 互动小说列表 ---------- */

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
  return request<Raw>('interactive_story/books').then((raw) => {
    const data = raw ?? {}
    const books = arr(data.books)
    return {
      books: books.map((b) => ({
        bookId: num(b.book_id),
        bookVersionId: num(b.book_version_id, num(b.book_id)),
        name: str(b.name, str(b.title)),
        nameCn: str(b.name_cn, str(b.title_cn, str(b.name))),
        title: str(b.title, str(b.name)),
        titleCn: str(b.title_cn, str(b.name_cn, str(b.title))),
        coverImg: str(b.cover_img, str(b.thumbnail_img)),
        thumbnailImg: str(b.thumbnail_img, str(b.cover_img)),
        intro: str(b.intro, str(b.intro_detail)),
        author: str(b.author),
        tags: Array.isArray(b.tags) ? b.tags.map(String) : [],
        optionTags: Array.isArray(b.option_tags) ? b.option_tags.map(String) : [],
        chapterCount: num(b.chapter_count),
        isReadOver: Boolean(b.is_read_over),
        grade: num(b.grade),
        gradeShowName: str(b.grade_show_name),
        doubanScore: str(b.douban_score),
        recommendPercent: num(b.recommend_percent),
      })),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      boughtBookIds: Array.isArray(data.bought_book_ids)
        ? data.bought_book_ids.map(Number)
        : [],
    }
  })
}

/* ---------- 互动小说详情 / 目录 ---------- */

export interface StoryChapter {
  chapterId: number
  chapterNum: number
  chapterTitle: string
  chapterTitleCn: string
  isOnline: boolean
}

export interface StoryBookDetail {
  bookId: number
  name: string
  nameCn: string
  author: string
  coverImg: string
  intro: string
  chapterCount: number
  chapters: StoryChapter[]
}

export function getStoryBookDetail(bookId: number): Promise<StoryBookDetail | null> {
  return request<Raw>('get_book_info', { query: { book_id: bookId } }).then((raw) => {
    if (!raw) return null
    return {
      bookId: num(raw.book_id, bookId),
      name: str(raw.name),
      nameCn: str(raw.name_cn, str(raw.name)),
      author: str(raw.author),
      coverImg: str(raw.cover_img, str(raw.thumbnail_img)) || `/static/cover/${bookId}.svg`,
      intro: str(raw.intro_detail, str(raw.intro)),
      chapterCount: catalogChapterCount(raw),
      chapters: arr(raw.chapter_simple_info).map((c) => ({
        chapterId: num(c.chapter_id),
        chapterNum: num(c.chapter_num),
        chapterTitle: str(c.chapter_title),
        chapterTitleCn: str(c.chapter_title_cn),
        isOnline: canOpenChapter(raw, c),
      })),
    }
  })
}

export interface StoryVersion {
  versionId: number
  originVersion: boolean
  name: string
  resumeArticleId?: number
}

export interface StoryVersions {
  versions: StoryVersion[]
  activeVersionId: number
}

export function getStoryVersions(bookId: number): Promise<StoryVersions> {
  return request<Raw>('interactive_story/version_list', { query: { bookId } }).then((raw) => {
    const data = raw ?? {}
    const versions = arr(data.versions).map((v) => ({
      versionId: num(v.versionId, 1),
      originVersion: Boolean(v.originVersion),
      name: str(v.name, '默认版本'),
      resumeArticleId: num(v.resumeArticleId) || undefined,
    }))
    return {
      versions,
      activeVersionId: num(data.activeVersionId, versions[0]?.versionId ?? 1),
    }
  })
}

export interface StoryPathNode {
  pageId: number
  [key: string]: unknown
}

export interface StoryPathDetail {
  storyEntry: { targetPageId?: number } | null
  pathNodes: StoryPathNode[]
  storyPath: { isComplete: boolean; resumePageId?: number; hasProgress?: boolean }
}

export function getStoryPathDetail(
  articleId: number,
  versionId?: number,
): Promise<StoryPathDetail> {
  return request<Raw>('interactive_story/path_detail', {
    query: { articleId, versionId },
  }).then((raw) => {
    const data = raw ?? {}
    const entry = (data.storyEntry ?? null) as Raw | null
    const pathNodes = arr(data.pathNodes).map((n) => {
      const pageId = num(n.pageId ?? n.toPageId ?? n.fromPageId ?? n.id)
      return { ...n, pageId }
    })
    const storyPath = (data.storyPath ?? {}) as Raw
    return {
      storyEntry: entry && entry.targetPageId != null ? { targetPageId: num(entry.targetPageId) } : null,
      pathNodes,
      storyPath: {
        isComplete: Boolean(storyPath.isComplete),
        resumePageId: num(storyPath.resumePageId) || undefined,
        hasProgress: typeof storyPath.hasProgress === 'boolean' ? storyPath.hasProgress : undefined,
      },
    }
  })
}

export interface StoryRunState {
  isEnded: boolean
  endingChapter: number | null
  endingArticleId: number | null
}

export function getStoryRunState(bookId: number, versionId?: number): Promise<StoryRunState> {
  return request<Raw>('interactive_story/current_run_state', {
    query: { bookId, versionId },
  }).then((raw) => {
    const data = raw ?? {}
    return {
      isEnded: Boolean(data.isEnded),
      endingChapter: data.endingChapter == null ? null : num(data.endingChapter),
      endingArticleId: data.endingArticleId == null ? null : num(data.endingArticleId),
    }
  })
}

export interface StoryEndingItem {
  storyEndKey: string
  titleCn: string
  contentCn: string
}

export interface StoryEndingsData {
  endings: StoryEndingItem[]
  outcomesTotalNumber: number
  currentRunStoryEndKey: string | null
}

export function getStoryEndings(bookId: number, versionId?: number): Promise<StoryEndingsData> {
  return request<unknown>('interactive_story/story_endings', {
    query: { bookId, versionId },
  }).then((raw) => {
    if (Array.isArray(raw)) {
      return { endings: [], outcomesTotalNumber: raw.length, currentRunStoryEndKey: null }
    }
    const data = (raw ?? {}) as Raw
    return {
      endings: arr(data.endings).map((e) => {
        const content = (e.endingContent ?? {}) as Raw
        return {
          storyEndKey: str(e.storyEndKey),
          titleCn: str(content.titleCn, str(e.titleCn)),
          contentCn: str(content.contentCn, str(e.contentCn)),
        }
      }),
      outcomesTotalNumber: num(data.outcomesTotalNumber),
      currentRunStoryEndKey:
        data.currentRunStoryEndKey == null ? null : String(data.currentRunStoryEndKey),
    }
  })
}

export function switchStoryVersion(bookId: number, versionId: number): Promise<void> {
  return request<unknown>('interactive_story/switch_version', {
    method: 'POST',
    query: { bookId, versionId },
    body: { bookId, versionId },
  }).then(() => undefined)
}

export function replayStory(input: {
  articleId: number
  versionId?: number
  fromPageId?: number
  toPageId?: number
  content?: string
  replayComponentId?: number
  mode?: 'restart'
}): Promise<number | undefined> {
  return request<Raw>('interactive_story/replay', {
    method: 'POST',
    body: input,
  }).then((data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.success === false) {
      throw new Error('重玩未确认')
    }
    return num(data.versionId) || input.versionId
  })
}

export async function advanceStory(input: {
  articleId: number
  bookId: number
  versionId: number
  fromPageId: number
  option?: { componentId: number; index: number }
}): Promise<{ nextArticleId: number; nextPageId: number | null } | null> {
  const { option, ...source } = input
  const data = await request<Raw>('interactive_story/record_node', {
    method: 'POST',
    body: {
      ...source,
      mode: 'advance',
      ...(option ? { replayComponentId: option.componentId, content: String(option.index) } : {}),
    },
  })
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.success === false) {
    throw new Error('进度未确认')
  }
  if (!('nextArticleId' in data) && !('nextPageId' in data)) return null // Legacy SQLite acknowledgment.
  const nextArticleId = num(data.nextArticleId)
  const nextPageId = data.nextPageId === null ? null : num(data.nextPageId)
  if (nextArticleId <= 0 || (nextPageId !== null && nextPageId <= 0)) throw new Error('无效的故事进度')
  return { nextArticleId, nextPageId }
}

export function recordStoryNode(input: Record<string, unknown>): Promise<void> {
  return request<unknown>('interactive_story/record_node', {
    method: 'POST',
    body: input,
  }).then(() => undefined)
}

export function recordStoryJumpEntry(input: Record<string, unknown>): Promise<void> {
  return request<unknown>('interactive_story/record_jump_entry', {
    method: 'POST',
    body: input,
  }).then(() => undefined)
}

export function getStoryCapacities(bookId: number, versionId?: number): Promise<Raw[]> {
  return request<Raw>('interactive_story/book_capacities', {
    query: { bookId, versionId },
  }).then((raw) => arr((raw ?? {}).capacities))
}

export function getStoryTasks(bookId: number, versionId?: number): Promise<Raw[]> {
  return request<Raw>('interactive_story/book_tasks', {
    query: { bookId, versionId },
  }).then((raw) => arr((raw ?? {}).tasks))
}

/* ---------- 互动小说正文 ---------- */

export interface StoryDialogue {
  npcName: string
  paragraphs: ArticleParagraph[]
  bgImg: string
}

export interface StoryOption {
  id: number
  label: string
  paragraphs: ArticleParagraph[]
  jumpToPageId?: number
  crossChapter?: { targetLessonId: number; targetPageId: number }
}

export interface StoryEnding {
  titleCn: string
  contentCn: string
  img: string
}

export type StoryItem =
  | { id: number; kind: 'dialogue'; dialogues: StoryDialogue[] }
  | { id: number; kind: 'aside'; paragraphs: ArticleParagraph[]; bgImg: string }
  | {
      id: number
      kind: 'choice'
      stem: ArticleParagraph[]
      options: StoryOption[]
      bgImg: string
    }
  | { id: number; kind: 'ending'; ending: StoryEnding }

export interface StoryPage {
  id: number
  lessonId: number
  seqNo: number
  name: string
  items: StoryItem[]
}

export interface StoryEdge {
  source: number
  target: number
  sourceLessonId: number
  targetLessonId: number
  type: string
}

export interface StoryArticle {
  articleId: number
  bookId: number
  title: string
  titleCn: string
  author: string
  pages: StoryPage[]
  edges: StoryEdge[]
  startPageId: number | null
  bookName: string
  bookNameCn: string
}

function flattenParagraphs(paragraphs: ArticleParagraph[]): string {
  return paragraphs
    .flatMap((p) => p.sentences.map((s) => s.text))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseStoryItem(item: Raw, pageLessonId: number): StoryItem | null {
  const id = num(item.id)
  const comName = str(item.comName)
  const bgImg = str(item.componentBgImg)

  if (comName === 'ending') {
    const imgs = arr(item.img)
    return {
      id,
      kind: 'ending',
      ending: {
        titleCn: str(item.titleCn),
        contentCn: str(item.contentCn),
        img: str(imgs[0]?.url),
      },
    }
  }

  if (item.selectData) {
    const selectData = item.selectData as Raw
    const stemContent = (selectData.stemContent ?? {}) as Raw
    const options: StoryOption[] = arr(selectData.options).map((opt, index) => {
      const content = (opt.content ?? {}) as Raw
      const paragraphs = mapParagraphs(content.paragraphs)
      const nextPage = num(opt.nextPage)
      const nextPageItems = Array.isArray(opt.nextPageItems) ? opt.nextPageItems : null
      let jumpToPageId = nextPage > 0 ? nextPage : undefined
      let crossChapter: StoryOption['crossChapter']
      if (nextPageItems && nextPageItems.length >= 2) {
        const targetLessonId = num(nextPageItems[0])
        const targetPageId = num(nextPageItems[1])
        if (targetLessonId && targetLessonId !== pageLessonId) {
          crossChapter = { targetLessonId, targetPageId }
          jumpToPageId = undefined
        } else if (!jumpToPageId && targetPageId > 0) {
          jumpToPageId = targetPageId
        }
      }
      return {
        id: index,
        label: flattenParagraphs(paragraphs) || `选项 ${index + 1}`,
        paragraphs,
        jumpToPageId,
        crossChapter,
      }
    })
    return {
      id,
      kind: 'choice',
      stem: mapParagraphs(stemContent.paragraphs),
      options,
      bgImg,
    }
  }

  if (item.dialogueData) {
    const dialogueData = item.dialogueData as Raw
    const dialogues: StoryDialogue[] = arr(dialogueData.dialogueOptions).map((opt) => {
      const npc = (opt.relateNpc ?? {}) as Raw
      const content = (opt.content ?? {}) as Raw
      return {
        npcName: str(npc.labelName, str(opt.customNpcName, '神秘人')),
        paragraphs: mapParagraphs(content.paragraphs),
        bgImg: str(opt.componentBgImg),
      }
    })
    if (!dialogues.length) return null
    return { id, kind: 'dialogue', dialogues }
  }

  if (item.asideData) {
    const asideData = item.asideData as Raw
    const content = (asideData.content ?? {}) as Raw
    return {
      id,
      kind: 'aside',
      paragraphs: mapParagraphs(content.paragraphs),
      bgImg,
    }
  }

  return null
}

export function getStoryArticle(articleId: number): Promise<StoryArticle | null> {
  return request<Raw>('get_article_data', { query: { article_id: articleId } }).then((raw) => {
    if (!raw) return null
    const info = (raw.article_info ?? {}) as Raw
    const graphMap = (info.graphMap ?? {}) as Raw
    const nodes = arr(graphMap.nodes)
    const edges: StoryEdge[] = arr(graphMap.edges).map((e) => ({
      source: num(e.source),
      target: num(e.target),
      sourceLessonId: num(e.sourceLessonId),
      targetLessonId: num(e.targetLessonId),
      type: str(e.type),
    }))
    const pages: StoryPage[] = arr(info.pages).map((p) => {
      const lessonId = num(p.lessonId)
      const items: StoryItem[] = []
      for (const rawItem of arr(p.items)) {
        const item = parseStoryItem(rawItem, lessonId)
        if (item) items.push(item)
      }
      return {
        id: num(p.id),
        lessonId,
        seqNo: num(p.seqNo),
        name: str(p.name),
        items,
      }
    })
    const startNode = nodes.find((n) => Boolean(n.pageIsChapterStartPoint))
    const book = (raw.book ?? {}) as Raw
    return {
      articleId: num(raw.id, articleId),
      bookId: num(raw.book_id, num(book.book_id)),
      title: str(raw.title),
      titleCn: str(raw.title_cn, str(raw.title)),
      author: str(raw.author),
      pages,
      edges,
      startPageId: startNode ? num(startNode.id) : (pages[0]?.id ?? null),
      bookName: str(book.name),
      bookNameCn: str(book.name_cn, str(book.name)),
    }
  })
}

/** 页面线性下一个页面（跨章节单独返回） */
export function findNextPage(
  article: StoryArticle,
  pageId: number,
): { pageId?: number; crossChapter?: { targetLessonId: number; targetPageId: number } } | null {
  const sameLesson = article.edges.find(
    (e) => e.source === pageId && e.sourceLessonId === e.targetLessonId,
  )
  if (sameLesson) return { pageId: sameLesson.target }
  const cross = article.edges.find(
    (e) => e.source === pageId && e.sourceLessonId !== e.targetLessonId,
  )
  if (cross) {
    return {
      crossChapter: { targetLessonId: cross.targetLessonId, targetPageId: cross.target },
    }
  }
  return null
}

/* ---------- 总结 ---------- */

export interface StorySummaryWord {
  word: string
  phonetic: string
  exams: string[]
  means: { type: string; mean: string }[]
}

export interface StorySummary {
  cultureCardIds: string[]
  wordCount: number
  lineCount: number
  starWordCount: number
  queryWordList: StorySummaryWord[]
}

export function getStorySummary(articleId: number, versionId?: number): Promise<StorySummary> {
  return request<Raw>('interactive_story/summary', {
    query: { articleId, versionId },
  }).then((raw) => {
    const data = raw ?? {}
    return {
      cultureCardIds: Array.isArray(data.cultureCardIds)
        ? data.cultureCardIds.map(String)
        : [],
      wordCount: num(data.wordCount),
      lineCount: num(data.lineCount),
      starWordCount: num(data.starWordCount),
      queryWordList: arr(data.queryWordList).map((w) => ({
        word: str(w.word),
        phonetic: str(w.accentUsa, str(w.accent)),
        exams: Array.isArray(w.exams) ? w.exams.map(String) : [],
        means: arr(w.means).map((m) => ({
          type: str(m.meanTypeStr, str(m.type)),
          mean: str(m.mean, str(m.means)),
        })),
      })),
    }
  })
}
