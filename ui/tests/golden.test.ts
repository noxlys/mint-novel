import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getUserInfo } from '../src/api/user'
import {
  getBookFriendRecommend,
  getDailyFreeBook,
  getDailyQuote,
  getHotReadBooks,
  getMonthlyTopNovels,
  getRecommendNovels,
  getTodayCommend,
} from '../src/api/home'
import { getMyBookshelf } from '../src/api/shelf'
import { getStoryBooks } from '../src/api/story'

/**
 * 双端一致测试（golden）：
 * - `npm run golden` 重新生成 ui/src/api/__golden__/*.golden.json
 * - `npm test` 校验当前 mapper 输出与 golden 一致
 * Kotlin 侧 GoldenTest 读取同一份 fixtures 与 golden 做比对。
 */

const here = dirname(fileURLToPath(import.meta.url))
const FIXTURE_DIR = resolve(here, '../src/api/__fixtures__')
const GOLDEN_DIR = resolve(here, '../src/api/__golden__')
const UPDATE = process.env.UPDATE_GOLDEN === '1'

interface GoldenCase {
  name: string
  fixture: string
  run: () => Promise<unknown>
}

const CASES: GoldenCase[] = [
  { name: 'get_user_info', fixture: 'get_user_info.json', run: () => getUserInfo() },
  { name: 'home_today_commend', fixture: 'home__today_commend.json', run: () => getTodayCommend() },
  { name: 'home_hot_read_books', fixture: 'home__hot_read_books.json', run: () => getHotReadBooks() },
  { name: 'home_recommend_novels', fixture: 'home__recommend_novels.json', run: () => getRecommendNovels() },
  { name: 'home_monthly_top_novels', fixture: 'home__monthly_top_novels.json', run: () => getMonthlyTopNovels() },
  {
    name: 'home_book_friend_recommend',
    fixture: 'home__book_friend_recommend.json',
    run: () => getBookFriendRecommend(),
  },
  { name: 'home_daily_quote', fixture: 'home__daily_quote.json', run: () => getDailyQuote() },
  { name: 'home_daily_free_book', fixture: 'home__daily_free_book.json', run: () => getDailyFreeBook() },
  { name: 'get_my_bookshelf', fixture: 'get_my_bookshelf.json', run: () => getMyBookshelf() },
  { name: 'interactive_story_books', fixture: 'interactive_story__books.json', run: () => getStoryBooks() },
]

export function normalizeGolden(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeGolden)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    const source = value as Record<string, unknown>
    for (const key of Object.keys(source).sort()) {
      const v = source[key]
      if (v === undefined || v === null) continue
      out[key] = normalizeGolden(v)
    }
    return out
  }
  return value
}

describe('golden', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  for (const c of CASES) {
    it(c.name, async () => {
      const fixture = JSON.parse(readFileSync(resolve(FIXTURE_DIR, c.fixture), 'utf8'))
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => fixture,
        }),
      )
      const actual = normalizeGolden(await c.run())
      const goldenPath = resolve(GOLDEN_DIR, `${c.name}.golden.json`)
      if (UPDATE) {
        mkdirSync(GOLDEN_DIR, { recursive: true })
        writeFileSync(goldenPath, JSON.stringify(actual, null, 2) + '\n')
      }
      expect(
        existsSync(goldenPath),
        `缺少 golden 文件 ${goldenPath}，请运行 npm run golden`,
      ).toBe(true)
      const saved = normalizeGolden(JSON.parse(readFileSync(goldenPath, 'utf8')))
      expect(saved).toEqual(actual)
    })
  }
})
