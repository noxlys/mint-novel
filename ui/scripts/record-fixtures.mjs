#!/usr/bin/env node
/**
 * 从本地后端录制 P0 接口返回，保存到 src/api/__fixtures__/
 * 用法：node scripts/record-fixtures.mjs [baseUrl]
 * 默认 baseUrl: http://localhost:8787
 * 只调用只读接口，不写数据。
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = (process.argv[2] || process.env.MINT_API_BASE || 'http://localhost:8787').replace(/\/$/, '')
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../src/api/__fixtures__')
const PREFIX = '/api/ireading/new_reading'

const CALLS = [
  ['get_user_info'],
  ['get_settings'],
  ['get_red_dot'],
  ['home/today_commend'],
  ['home/hot_read_books'],
  ['home/daily_quote'],
  ['home/recommend_novels'],
  ['home/monthly_top_novels'],
  ['home/book_friend_recommend'],
  ['home/daily_free_book'],
  ['adv_material/get', { advId: 40 }],
  ['get_my_bookshelf'],
  ['star_words'],
  ['collect_words/statistics'],
  ['interactive_story/books'],
  ['get_books'],
  ['get_tags'],
  ['get_grades'],
  ['get_book_packages'],
  ['get_book_info', { book_id: 101 }],
  ['get_book_package_info', { package_id: 1 }],
  ['get_all_articles'],
  ['get_article_data', { article_id: 1005, book_id: 103 }],
  ['get_book_article', { article_id: 1005, book_id: 103 }],
  ['get_knowledge_cards', { article_id: 1005 }],
  ['get_notes', { article_id: 1005 }],
  ['get_my_notes'],
  ['query_word_dict', { word: 'gift' }],
  ['interactive_story/version_list', { book_id: 201 }],
  ['interactive_story/path_detail', { book_id: 201 }],
  ['interactive_story/current_run_state', { book_id: 201 }],
  ['interactive_story/book_capacities', { book_id: 201 }],
  ['interactive_story/book_tasks', { book_id: 201 }],
  ['get_daily_list'],
  ['user_stat_data'],
  ['get_my_read_books'],
  ['get_my_done_articles'],
]

function fileName(action, query) {
  const q = query ? Object.entries(query).map(([k, v]) => `${k}-${v}`).join('_') : ''
  return `${action.replace(/\//g, '__')}${q ? '__' + q : ''}.json`
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const summary = []
  for (const [action, query] of CALLS) {
    const url = new URL(`${BASE}${PREFIX}/${action}`)
    for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, String(v))
    try {
      const res = await fetch(url)
      const json = await res.json()
      const file = fileName(action, query)
      await writeFile(join(OUT_DIR, file), JSON.stringify(json, null, 2) + '\n')
      summary.push(`ok   ${action} -> ${file} (code=${json.code}, data=${json.data === null ? 'null' : typeof json.data})`)
    } catch (err) {
      summary.push(`FAIL ${action}: ${err.message}`)
    }
  }
  console.log(summary.join('\n'))
  console.log(`\nfixtures saved to ${OUT_DIR}`)
}

main()
