import { request } from './client'

export interface WordMean {
  type: string
  means: string
}

export interface WordStatistic {
  learned: number
  learning: number
  notLearned: number
}

export interface StarWord {
  id: number
  word: string
  phonetic: string
  means: WordMean[]
  sentence: string
  translate: string
  createdAt: string
}

export interface StarWordsData {
  starWordsCount: number
  newStarWordsCount: number
  statisticOverall: WordStatistic
  statisticByExam: { exam: string; learned: number; learning: number; notLearned: number }[]
  starWordsList: StarWord[]
}

type Raw = Record<string, unknown>

function mapStat(raw: Raw | undefined): WordStatistic {
  return {
    learned: Number(raw?.learned ?? 0),
    learning: Number(raw?.learning ?? 0),
    notLearned: Number(raw?.not_learned ?? 0),
  }
}

function parseAttr(raw: unknown): Raw {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') return parsed as Raw
    } catch {
      return {}
    }
  }
  if (raw && typeof raw === 'object') return raw as Raw
  return {}
}

function mapMeans(raw: unknown): WordMean[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => {
      const m = (item ?? {}) as Raw
      return { type: String(m.type ?? ''), means: String(m.means ?? m.meaning ?? '') }
    })
  }
  if (typeof raw === 'string' && raw) return [{ type: '', means: raw }]
  return []
}

function mapStarWord(raw: Raw): StarWord {
  const attr = parseAttr(raw.word_attr)
  const means = mapMeans(attr.means ?? attr.mean_info ?? attr.translation ?? raw.translation)
  return {
    id: Number(raw.id ?? 0),
    word: String(raw.word ?? attr.word ?? ''),
    phonetic: String(
      attr.phonetic ?? attr.ukPhonetic ?? attr.usPhonetic ?? raw.phonetic ?? '',
    ),
    means,
    sentence: String(raw.sentence ?? attr.sentence ?? ''),
    translate: String(raw.translate ?? attr.translate ?? ''),
    createdAt: String(raw.created_at ?? ''),
  }
}

export function getStarWords(): Promise<StarWordsData> {
  return request<Raw>('star_words').then((raw) => {
    const data = raw ?? {}
    const list = Array.isArray(data.star_words_list)
      ? (data.star_words_list as Raw[])
      : []
    const exams = Array.isArray(data.statistic_by_exam)
      ? (data.statistic_by_exam as Raw[])
      : []
    return {
      starWordsCount: Number(data.star_words_count ?? 0),
      newStarWordsCount: Number(data.new_star_words_count ?? 0),
      statisticOverall: mapStat(data.statistic_overall as Raw),
      statisticByExam: exams.map((e) => ({
        exam: String(e.exam ?? ''),
        ...mapStat(e),
      })),
      starWordsList: list.map(mapStarWord),
    }
  })
}

export interface AddStarWordInput {
  word: string
  articleId?: number
  phonetic?: string
  means?: WordMean[]
  sentence?: string
  translate?: string
}

export function addStarWord(input: AddStarWordInput): Promise<void> {
  const wordAttr = {
    phonetic: input.phonetic ?? '',
    means: input.means ?? [],
  }
  return request<unknown>('add_star_word', {
    method: 'POST',
    body: {
      word: input.word,
      article_id: input.articleId,
      word_attr: JSON.stringify(wordAttr),
      sentence: input.sentence ?? '',
      translate: input.translate ?? '',
    },
  }).then(() => undefined)
}

/** 服务端从 query 读取 word */
export function delStarWord(word: string): Promise<void> {
  return request<unknown>('del_star_word', {
    method: 'POST',
    query: { word },
    body: { word },
  }).then(() => undefined)
}

export function batchDelStarWords(words: string[]): Promise<void> {
  return request<unknown>('batch_del_star_words', {
    method: 'POST',
    body: { words },
  }).then(() => undefined)
}

export function getCollectWordsStatistics(): Promise<{
  starWordsCount: number
  statisticOverall: WordStatistic
}> {
  return request<Raw>('collect_words/statistics').then((raw) => ({
    starWordsCount: Number(raw?.star_words_count ?? 0),
    statisticOverall: mapStat(raw?.statistic_overall as Raw),
  }))
}
