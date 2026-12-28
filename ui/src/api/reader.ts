import { request } from './client'
import { canOpenChapter } from './chapters'
import type { WordMean } from './words'

export interface ArticleWord {
  id: number
  text: string
  type: number
  exams: string[]
}

export interface ArticleSentence {
  id: number
  text: string
  translate: string
  explain: string
  words: ArticleWord[]
}

export interface ArticleParagraph {
  id: number
  sentences: ArticleSentence[]
}

export interface ChapterBrief {
  chapterId: number
  chapterNum: number
  chapterTitle: string
  chapterTitleCn: string
  isOnline: boolean
}

export interface ArticleBook {
  bookId: number
  name: string
  nameCn: string
  author: string
  gradeShowName: string
  chapters: ChapterBrief[]
}

export interface ArticleProblemOption {
  text: string
  isRight: boolean
}

export interface ArticleProblem {
  id: number
  title: string
  questionTag: string
  options: ArticleProblemOption[]
  analysis: string
}

export interface ArticleDetail {
  articleId: number
  bookId: number
  title: string
  titleCn: string
  author: string
  wordsCount: number
  gradeShowName: string
  paragraphs: ArticleParagraph[]
  book: ArticleBook | null
  previousArticleId: number | null
  hasNextArticle: boolean
  isDone: boolean
  isInBookshelf: boolean
  userStarWords: string[]
  problems: ArticleProblem[]
  savedAnswers?: Record<number, number>
}

export interface WordDictResult {
  word: string
  phonetic: string
  isValid: boolean
  means: WordMean[]
}

export interface NoteItem {
  id: number
  articleId: number
  sentenceId: string
  content: string
  createdAt: string
}

export interface KnowledgeCard {
  id: number
  name: string
  translate: string
  explain: string
}

type Raw = Record<string, unknown>

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' ? v : fallback
}

function mapWordDict(raw: Raw, fallbackWord: string): WordDictResult {
  const means: WordMean[] = Array.isArray(raw.mean_info)
    ? (raw.mean_info as Raw[]).map((m) => ({
        type: str(m.type),
        means: str(m.means),
      }))
    : []
  const uk = (raw.ukPhonetic ?? {}) as Raw
  const us = (raw.usPhonetic ?? {}) as Raw
  return {
    word: str(raw.origin_word, fallbackWord),
    phonetic: str(uk.accent) || str(us.accent),
    isValid: Boolean(raw.is_valid),
    means: means.length ? means : [{ type: '', means: '本地词典暂未收录' }],
  }
}

export async function queryWordDict(word: string): Promise<WordDictResult> {
  const raw = await request<Raw>('query_word_dict', { query: { word } })
  return mapWordDict(raw ?? {}, word)
}

export function mapParagraphs(raw: unknown): ArticleParagraph[] {
  if (!Array.isArray(raw)) return []
  return (raw as Raw[]).map((p) => ({
    id: num(p.id),
    sentences: (Array.isArray(p.sentences) ? (p.sentences as Raw[]) : []).map((s) => ({
      id: num(s.id),
      text: str(s.text),
      translate: str(s.translate ?? s.aiTranslate),
      explain: str(s.explain),
      words: (Array.isArray(s.words) ? (s.words as Raw[]) : []).map((w) => ({
        id: num(w.id),
        text: str(w.text),
        type: num(w.type),
        exams: Array.isArray(w.exams) ? w.exams.map(String) : [],
      })),
    })),
  }))
}

export async function getArticleData(params: {
  article_id: number
  book_id?: number
}): Promise<ArticleDetail | null> {
  const raw = await request<Raw>('get_article_data', { query: params })
  if (!raw) return null

  const info = (raw.article_info ?? {}) as Raw
  const content = (info.content ?? {}) as Raw
  const paragraphs: ArticleParagraph[] = mapParagraphs(content.paragraphs)

  const rawBook = (raw.book ?? null) as Raw | null
  const book: ArticleBook | null = rawBook
    ? {
        bookId: num(rawBook.book_id),
        name: str(rawBook.name),
        nameCn: str(rawBook.name_cn),
        author: str(rawBook.author),
        gradeShowName: str(rawBook.grade_show_name),
        chapters: (Array.isArray(rawBook.chapter_simple_info)
          ? (rawBook.chapter_simple_info as Raw[])
          : []
        ).map((c) => ({
          chapterId: num(c.chapter_id),
          chapterNum: num(c.chapter_num),
          chapterTitle: str(c.chapter_title),
          chapterTitleCn: str(c.chapter_title_cn),
          isOnline: canOpenChapter(rawBook, c),
        })),
      }
    : null

  const userStarWords = Array.isArray(raw.user_star_words)
    ? (raw.user_star_words as Raw[]).map((w) => str(w.word).toLowerCase()).filter(Boolean)
    : []

  const problems = parseProblems(raw.problem_info)

  const readInfo = (raw.user_read_info ?? {}) as Raw
  const savedAnswers: Record<number, number> = {}
  if (Array.isArray(readInfo.user_answers)) {
    for (const row of readInfo.user_answers) {
      const problem = problems[num(row?.problem_index, -1)]
      const choice = num(row?.problem_answer, -1)
      if (problem?.options[choice]) savedAnswers[problem.id] = choice
    }
  }

  return {
    articleId: num(raw.id, params.article_id),
    bookId: num(raw.book_id, params.book_id ?? 0),
    title: str(raw.title),
    titleCn: str(raw.title_cn),
    author: str(raw.author),
    wordsCount: num(raw.words_count),
    gradeShowName: str(raw.grade_show_name) || str(rawBook?.grade_show_name),
    paragraphs,
    book,
    previousArticleId: typeof raw.previous_article_id === 'number' ? raw.previous_article_id : null,
    hasNextArticle: Boolean(raw.has_next_article),
    isDone: Boolean(readInfo.is_done),
    isInBookshelf: Boolean(raw.is_in_bookshelf),
    userStarWords,
    problems,
    ...(Object.keys(savedAnswers).length ? { savedAnswers } : {}),
  }
}

