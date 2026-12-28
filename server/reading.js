'use strict';

const db = require('./db');
const { readInfo, bookProgress: bookFields } = require('./library');
const { CHECK_IN, timestamp } = require('./reading-stats');

function articleId(input) {
  const id = Number(input.article_id ?? input.articleId);
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

async function recordTime(id, delta, at = timestamp()) {
  if (!id || !Number.isSafeInteger(delta) || delta <= 0) return false;
  const day = at.slice(0, 10);
  return db.transaction(async (client) => {
    const saved = await client.query(`
      INSERT INTO article_progress AS p (article_id, read_msec, updated_at)
      SELECT id, $2, $3 FROM articles WHERE id = $1
      ON CONFLICT (reader_id, article_id) DO UPDATE SET
        read_msec = p.read_msec + excluded.read_msec,
        updated_at = GREATEST(p.updated_at, excluded.updated_at)`, [id, delta, at]);
    if (!saved.rowCount) return false;
    await client.query(`
      INSERT INTO reading_daily (read_date, article_id, read_msec) VALUES ($1, $2, $3)
      ON CONFLICT (reader_id, read_date, article_id) DO UPDATE SET
        read_msec = reading_daily.read_msec + excluded.read_msec`, [day, id, delta]);
    const daily = await client.query('SELECT sum(read_msec) AS ms FROM reading_daily WHERE read_date = $1', [day]);
    const ms = Number(daily.rows[0].ms);
    return ms >= CHECK_IN && ms - delta < CHECK_IN;
  });
}

async function complete(id, result, at = timestamp()) {
  return db.transaction((client) => completeInTransaction(client, id, result, at));
}

async function completeInTransaction(client, id, result, at = timestamp()) {
  const flags = { bookDone: '0', dailyDone: '0' };
  if (!id) return flags;
  const book = await client.query(`
    SELECT b.id, a.data->>'article_type' = 'interactive_version' AS interactive
    FROM articles a JOIN books b ON b.id = a.book_id
    WHERE a.id = $1`, [id]);
  if (!book.rowCount) return flags;
  if (book.rows[0].interactive) flags.firstDone = '0';
  const saved = await client.query(`
    INSERT INTO article_progress AS p (article_id, is_done, first_done_at, updated_at, done_words, result)
    SELECT id, 1, $2, $2,
      CASE WHEN data->>'words_count' ~ '^[0-9]{1,9}$' THEN (data->>'words_count')::int ELSE 0 END, $3::jsonb
    FROM articles WHERE id = $1
    ON CONFLICT (reader_id, article_id) DO UPDATE SET
      is_done = 1, first_done_at = excluded.first_done_at, done_words = excluded.done_words,
      result = excluded.result, updated_at = GREATEST(p.updated_at, excluded.updated_at)
    WHERE p.is_done = 0`, [id, at, result == null ? null : JSON.stringify(result)]);
  if (!saved.rowCount) return flags;
  if (book.rows[0].interactive) flags.firstDone = '1';
  const unfinished = await client.query(`
    SELECT 1 FROM articles a LEFT JOIN article_progress p ON p.article_id = a.id
    WHERE a.book_id = $1 AND p.is_done IS DISTINCT FROM 1 LIMIT 1`, [book.rows[0].id]);
  if (!unfinished.rowCount) flags.bookDone = '1';

  // dailyRead is the timer toast. dailyDone opens the end-of-article card,
  // once on the first new completion after reaching the same threshold.
  const day = at.slice(0, 10);
  const claimed = await client.query(`
    INSERT INTO kv (key, value)
    SELECT 'reading:last_daily_done', $1
    WHERE (SELECT sum(read_msec) FROM reading_daily WHERE read_date = $2) >= $3
    ON CONFLICT (reader_id, key) DO UPDATE SET value = excluded.value WHERE kv.value < excluded.value`,
    [JSON.stringify(day), day, CHECK_IN]);
  if (claimed.rowCount) flags.dailyDone = '1';
  return flags;
}

async function recordLookup(id, word) {
  if (!id || !word || word.length > 256) return;
  // Update the usage counter and the unique list in one statement. The
  // chapter summary lists a repeated word once, but every lookup counts.
  await db.query(`
    WITH counted AS (
      INSERT INTO article_progress AS p (article_id, word_searched_count, updated_at)
      SELECT id, 1, $2 FROM articles WHERE id = $1
      ON CONFLICT (reader_id, article_id) DO UPDATE SET
        word_searched_count = p.word_searched_count + 1,
        updated_at = GREATEST(p.updated_at, excluded.updated_at)
      RETURNING article_id
    )
    INSERT INTO article_lookups AS l (article_id, word, last_at)
    SELECT counted.article_id, $3, $2 FROM counted JOIN articles a ON a.id = counted.article_id
    WHERE a.data->>'article_type' = 'interactive_version'
    ON CONFLICT (reader_id, article_id, word) DO UPDATE SET last_at = GREATEST(l.last_at, excluded.last_at)`,
    [id, timestamp(), word.toLowerCase()]);
}

// Android and web-v2 send question IDs. Legacy H5 and readInfo use zero-based
// positions in the article. Resolve and score the entire batch before writing.
async function recordAnswers(id, answers) {
  if (!id || !Array.isArray(answers) || !answers.length) return false;
  return db.transaction(async (client) => {
    const result = await client.query(
      "SELECT data->'problem_info' AS info FROM articles WHERE id = $1", [id]);
    const info = result.rows[0]?.info;
    const questions = info?.content?.questions ?? info?.questions;
    if (!Array.isArray(questions) || answers.length > questions.length) return false;
    const indexes = new Map();
    for (const [index, question] of questions.entries()) {
      const key = Number.isSafeInteger(question?.id) ? question.id : index + 1;
      if (indexes.has(key)) return false;
      indexes.set(key, index);
    }
    const updates = {};
    for (const item of answers) {
      const index = indexes.get(item?.id);
      if (index === undefined || Object.hasOwn(updates, index)) return false;
      const q = questions[index];
      const choice = item.answer;
      if (!Number.isSafeInteger(choice) || choice < 0 || !Array.isArray(q?.options) || !q.options[choice]) return false;
      const key = q.answer ?? q.a;
      const correct = q.options.some((o) => o?.correct)
        ? !!q.options[choice].correct
        : choice === Number((Array.isArray(key) ? key[0] : key) ?? 0);
      updates[index] = { problem_answer: choice, problem_result: Number(correct) };
    }
    await client.query(`
      INSERT INTO article_progress AS p (article_id, answers, updated_at)
      VALUES ($1, $2::jsonb, $3)
      ON CONFLICT (reader_id, article_id) DO UPDATE SET
        answers = COALESCE(p.answers, '{}'::jsonb) || excluded.answers,
        updated_at = GREATEST(p.updated_at, excluded.updated_at)`, [id, updates, timestamp()]);
    return true;
  });
}

async function recordAnswer(id, input) {
  if (!id) return;
  const index = input.problem_index == null ? null : Number(input.problem_index);
  if (index != null && (!Number.isSafeInteger(index) || index < 0)) return;
  const answer = JSON.stringify({ problem_answer: input.problem_answer, problem_result: input.problem_result });
  // Merge the submitted question while the row is locked, never an old snapshot
  // of all answers. Older clients omit the index when appending a question.
  await db.query(`
    INSERT INTO article_progress AS p (article_id, answers, updated_at)
    SELECT id, jsonb_build_object(COALESCE($2::text, '0'), $3::jsonb), $4 FROM articles WHERE id = $1
    ON CONFLICT (reader_id, article_id) DO UPDATE SET
      answers = COALESCE(p.answers, '{}'::jsonb) || jsonb_build_object(
        COALESCE($2::text, (SELECT COALESCE(max(k::bigint) + 1, 0)::text
          FROM jsonb_object_keys(p.answers) k WHERE k ~ '^[0-9]{1,16}$')), $3::jsonb),
      updated_at = GREATEST(p.updated_at, excluded.updated_at)`, [id, index, answer, timestamp()]);
}

// Derive progress from the chapters actually present. Imported catalog JSON
// can include another reader's last chapter or stale completion flags.
async function books(ids = null) {
  const rows = await db.all(`
    SELECT a.book_id, count(*)::int AS chapters,
           (array_agg(a.id ORDER BY a.chapter, a.id))[1] AS first_id,
           array_agg(a.id ORDER BY a.chapter, a.id) FILTER (WHERE p.is_done = 1) AS done_ids,
           (array_agg(p.article_id ORDER BY p.updated_at DESC NULLS LAST, a.chapter DESC, a.id DESC)
             FILTER (WHERE p.article_id IS NOT NULL))[1] AS last_id,
           max(p.updated_at) AS last_time, max(p.first_done_at) AS finished_at,
           sum(p.read_msec) AS read_msec
    FROM articles a LEFT JOIN article_progress p ON p.article_id = a.id
    ${ids ? 'WHERE a.book_id = ANY(?::int[])' : ''}
    GROUP BY a.book_id`, ids ? [ids] : []);
  return new Map(rows.map((row) => [row.book_id, row]));
}

async function bookCards(ids) {
  // Prefer the most recently started unfinished chapter, then the first
  // unread chapter. Keep the card available for removal after completion.
  const rows = await db.all(`
    SELECT b.id, b.data - 'catalog' - 'chapter_simple_info' AS book, next.*
    FROM books b JOIN (
      SELECT DISTINCT ON (a.book_id) a.book_id, a.id AS article_id, a.chapter,
             count(*) OVER book AS chapters,
             count(*) FILTER (WHERE p.is_done = 1) OVER book AS done
      FROM articles a LEFT JOIN article_progress p ON p.article_id = a.id
      WHERE a.book_id = ANY(?::int[])
      WINDOW book AS (PARTITION BY a.book_id)
      ORDER BY a.book_id, COALESCE(p.is_done, 0), p.updated_at DESC NULLS LAST, a.chapter, a.id
    ) next ON next.book_id = b.id
    WHERE COALESCE(b.data->>'readable', 'true') IN ('1', 'true')`, [ids]);
  return new Map(rows.map(({ id, book, article_id, chapter, chapters, done }) => [id, {
    bookId: id, bookName: book.name || '', bookNameCn: book.name_cn || '',
    coverImg: book.cover_img || `/static/cover/${id}.svg`,
    bookExtraAttrs: typeof book.extra_attrs === 'string' ? book.extra_attrs : JSON.stringify(book.extra_attrs || {}),
    chapterCount: Number(chapters), readChapterCount: Number(done), bookDone: done === chapters,
    articleId: article_id, articleChapter: chapter,
    readingMode: Number(book.reading_mode || 0), updateStatus: Number(book.update_status || 0),
    canRead: true, bookStatus: 0,
  }]));
}

module.exports = { articleId, recordTime, complete, completeInTransaction, recordLookup, recordAnswer, recordAnswers, readInfo, bookFields, books, bookCards };
