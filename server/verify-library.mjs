#!/usr/bin/env node
// Read-only acceptance check for the 2026-12-17 snapshot on a cloud test server.
// Do not fetch every chapter body or submit any reading activity.
import assert from 'node:assert/strict'

const root = process.argv[2]?.replace(/\/+$/, '')
if (!root) throw new Error('Usage: node verify-library.mjs http://127.0.0.1:PORT')
const started = Date.now()
async function get(path) {
  const res = await fetch(root + path, { redirect: 'error', signal: AbortSignal.timeout(60000) })
  assert.equal(res.status, 200, path)
  return res.json()
}
async function api(endpoint) {
  const result = await get('/api/ireading/new_reading/' + endpoint)
  assert.equal(result.code, 1, endpoint + ' ' + result.message)
  return result.data
}

const health = await get('/health')
assert.equal(health.data_mode, 'corpus')
assert.deepEqual(health.counts, { books: 950, articles: 8575, packages: 325 })
assert.equal(health.dictionary.total, 786334)
const quote = await api('home/daily_quote')
assert.ok(quote?.sentence && quote.translate && quote.book_id)

const books = new Map()
let cursor = 0
for (;;) {
  const page = await api('get_books?brief=1&page_size=100&last_book_id=' + cursor)
  assert.ok(page.page_items.length > 0 && page.page_items.length <= 100)
  for (const b of page.page_items) {
    assert.ok(!cursor || b.book_id < cursor)
    assert.ok(!books.has(b.book_id))
    assert.equal(b.catalog, undefined)
    books.set(b.book_id, b)
    cursor = b.book_id
  }
  if (page.page_over) break
}
assert.equal(books.size, 836)
assert.equal([...books.values()].filter((b) => b.reading_mode === 1).length, 20)
console.log('All readable books', books.size, 'in', Date.now() - started, 'ms')

// Scope the exhaustive directory scan to an isolated test instance.
if (process.argv.includes('--all-chapters')) {
  assert.match(root, /^http:\/\/127\.0\.0\.1:\d+$/)
  const allIds = new Set()
  for (const brief of books.values()) {
    const detail = await api('get_book_info?book_id=' + brief.book_id)
    const chapters = detail.chapter_simple_info
    assert.ok(detail.readable && chapters.length, 'Empty book ' + brief.book_id)
    assert.equal(brief.chapter_count, chapters.length)
    assert.equal(detail.chapter_count, chapters.length)
    assert.ok(chapters.some((ch) => ch.chapter_id === brief.article_id), 'Invalid entry for book ' + brief.book_id)
    for (const ch of chapters) {
      assert.ok(ch.chapter_id > 0 && !allIds.has(ch.chapter_id))
      assert.ok(ch.is_online, 'Hidden chapter ' + ch.chapter_id)
      allIds.add(ch.chapter_id)
    }
  }
  assert.equal(allIds.size, health.counts.articles)
  console.log('Available chapters across all directories', allIds.size)
}

const packs = new Map()
for (let n = 1; ; n++) {
  const page = await api('get_book_packages?page_size=100&brief=1&page=' + n)
  assert.ok(page.page_items.length && page.page_items.length <= 100)
  for (const pack of page.page_items) {
    assert.ok(!packs.has(pack.pack_id) && pack.book_count > 0)
    assert.equal(pack.books, undefined)
    packs.set(pack.pack_id, pack.book_count)
  }
  if (page.page_over) {
    assert.equal(packs.size, page.total)
    break
  }
}
const lastPack = [...packs.keys()].at(-1)
assert.equal(packs.size, 250) // Other packs contain no readable members.
const detail = await api('get_book_package_info?book_package_id=' + lastPack)
assert.equal(detail.books.length, packs.get(lastPack))
assert.ok(detail.books.every((b) => books.has(b.book_id)))
console.log('Visible packs', packs.size)

const book = await api('get_book_info?book_id=1473')
assert.equal(book.chapter_simple_info.length, 16)
assert.ok(book.chapter_simple_info.every((ch) => ch.is_online))
const last = book.chapter_simple_info.at(-1)
const ending = await api('get_article_data?article_id=' + last.chapter_id)
assert.equal(ending.article_type, 'interactive_version')
assert.ok(ending.article_info.pages?.length)
// A regular lesson near the end of the descending catalog.
const article = await api('get_article_data?article_id=350')
assert.ok(article.book.chapter_simple_info.some((ch) => ch.chapter_id === article.id && ch.is_online))
assert.ok(article.article_info.content.paragraphs.some((p) => p.sentences?.length))
if (health.dictionary.ecdict) {
  const preview = await api('preview_word_list?articleId=350')
  assert.ok(preview.candidates.some((word) => word.means[0]?.mean && word.accentUk))
}
const title = String(article.title_cn || article.title).trim()
assert.ok(title)
const matches = await api('get_all_articles?page_size=100&keyword=' + encodeURIComponent(title))
assert.ok(matches.page_items.some((item) => item.article_id === article.id))
const noMatches = await api('get_all_articles?keyword=__mint_no_such_title_f41e__')
assert.deepEqual(noMatches.page_items, [])
console.log('Extra chapter and filtered article search OK')

const stories = await api('interactive_story/books')
assert.equal(stories.books.length, 20)
const story = await api('get_book_info?book_id=' + stories.books[0].book_id)
const intro = await api('get_article_data?article_id=' + story.chapter_simple_info[0].chapter_id)
assert.ok(intro.article_info.pages?.length)
for (const word of ['Serendipity', 'Meticulous', '“Look   up!”', 'on the other hand']) {
  const result = await api('query_word_dict?word=' + encodeURIComponent(word))
  assert.equal(result.is_valid, 1, word)
  assert.ok(result.mean_info[0].means)
  if (word === 'Meticulous') assert.ok(result.ukPhonetic.accent)
  if (word.includes('Look')) assert.ok(result.mean_info.length > 1)
}
assert.equal((await api('query_word_dict?word=nonexistent_mint_x2af')).is_valid, 0)
console.log('Interactive chapter and dictionary OK', health.dictionary, 'overall', Date.now() - started, 'ms')
