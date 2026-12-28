'use strict';

const readerFields = require('./reader-fields.json');

// Raw ZIPs and old SQLite snapshots may embed the source reader's progress.
// Only visit resource envelopes. Questions and story data have their own fields.
function stripReaderState(record) {
  if (!record || typeof record !== 'object') return record;
  for (const key of readerFields) delete record[key];
  for (const key of ['book', 'book_version', 'catalog']) stripReaderState(record[key]);
  if (Array.isArray(record.books)) record.books.forEach(stripReaderState);
  return record;
}

// Keep unbounded JSON (chapter lists, lessons and pack members) out of list
// responses. Detail endpoints still return the full record.
function pick(record, fields) {
  return Object.fromEntries(fields.map((key) => [key, record[key]]));
}

const bookFields = [
  'book_id', 'book_version_id', 'name', 'name_cn', 'title', 'title_cn', 'author', 'author_en',
  'nationality', 'cover_img', 'thumbnail_img', 'intro_detail', 'intro', 'chapter_count',
  'tags', 'option_tags', 'grade', 'grade_show_name', 'douban_score', 'recommend_percent',
  'is_in_bookshelf', 'reading_mode', 'article_id', 'is_read_over', 'last_read_article_id', 'user_read_percent',
];
const articleFields = [
  'id', 'book_id', 'book_version_id', 'chapter', 'sku_chapter_id', 'sku_lesson_id', 'title',
  'title_cn', 'author', 'cover_img', 'thumbnail', 'words_count', 'tags', 'grade', 'article_type',
  'online_time', 'can_read',
];

function bookBrief(book) {
  return pick(book, bookFields);
}

function articleBrief(article) {
  return pick(article, articleFields);
}

function packageBrief(pack, count) {
  return {
    pack_id: pack.pack_id, name: pack.name, name_cn: pack.name_cn,
    cover_img: pack.cover_img || pack.cover_img_across || pack.cover_img_long,
    intro: pack.subtitle || pack.desc || pack.detail, book_count: count,
  };
}

// The legacy online flag describes the original publisher's catalog. The
// local edition can only open rows with an actual body in a readable book.
function bookChapters(book, articles) {
  if (book.readable === false) return [];
  const original = Array.isArray(book.chapter_simple_info) ? book.chapter_simple_info : [];
  const byId = new Map(original.map((item) => [Number(item.chapter_id), item]));
  const chapters = [];
  for (const [id, article] of articles) {
    const item = byId.get(id);
    chapters.push({
      sku_lesson_id: article.sku_lesson_id || null,
      chapter_title: article.title || '', chapter_title_cn: article.title_cn || '',
      chapter_author: article.author || null, chapter_over_img: article.cover_img || null,
      chapter_thumbnail_img: article.thumbnail || null, words_count: article.words_count || 0,
      ...item, chapter_id: id, chapter_num: Number(item?.chapter_num || article.chapter || 0), is_online: 1,
    });
  }
  return chapters.sort((a, b) => a.chapter_num - b.chapter_num || a.chapter_id - b.chapter_id);
}

// Old snapshots only have the chapter JSON. Build a compact projection before
// accepting traffic, once per import. The SQLite importer clears the marker
// along with the old corpus metadata. No reading activity is indexed here.
function prepareSqliteBriefs(db) {
  const ready = db.prepare("SELECT value FROM meta WHERE key = 'article_briefs:v1'");
  if (ready.get()) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!ready.get()) {
      db.exec(`CREATE TABLE IF NOT EXISTS article_briefs (
          id INTEGER PRIMARY KEY, book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, data TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS briefs_book_chapter ON article_briefs(book_id, chapter, id);
        DELETE FROM article_briefs;`);
      const insert = db.prepare('INSERT INTO article_briefs(id, book_id, chapter, data) VALUES (?, ?, ?, ?)');
      for (const row of db.prepare('SELECT id, book_id, chapter, data FROM articles').iterate()) {
        const brief = articleBrief(JSON.parse(row.data));
        insert.run(row.id, row.book_id, row.chapter, JSON.stringify(brief));
      }
      db.exec("INSERT INTO meta VALUES ('article_briefs:v1', '1')");
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// Both backends supply these fields from their own reader state.
function readInfo(progress = {}) {
  const answers = Object.entries(progress.answers || {})
    .map(([index, answer]) => ({ ...answer, problem_index: Number(index) }))
    .sort((a, b) => a.problem_index - b.problem_index);
  return {
    is_done: Number(progress.is_done || 0),
    first_done_at: (progress.first_done_at || '').slice(0, 19),
    last_read_at: (progress.updated_at || '').slice(0, 19),
    read_msec: Number(progress.read_msec || 0),
    result: progress.result ?? null,
    user_answers: answers,
  };
}

function bookProgress(row = {}) {
  const ids = row.done_ids || [];
  const chapters = row.chapters || 0;
  return {
    read_done_article_ids: ids,
    read_chapter_count: ids.length,
    last_read_article_id: row.last_id || 0,
    last_read_time: (row.last_time || '').slice(0, 19),
    user_read_percent: chapters ? Math.floor(ids.length * 100 / chapters) : 0,
    is_read_over: chapters && ids.length === chapters ? 1 : 0,
  };
}

module.exports = {
  bookBrief, articleBrief, packageBrief, bookChapters, prepareSqliteBriefs, stripReaderState,
  readInfo, bookProgress,
};
