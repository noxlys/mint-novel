'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const { Pool } = require('pg');
const readerSchema = require('./reader-schema');
const request = new AsyncLocalStorage();

const DATABASE_URL = process.env.DATABASE_URL?.trim();
if (!DATABASE_URL) throw new Error('Set DATABASE_URL before using the PostgreSQL backend or importer');

const pool = new Pool({ connectionString: DATABASE_URL });

function toPg(sql) {
  let index = 0;
  return String(sql).replace(/\?/g, () => `$${++index}`);
}

function asJson(value) {
  if (value == null) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function query(sql, params = []) {
  return (request.getStore()?.client || pool).query(toPg(sql), params);
}

async function get(sql, params = []) {
  const result = await query(sql, params);
  return result.rows[0];
}

async function all(sql, params = []) {
  const result = await query(sql, params);
  return result.rows;
}

async function run(sql, params = []) {
  const result = await query(sql, params);
  const row = result.rows[0] || {};
  return {
    changes: result.rowCount || 0,
    lastInsertRowid: row.id != null ? Number(row.id) : 0,
  };
}

async function exec(sql) {
  await (request.getStore()?.client || pool).query(sql);
}

async function transaction(work) {
  const current = request.getStore();
  if (current) {
    // Story errors become ordinary API responses. Roll back the partial
    // operation even when a handler catches the error inside the request.
    const { client } = current;
    await client.query('SAVEPOINT reader_operation');
    try {
      const value = await work(client);
      await client.query('RELEASE SAVEPOINT reader_operation');
      return value;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT reader_operation');
      throw error;
    }
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function withReader(client, readerId, work) {
  // Transaction-local settings disappear on COMMIT and ROLLBACK. Never set a
  // reader on a pool connection outside the transaction which owns it.
  await client.query("SELECT set_config('mint.reader_id', $1, true)", [readerId ? String(readerId) : '']);
  return request.run({ client, readerId }, work);
}

function readerId() {
  return request.getStore()?.readerId || 0;
}

async function initSchema() {
  await transaction(async (client) => {
    // CREATE TABLE IF NOT EXISTS alone does not serialize first-time DDL.
    await client.query("SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext('mint.schema'))");
    await createTables(client);
    if (!(await client.query("SELECT to_regclass('reader_devices') AS installed")).rows[0].installed) {
      await migrateReadingProgress(client);
      await migrateStoryProgress(client);
      await readerSchema.migrate(client);
    }
  });
}

async function createTables(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY,
      data JSONB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS articles (
      id INTEGER PRIMARY KEY,
      book_id INTEGER NOT NULL,
      chapter INTEGER NOT NULL,
      data JSONB NOT NULL
    );
    ALTER TABLE articles ADD COLUMN IF NOT EXISTS brief JSONB;
    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY,
      article_id INTEGER,
      data JSONB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notes (
      id BIGSERIAL PRIMARY KEY,
      article_id INTEGER,
      sentence_id TEXT,
      content TEXT,
      created_at TEXT,
      comment_type TEXT,
      public_status INTEGER,
      related_key TEXT
    );
    CREATE TABLE IF NOT EXISTS star_words (
      id BIGSERIAL UNIQUE,
      word TEXT PRIMARY KEY,
      data JSONB,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS collect_words (
      id BIGSERIAL PRIMARY KEY,
      source_type TEXT NOT NULL,
      word TEXT NOT NULL,
      data JSONB,
      created_at TEXT,
      is_new INTEGER NOT NULL DEFAULT 1,
      learned INTEGER NOT NULL DEFAULT 0,
      UNIQUE(source_type, word)
    );
    CREATE TABLE IF NOT EXISTS bookshelf (
      book_id INTEGER PRIMARY KEY,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS bookshelf_articles (
      article_id INTEGER PRIMARY KEY,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS bookshelf_packages (
      pack_id INTEGER PRIMARY KEY,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE TABLE IF NOT EXISTS story_state (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    -- Corpus imports replace articles in place. Keep saves independent of
    -- those rows and join them back by both book and chapter when reading.
    CREATE TABLE IF NOT EXISTS story_paths (
      book_id INTEGER NOT NULL,
      version_id INTEGER NOT NULL CHECK (version_id IN (1, 2)),
      article_id INTEGER NOT NULL,
      entry JSONB,
      nodes JSONB NOT NULL DEFAULT '{}',
      events JSONB NOT NULL DEFAULT '[]',
      is_complete BOOLEAN NOT NULL DEFAULT FALSE,
      end_key TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (book_id, version_id, article_id)
    );
    CREATE TABLE IF NOT EXISTS article_lookups (
      article_id INTEGER NOT NULL,
      word TEXT NOT NULL,
      last_at TEXT NOT NULL,
      PRIMARY KEY (article_id, word)
    );
    CREATE TABLE IF NOT EXISTS packages (
      pack_id INTEGER PRIMARY KEY,
      sort_order INTEGER NOT NULL,
      data JSONB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS article_cards (
      article_id INTEGER NOT NULL,
      card_id INTEGER NOT NULL,
      project_id INTEGER,
      PRIMARY KEY(article_id, card_id)
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dict (
      word TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('ecdict', 'corpus')),
      data JSONB NOT NULL,
      PRIMARY KEY (word, source)
    );
    CREATE TABLE IF NOT EXISTS preview_words (
      article_id INTEGER NOT NULL,
      word TEXT NOT NULL,
      status INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT,
      PRIMARY KEY(article_id, word)
    );
    CREATE TABLE IF NOT EXISTS preview_state (
      article_id INTEGER PRIMARY KEY,
      preview_done INTEGER NOT NULL DEFAULT 0,
      done_time TEXT
    );
    CREATE TABLE IF NOT EXISTS read_plans (
      id BIGSERIAL PRIMARY KEY,
      type TEXT NOT NULL,
      ref_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT,
      UNIQUE(type, ref_id)
    );
    CREATE TABLE IF NOT EXISTS article_progress (
      article_id INTEGER PRIMARY KEY,
      read_msec BIGINT NOT NULL DEFAULT 0,
      is_done INTEGER NOT NULL DEFAULT 0,
      first_done_at TEXT,
      done_words INTEGER NOT NULL DEFAULT 0,
      result JSONB,
      answers JSONB,
      word_searched_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS reading_daily (
      read_date DATE NOT NULL,
      article_id INTEGER NOT NULL,
      read_msec BIGINT NOT NULL CHECK (read_msec > 0),
      PRIMARY KEY (read_date, article_id)
    );
    CREATE INDEX IF NOT EXISTS idx_articles_book_chapter ON articles(book_id, chapter);
    -- Keep these predicates aligned with the list and recommendation queries.
    -- They let PostgreSQL filter IDs without decompressing every chapter body.
    CREATE INDEX IF NOT EXISTS idx_articles_noninteractive ON articles(book_id, id)
      WHERE data->>'article_type' IS DISTINCT FROM 'interactive_version';
    CREATE INDEX IF NOT EXISTS idx_articles_daily_rotation ON articles(book_id, chapter, id)
      WHERE COALESCE(data->>'article_type', 'article') NOT IN ('interactive_version', 'exam_version');
    CREATE INDEX IF NOT EXISTS idx_article_cards_article ON article_cards(article_id);
    CREATE INDEX IF NOT EXISTS idx_packages_sort ON packages(sort_order);
  `);
}

async function migrateReadingProgress(client) {
  // kv survives a corpus import. Claim the migration and backfill in one transaction.
  const claimed = await client.query(`
    INSERT INTO kv (key, value) VALUES ('migration:reading_daily_v1', 'true')
    ON CONFLICT DO NOTHING RETURNING key`);
  if (!claimed.rowCount) return;

  await client.query(`
    ALTER TABLE article_progress
      ALTER COLUMN read_msec TYPE BIGINT,
      ADD COLUMN IF NOT EXISTS first_done_at TEXT,
      ADD COLUMN IF NOT EXISTS done_words INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS result JSONB`);
  const legacy = await client.query("SELECT value FROM kv WHERE key = 'read_done'");
  const done = asJson(legacy.rows[0]?.value);
  if (Array.isArray(done)) {
    const ids = done.map(Number).filter((id) => Number.isInteger(id) && id > 0 && id <= 2147483647);
    await client.query(`
      INSERT INTO article_progress (article_id, is_done)
      SELECT DISTINCT unnest($1::int[]), 1
      ON CONFLICT (article_id) DO UPDATE SET is_done = 1`, [ids]);
  }
  // A legacy timestamp is the best available estimate. Keep unknown or
  // malformed dates out of daily charts without losing their lifetime totals.
  const dates = await client.query('SELECT DISTINCT left(updated_at, 10) AS day FROM article_progress');
  const validDays = dates.rows.map(({ day }) => day).filter((day) => {
    if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)) return false;
    const date = new Date(day);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
  });
  await client.query(`
    UPDATE article_progress SET first_done_at = updated_at
    WHERE is_done = 1 AND first_done_at IS NULL AND left(updated_at, 10) = ANY($1::text[])`, [validDays]);
  await client.query(`
    UPDATE article_progress p SET done_words = (a.data->>'words_count')::int
    FROM articles a WHERE p.article_id = a.id AND p.is_done = 1
      AND a.data->>'words_count' ~ '^[0-9]{1,9}$'`);
  await client.query(`
    INSERT INTO reading_daily (read_date, article_id, read_msec)
    SELECT left(updated_at, 10)::date, article_id, read_msec FROM article_progress
    WHERE read_msec > 0 AND left(updated_at, 10) = ANY($1::text[])
    ON CONFLICT DO NOTHING`, [validDays]);
}

async function migrateStoryProgress(client) {
  // Once a version has a path the WebView stops consulting the old completed
  // chapter list. Carry those flags forward without guessing choices or endings.
  await client.query(`
    WITH upgrade AS (
      INSERT INTO kv (key, value) VALUES ('migration:story_paths_v1', 'true')
      ON CONFLICT DO NOTHING RETURNING key
    )
    INSERT INTO story_paths (book_id, version_id, article_id, is_complete, updated_at)
    SELECT a.book_id, 1, a.id, true, COALESCE(p.first_done_at, p.updated_at, '')
    FROM upgrade CROSS JOIN article_progress p JOIN articles a ON a.id = p.article_id
    WHERE p.is_done = 1 AND a.data->>'article_type' = 'interactive_version'
      AND NOT EXISTS (SELECT 1 FROM story_paths s WHERE s.book_id = a.book_id AND s.article_id = a.id)
    ON CONFLICT DO NOTHING`);
}

async function close() {
  await pool.end();
}

module.exports = {
  DATABASE_URL,
  withReader,
  readerId,
  asJson,
  query,
  get,
  all,
  run,
  exec,
  transaction,
  initSchema,
  close,
};
