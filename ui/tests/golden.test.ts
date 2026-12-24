import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  getSettings,
  getUserInfo,
  getUserStatData,
  getUserStatDetailTotal,
  getWeeklyStatDetail,
} from '../src/api/user'
import {
  getAdvMaterial,
  getBookFriendRecommend,
  getDailyFreeBook,
  getDailyQuote,
  getHotReadBooks,
  getMonthlyTopNovels,
  getRecommendNovels,
  getTodayCommend,
} from '../src/api/home'
import { getMyBookshelf } from '../src/api/shelf'
import {
  getStoryArticle,
  getStoryBookDetail,
  getStoryBooks,
  getStoryCapacities,
  getStoryPathDetail,
  getStoryRunState,
  getStorySummary,
  getStoryTasks,
  getStoryVersions,
} from '../src/api/story'
import {
  getArticleData,
  getKnowledgeCards,
  getMyNotes,
  getNotes,
  queryWordDict,
} from '../src/api/reader'
import {
  getAllArticles,
  getBookDetail,
  getBookInfo,
  getBookMallTags,
  getBookPackageInfo,
  getBookPackages,
  getBooks,
  getDailyList,
  getGrades,
  getMyDoneArticles,
  getMyReadBooks,
  getTags,
} from '../src/api/book'
import { getCollectWordsStatistics, getStarWords } from '../src/api/words'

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
  {
    name: 'get_article_data',
    fixture: 'get_article_data__article_id-1005_book_id-103.json',
    run: () => getArticleData({ article_id: 1005, book_id: 103 }),
  },
  { name: 'query_word_dict', fixture: 'query_word_dict__word-gift.json', run: () => queryWordDict('gift') },
  { name: 'star_words', fixture: 'star_words.json', run: () => getStarWords() },
  {
    name: 'collect_words_statistics',
    fixture: 'collect_words__statistics.json',
    run: () => getCollectWordsStatistics(),
  },
  { name: 'get_notes', fixture: 'get_notes__article_id-1005.json', run: () => getNotes(1005) },
  {
    name: 'get_knowledge_cards',
    fixture: 'get_knowledge_cards__article_id-1005.json',
    run: () => getKnowledgeCards(1005),
  },
  {
    name: 'story_book_detail',
    fixture: 'get_book_info__book_id-101.json',
    run: () => getStoryBookDetail(101),
  },
  {
    name: 'story_versions',
    fixture: 'interactive_story__version_list__book_id-201.json',
    run: () => getStoryVersions(201),
  },
  {
    name: 'story_path_detail',
    fixture: 'interactive_story__path_detail__book_id-201.json',
    run: () => getStoryPathDetail(3001, 1),
  },
  {
    name: 'story_run_state',
    fixture: 'interactive_story__current_run_state__book_id-201.json',
    run: () => getStoryRunState(201, 1),
  },
  {
    name: 'story_capacities',
    fixture: 'interactive_story__book_capacities__book_id-201.json',
    run: () => getStoryCapacities(201, 1),
  },
  {
    name: 'story_tasks',
    fixture: 'interactive_story__book_tasks__book_id-201.json',
    run: () => getStoryTasks(201, 1),
  },
  {
    name: 'story_article',
    fixture: 'get_article_data__article_id-3001.json',
    run: () => getStoryArticle(3001),
  },
  {
    name: 'story_summary',
    fixture: 'interactive_story__summary__article_id-3001.json',
    run: () => getStorySummary(3001, 2),
  },
  { name: 'get_books', fixture: 'get_books.json', run: () => getBooks({ page_size: 100 }) },
  { name: 'get_book_detail', fixture: 'get_book_info__book_id-101.json', run: () => getBookDetail(101) },
  { name: 'get_book_packages', fixture: 'get_book_packages.json', run: () => getBookPackages() },
  {
    name: 'get_book_package_info',
    fixture: 'get_book_package_info__package_id-1.json',
    run: () => getBookPackageInfo(1),
  },
  { name: 'get_tags', fixture: 'get_tags.json', run: () => getTags() },
  { name: 'get_grades', fixture: 'get_grades.json', run: () => getGrades() },
  { name: 'get_all_articles', fixture: 'get_all_articles.json', run: () => getAllArticles() },
  { name: 'get_daily_list', fixture: 'get_daily_list.json', run: () => getDailyList() },
  { name: 'get_my_read_books', fixture: 'get_my_read_books.json', run: () => getMyReadBooks() },
  { name: 'get_my_done_articles', fixture: 'get_my_done_articles.json', run: () => getMyDoneArticles() },
  { name: 'get_my_notes', fixture: 'get_my_notes.json', run: () => getMyNotes() },
  { name: 'get_settings', fixture: 'get_settings.json', run: () => getSettings() },
  { name: 'user_stat_data', fixture: 'user_stat_data.json', run: () => getUserStatData() },
  { name: 'get_weekly_stat_detail', fixture: 'user_stat_detail__week.json', run: () => getWeeklyStatDetail() },
  {
    name: 'get_user_stat_detail_total',
    fixture: 'user_stat_detail_total.json',
    run: () => getUserStatDetailTotal(),
  },
  { name: 'get_adv_material', fixture: 'adv_material__get__advId-40.json', run: () => getAdvMaterial(40) },
  { name: 'get_book_mall_tags', fixture: 'get_book_mall_tags.json', run: () => getBookMallTags() },
  { name: 'boundary_book_mall_tags', fixture: 'boundary_book_mall_tags.json', run: () => getBookMallTags() },
  { name: 'get_book_info', fixture: 'get_book_info__book_id-101.json', run: () => getBookInfo(101) },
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