function parseProblems(raw: unknown): ArticleProblem[] {
  if (!raw || typeof raw !== 'object') return []
  const info = ((raw as Raw).content ?? raw) as Raw
  const questions = Array.isArray(info.questions) ? (info.questions as Raw[]) : []
  return questions.map((q, index) => {
    const answer = q.answer ?? q.a
    const answerIdx = Array.isArray(answer) ? Number(answer[0] ?? 0) : Number(answer ?? 0)
    const question = (q.question ?? {}) as Raw
    const options = (Array.isArray(q.options) ? (q.options as Raw[]) : []).map((o) => ({
      text: str(o.text ?? o.en ?? o.content),
      isRight: o.correct !== undefined ? Boolean(o.correct) : false,
    }))
    if (options.length && !options.some((o) => o.isRight)) {
      options.forEach((o, i) => {
        o.isRight = i === answerIdx
      })
    }
    const analysis = Array.isArray(q.analysis)
      ? (q.analysis as unknown[]).map(String).join('\n')
      : str(q.analysis)
    return {
      id: num(q.id, index + 1),
      title: str(q.title) || str(question.en),
      questionTag: str(q.questionTag ?? q.question_tag),
      options,
      analysis,
    }
  })
}

export function getKnowledgeCards(articleId: number): Promise<KnowledgeCard[]> {
  return request<Raw[]>('get_knowledge_cards', {
    query: { article_id: articleId },
  }).then((list) =>
    (list ?? []).map((c) => {
      const attrs = (c.attrs ?? {}) as Raw
      return {
        id: num(c.id),
        name: str(attrs.name),
        translate: str(attrs.translate),
        explain: stripHtml(str(attrs.explain)),
      }
    }),
  )
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, '\n').replace(/\n+/g, '\n').trim()
}

function mapNote(n: Raw): NoteItem {
  return {
    id: num(n.id ?? n.cid),
    articleId: num(n.article_id),
    sentenceId: str(n.sentence_id),
    content: str(n.content),
    createdAt: str(n.created_at),
  }
}

export function getNotes(articleId: number): Promise<NoteItem[]> {
  return request<Raw[]>('get_notes', {
    query: { article_id: articleId },
  }).then((list) => (list ?? []).map(mapNote))
}

export async function getMyNotes(): Promise<NoteItem[]> {
  const notes = new Map<number, NoteItem>()
  let cursor: number | undefined
  for (;;) {
    const data = await request<Raw[] | { user_comments: Raw[]; page_over: boolean }>('get_my_notes', {
      query: { page_size: 100, last_comment_id: cursor },
    })
    if (Array.isArray(data)) return data.map(mapNote)
    const items = (data?.user_comments ?? []).map(mapNote)
    for (const item of items) notes.set(item.id, item)
    const next = items[items.length - 1]?.id
    if (data?.page_over !== false || !next || next < 0 || (cursor !== undefined && next >= cursor)) break
    cursor = next
  }
  return [...notes.values()]
}

export function addNote(input: {
  article_id: number
  sentence_id?: string
  content: string
}): Promise<void> {
  return request<unknown>('add_note', { method: 'POST', body: input }).then(() => undefined)
}

export function delNote(id: number): Promise<void> {
  return request<unknown>('del_note', {
    method: 'POST',
    query: { cid: id },
    body: { cid: id, id },
  }).then(() => undefined)
}

export function recordLookup(articleId: number, word: string): Promise<void> {
  return request('submit_query_word', {
    method: 'POST', body: { article_id: articleId, word },
  }).then(() => undefined)
}

export function updateReadingTime(articleId: number, seconds: number): Promise<void> {
  return request<unknown>('update_reading_time', {
    method: 'POST',
    body: { article_id: articleId, reading_time: seconds * 1000 },
  }).then(() => undefined)
}

export function submitArticleAnswer(input: {
  article_id: number
  answers: { id: number; answer: number }[]
}): Promise<unknown> {
  return request<unknown>('submit_article_answer', { method: 'POST', body: input })
}

export function submitArticleDone(articleId: number): Promise<void> {
  return request<unknown>('submit_article_done', {
    method: 'POST',
    body: { article_id: articleId },
  }).then(() => undefined)
}

export function setReadMode(mode: number): Promise<void> {
  return request<unknown>('set_read_mode', {
    method: 'POST',
    body: { reading_mode: mode },
  }).then(() => undefined)
}
