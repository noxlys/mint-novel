'use strict';

const http = require('node:http');
const dictionary = require('./dictionary');
const { bookBrief, packageBrief, bookChapters } = require('./library');
const { serveAppDownload } = require('./app-download');
const db = require('./db');
const reading = require('./reading');
const storyApi = require('./story');
const culture = require('./culture');
const { timestamp, periodStats, stats, readingTotals, continuousDetail } = require('./reading-stats');
const { buildBooks, buildStory } = require('./seed');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY_BYTES = 1024 * 1024;
const sessions = require('./reader-session');

// Legacy demo metadata is used only when a database has no imported corpus.
let demoStory;

async function seedDatabase(client) {
  await client.query('LOCK TABLE books IN SHARE ROW EXCLUSIVE MODE');
  if ((await client.query("SELECT 1 FROM meta WHERE key = 'corpus'")).rowCount) return;
  const { article: story } = buildStory();
  const { books, articles } = buildBooks({ includeQuiz: true });
  if ((await client.query('SELECT 1 FROM books LIMIT 1')).rowCount) {
    // Upgrade only the exact previous demo. Imported or edited lessons keep
    // their own questions, even when their IDs overlap the sample data.
    for (const article of articles.filter((item) => item.problem_info)) {
      const old = { ...article, problem_info: null };
      delete old._cards;
      await client.query(`
        UPDATE articles SET data = jsonb_set(data, '{problem_info}', $1::jsonb)
        WHERE id = $2 AND book_id = $3 AND data = $4::jsonb`,
        [article.problem_info, article.id, article.book_id, old]);
    }
    const original = buildStory({ legacy: true }).article;
    const upgraded = await client.query(`
      UPDATE articles SET data = $1::jsonb
      WHERE id = $2 AND book_id = $3 AND data = $4::jsonb`,
      [story, original.id, original.book_id, original]);
    if (upgraded.rowCount) {
      await culture.seedCards(client, story);
      await client.query(`
        UPDATE books SET data = jsonb_set(data, '{word_count}', to_jsonb($1::int))
        WHERE id = $2 AND data->>'word_count' = $3`, [story.words_count, story.book_id, String(original.words_count)]);
    }
    return;
  }
  const insBook = 'INSERT INTO books (id, data) VALUES ($1, $2::jsonb)';
  const insArticle = 'INSERT INTO articles (id, book_id, chapter, data) VALUES ($1, $2, $3, $4::jsonb)';
  const insCard = `INSERT INTO cards (id, article_id, data) VALUES ($1, $2, $3::jsonb)
    ON CONFLICT (id) DO UPDATE SET article_id = excluded.article_id, data = excluded.data`;
  for (const book of books) {
    const chapters = book.chapters || [];
    const meta = {
      id: book.id,
      name: book.name,
      name_cn: book.name_cn,
      author: book.author,
      author_en: book.author_en,
      nationality: book.nationality,
      grade: book.grade,
      grade_show_name: book.grade_show_name,
      douban_score: book.douban_score,
      recommend_percent: book.recommend_percent,
      intro_detail: book.intro_detail,
      tags: book.tags,
      option_tags: book.option_tags,
      chapter_count: chapters.length,
      word_count: articles.filter((a) => a.book_id === book.id).reduce((sum, a) => sum + a.words_count, 0),
    };
    await client.query(insBook, [book.id, JSON.stringify(meta)]);
  }
  for (const article of articles) {
    const cards = article._cards || [];
    const copy = { ...article };
    delete copy._cards;
    await client.query(insArticle, [copy.id, copy.book_id, copy.chapter, JSON.stringify(copy)]);
    for (const card of cards) {
      const full = {
        id: card.id,
        bizType: 1,
        componentName: 'articlePhrase',
        attrs: {
          name: card.name,
          types: [6],
          cultureTypes: null,
          translate: card.translate,
          explain: card.explain,
        },
      };
      await client.query(insCard, [card.id, copy.id, JSON.stringify(full)]);
    }
  }
  // Story book + interactive article
  const storyMeta = {
    id: 201, name: story.title, name_cn: story.title_cn, author: story.author,
    author_en: 'Mint Original', nationality: '中国', grade: 500, grade_show_name: '中阶', douban_score: '9.1',
    recommend_percent: 92, intro_detail: '互动故事', tags: ['悬疑', '奇幻'], option_tags: ['上新'], chapter_count: 1,
    reading_mode: 1, word_count: story.words_count,
  };
  await client.query(insBook, [201, JSON.stringify(storyMeta)]);
  await client.query(insArticle, [story.id, story.book_id, story.chapter, JSON.stringify(story)]);
  await culture.seedCards(client, story);
}

async function startServer() {
  const role = await db.get('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user');
  if (!role || role.rolsuper || role.rolbypassrls) {
    throw new Error('Start the API as a non-superuser role without BYPASSRLS');
  }
  // The production service uses a non-owner role. Only the separate import /
  // migration command may create tables or change the shared library.
  if (process.env.MINT_MANAGED_SCHEMA !== '1') {
    await db.initSchema();
    await db.transaction(seedDatabase);
  } else if (!await hasCorpus()) {
    throw new Error('Managed database is missing its imported library');
  }
  await require('./reader-schema').checkRuntime(db.query);
  demoStory = await getBookMeta(201) || {};
  server.listen(PORT, HOST, () => {
    console.log(`Mint Novel self-hosted backend listening on http://${HOST}:${server.address().port}`);
  });
}

function now() {
  return timestamp().slice(0, 19);
}

function baseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function absolutize(value, base) {
  if (typeof value === 'string') {
    return value.startsWith('/static/') ? '/h5/static/' + value.slice('/static/'.length) : value;
  }
  if (Array.isArray(value)) return value.map((v) => absolutize(v, base));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = absolutize(v, base);
    return out;
  }
  return value;
}

async function getBookMeta(id) {
  const row = await db.get('SELECT data FROM books WHERE id = ?', [Number(id)]);
  return row ? db.asJson(row.data) : null;
}

async function hasCorpus() {
  return !!await db.get("SELECT 1 FROM meta WHERE key = 'corpus'");
}

async function getArticle(id) {
  const row = await db.get('SELECT data FROM articles WHERE id = ?', [Number(id)]);
  return row ? db.asJson(row.data) : null;
}

async function getBookPublic(id, req) {
  const meta = await getBookMeta(id);
  if (!meta) return null;
  const chapters = await db.all(`
    SELECT id, chapter, COALESCE(brief, data - 'article_info' - 'audio_list' - 'problem_info') AS data
    FROM articles WHERE book_id = ? ORDER BY chapter, id`, [Number(id)]);
  const articleById = new Map(chapters.map((row) => [Number(row.id), db.asJson(row.data)]));
  const chapterInfo = bookChapters(meta, articleById);
  const progress = reading.bookFields((await reading.books([id])).get(Number(id)));
  const inShelf = !!await db.get('SELECT 1 AS x FROM bookshelf WHERE book_id = ?', [Number(id)]);
  const info = { ...meta };
  delete info.id;
  delete info.readable;
  delete info.catalog;
  info.option_tags = info.option_tags || info.optionTags || [];
  const readable = meta.readable !== false;
  const wordCount = Number(meta.word_count || meta.words_count) ||
    chapters.reduce((sum, row) => sum + (Number(row.data.words_count) || 0), 0);
  const book = {
    ...info,
    book_version_id: meta.id,
    book_id: meta.id,
    sku_chapter_id: meta.sku_chapter_id || chapters[0]?.data.sku_chapter_id || chapters[0]?.id || meta.id * 100,
    chapter_count: readable ? chapterInfo.length : Number(meta.chapter_count || 0),
    chapter_simple_info: chapterInfo,
    reading_mode: Number(meta.reading_mode || 0),
    cover_img: meta.cover_img || `/static/cover/${meta.id}.svg`,
    thumbnail_img: meta.thumbnail_img || meta.cover_img || `/static/cover/${meta.id}.svg`,
    intro: meta.intro || meta.intro_detail || '',
    tags: meta.tags || [],
    option_tags: info.option_tags,
    buy_type: Array.isArray(meta.buy_type) ? meta.buy_type : (readable ? [1] : []),
    supporting_service: Array.isArray(meta.supporting_service) ? meta.supporting_service : [],
    free_trial_count: readable ? chapterInfo.length : 0,
    buy_status: readable ? Number(meta.buy_status || 1) : 0,
    readable,
    is_in_bookshelf: inShelf,
    ...progress,
    word_count: wordCount,
    words_count: wordCount,
  };
  return absolutize(book, baseUrl(req));
}

async function getArticlePublic(id, req) {
  const article = await getArticle(id);
  if (!article) return null;
  const book = await getBookPublic(article.book_id, req);
  const info = article.article_info || {};
  if (article.article_type === 'interactive_version') info.cultureCards = culture.references(article);
  if (!info.content && article.article_type !== 'interactive_version') info.content = { id: null, text: null, paragraphs: [], phrases: [] };
  article.article_info = info;
  const next = await db.get('SELECT id FROM articles WHERE book_id = ? AND chapter > ? ORDER BY chapter, id LIMIT 1', [Number(article.book_id), Number(article.chapter || 0)]);
  const prev = await db.get('SELECT id FROM articles WHERE book_id = ? AND chapter < ? ORDER BY chapter DESC, id DESC LIMIT 1', [Number(article.book_id), Number(article.chapter || 0)]);
  article.has_next_article = !!next;
  article.next_article_is_online = !!next;
  article.previous_article_id = prev ? Number(prev.id) : null;
  const starRows = await db.all('SELECT word, data FROM star_words');
  const progress = await getArticleProgress(id);
  const out = {
    ...article,
    book,
    is_in_bookshelf: !!await db.get('SELECT 1 FROM bookshelf_articles WHERE article_id = ?', [id]),
    is_read_done: progress.is_done,
    user_read_info: reading.readInfo(progress),
    user_star_words: starRows.map((r) => {
      let d = {};
      try { d = db.asJson(r.data || {}); } catch {}
      const attr = typeof d.word_attr === 'string' ? d.word_attr : JSON.stringify(d.word_attr || d || {});
      return { word: r.word, word_attr: attr, word_variants: [] };
    }),
  };
  delete out.book_id_ref;
  delete out.book_version;
  return absolutize(out, baseUrl(req));
}

async function getBookList(req) {
  const corpus = await hasCorpus();
  const rows = await catalogBooks();
  if (!corpus) rows.reverse();
  return rows.map((b) => absolutize({
    book_id: b.book_id,
    book_version_id: b.book_version_id || b.book_id,
    name: b.name,
    name_cn: b.name_cn,
    title: b.name,
    title_cn: b.name_cn,
    author: b.author,
    author_en: b.author_en,
    nationality: b.nationality,
    cover_img: b.cover_img,
    thumbnail_img: b.thumbnail_img || b.cover_img,
    intro_detail: b.intro_detail,
    intro: b.intro_detail,
    desc: b.intro_detail,
    grade: b.grade,
    grade_show_name: b.grade_show_name,
    douban_score: b.douban_score,
    recommend_percent: b.recommend_percent,
    tags: b.tags || [],
    option_tags: b.option_tags || b.optionTags || [],
    words_count: Number(b.word_count || 0),
    word_count: Number(b.word_count || 0),
    chapter_count: b.chapter_count,
    comment_count: b.comment_count,
    read_count: b.read_count,
    is_in_bookshelf: b.is_in_bookshelf,
    has_read_service: b.has_read_service || 0,
    sell_template_id: b.sell_template_id,
    buy_type: b.buy_type || [],
    reading_mode: b.reading_mode || 0,
    article_id: b.article_id,
    is_editor_selected: b.is_editor_commend || 0,
    has_explain: 1,
    bohe_score: b.bohe_score || b.bohe_socre || '',
    last_read_article_id: b.last_read_article_id,
    last_read_time: b.last_read_time,
    user_read_percent: b.user_read_percent,
    is_read_over: b.is_read_over,
    buy_status: Number(b.buy_status || 1),
  }, baseUrl(req)));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    const rejectRequest = (statusCode, message) => {
      if (failed) return;
      failed = true;
      const error = new Error(message);
      error.statusCode = statusCode;
      reject(error);
    };

    if (Number(req.headers['content-length']) > MAX_BODY_BYTES) {
      rejectRequest(413, 'request body too large');
      req.resume();
      return;
    }

    req.on('end', () => {
      if (failed) return;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({ raw: '', json: null });
      try {
        resolve({ raw, json: JSON.parse(raw) });
      } catch {
        rejectRequest(400, 'invalid JSON request body');
      }
    });
    req.on('error', () => rejectRequest(400, 'unable to read request body'));
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        chunks.length = 0;
        rejectRequest(413, 'request body too large');
        return;
      }
      chunks.push(chunk);
    });
  });
}

function ok(data) {
  return { code: 1, message: 'success', data };
}

function fail(code, message) {
  return { code, message, data: null };
}

async function getKv(key, fallback) {
  const row = await db.get('SELECT value FROM kv WHERE key = ?', [key]);
  if (!row) return fallback;
  try {
    return db.asJson(row.value);
  } catch {
    return fallback;
  }
}

async function setKv(key, value) {
  await db.run('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (reader_id, key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
}



async function coverSvg(id) {
  const meta = await getBookMeta(id);
  const palettes = [
    ['#124EE6', '#7D9EF1'],
    ['#00B4AA', '#99E1DD'],
    ['#D3AF73', '#F2E7D5'],
    ['#4D5267', '#717585'],
    ['#FF6E0A', '#FFB46A'],
    ['#5856D6', '#B3B0FF'],
  ];
  const idx = Math.abs(Number(id) || 1) % palettes.length;
  const [c1, c2] = palettes[idx];
  const title = meta ? meta.name_cn || meta.name : 'Mint Novel';
  const sub = meta ? meta.name || '' : '';
  const author = meta ? meta.author || '' : '';
  const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="820" viewBox="0 0 600 820">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="820" fill="url(#g)"/>
  <circle cx="520" cy="120" r="180" fill="#ffffff" opacity="0.10"/>
  <circle cx="70" cy="720" r="140" fill="#000000" opacity="0.08"/>
  <text x="300" y="130" text-anchor="middle" font-family="'PingFang SC','Noto Sans SC',sans-serif" font-size="24" letter-spacing="4" fill="#ffffff" opacity="0.75">MINT NOVEL</text>
  <text x="300" y="430" text-anchor="middle" font-family="'PingFang SC','Noto Sans SC',sans-serif" font-size="58" font-weight="700" fill="#ffffff">${esc(title)}</text>
  <text x="300" y="500" text-anchor="middle" font-family="Georgia,serif" font-size="28" fill="#ffffff" opacity="0.88">${esc(sub)}</text>
  <text x="300" y="740" text-anchor="middle" font-family="'PingFang SC','Noto Sans SC',sans-serif" font-size="24" fill="#ffffff" opacity="0.8">${esc(author)}</text>
</svg>`;
}

function avatarSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#00B4AA"/><stop offset="100%" stop-color="#4CCAC3"/></linearGradient></defs>
  <circle cx="100" cy="100" r="100" fill="url(#g)"/>
  <circle cx="100" cy="78" r="34" fill="#ffffff" opacity="0.9"/>
  <path d="M38 178c8-40 34-60 62-60s54 20 62 60" fill="#ffffff" opacity="0.9"/>
</svg>`;
}


const DAILY_LEVELS = ['0-0.5k', '0.5-1k', '1-2k', '2-3.5k', '3.5-4.5k', '4.5-6k', '6k+']
  .map((display_name, i) => ({ read_level: 'L' + (i + 1), display_name, order: i + 1 }));

function normalizeLevel(value) {
  const level = String(value || '').trim().toUpperCase();
  return DAILY_LEVELS.some((item) => item.read_level === level) ? level : null;
}

async function dailyLevel() {
  return normalizeLevel(await getKv('mint_daily_level', 'L3')) || 'L3';
}

async function catalogBooks(readableOnly = true, ids = null) {
  if (ids && !ids.length) return [];
  const rows = await db.all(`
    SELECT b.id, b.data - 'catalog' - 'chapter_simple_info' AS data, s.book_id IS NOT NULL AS in_shelf
    FROM books b LEFT JOIN bookshelf s ON s.book_id = b.id
    WHERE ${readableOnly ? "COALESCE(b.data->>'readable', 'true') IN ('1', 'true')" : 'true'}
      ${ids ? 'AND b.id = ANY(?::int[])' : ''}
    ORDER BY b.id DESC`, ids ? [ids] : []);
  const byBook = await reading.books(ids);
  return rows.map(({ id, data, in_shelf }) => {
    const row = byBook.get(id);
    const progress = reading.bookFields(row);
    return {
      ...data,
      book_id: id,
      cover_img: data.cover_img || `/static/cover/${id}.svg`,
      chapter_count: Number(row?.chapters ?? data.chapter_count ?? 0),
      buy_type: Array.isArray(data.buy_type) ? data.buy_type : (data.readable === false ? [] : [1]),
      article_id: progress.last_read_article_id || row?.first_id || 0,
      is_in_bookshelf: in_shelf,
      ...progress,
    };
  });
}

function splitFilter(value) {
  return String(value || '').split(',').map((v) => v.trim()).filter(Boolean);
}

function queryPageSize(query, fallback = 10) {
  const size = Number(query.get('page_size') || fallback);
  return Math.min(100, Math.max(1, Number.isFinite(size) ? Math.floor(size) : fallback));
}

function gradePageItems() {
  const names = ['入门', '初阶', '初阶+', '中阶', '中阶+', '高阶', '高阶+', '精通'];
  return [100, 200, 300, 400, 500, 600, 700, 800].map((code, i) => ({
    code, name: names[i], grade_name: names[i], sub_codes: '[]',
  }));
}

function paginateDesc(items, cursor, size, idKey) {
  let list = items;
  if (cursor) list = list.filter((item) => Number(item[idKey]) < cursor);
  return { page_items: list.slice(0, size), page_over: list.length <= size };
}

function parseJsonObject(value) {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

async function wordLearnState() {
  const raw = await getKv('word_learn_state', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

async function setWordLearned(word, learned) {
  const state = await wordLearnState();
  if (learned) state[word] = { learned: true, updated_at: now() };
  else delete state[word];
  await setKv('word_learn_state', state);
}

// Fetch once per page or chapter. A corpus phrase may add a first sense,
// but an ordinary word keeps ECDICT's definition and pronunciation.
async function lookupWords(words) {
  const keys = [...new Set(words.flatMap(dictionary.candidates))];
  const entries = new Map();
  if (keys.length) {
    const rows = await db.all('SELECT word, source, data FROM dict WHERE word = ANY(?::text[])', [keys]);
    for (const row of rows) {
      if (row.source === 'ecdict') entries.set(row.word, row.data);
    }
    for (const { word, source, data } of rows) {
      if (source !== 'corpus') continue;
      const base = entries.get(word);
      if (!base) entries.set(word, data);
      else if (data.phrase && !base.means.some((item) => item.means === data.translation)) {
        base.means = [...data.means, ...base.means].slice(0, 8);
      }
    }
  }
  return (word) => dictionary.lookup(word, entries);
}

async function withWordAttrs(rows) {
  const lookup = await lookupWords(rows.map((row) => row.word));
  return rows.map((row) => ({
    ...row, attr: dictionary.wordAttr(row.word, parseJsonObject(row.data), lookup(row.word)),
  }));
}

function wrongOptionsFor(word, pool) {
  const current = word.attr.mean;
  const options = [];
  for (const item of pool) {
    if (item.word === word.word) continue;
    const mean = item.attr.mean;
    if (mean && mean !== current && !options.includes(mean)) options.push(mean);
    if (options.length >= 3) break;
  }
  for (const fallback of ['示例干扰项一', '示例干扰项二', '示例干扰项三']) {
    if (options.length >= 3) break;
    if (fallback !== current && !options.includes(fallback)) options.push(fallback);
  }
  return options;
}

async function starWordRows() {
  return await db.all('SELECT id, word, data, created_at FROM star_words ORDER BY created_at DESC, id DESC');
}

async function collectWordRows(sourceType) {
  return await db.all('SELECT id, word, data, created_at, is_new, learned FROM collect_words WHERE source_type = ? ORDER BY id DESC', [String(sourceType || 'short_video')]);
}

async function toLearnItems(input, withOptions) {
  const rows = await withWordAttrs(input);
  return rows.map((row) => {
    const data = parseJsonObject(row.data);
    return {
      wordData: {
        id: Number(row.id),
        word: row.word,
        word_attr: JSON.stringify(row.attr),
        sentence: data.sentence || '',
        translate: data.translate || '',
        sub_related_key: data.sub_related_key || data.sentence_id || '',
        article_id: Number(data.article_id || data.articleId || 0) || undefined,
      },
      wrongOptions: withOptions ? wrongOptionsFor(row, rows) : [],
    };
  });
}

async function listStarWordsToLearn(query) {
  const learned = await wordLearnState();
  const rows = (await starWordRows()).filter((row) => !(learned[row.word] && learned[row.word].learned));
  return toLearnItems(rows, query.get('with_options') === '1');
}

async function listCollectWordsToLearn(query) {
  const sourceType = query.get('source_type') || 'short_video';
  const rows = (await collectWordRows(sourceType)).filter((row) => !Number(row.learned));
  return toLearnItems(rows, query.get('with_options') !== '0');
}

async function handleCollectWords(api, query, body) {
  const sub = api.slice('collect_words/'.length);
  const input = body.json || {};
  const sourceType = String(query.get('source_type') || input.source_type || 'short_video');
  if (sub === 'statistics') {
    const rows = await collectWordRows(sourceType);
    const learned = rows.filter((row) => Number(row.learned)).length;
    return ok({
      star_words_count: rows.length,
      statistic_overall: { learned, learning: 0, not_learned: rows.length - learned },
    });
  }
  if (sub === 'list') {
    const limit = Math.min(100, Math.max(1, Number(query.get('limit') || 100) || 100));
    const cursor = Number(query.get('cursor') || 0);
    let rows = await collectWordRows(sourceType);
    if (cursor) rows = rows.filter((row) => Number(row.id) < cursor);
    const page = await withWordAttrs(rows.slice(0, limit));
    return ok({
      items: page.map((row) => ({
        id: Number(row.id),
        word: row.word,
        word_attr: JSON.stringify(row.attr),
        sentence: parseJsonObject(row.data).sentence || '',
      })),
      has_more: rows.length > limit,
      next_cursor: rows.length > limit ? String(page[page.length - 1].id) : null,
    });
  }
  if (sub === 'add') {
    const word = String(input.word || '').trim();
    if (!word) return ok({ is_success: false, success: false });
    await db.run(`
      INSERT INTO collect_words (source_type, word, data, created_at, is_new, learned)
      VALUES (?, ?, ?::jsonb, ?, 1, 0)
      ON CONFLICT (reader_id, source_type, word) DO UPDATE SET data = excluded.data
    `, [sourceType, word, JSON.stringify(input), now()]);
    return ok({ is_success: true, success: true });
  }
  if (sub === 'cancel') {
    const word = String(input.word || query.get('word') || '').trim();
    const info = word
      ? await db.run('DELETE FROM collect_words WHERE source_type = ? AND word = ?', [sourceType, word])
      : { changes: 0 };
    return ok({ deleted_count: Number(info.changes || 0), success: true });
  }
  if (sub === 'batch_cancel') {
    const ids = input.collect_ids || input.ids || [];
    const valid = Array.isArray(ids) ? ids.map(Number).filter(Number.isSafeInteger) : [];
    const deleted = await db.run('DELETE FROM collect_words WHERE id = ANY(?::bigint[]) AND source_type = ?', [valid, sourceType]);
    return ok({ deleted_count: deleted.changes, success: true });
  }
  if (sub === 'today_new_count') {
    const today = now().slice(0, 10);
    const count = (await collectWordRows(sourceType)).filter((row) => Number(row.is_new) && String(row.created_at || '').startsWith(today)).length;
    return ok({ today_new_star_words_count: count });
  }
  if (sub === 'clean_new') {
    await db.run('UPDATE collect_words SET is_new = 0 WHERE source_type = ?', [sourceType]);
    return ok({});
  }
  if (sub === 'today_words_to_learn' || sub === 'list_words_to_learn') {
    return ok(await listCollectWordsToLearn(query));
  }
  if (sub === 'learn_word') {
    const id = Number(input.collect_id || 0);
    if (id && input.correct) await db.run('UPDATE collect_words SET learned = 1, is_new = 0 WHERE id = ?', [id]);
    return ok({ success: true });
  }
  if (sub === 'cut_word') {
    const id = Number(input.collect_id || 0);
    if (id) await db.run('DELETE FROM collect_words WHERE id = ?', [id]);
    return ok({ success: true });
  }
  return ok({});
}

// Select only the requested summaries. In particular, do not transfer every
// chapter's article_info or fetch the same book again for each row.
const ARTICLE_SUMMARY_COLUMNS = `
  a.id, a.book_id, a.chapter, COALESCE(a.brief, a.data - 'article_info') AS article,
  b.data - 'catalog' - 'chapter_simple_info' AS book, COALESCE(p.is_done, 0) AS is_done`;
const ARTICLE_SUMMARY_FROM = `
  FROM articles a JOIN books b ON b.id = a.book_id
  LEFT JOIN article_progress p ON p.article_id = a.id
  WHERE COALESCE(b.data->>'readable', 'true') IN ('1', 'true')`;

function articleListItem(row, req) {
  const { article, book } = row;
  const cover = article.cover_img || book.cover_img || `/static/cover/${row.book_id}.svg`;
  return absolutize({
    article_id: row.id, book_id: row.book_id, book_version_id: article.book_version_id || book.book_version_id || row.book_id,
    chapter: row.chapter, title: article.title || '', title_cn: article.title_cn || '', author: article.author || book.author || '',
    cover_img: cover, thumbnail: article.thumbnail || book.thumbnail_img || cover,
    words_count: article.words_count || 0, grade: book.grade, grade_show_name: book.grade_show_name,
    tags: article.tags?.length ? article.tags : (book.tags || []), reading_mode: book.reading_mode || 0,
    name: book.name, name_cn: book.name_cn, intro: book.intro, intro_detail: book.intro_detail,
    can_read: article.can_read, online_time: article.online_time, article_type: article.article_type,
    is_read_done: row.is_done,
  }, baseUrl(req));
}

async function articlePage(api, query, req) {
  const history = api === 'get_my_done_articles';
  const audio = api === 'get_daily_audio_list';
  const daily = audio || api === 'get_daily_list';
  const size = queryPageSize(query, history ? 20 : 10);
  const cursor = Number(query.get(history ? 'last_done_article_id' : 'last_article_id'));
  let from = ARTICLE_SUMMARY_FROM + " AND COALESCE(a.brief, a.data)->>'article_type' IS DISTINCT FROM 'interactive_version'";
  const args = [];
  if (history) from += ' AND p.is_done = 1';
  if (api === 'get_all_articles') {
    const keyword = (query.get('keyword') || '').trim();
    if (keyword) {
      // Older imports without a brief remain searchable. Treat SQL wildcard
      // characters as ordinary text, matching the clients' substring search.
      from += ` AND strpos(lower(concat_ws(chr(10),
        COALESCE(a.brief, a.data)->>'title', COALESCE(a.brief, a.data)->>'title_cn',
        COALESCE(NULLIF(COALESCE(a.brief, a.data)->>'author', ''), b.data->>'author'),
        COALESCE(a.brief, a.data)->>'tags', b.data->>'tags')), lower(?)) > 0`;
      args.push(keyword);
    }
    const grades = splitFilter(query.get('grades'));
    const tags = splitFilter(query.get('tag_ids')).filter((tag) => tag !== '34' && tag !== '35');
    if (grades.length) {
      from += " AND b.data->>'grade' = ANY(?::text[])";
      args.push(grades);
    }
    if (tags.length) {
      from += ` AND EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(
          COALESCE(NULLIF(COALESCE(a.brief, a.data)->'tags', 'null'), '[]') || COALESCE(NULLIF(b.data->'tags', 'null'), '[]')
        ) tag WHERE tag = ANY(?::text[]))`;
      args.push(tags);
    }
  }
  const result = {};
  if (history || audio) {
    result.total_count = (await db.get('SELECT count(*)::int AS n ' + from, args)).n;
  }
  if (Number.isInteger(cursor) && cursor > 0 && cursor <= 2147483647) {
    // H5 sends just an ID. Recover the full sort key to page by completion
    // time, retaining ID order for ties and legacy rows with no known date.
    from += history ? ` AND (COALESCE(p.first_done_at, ''), a.id) < (
      SELECT COALESCE(first_done_at, ''), article_id FROM article_progress WHERE article_id = ? AND is_done = 1
    )` : ' AND a.id < ?';
    args.push(cursor);
  }
  const order = history ? "COALESCE(p.first_done_at, '') DESC, a.id DESC" : 'a.id DESC';
  const rows = await db.all(`SELECT ${ARTICLE_SUMMARY_COLUMNS} ${from} ORDER BY ${order} LIMIT ?`,
    [...args, size + 1]);
  result.page_items = rows.slice(0, size).map((row) => {
    const item = articleListItem(row, req);
    if (daily) item.date = String(item.online_time || now()).slice(0, 10);
    if (audio) item.audio_list = absolutize(row.article.audio_list || {}, baseUrl(req));
    return item;
  });
  result.page_over = rows.length <= size;
  return ok(result);
}

async function articleBriefs(input, req) {
  const ids = (Array.isArray(input.article_ids) ? input.article_ids : []).map(Number)
    .filter((id) => Number.isInteger(id) && id > 0 && id <= 2147483647);
  if (!ids.length) return ok([]);
  const rows = await db.all(`SELECT ${ARTICLE_SUMMARY_COLUMNS} ${ARTICLE_SUMMARY_FROM} AND a.id = ANY(?::int[])`, [ids]);
  const items = new Map(rows.map((row) => [row.id, articleListItem(row, req)]));
  return ok(ids.map((id) => items.get(id)).filter(Boolean));
}

function bookMatchesKeyword(book, keyword) {
  const haystack = [book.name, book.name_cn, book.title, book.title_cn, book.author, book.author_en, ...(book.tags || [])]
    .map((value) => String(value || '').toLowerCase())
    .join(' ');
  return haystack.includes(keyword);
}

async function handleSearch(query, req) {
  const keyword = String(query.get('keyword') || '').trim();
  const storedRecent = await getKv('recent_search', []);
  const recent = Array.isArray(storedRecent) ? storedRecent : [];
  let searchedBooks = [];
  let recentSearch = recent;
  if (keyword) {
    const needle = keyword.toLowerCase();
    searchedBooks = (await getBookList(req)).filter((book) => bookMatchesKeyword(book, needle)).slice(0, 50);
    recentSearch = [keyword, ...recent.filter((item) => item !== keyword)].slice(0, 10);
    if (db.readerId()) await setKv('recent_search', recentSearch);
  }
  return ok({
    curSearchId: keyword,
    searchedBooks,
    recentSearch,
    curSearchSubscribed: 0,
  });
}

async function guessBooks(req) {
  return (await getBookList(req)).filter((book) => Number(book.reading_mode || 0) !== 1 && Number(book.book_id) !== 201).slice(0, 6);
}

async function myReadBooks(req) {
  const progress = await reading.books();
  const ids = [...progress].filter(([, row]) => row.last_id).map(([id]) => id);
  const rows = await db.all('SELECT id, data FROM books WHERE id = ANY(?::int[])', [ids]);
  return rows.sort((a, b) => (progress.get(b.id).last_time || '').localeCompare(progress.get(a.id).last_time || ''))
    .map(({ id, data }) => absolutize({
      book_id: id,
      book_version_id: data.book_version_id || id,
      name: data.name || '',
      name_cn: data.name_cn || '',
      cover_img: data.cover_img || `/static/cover/${id}.svg`,
      sell_template_id: data.sell_template_id || '',
      buy_type: data.buy_type || [],
      reading_mode: Number(data.reading_mode || 0),
      chapter_count: progress.get(id).chapters,
      ...reading.bookFields(progress.get(id)),
    }, baseUrl(req)));
}

async function lookupPackages(ids, req) {
  const requested = ids.map(Number).filter((id) => Number.isInteger(id) && id > 0 && id <= 2147483647);
  if (!requested.length) return [];
  if (await hasCorpus()) {
    const rows = await db.all('SELECT pack_id, data FROM packages WHERE pack_id = ANY(?::int[])', [requested]);
    const byId = new Map(rows.map((row) => [row.pack_id, row.data]));
    return packageList(requested.map((id) => byId.get(id)).filter(Boolean), req);
  }
  const books = await getBookList(req);
  return requested.map((id) => {
    if (id === 9002) return {
      pack_id: id, book_package_id: id, name: '经典试读', desc: '示例书单',
      books: books.filter((book) => Number(book.reading_mode) !== 1),
    };
    if (id === 9001) return {
      pack_id: id, book_package_id: id, name: '精选互动小说', desc: '原创分支故事',
      books: books.filter((book) => Number(book.reading_mode) === 1).map((book) => ({
        ...book, update_status: 0, comment_count: 5, like_count: 12, is_liked: 0,
      })),
    };
    return null;
  }).filter(Boolean);
}

async function shelfPackageItems(req) {
  const rows = await db.all('SELECT pack_id, created_at FROM bookshelf_packages ORDER BY created_at DESC, pack_id DESC');
  const available = await lookupPackages(rows.map((row) => row.pack_id), req);
  const byId = new Map(available.map((pack) => [Number(pack.pack_id), pack]));
  const items = [];
  for (const row of rows) {
    const pack = byId.get(row.pack_id);
    if (!pack) continue;
    const books_info = [];
    for (const book of pack.books || []) {
      books_info.push({
        book_id: book.book_id,
        cover_img: book.cover_img || '',
        read_percent: `${book.user_read_percent}%`,
        buy_type: book.buy_type || [],
        reading_mode: Number(book.reading_mode || 0),
      });
    }
    items.push({
      pack_id: pack.pack_id,
      book_package_id: pack.pack_id,
      name: pack.name,
      add_bookshelf_at: row.created_at,
      books_info,
    });
  }
  return items;
}

async function handleBookshelf(query, req) {
  const type = query.get('item_type');
  const items = [];
  if (type !== 'articles') {
    const rows = await db.all(`
      SELECT b.id, b.data FROM bookshelf s JOIN books b ON b.id = s.book_id
      ORDER BY s.created_at DESC, b.id DESC`);
    const progress = await reading.books(rows.map((row) => row.id));
    for (const { id, data } of rows) {
      const fields = reading.bookFields(progress.get(id));
      items.push({
        item_type: 'books', book_id: id, name: data.name, name_cn: data.name_cn,
        cover_img: data.cover_img || `/static/cover/${id}.svg`,
        read_percent: `${fields.user_read_percent}%`, book_buy_type: 0,
        last_read_article_id: fields.last_read_article_id, last_read_time: fields.last_read_time,
        book_reading_mode: Number(data.reading_mode || 0),
      });
    }
  }
  if (type !== 'books') {
    const rows = await db.all(`
      SELECT a.id, a.book_id, a.data->>'title' AS title, a.data->>'title_cn' AS title_cn,
             COALESCE(a.data->>'cover_img', b.data->>'cover_img') AS cover_img, p.is_done, p.updated_at
      FROM bookshelf_articles s JOIN articles a ON a.id = s.article_id
      JOIN books b ON b.id = a.book_id LEFT JOIN article_progress p ON p.article_id = a.id
      ORDER BY s.created_at DESC, a.id DESC`);
    for (const row of rows) {
      items.push({
        item_type: 'articles', book_id: row.book_id, article_id: row.id,
        name: row.title, name_cn: row.title_cn, cover_img: row.cover_img || `/static/cover/${row.book_id}.svg`,
        read_percent: row.is_done ? '100%' : '0%', last_read_article_id: row.id,
        last_read_time: (row.updated_at || '').slice(0, 19),
      });
    }
  }
  return ok({ page_items: absolutize(items, baseUrl(req)), page_over: true });
}

async function handleUserReadBook(query) {
  const bookId = Number(query.get('bookId') || query.get('book_id') || 0);
  const row = (await reading.books([bookId])).get(bookId);
  const fields = reading.bookFields(row);
  return ok({
    bookId,
    book_id: bookId,
    readChapterCount: fields.read_chapter_count,
    chapterCount: row?.chapters || 0,
    is_read_over: !!fields.is_read_over,
  });
}

function findArticleSentence(article, sentenceId) {
  const paragraphs = ((((article || {}).article_info || {}).content || {}).paragraphs) || [];
  for (const paragraph of paragraphs) {
    for (const sentence of paragraph.sentences || []) {
      if (String(sentence.id) === String(sentenceId)) return sentence;
    }
  }
  return null;
}

function noteRelatedKey(row) {
  return String(row.related_key || row.sentence_id || '');
}

function noteCommentType(row) {
  return row.comment_type || (noteRelatedKey(row) ? 'note' : 'comment');
}

function publicNote(row) {
  return {
    cid: Number(row.id),
    id: Number(row.id),
    article_id: Number(row.article_id || 0),
    commentable_id: Number(row.article_id || 0),
    sentence_id: noteRelatedKey(row),
    related_key: noteRelatedKey(row),
    comment_type: noteCommentType(row),
    content: row.content || '',
    created_at: row.created_at,
    public_status: row.public_status == null ? 1 : Number(row.public_status),
    nickname: '薄荷读者',
    avatar: '/static/avatar.svg',
    thumbs: 0,
    comments: 0,
    thumbed: 0,
    currentUser: 1,
    userId: db.readerId(),
  };
}

async function noteContexts(notes) {
  // Re-importing a corpus may retire a chapter. Keep its notes accessible
  // with an empty source, and fetch the remaining contexts once per page.
  const ids = [...new Set(notes.map((row) => Number(row.article_id || 0)))];
  if (!ids.length) return new Map();
  const rows = await db.all(`
    SELECT a.id, a.data AS article, b.data - 'catalog' - 'chapter_simple_info' AS book
    FROM articles a LEFT JOIN books b ON b.id = a.book_id WHERE a.id = ANY(?::int[])`, [ids]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  return new Map(ids.map((id) => {
    const article = byId.get(id)?.article || {};
    const book = byId.get(id)?.book || {};
    return [id, {
      article, book,
      source_name: book.name || article.title || '',
      source_name_cn: book.name_cn || article.title_cn || '',
      chapter: article.chapter || '',
      cover_img: article.cover_img || book.cover_img || `/static/cover/${article.book_id || id}.svg`,
    }];
  }));
}

async function listArticleNotes(query) {
  const articleId = Number(query.get('article_id') || 0);
  const sentenceId = query.get('sentence_id');
  const rows = sentenceId
    ? await db.all('SELECT * FROM notes WHERE article_id = ? AND (sentence_id = ? OR related_key = ?) ORDER BY id', [articleId, String(sentenceId), String(sentenceId)])
    : await db.all('SELECT * FROM notes WHERE article_id = ? ORDER BY id', [articleId]);
  return rows.map(publicNote);
}

async function listMyNotes(query) {
  const type = String(query.get('type') || 'note');
  const cursor = Number(query.get('last_comment_id') || 0);
  const size = queryPageSize(query, 20);
  const filter = type === 'line' ? "comment_type = 'line'" : "comment_type IS DISTINCT FROM 'line'";
  const total = (await db.get(`SELECT count(*)::int AS n FROM notes WHERE ${filter}`)).n;
  const hasCursor = Number.isSafeInteger(cursor) && cursor > 0;
  const rows = await db.all(`SELECT * FROM notes WHERE ${filter} ${hasCursor ? 'AND id < ?' : ''}
    ORDER BY id DESC LIMIT ?`, hasCursor ? [cursor, size + 1] : [size + 1]);
  const page = rows.slice(0, size);
  const contexts = await noteContexts(page);
  const related_sentences_detail = {};
  const related_article_map = {};
  for (const row of page) {
    const articleId = Number(row.article_id || 0);
    const ctx = contexts.get(articleId);
    related_article_map[articleId] = {
      source_name: ctx.source_name,
      source_name_cn: ctx.source_name_cn,
      chapter: ctx.chapter,
    };
    const key = noteRelatedKey(row);
    if (!key) continue;
    const sentence = findArticleSentence(ctx.article, key);
    related_sentences_detail[key] = {
      sentences: sentence ? [{ sentence: sentence.text || '' }] : [],
      sentence: sentence ? sentence.text || '' : '',
      source_name: ctx.source_name,
      source_name_cn: ctx.source_name_cn,
      chapter: ctx.chapter,
    };
  }
  return {
    user_comments: page.map(publicNote),
    related_sentences_detail,
    related_article_map,
    total_count: total,
    page_over: rows.length <= size,
  };
}

async function handleAddNote(body) {
  const b = body.json || {};
  const articleId = Number(b.commentable_id || b.article_id || b.articleId || 0);
  const relatedKey = String(b.related_key || b.sentence_id || b.sentenceId || '');
  const commentType = String(b.comment_type || (relatedKey ? 'note' : 'comment'));
  const info = await db.run(`
    INSERT INTO notes (article_id, sentence_id, content, created_at, comment_type, public_status, related_key)
    VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
  `, [articleId,
    relatedKey,
    String(b.content || b.note || b.comment_text || ''),
    now(),
    commentType,
    b.public_status == null ? 1 : Number(b.public_status),
    relatedKey,]);
  return ok({ cid: Number(info.lastInsertRowid), id: Number(info.lastInsertRowid) });
}

async function handleUpdateNote(body) {
  const b = body.json || {};
  const cid = Number(b.comment_id || b.cid || b.id || 0);
  if (!cid) return fail(400, 'note id required');
  const row = await db.get('SELECT * FROM notes WHERE id = ?', [cid]);
  if (!row) return fail(404, 'note not found');
  await db.run('UPDATE notes SET content = ?, public_status = ? WHERE id = ?', [String(b.comment_text || b.content || b.note || row.content || ''),
    b.public_status == null ? (row.public_status == null ? 1 : Number(row.public_status)) : Number(b.public_status),
    cid,]);
  return ok({});
}

async function handleDeleteNote(query, body) {
  const cid = Number(
    query.get('comment_id') || query.get('cid')
    || ((body.json || {}).comment_id || (body.json || {}).cid || (body.json || {}).id)
    || 0,
  );
  if (cid) await db.run('DELETE FROM notes WHERE id = ?', [cid]);
  return ok({});
}

async function handleNoteDetail(query) {
  const cid = Number(query.get('cid') || query.get('comment_id') || 0);
  const row = cid ? await db.get('SELECT * FROM notes WHERE id = ?', [cid]) : null;
  if (!row) return fail(404, 'note not found');
  const ctx = (await noteContexts([row])).get(Number(row.article_id || 0));
  const sentence = findArticleSentence(ctx.article, noteRelatedKey(row));
  return ok({
    ...publicNote(row),
    nickname: '薄荷读者',
    avatar: '/static/avatar.svg',
    createdAt: row.created_at,
    articleId: Number(row.article_id || 0),
    quoteContent: sentence ? sentence.text || '' : '',
    articleTitle: ctx.article.title_cn || ctx.article.title || '',
    articleAuthor: ctx.article.author || ctx.book.author || '',
    articleCover: ctx.cover_img,
    top: 0,
    publicStatus: row.public_status == null ? 1 : Number(row.public_status),
    userAddr: '',
    isFeatured: 0,
    toppedTime: '',
  });
}

function filterCorpusBooks(books, tags, grades) {
  const category = tags.includes('28') ? 'novel' : '';
  const tagSet = new Set(tags.filter((t) => t !== '28' && t !== '34' && t !== '35'));
  const gradeSet = new Set(grades.map(Number));
  return books.filter((b) => {
    const bookTags = [...(b.tags || []), ...(b.option_tags || [])].map(String);
    const categoryMatch = !category || bookTags.some((t) => ['小说','名著','童话','寓言','悬疑','爱情','奇幻','冒险'].includes(t));
    return categoryMatch && (!tagSet.size || bookTags.some((t) => tagSet.has(t))) && (!gradeSet.size || gradeSet.has(Number(b.grade)));
  });
}

// Resolve each distinct book once for the whole page while preserving the
// package editor's order. Snapshot progress in the ZIP belongs to its exporter.
async function packageList(packs, req) {
  const ids = new Set();
  for (const pack of packs) {
    for (const item of pack.books || []) {
      const id = Number(item.book_id);
      if (Number.isInteger(id) && id > 0 && id <= 2147483647) ids.add(id);
    }
  }
  const books = await catalogBooks(true, [...ids]);
  const byId = new Map(books.filter((book) => book.article_id).map((book) => [book.book_id, book]));
  return packs.map((pack) => {
    const members = [];
    for (const item of pack.books || []) {
      const book = byId.get(Number(item.book_id));
      if (!book) continue;
      members.push({
        ...item,
        book_id: book.book_id, book_version_id: item.book_version_id || book.book_version_id || book.book_id,
        name: item.name || book.name, name_cn: item.name_cn || book.name_cn,
        cover_img: item.cover_img || book.cover_img, reading_mode: Number(book.reading_mode || 0),
        chapter_count: book.chapter_count,
        tags: item.tags || book.tags || [], option_tags: item.option_tags || book.option_tags || book.optionTags || [],
        status: book.status, readable: true, buy_type: book.buy_type, article_id: book.article_id,
        is_in_bookshelf: book.is_in_bookshelf, is_read_over: book.is_read_over,
        last_read_time: book.last_read_time, last_read_article_id: book.last_read_article_id,
        user_read_percent: book.user_read_percent, read_percent: `${book.user_read_percent}%`,
        read_done_article_ids: book.read_done_article_ids, read_chapter_count: book.read_chapter_count,
      });
    }
    return absolutize({ ...pack, desc: pack.desc || pack.detail || pack.subtitle || '', books: members }, baseUrl(req));
  });
}

async function handleCorpusApi(api, query, req, body) {
  if (api === 'get_books') {
    const cursor = Number(query.get('last_book_id') || 0);
    const size = queryPageSize(query);
    const tags = splitFilter(query.get('tag_ids')), grades = splitFilter(query.get('grades'));
    let items;
    if (!tags.length && !grades.length) {
      const before = Number.isSafeInteger(cursor) && cursor > 0 ? Math.min(cursor, 2147483648) : 2147483648;
      const ids = await db.all(`SELECT id FROM books WHERE id < ?::bigint
        AND COALESCE(data->>'readable', 'true') IN ('1', 'true') ORDER BY id DESC LIMIT ?`, [before, size + 1]);
      items = await catalogBooks(true, ids.map((row) => row.id));
    } else {
      items = filterCorpusBooks(await catalogBooks(), tags, grades);
      if (cursor) items = items.filter((b) => Number(b.book_id) < cursor);
    }
    const page = items.slice(0, size).map((book) => query.get('brief') === '1' ? bookBrief(book) : book);
    return ok({ page_items: page, page_over: items.length <= size });
  }
  if (api === 'get_book_packages') {
    const size = queryPageSize(query);
    const page = Math.max(1, parseInt(query.get('page'), 10) || 1);
    // Filter before slicing, otherwise a locked-only collection can leave
    // an empty first page even though more readable collections follow.
    const visible = await db.all(`
      SELECT p.pack_id, count(*)::int AS book_count FROM packages p
        CROSS JOIN jsonb_array_elements(COALESCE(NULLIF(p.data->'books', 'null'), '[]')) item
        JOIN books b ON b.id::text = item->>'book_id'
        WHERE COALESCE(b.data->>'readable', 'true') IN ('1', 'true')
          AND EXISTS (SELECT 1 FROM articles a WHERE a.book_id = b.id)
      GROUP BY p.pack_id ORDER BY p.sort_order, p.pack_id`);
    const ids = visible.slice((page - 1) * size, page * size).map((row) => row.pack_id);
    const rows = await db.all('SELECT data FROM packages WHERE pack_id = ANY(?::int[]) ORDER BY sort_order, pack_id', [ids]);
    const counts = new Map(visible.map((pack) => [pack.pack_id, pack.book_count]));
    const pageItems = query.get('brief') === '1'
      ? rows.map(({ data }) => packageBrief(data, counts.get(Number(data.pack_id))))
      : await packageList(rows.map((r) => r.data), req);
    return ok({ page_items: pageItems, page_over: page * size >= visible.length, cur_page: page, total: visible.length });
  }
  if (api === 'get_book_info') {
    const id = Number(query.get('book_id'));
    const book = await getBookPublic(id, req);
    return book ? ok(book) : fail(404, 'book not found');
  }
  if (api === 'get_article_data') {
    const article = await getArticlePublic(Number(query.get('article_id')), req);
    return article ? ok(article) : fail(404, 'article not found');
  }
  if (api === 'get_book_article') {
    const bookId = Number(query.get('book_id'));
    const chapter = Number(query.get('chapter') || 1);
    const row = await db.get('SELECT id FROM articles WHERE book_id = ? AND chapter = ? ORDER BY id LIMIT 1', [bookId, chapter]);
    if (!row) return fail(404, 'chapter not found');
    return ok(await getArticlePublic(row.id, req));
  }
  if (api === 'get_tags' || api === 'get_book_mall_tags') {
    const books = await catalogBooks();
    const all = [...new Set(books.flatMap((b) => [...(b.tags || []), ...(b.option_tags || [])]))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const mode = query.get('tag_id');
    let selected = all;
    if (mode === '28') selected = [...new Set(books.filter((b) => (b.tags || []).some((t) => ['小说', '名著', '童话', '寓言', '悬疑', '爱情', '奇幻'].includes(t))).flatMap((b) => b.tags || []))];
    if (mode === '34') selected = [...new Set(books.filter((b) => Number(b.reading_mode) === 0).flatMap((b) => b.tags || []))];
    if (mode === '35') selected = [...new Set(books.filter((b) => Number(b.grade) >= 600).flatMap((b) => b.tags || []))];
    return ok({ page_items: selected.map((name) => ({ id: name, name })) });
  }
  if (api === 'get_grades') return ok({ page_items: gradePageItems() });
  if (api === 'home/recommend_novels' || api === 'home/monthly_top_novels') return ok((await catalogBooks()).sort((a,b) => Number(b.read_count||0)-Number(a.read_count||0)).slice(0, api.endsWith('monthly_top_novels') ? 30 : 12));
  if (api === 'home/daily_free_book') {
    const books = await catalogBooks();
    const b = books.find((x) => Number(x.reading_mode) === 0) || books[0];
    return ok({ free_date: now().slice(0, 10), title: `今日推荐 · ${b.name_cn}`, book_id: b.book_id, cover_img: b.cover_img, book_intro: b.intro_detail || b.intro, background_color: '#D3AF73', editor_note: b.editor_note, author: b.author, nationality: b.nationality });
  }
  if (api === 'home/daily_quote') {
    // Let PostgreSQL stop at the first bilingual sentence without sending
    // up to 150 complete chapters (including their word maps) to Node.
    const quote = await db.get(`
      SELECT book_id, quote->>'text' AS text, quote->>'translate' AS translate
      FROM (
        SELECT book_id, jsonb_path_query_first(data, ?::jsonpath) AS quote
        FROM articles
        WHERE COALESCE(brief, data)->>'article_type' IS DISTINCT FROM 'interactive_version'
        ORDER BY id DESC LIMIT 150
      ) candidates WHERE quote IS NOT NULL LIMIT 1`,
      ['$.article_info.content.paragraphs[*].sentences[*] ? (@.text.type() == "string" && @.text != "" && @.translate.type() == "string" && @.translate != "")']);
    if (!quote) return ok(null);
    const b = await getBookMeta(quote.book_id) || {};
    return ok({ online_date: now().slice(0, 10), sentence: quote.text, translate: quote.translate, editor_note: '每日金句', book_id: quote.book_id, title_cn: b.name_cn, name_cn: b.name_cn, title: b.name, author: b.author, cover_img: b.cover_img, background_color: '#F2E7D5' });
  }
  if (api === 'home/hot_read_books' || api === 'home/recent_online_books') {
    const mode = Number(query.get('reading_mode') || (body.json || {}).reading_mode || 0);
    const count = Math.max(1, Math.min(50, Number(query.get('n') || (body.json || {}).n || 3)));
    return ok((await catalogBooks()).filter((b) => Number(b.reading_mode || 0) === mode).sort((a,b) => String(b.online_time||'').localeCompare(String(a.online_time||''))).slice(0,count));
  }
  if (api === 'home/get_book_briefs') {
    const input = body.json || {};
    const ids = input.book_ids || [];
    const skuIds = new Set(input.sku_chapter_ids || []);
    return ok((await catalogBooks(false)).filter((b) => ids.map(Number).includes(Number(b.book_id)) || skuIds.has(Number(b.sku_chapter_id))).map((b) => ({ ...b, book_id: b.book_id })));
  }
  if (api === 'get_book_recommend') return ok([]);
  if (api === 'adv_material/get') {
    const advId = query.get('advId');
    if (advId === '40') return ok([{material:JSON.stringify({name:'推荐',url:'/free-read/recommend',order:1})},{material:JSON.stringify({name:'互动小说',url:'/free-read/interactive-fiction',order:2})}]);
    if (advId === '41') return ok([{elementId:'home_novel',elementTitle:'编辑推荐',order:1,templateId:'div_novel'},{elementId:'home_rank',elementTitle:'本月热读榜',order:2,templateId:'div_rank'},{elementId:'home_free',elementTitle:'今日限免',order:3,templateId:'div_freelimit'},{elementId:'home_quote',elementTitle:'金句日历',order:4,templateId:'div_higsentence'}].map((x)=>({material:JSON.stringify(x)})));
    if (advId === '49') {
      const interactive = (await catalogBooks()).filter((b) => Number(b.reading_mode) === 1);
      const packs = (await db.all('SELECT data FROM packages ORDER BY sort_order')).map((r) => db.asJson(r.data)).filter((p) => (p.books||[]).some((b) => Number(b.reading_mode) === 1));
      const sections = [];
      if (packs.length) sections.push({materialId:1,materialVersion:1,material:JSON.stringify({elementId:'interactive_bookList_model',elementTitle:'互动小说书单',elementSubTitle:'选择改变故事',order:1,extra:packs.slice(0,8).map((p)=>({id:p.pack_id,title:p.name,subtitle:p.editor_note||''}))})});
      if (interactive.length) sections.push({materialId:2,materialVersion:1,material:JSON.stringify({elementId:'interactive_latest_model',elementTitle:'最新上架',order:2,ids:interactive.slice(0,5).map((b)=>b.book_id),image:interactive[0].cover_img})});
      return ok(sections);
    }
    return ok([]);
  }
  if (api === 'home/book_friend_recommend') return ok([]);
  return null;
}

function articleSentences(article) {
  const paragraphs = ((((article || {}).article_info || {}).content || {}).paragraphs) || [];
  return paragraphs.flatMap((paragraph) => paragraph.sentences || []);
}

async function previewCandidates(articleId) {
  const article = await getArticle(articleId);
  if (!article) return [];
  const sentences = articleSentences(article);
  const lookup = await lookupWords(sentences.flatMap((s) =>
    (s.words || []).filter((t) => Number(t.type) === 0).map((t) => t.text)));
  const seen = new Set();
  const candidates = [];
  for (const sentence of sentences) {
    for (const token of sentence.words || []) {
      if (Number(token.type) !== 0) continue;
      const word = String(token.text || '').trim();
      const key = word.toLowerCase();
      if (!word || seen.has(key)) continue;
      const entry = lookup(key);
      if (!(token.exams || []).length && !entry) continue;
      seen.add(key);
      candidates.push({
        word,
        wordId: Number(token.id || 0),
        exams: token.exams || [],
        means: entry ? entry.means.map((m) => ({ meanTypeStr: m.type.trim(), mean: m.means })) : [{ meanTypeStr: '', mean: '本地词典暂未收录' }],
        accentUk: entry ? entry.uk : '',
        accentUsa: entry ? entry.us : '',
        ukAudioUrl: '',
        usaAudioUrl: '',
        sentenceId: sentence.id,
        sentenceText: sentence.text || '',
        sentenceTranslate: sentence.translate || sentence.aiTranslate || '',
        sentenceAiTranslate: sentence.aiTranslate || sentence.translate || '',
      });
      if (candidates.length >= 20) return candidates;
    }
  }
  return candidates;
}

async function handlePreviewWordList(query) {
  const articleId = Number(query.get('articleId') || query.get('article_id') || 0);
  const candidates = await previewCandidates(articleId);
  const state = await db.get('SELECT preview_done, done_time FROM preview_state WHERE article_id = ?', [articleId]);
  const starRows = await db.all('SELECT word FROM star_words');
  return ok({
    candidates,
    previewDone: !!(state && Number(state.preview_done)),
    doneTime: (state && state.done_time) || '',
    starWords: starRows.map((row) => row.word),
  });
}

async function handlePreviewRecordList(query) {
  const articleId = Number(query.get('articleId') || query.get('article_id') || 0);
  const rows = await db.all('SELECT word, status FROM preview_words WHERE article_id = ? ORDER BY word', [articleId]);
  return ok(rows.map((row) => ({ word: row.word, status: Number(row.status) })));
}

async function handlePreviewRecord(body) {
  const input = body.json || {};
  const articleId = Number(input.articleId || input.article_id || 0);
  const word = String(input.word || '').trim();
  if (!articleId || !word) return fail(400, 'articleId and word required');
  await db.run(
    `INSERT INTO preview_words (article_id, word, status, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (reader_id, article_id, word) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
    [articleId, word, Number(input.status) ? 1 : 0, now()],
  );
  return ok({});
}

async function handlePreviewDone(body) {
  const input = body.json || {};
  const articleId = Number(input.articleId || input.article_id || 0);
  if (!articleId) return fail(400, 'articleId required');
  const known = input.knownWords || [];
  const unknown = input.unknownWords || [];
  for (const word of known) {
    await db.run(
      `INSERT INTO preview_words (article_id, word, status, updated_at) VALUES (?, ?, 1, ?)
       ON CONFLICT (reader_id, article_id, word) DO UPDATE SET status = 1, updated_at = excluded.updated_at`,
      [articleId, String(word), now()],
    );
  }
  for (const word of unknown) {
    await db.run(
      `INSERT INTO preview_words (article_id, word, status, updated_at) VALUES (?, ?, 0, ?)
       ON CONFLICT (reader_id, article_id, word) DO UPDATE SET status = 0, updated_at = excluded.updated_at`,
      [articleId, String(word), now()],
    );
  }
  await db.run(
    `INSERT INTO preview_state (article_id, preview_done, done_time) VALUES (?, 1, ?)
     ON CONFLICT (reader_id, article_id) DO UPDATE SET preview_done = 1, done_time = excluded.done_time`,
    [articleId, now()],
  );
  return ok({});
}

async function handleAddPreviewStarWords(body) {
  const input = body.json || {};
  for (const item of input.words || []) {
    const word = String(item.origin || item.word || '').trim();
    if (!word) continue;
    await db.run(
      'INSERT INTO star_words (word, data, created_at) VALUES (?, ?::jsonb, ?) ON CONFLICT (reader_id, word) DO UPDATE SET data = excluded.data',
      [word, JSON.stringify(item), now()],
    );
  }
  return ok({});
}

async function handleArticleSummaryBrief(query, req) {
  const articleId = Number(query.get('article_id') || query.get('articleId') || 0);
  const article = await getArticlePublic(articleId, req);
  if (!article) return fail(404, 'article not found');
  const book = article.book || {};
  return ok({
    article_id: articleId,
    book_id: book.book_id || article.book_id,
    book_name: book.name || '',
    book_name_cn: book.name_cn || '',
    chapter: article.chapter || 0,
    title: article.title || '',
    title_cn: article.title_cn || '',
    cover_img: article.cover_img || book.cover_img || '',
    wordCount: article.words_count || 0,
    summary: book.intro_detail || book.intro || article.title_cn || '',
  });
}

async function handleArticleSummaryHandout(query, req) {
  const code = String(query.get('code') || '');
  const articleId = Number(code) || Number(query.get('article_id') || 0);
  const brief = articleId ? await handleArticleSummaryBrief(new URLSearchParams({ article_id: String(articleId) }), req) : null;
  const data = (brief && brief.data) || {};
  return ok({
    lectureType: 1,
    code,
    ...data,
    content: data.summary || '',
  });
}

async function handleBookDoneSummary(query) {
  const bookId = Number(query.get('bookId') || query.get('book_id') || 0);
  const row = (await reading.books([bookId])).get(bookId);
  const fields = reading.bookFields(row);
  const meta = await getBookMeta(bookId) || {};
  const details = await db.get(`
    SELECT count(DISTINCT day)::int AS days,
           count(DISTINCT day) FILTER (WHERE book_id = ?)::int AS book_days
    FROM (
      SELECT to_char(d.read_date, 'YYYY-MM-DD') AS day, a.book_id FROM reading_daily d LEFT JOIN articles a ON a.id = d.article_id
      UNION ALL
      SELECT left(p.first_done_at, 10), a.book_id FROM article_progress p LEFT JOIN articles a ON a.id = p.article_id
      WHERE p.is_done = 1
    ) events`, [bookId]);
  const rank = fields.is_read_over && await db.get(`
    SELECT ordinal FROM (
      SELECT a.book_id, row_number() OVER (ORDER BY max(p.first_done_at) NULLS FIRST, a.book_id) AS ordinal
      FROM articles a LEFT JOIN article_progress p ON p.article_id = a.id
      GROUP BY a.book_id HAVING bool_and(coalesce(p.is_done, 0) = 1)
    ) finished WHERE book_id = ?`, [bookId]);
  const words = await db.all("SELECT data->>'words_count' AS words FROM articles WHERE book_id = ?", [bookId]);
  return ok({
    bookId,
    bookName: meta.name || '',
    bookNameCn: meta.name_cn || '',
    chapterCount: row?.chapters || 0,
    readDays: details.book_days,
    totalReadDays: details.days,
    readTime: Number(row?.read_msec || 0),
    wordCount: words.reduce((total, chapter) => total + (Number(chapter.words) || 0), 0),
    finished: Number(rank?.ordinal || 0),
    finishedTime: fields.is_read_over ? (row.finished_at || '').slice(0, 19) : '',
    is_read_over: !!fields.is_read_over,
  });
}

async function handleLessonPreview(query, req) {
  const lessonId = Number(query.get('lesson_id') || query.get('lessonId') || 0);
  const skuId = Number(query.get('sku_id') || query.get('skuId') || 0);
  let article = lessonId ? await getArticlePublic(lessonId, req) : null;
  if (!article && skuId) {
    const books = await db.all('SELECT id, data FROM books');
    const match = books.map((row) => db.asJson(row.data)).find((book) => Number(book.sku_chapter_id) === skuId || Number(book.book_id) === skuId);
    if (match) {
      const row = await db.get('SELECT id FROM articles WHERE book_id = ? ORDER BY chapter, id LIMIT 1', [Number(match.book_id || match.id)]);
      if (row) article = await getArticlePublic(row.id, req);
    }
  }
  return article ? ok(article) : fail(404, 'article not found');
}

async function dailyRecommendation(req) {
  const level = await dailyLevel();
  const grade = Number(level.slice(1)) * 100;
  const corpus = await hasCorpus();
  const current = now();
  // Rotate through one grade in chapter order. The local date fixes the
  // choice for the whole day even after a restart or a completion.
  const row = await db.get(`
    WITH graded_books AS MATERIALIZED (
      SELECT id, CASE WHEN data->>'grade' ~ '^[1-9][0-9]{0,5}$' THEN (data->>'grade')::int END AS grade
      FROM books WHERE COALESCE(data->>'readable', 'true') IN ('1', 'true')
        AND COALESCE(data->>'reading_mode', '0') = '0'
    ), rotation AS (
      SELECT b.grade, array_agg(a.id ORDER BY a.book_id, a.chapter, a.id) AS ids
      FROM articles a JOIN graded_books b ON b.id = a.book_id
      WHERE COALESCE(a.data->>'article_type', 'article') NOT IN ('interactive_version', 'exam_version')
      GROUP BY b.grade ORDER BY abs(b.grade - ?) NULLS LAST, b.grade LIMIT 1
    )
    SELECT ${ARTICLE_SUMMARY_COLUMNS}, p.updated_at
    ${ARTICLE_SUMMARY_FROM}
      AND a.id = (SELECT ids[1 + ((?::date - DATE '1970-01-01') % cardinality(ids))] FROM rotation)`,
    [grade, current.slice(0, 10)]);
  const article = row && articleListItem(row, req);
  return {
    current_time: current,
    read_level_assessment: level,
    cur_mint_daily_level: level,
    mint_daily_levels: DAILY_LEVELS,
    today_article: article ? [{
      ...article,
      sku_chapter_id: row.article.sku_chapter_id || 0,
      sku_lesson_id: row.article.sku_lesson_id || 0,
      recommend: article.title,
      is_editor_selected: 1,
      has_explain: corpus ? 1 : 0,
      read_count: row.article.read_count || 0,
      comment_count: row.article.comment_count || 0,
      last_read_time: (row.updated_at || '').slice(0, 19),
    }] : [],
  };
}

async function listReadPlanCards(req) {
  const rows = await db.all('SELECT id, type, ref_id, created_at FROM read_plans ORDER BY sort_order ASC, id DESC');
  const bookIds = rows.filter((r) => r.type === 'book').map((r) => Number(r.ref_id))
    .filter((id) => Number.isInteger(id) && id > 0 && id <= 2147483647);
  const bookCards = bookIds.length ? await reading.bookCards(bookIds) : new Map();
  const daily = rows.some((row) => row.type === 'daily') ? await dailyRecommendation(req) : null;
  return rows.map((row) => {
    const card = {
      id: Number(row.id), planCardId: Number(row.id), type: row.type,
      refId: row.ref_id, ref_id: row.ref_id, created_at: row.created_at,
    };
    if (row.type === 'book') {
      card.body = bookCards.get(Number(row.ref_id)) || { bookId: Number(row.ref_id), bookStatus: 2, canRead: false };
    } else if (row.type === 'daily') {
      const article = daily.today_article[0];
      if (!article) return null;
      card.body = {
        articleId: article.article_id, coverImg: article.cover_img, date: daily.current_time.slice(0, 10),
        titleCn: article.title_cn, titleEn: article.title, wordCount: article.words_count,
        readStatus: article.is_read_done ? 1 : (article.last_read_time ? 0 : -1),
        grade: article.grade, tags: article.tags, read_level_assessment: daily.read_level_assessment,
        cur_mint_daily_level: daily.cur_mint_daily_level, mint_daily_levels: DAILY_LEVELS,
      };
    }
    return absolutize(card, baseUrl(req));
  }).filter(Boolean);
}

const DEFAULT_SETTINGS = [
  'showWordPreview',
  'showTranslation',
  'showWordsInExam',
  'showOthersComments',
  'knowledgeExpand',
  'autoPronunciation',
  'multiSentenceSelect',
].map((name) => ({
  button_name: name,
  button_status: 1,
  setting_detail: JSON.stringify({ [name]: true }),
}));

async function getArticleProgress(articleId) {
  const row = await db.get('SELECT * FROM article_progress WHERE article_id = ?', [Number(articleId)]);
  return row || { article_id: Number(articleId), read_msec: 0, is_done: 0, answers: {}, word_searched_count: 0, updated_at: '' };
}

async function listSettings() {
  const rows = await db.all('SELECT key, value FROM settings ORDER BY key');
  if (!rows.length) return DEFAULT_SETTINGS;
  return rows.map((row) => {
    const parsed = parseJsonObject(row.value);
    return {
      button_name: row.key,
      button_status: parsed.button_status == null ? 1 : Number(parsed.button_status),
      setting_detail: parsed.setting_detail || JSON.stringify({ [row.key]: parsed.value }),
    };
  });
}

async function saveSettings(input) {
  const items = Array.isArray(input) ? input : [input];
  for (const item of items) {
    const name = String((item && item.button_name) || '').trim();
    if (!name) continue;
    await db.run(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT (reader_id, key) DO UPDATE SET value = excluded.value`,
      [name, JSON.stringify({
        button_status: item.button_status == null ? 1 : Number(item.button_status),
        setting_detail: item.setting_detail || '',
      })],
    );
  }
}

async function chapterAnnotations(articleId) {
  return db.get(`
    SELECT (SELECT count(*)::int FROM star_words WHERE COALESCE(data->>'article_id', data->>'articleId') = ?) AS stars,
           (SELECT count(*)::int FROM notes WHERE article_id = ? AND comment_type = 'line') AS lines`,
    [String(articleId), articleId]);
}

async function storySummary(query) {
  const id = reading.articleId(Object.fromEntries(query));
  const article = id && await getArticle(id);
  if (article?.article_type !== 'interactive_version') return fail(404, 'story chapter not found');
  const progress = await getArticleProgress(id);
  const counts = await chapterAnnotations(id);
  const lookups = await db.all(`
    SELECT l.word, s.data FROM article_lookups l LEFT JOIN star_words s ON s.word = l.word
    WHERE l.article_id = ? ORDER BY l.last_at DESC, l.word`, [id]);
  const queryWordList = (await withWordAttrs(lookups)).map(({ word, attr }) => ({
    word, accentUsa: attr.usPhonetic?.accent || '', usaAudioUrl: attr.usPhonetic?.audio || '',
    exams: attr.exams, means: attr.means.length
      ? attr.means.map((m) => ({ meanTypeStr: m.type.trim(), mean: m.means }))
      : [{ meanTypeStr: '', mean: attr.mean }],
  }));
  const ids = culture.references(article).map(culture.cardId).filter(Boolean);
  return ok({
    cultureCardIds: progress.is_done ? [...new Set(ids)] : [],
    wordCount: progress.is_done ? Number(progress.done_words) : 0,
    lineCount: counts.lines, starWordCount: counts.stars, queryWordList,
  });
}

async function knowledgeCards(query, req) {
  const ids = splitFilter(query.get('point_ids')).map(culture.cardId).filter(Boolean);
  const article = reading.articleId(Object.fromEntries(query));
  if (!ids.length && !article && await hasCorpus()) return ok([]);
  const filters = [];
  const params = [];
  if (ids.length) {
    filters.push('c.id = ANY(?::int[])');
    params.push(ids);
  }
  if (article) {
    filters.push(`(c.article_id = ? OR EXISTS (
      SELECT 1 FROM article_cards ac WHERE ac.card_id = c.id AND ac.article_id = ?))`);
    params.push(article, article);
  }
  const rows = await db.all(`SELECT c.id, c.data FROM cards c
    ${filters.length ? 'WHERE ' + filters.join(' AND ') : ''} ORDER BY c.id`, params);
  const cards = new Map(rows.map((r) => [r.id, r.data]));
  const result = ids.length ? ids.map((id) => cards.get(id)).filter(Boolean) : [...cards.values()];
  return ok(absolutize(result, baseUrl(req)));
}

async function storyBooks(req) {
  const books = (await catalogBooks()).filter((book) => Number(book.reading_mode) === 1).map((book) => ({
    ...book, book_version_id: book.book_version_id || book.book_id,
    title: book.title || book.name, title_cn: book.title_cn || book.name_cn,
    thumbnail_img: book.thumbnail_img || book.cover_img, intro: book.intro || book.intro_detail,
    tags: (book.tags || []).map(String), sub_item_id: 0, price: 0, original_price: 0,
    extra_attrs: typeof book.extra_attrs === 'string' ? book.extra_attrs : JSON.stringify(book.extra_attrs || {}),
    sell_id: book.sell_template_id || '',
  }));
  return ok(absolutize({
    books, tags: [...new Set(books.flatMap((book) => book.tags))],
    bought_book_ids: books.map((book) => book.book_id),
  }, baseUrl(req)));
}

async function handleArticleReadResult(query) {
  const articleId = Number(query.get('article_id') || query.get('articleId') || 0);
  const article = await getArticle(articleId);
  const progress = await getArticleProgress(articleId);
  const counts = await chapterAnnotations(articleId);
  const totals = await readingTotals();
  return ok({
    article_result: reading.readInfo(progress),
    read_stat: {
      star_words_count: counts.stars,
      line_count: counts.lines,
      article_words_count: Number(article?.words_count || 0),
      word_searched_count: Number(progress.word_searched_count || 0),
      total_days: totals.total_read_days,
      total_words_count: totals.total_read_words,
      today_read_words_count: totals.today_read_words_count,
    },
  });
}

async function handleApi(pathname, query, req, body) {
  const base = baseUrl(req);
  const legacyStory = pathname.startsWith('/api/v1/interactive_fiction/');
  const api = legacyStory ? 'interactive_story/' + pathname.split('/').at(-1) :
    pathname.replace(/^\/api\/ireading\/new_reading\//, '');
  if (api.startsWith('interactive_story/')) {
    const action = api.slice('interactive_story/'.length);
    if (storyApi.handles(action)) {
      try {
        const data = await storyApi.handle(action, { ...Object.fromEntries(query), ...body.json });
        return ok(data);
      } catch (error) {
        if (error instanceof storyApi.StoryError) return fail(error.code, error.message);
        throw error;
      }
    }
    if (legacyStory) return ok({});
    if (action === 'summary') return storySummary(query);
    if (action === 'books') return storyBooks(req);
    if (action === 'get_user_culture_cards') {
      const bookId = Number(query.get('bookId') || query.get('book_id'));
      if (!Number.isInteger(bookId) || bookId <= 0 || bookId > 2147483647) return fail(400, 'invalid book id');
      return ok(absolutize(await culture.collection(bookId), base));
    }
  }
  if (api === 'get_knowledge_cards' || api === 'get_knowledge_cards_preview') return knowledgeCards(query, req);
  if (api === 'preview_word_list') return await handlePreviewWordList(query);
  if (api === 'preview_record_list') return await handlePreviewRecordList(query);
  if (api === 'preview_record') return await handlePreviewRecord(body);
  if (api === 'preview_done') return await handlePreviewDone(body);
  if (api === 'add_preview_star_words') return await handleAddPreviewStarWords(body);
  if (api === 'get_daily_list' || api === 'get_daily_audio_list' ||
      api === 'get_my_done_articles' || api === 'get_all_articles') return articlePage(api, query, req);
  if (api === 'home/get_article_briefs') return articleBriefs(body.json || {}, req);
  if (api === 'article_summary/brief') return await handleArticleSummaryBrief(query, req);
  if (api === 'article_summary/handout') return await handleArticleSummaryHandout(query, req);
  if (api === 'book_done_summary' || api === 'interactive_story/book_done_summary') return handleBookDoneSummary(query);
  if (api === 'get_lesson_preview') return await handleLessonPreview(query, req);
  if (api === 'get_user_record_sentences') return ok([]);
  if (api === 'query_article_record') return ok({ records: [], sentence_record_ids: [] });
  if (api === 'submit_article_records') return ok({});
  if (api === 'list_thumbs') return ok([]);
  if (api === 'home/today_commend') return ok(await dailyRecommendation(req));
  if (api === 'home/switch_mint_daily_level') {
    const requested = normalizeLevel(body.json?.read_level);
    if (!requested) return fail(400, 'invalid read_level');
    await setKv('mint_daily_level', requested);
    return ok({ is_success: true, extra_info: null });
  }
  if (api === 'user_read_plan/query_plan_cards' || api === 'get_user_read_plan_cards') return ok(await listReadPlanCards(req));
  if (api === 'user_read_plan/add') {
    const input = body.json || {};
    const type = String(input.type || 'book');
    const refId = type === 'daily' ? '' : String(input.refId || input.ref_id || '').trim();
    if (type === 'book') {
      const id = Number(refId);
      if (!Number.isInteger(id) || id <= 0 || id > 2147483647) return fail(400, 'invalid book id');
      if (!await db.get('SELECT 1 FROM articles WHERE book_id = ? LIMIT 1', [id])) return fail(404, 'book not found');
    }
    if (refId || type === 'daily') {
      await db.run(
        `INSERT INTO read_plans (type, ref_id, sort_order, created_at) VALUES (?, ?, 0, ?)
         ON CONFLICT (reader_id, type, ref_id) DO NOTHING`,
        [type, refId, now()],
      );
    }
    return ok({});
  }
  if (api === 'user_read_plan/remove') {
    const id = Number(query.get('planCardId') || (body.json || {}).planCardId || 0);
    if (id) await db.run('DELETE FROM read_plans WHERE id = ?', [id]);
    return ok({});
  }
  if (api === 'user_read_plan/top') {
    const id = Number(query.get('planCardId') || (body.json || {}).planCardId || 0);
    if (id) await db.run(`
      UPDATE read_plans SET sort_order = (SELECT min(sort_order) - 1 FROM read_plans) WHERE id = ?`, [id]);
    return ok({});
  }
  if (api === 'user_read_plan/check') {
    const type = body.json?.type || query.get('type');
    if (type) {
      // H5 treats the typed check as a boolean, including when refId is omitted.
      const ref = body.json?.refId ?? body.json?.ref_id ?? query.get('refId');
      const match = ref == null || type === 'daily'
        ? await db.get('SELECT 1 FROM read_plans WHERE type = ? LIMIT 1', [type])
        : await db.get('SELECT 1 FROM read_plans WHERE type = ? AND ref_id = ?', [type, String(ref)]);
      return ok(!!match);
    }
    const cards = await listReadPlanCards(req);
    return ok({ has_plan: cards.length > 0, plan: cards[0] || null });
  }
  if (api === 'user_read_plan/bar_data') {
    const cards = await listReadPlanCards(req);
    return ok({ has_plan: cards.length > 0, cards, plan_cards: cards });
  }
  if (api === 'user_read_plan/mark_dot') return ok({});
  if (api === 'get_settings') return ok(await listSettings());
  if (api === 'submit_setting') {
    await saveSettings(body.json || []);
    return ok({});
  }
  if (api === 'get_article_read_result') return await handleArticleReadResult(query);
  const input = body.json || {};
  if (api === 'update_reading_time' || api === 'submit_article_read_duration') {
    const delta = Number(input.reading_time ?? input.read_msec);
    const checkIn = await reading.recordTime(reading.articleId(input), delta);
    return ok({ extra_info: { dailyRead: checkIn ? '1' : '0' } });
  }
  if (api === 'submit_article_answer') {
    if (Object.hasOwn(input, 'answers')) {
      const saved = await reading.recordAnswers(reading.articleId(input), input.answers);
      return saved ? ok({}) : fail(400, 'invalid article answers');
    }
    await reading.recordAnswer(reading.articleId(input), input);
    return ok({});
  }
  if (api === 'submit_article_done') {
    return ok({ extra_info: await reading.complete(reading.articleId(input), input.result) });
  }
  if (api === 'submit_query_word') {
    const word = String(input.word || '').trim();
    if (word) await reading.recordLookup(reading.articleId(input), word);
    const starred = await db.get('SELECT 1 FROM star_words WHERE word = ?', [word]);
    return ok({ extra_info: { is_star_word: starred ? '1' : '0' } });
  }
  if (api === 'user_stat_data' || api === 'user_stat_detail_total') return ok(await stats());
  if (api === 'user_stat_detail/week' || api === 'user_stat_detail/month') {
    return ok(await periodStats(api.split('/')[1], query.get('start_date')));
  }
  if (api === 'check_last_continuous') {
    const { continuous_days, is_today_done, is_today_read } = await readingTotals();
    return ok({
      has_continuous: continuous_days > 0, continuous_days, is_today_done, is_today_read,
      can_replenish: false, done_plan_times: 0, new_plan_start_date: '',
    });
  }
  if (api === 'get_continuous_detail') {
    return ok(await continuousDetail(query.get('start_date')));
  }
  if (api === 'set_read_mode') {
    await setKv('read_mode', (body.json || {}).read_mode || 0);
    return ok({});
  }
  if (api === 'user_books/get_book_score') {
    return ok({
      commentCount: 0,
      recommendLevels: [
        { levelCode: 105, levelCount: 0 },
        { levelCode: 103, levelCount: 0 },
        { levelCode: 101, levelCount: 0 },
      ],
    });
  }
  if (api === 'user_books/book_comments' || api === 'user_books/lesson_comments') {
    return ok({ book_comments: [], top_comment_count: 0 });
  }
  if (api === 'user_comment/featured_list') return ok([]);
  if (api === 'notification_profile/get') {
    return ok(await getKv('notification_profile', { enabled: false, learn_reminder: false, wechat_followed: false }));
  }
  if (api === 'notification_profile/save') {
    await setKv('notification_profile', body.json || {});
    return ok({});
  }
  if (api === 'get_daily_audio_article_data') {
    const article = await getArticlePublic(Number(query.get('article_id')), req);
    return article ? ok(article) : fail(404, 'article not found');
  }
  if (api === 'get_grades_by_id') {
    return ok({
      childrenLevels: gradePageItems().map((item) => ({
        id: item.code,
        levelId: item.code,
        name: item.name,
        grade: item.code,
        grade_name: item.grade_name,
      })),
    });
  }
  if (api === 'search') return await handleSearch(query, req);
  if (api === 'get_today_commend') return ok({ guess_books: await guessBooks(req) });
  if (api === 'subscribe_search_key') return ok({});
  if (api === 'get_my_read_books') return ok({ page_items: await myReadBooks(req), page_over: true });
  if (api === 'get_my_bookshelf') return handleBookshelf(query, req);
  if (api === 'get_book_package_info') {
    const [pack] = await lookupPackages([query.get('book_package_id') || query.get('pack_id')], req);
    if (!pack) return fail(404, 'book package not found');
    return ok({ ...pack, book_package_id: pack.pack_id, book_package_name: pack.name });
  }
  if (api === 'home/get_article_collection') {
    const ids = body.json?.book_package_ids || body.json?.ids;
    const packs = await lookupPackages(Array.isArray(ids) ? ids : [], req);
    return ok(packs.filter((pack) => pack.books.length).map((pack) => ({
      book_package_id: pack.pack_id, book_package_name: pack.name, book_list: pack.books, article_map: {},
    })));
  }
  if (api === 'get_my_bookshelf_packages') {
    let items = await shelfPackageItems(req);
    const cursor = String(query.get('last_add_time') || '');
    if (cursor) items = items.filter((item) => String(item.add_bookshelf_at || '') < cursor);
    const size = queryPageSize(query, 20);
    return ok({ page_items: items.slice(0, size), page_over: items.length <= size });
  }
  if (api === 'get_user_read_book') return await handleUserReadBook(query);
  if (api === 'get_notes') return ok(await listArticleNotes(query));
  if (api === 'get_my_notes') return ok(await listMyNotes(query));
  if (api === 'get_note_detail') return await handleNoteDetail(query);
  if (api === 'add_note') return await handleAddNote(body);
  if (api === 'update_note') return await handleUpdateNote(body);
  if (api === 'del_note') return await handleDeleteNote(query, body);
  if (api === 'list_words_to_learn') return ok(await listStarWordsToLearn(query));
  if (api === 'learn_word') {
    const word = String((body.json || {}).word || '').trim();
    if (word) await setWordLearned(word, !!(body.json || {}).correct);
    return ok({});
  }
  if (api === 'cut_word') {
    const word = String((body.json || {}).word || query.get('word') || '').trim();
    if (word) {
      await db.run('DELETE FROM star_words WHERE word = ?', [word]);
      await setWordLearned(word, false);
    }
    return ok({});
  }
  if (api.startsWith('collect_words/')) return await handleCollectWords(api, query, body);
  if (await hasCorpus()) {
    const result = await handleCorpusApi(api, query, req, body);
    if (result !== null) return result;
  }
  const card = (name) => api === name;

  if (card('get_user_info')) {
    const level = await dailyLevel();
    return ok(absolutize({
      id: db.readerId(),
      bczId: db.readerId(),
      userId: db.readerId(),
      user_id: db.readerId(),
      nickname: 'Mint Reader',
      name: '薄荷读者',
      wordLevel: level,
      wordsLevel: level,
      word_level: level,
      avatar: '/static/avatar.svg',
      is_vip: true,
      isSVIP: true,
      is_vip_for_old_mint: true,
      vip_expire: '2099-12-31 23:59:59',
      vip_expire_time: '2099-12-31 23:59:59',
      newer_discount_expire: null,
      is_try_vip: false,
      try_vip_expire: null,
      buy_term_count: 0,
      marketing_online: false,
      hasForeignCourse: false,
      isContinuousLearningExpUser: true,
    }, base));
  }
  if (card('membership/foreign_journal_vip_status')) return ok({ valid: false });
  if (card('membership/book_package_vip_status')) return ok({ valid: false });
  if (card('get_red_dot')) return ok({ red_dot: false, has_red_dot: false });
  if (card('get_survey_result')) return ok({ has_done_survey: true, read_level: await dailyLevel(), word_level: '3000', last_word_level: '3000' });
  if (card('check_migrate/mint_reading') || card('check_migrate/ireading')) return ok({ status: -1 });
  if (card('get_test_group')) return ok({});
  if (card('mint_im/access')) return ok({ status: 'disabled' });
  if (card('get_ad_item')) return ok({});
  if (api.startsWith('get_award_event/')) return ok({ canAward: false });
  if (card('adv_material/get')) {
    const advId = query.get('advId');
    if (advId === '40') {
      const channels = [
        { name: '推荐', url: '/free-read/recommend', order: 1 },
        { name: '互动小说', url: '/free-read/interactive-fiction', order: 2 },
      ];
      return ok(channels.map((c) => ({ material: JSON.stringify(c) })));
    }
    if (advId === '49') {
      const cover = 'https://reading.baicizhan.com/h5/static/cover/201.svg';
      const sections = [
        {
          materialId: 1,
          materialVersion: 1,
          material: JSON.stringify({
            elementId: 'interactive_bookList_model',
            elementTitle: '互动小说',
            elementSubTitle: '选择会改变结局',
            order: 1,
            extra: [
              { id: 9001, title: '精选互动小说', subtitle: '原创分支故事' },
            ],
          }),
        },
        {
          materialId: 2,
          materialVersion: 1,
          material: JSON.stringify({
            elementId: 'interactive_latest_model',
            elementTitle: '最新上架',
            order: 2,
            ids: 201,
            image: cover,
            extra: [
              { title: '守灯人', subtitle: '暴风雨之夜的抉择', bgImg: cover, jumpUrl: '' },
            ],
          }),
        },
      ];
      return ok(sections);
    }
    if (advId === '41') {
      const modules = [
        { elementId: 'home_novel', elementTitle: '编辑推荐', order: 1, templateId: 'div_novel' },
        { elementId: 'home_rank', elementTitle: '本月热读榜', elementSubTitle: '大家都在读', order: 2, templateId: 'div_rank' },
        { elementId: 'home_free', elementTitle: '今日限免', order: 3, templateId: 'div_freelimit' },
        { elementId: 'home_quote', elementTitle: '金句日历', order: 4, templateId: 'div_higsentence' },
      ];
      return ok(modules.map((m) => ({ material: JSON.stringify(m) })));
    }
    return ok([]);
  }

  if (card('home/recommend_novels')) return ok(await getBookList(req));
  if (card('home/monthly_top_novels')) return ok(await getBookList(req));
  if (card('home/daily_free_book')) {
    const b = await getBookPublic(101, req);
    return ok({
      free_date: now().slice(0, 10),
      title: '今日限免 · 麦琪的礼物',
      book_id: 101,
      cover_img: b.cover_img,
      book_intro: b.intro_detail,
      background_color: '#D3AF73',
      editor_note: '今日限免',
      author: b.author,
      nationality: b.nationality,
    });
  }
  if (card('home/daily_quote')) {
    return ok({
      online_date: now().slice(0, 10),
      sentence: 'They were wise, those two young people, and their love was the greatest gift of all.',
      translate: '这两个年轻人是有智慧的，而他们的爱就是最珍贵的礼物。',
      editor_note: '每日金句',
      book_id: 101,
      title_cn: '麦琪的礼物',
      name_cn: '麦琪的礼物',
      title: 'The Gift of the Magi',
      author: '欧·亨利',
      nationality: '美国',
      cover_img: '/static/cover/101.svg',
      background_color: '#F2E7D5',
    });
  }
  if (card('home/book_friend_recommend')) return ok([]);
  if (card('home/recent_online_books')) {
    const mode = Number(query.get('reading_mode') || (body.json || {}).reading_mode || 0);
    const count = Math.max(1, Math.min(50, Number(query.get('n') || (body.json || {}).n || 3)));
    return ok((await getBookList(req)).filter((b) => Number(b.reading_mode || 0) === mode).slice(0, count));
  }
  if (card('home/hot_read_books')) {
    const b = body.json || {};
    const mode = Number(b.reading_mode || 0);
    if (mode === 1) {
      const st = demoStory;
      return ok(absolutize([{
        book_id: st.id,
        name: st.name,
        name_cn: st.name_cn,
        title: st.name,
        title_cn: st.name_cn,
        cover_img: `/static/cover/${st.id}.svg`,
        thumbnail_img: `/static/cover/${st.id}.svg`,
        intro: st.intro_detail,
        intro_detail: st.intro_detail,
        recommend_percent: st.recommend_percent,
        grade: st.grade,
        grade_show_name: st.grade_show_name,
        option_tags: st.option_tags,
        tags: st.tags,
        author: st.author,
      }], base));
    }
    return ok((await getBookList(req)).map((x) => ({ ...x, share_img: x.cover_img })));
  }
  if (card('home/get_book_briefs')) {
    const input = body.json || {};
    const ids = (input.book_ids || []).map(Number);
    const skuIds = new Set(input.sku_chapter_ids || []);
    return ok((await getBookList(req)).filter((b) => ids.includes(Number(b.book_id)) || skuIds.has(Number(b.sku_chapter_id))));
  }

  if (card('get_books')) {
    let items = (await getBookList(req)).slice().sort((a, b) => Number(b.book_id) - Number(a.book_id));
    items = filterCorpusBooks(items, splitFilter(query.get('tag_ids')), splitFilter(query.get('grades')));
    return ok(paginateDesc(items, Number(query.get('last_book_id') || 0), queryPageSize(query), 'book_id'));
  }
  if (card('get_book_packages')) {
    const size = queryPageSize(query);
    const page = Math.max(1, Number(query.get('page') || 1) || 1);
    const packs = await lookupPackages([9002], req);
    const start = (page - 1) * size;
    return ok({
      page_items: packs.slice(start, start + size),
      page_over: start + size >= packs.length,
      cur_page: page, total: packs.length,
    });
  }
  if (card('get_tags') || card('get_book_mall_tags')) {
    const books = await getBookList(req);
    const all = [...new Set(books.flatMap((b) => [...(b.tags || []), ...(b.option_tags || [])]))];
    const mode = query.get('tag_id');
    let selected = all;
    if (mode === '28') selected = [...new Set(books.filter((b) => (b.tags || []).some((t) => ['小说', '名著', '童话', '寓言', '悬疑', '爱情', '奇幻'].includes(t))).flatMap((b) => b.tags || []))];
    if (mode === '34') selected = [...new Set(books.filter((b) => Number(b.reading_mode) === 0).flatMap((b) => b.tags || []))];
    if (mode === '35') selected = [...new Set(books.filter((b) => Number(b.grade) >= 600).flatMap((b) => b.tags || []))];
    return ok({ page_items: selected.map((name) => ({ id: name, name })) });
  }
  if (card('get_grades')) return ok({ page_items: gradePageItems() });
  if (card('get_book_recommend')) return ok([]);

  if (card('get_book_info')) {
    const id = Number(query.get('book_id'));
    const b = await getBookPublic(id, req);
    if (!b) return fail(404, 'book not found');
    if (id === 201) {
      b.reading_mode = 1;
      b.comment_count = 5;
      b.like_count = 12;
      b.is_liked = 0;
    }
    return ok(b);
  }

  if (card('get_article_data')) {
    const id = Number(query.get('article_id'));
    const a = await getArticlePublic(id, req);
    if (!a) return fail(404, 'article not found');
    return ok(a);
  }

  if (card('get_book_article')) {
    const bookId = Number(query.get('book_id'));
    const chapter = Number(query.get('chapter') || 1);
    const rows = await db.all('SELECT id FROM articles WHERE book_id = ? ORDER BY chapter', [bookId]);
    if (!rows.length) return fail(404, 'book not found');
    const pick = rows[Math.min(Math.max(chapter - 1, 0), rows.length - 1)];
    return ok(await getArticlePublic(pick.id, req));
  }

  if (card('get_article_comments')) {
    return ok({ related_info: {}, user_comments: [] });
  }
  if (card('list_comments') || card('get_book_comments')) return ok([]);

  if (card('query_word_dict')) {
    const word = query.get('word') || '';
    const lookup = await lookupWords([word]);
    return ok(dictionary.result(word, lookup(word)));
  }
  if (card('add_thumb') || card('cancel_thumb') || card('submit_sentence_feedback')) return ok({});

  if (card('add_star_word')) {
    const b = body.json || {};
    const word = String(b.word || '').trim();
    if (word) {
      await db.run('INSERT INTO star_words (word, data, created_at) VALUES (?, ?::jsonb, ?) ON CONFLICT (reader_id, word) DO UPDATE SET data = excluded.data', [word, JSON.stringify(b), now()]);
    }
    return ok({});
  }
  if (card('del_star_word')) {
    const word = query.get('word') || body.json?.word || '';
    await db.run('DELETE FROM star_words WHERE word = ?', [word]);
    return ok({});
  }
  if (card('batch_del_star_words')) {
    const b = body.json || {};
    const words = b.words || b.word_list || [];
    for (const w of words) await db.run('DELETE FROM star_words WHERE word = ?', [String(w)]);
    return ok({});
  }
  if (card('get_my_star_words') || card('get_star_words')) {
    const rows = await withWordAttrs(await starWordRows());
    return ok(rows.map((r) => ({ ...r.data, word: r.word, word_attr: JSON.stringify(r.attr), created_at: r.created_at })));
  }

  if (card('get_settings')) return ok(await listSettings());
  if (card('submit_setting')) {
    await saveSettings(body.json || []);
    return ok({});
  }

  if (card('user_import/book/list')) {
    return ok({ page_items: [], cur_page: 1, page_over: true, total: 0 });
  }
  if (card('user_import/book/quota')) {
    return ok({ vip: true, quota_period: 'MONTHLY', limit: 10, used: 0, remaining: 10 });
  }
  if (card('add_bookshelf/books')) {
    const id = Number(query.get('collectable_id') || 0);
    if (id) await db.run('INSERT INTO bookshelf (book_id, created_at) VALUES (?, ?) ON CONFLICT (reader_id, book_id) DO NOTHING', [id, now()]);
    return ok({});
  }
  if (card('cancel_bookshelf/books')) {
    const id = Number(query.get('collectable_id') || 0);
    await db.run('DELETE FROM bookshelf WHERE book_id = ?', [id]);
    return ok({});
  }
  if (card('add_bookshelf/articles')) {
    const id = Number(query.get('collectable_id') || 0);
    if (id) await db.run('INSERT INTO bookshelf_articles (article_id, created_at) VALUES (?, ?) ON CONFLICT (reader_id, article_id) DO NOTHING', [id, now()]);
    return ok({});
  }
  if (card('cancel_bookshelf/articles')) {
    const id = Number(query.get('collectable_id') || 0);
    await db.run('DELETE FROM bookshelf_articles WHERE article_id = ?', [id]);
    return ok({});
  }
  if (card('add_bookshelf/book_packages')) {
    const id = Number(query.get('collectable_id') || 0);
    if (id) await db.run('INSERT INTO bookshelf_packages (pack_id, created_at) VALUES (?, ?) ON CONFLICT (reader_id, pack_id) DO NOTHING', [id, now()]);
    return ok({});
  }
  if (card('cancel_bookshelf/book_packages')) {
    const id = Number(query.get('collectable_id') || 0);
    await db.run('DELETE FROM bookshelf_packages WHERE pack_id = ?', [id]);
    return ok({});
  }

  if (card('get_read_users')) return ok({ users: [], total: 0 });
  if (card('get_try_vip_info')) return ok({ is_try_vip: false, try_vip_expire: null, can_try: false });
  if (card('get_user_challenges') || card('new_user_challenge_page')) return ok({});

  if (card('set_read_mode')) {
    await setKv('read_mode', (body.json || {}).read_mode || 0);
    return ok({});
  }
  if (api.startsWith('group_buy/')) return ok({});

  if (card('star_words')) {
    const rows = await withWordAttrs(await starWordRows());
    const items = rows.map((r) => {
      let d = {};
      try { d = db.asJson(r.data || {}); } catch {}
      return {
        id: r.id,
        word: r.word,
        word_attr: JSON.stringify(r.attr),
        sub_related_key: '',
        sentence: d.sentence || '',
        translate: d.translate || '',
        created_at: r.created_at,
      };
    });
    const count = items.length;
    const learnedState = await wordLearnState();
    const learned = items.filter((item) => learnedState[item.word] && learnedState[item.word].learned).length;
    return ok({
      star_words_count: count,
      new_star_words_count: count,
      statistic_overall: { learned, learning: 0, not_learned: count - learned },
      statistic_by_exam: [{ exam: '高考', learned, learning: 0, not_learned: count - learned }],
      star_words_list: items,
    });
  }
  if (card('clean_new_star_words')) return ok({});
  if (card('submit_assess_result')) return ok({});


  return null;
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch (error) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(fail(400, 'invalid request url')));
    return;
  }
  const pathname = url.pathname;
  const query = url.searchParams;
  const origin = req.headers.origin || '';
  const cors = {
    'Access-Control-Allow-Origin': origin || 'https://reading.baicizhan.com',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    res.end();
    return;
  }

  // static
  if (pathname === '/health') {
    try {
      await db.get('SELECT 1');
      const corpus = await hasCorpus();
      const counts = corpus ? {
        books: (await db.get('SELECT COUNT(*)::int AS count FROM books')).count,
        articles: (await db.get('SELECT COUNT(*)::int AS count FROM articles')).count,
        packages: (await db.get('SELECT COUNT(*)::int AS count FROM packages')).count,
      } : null;
      const stats = await db.get("SELECT value FROM meta WHERE key = 'dictionary'");
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, database: 'ok', backend: 'postgresql',
        reader_mode: sessions.publicOnly ? 'public' : 'isolated', data_mode: corpus ? 'corpus' : 'demo', counts,
        dictionary: stats ? JSON.parse(stats.value) : { total: 0 } }));
    } catch (error) {
      res.writeHead(503, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, database: 'error' }));
    }
    return;
  }
  if (serveAppDownload(pathname, res, cors)) return;
  if (pathname === '/static/avatar.svg') {
    res.writeHead(200, { ...cors, 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' });
    res.end(avatarSvg());
    return;
  }
  if (pathname === '/static/bg/story.svg') {
    res.writeHead(200, { ...cors, 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' });
    res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="1179" height="2556" viewBox="0 0 1179 2556">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0b1b2b"/><stop offset="45%" stop-color="#14384a"/><stop offset="100%" stop-color="#0d1f28"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="38%" r="45%">
      <stop offset="0%" stop-color="#ffe7a8" stop-opacity="0.55"/><stop offset="60%" stop-color="#f6c86a" stop-opacity="0.12"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1d4d5c"/><stop offset="100%" stop-color="#07141b"/>
    </linearGradient>
  </defs>
  <rect width="1179" height="2556" fill="url(#sky)"/>
  <circle cx="590" cy="980" r="520" fill="url(#glow)"/>
  <path d="M500 1420 L560 760 L620 760 L680 1420 Z" fill="#e9e4d9" opacity="0.92"/>
  <rect x="520" y="820" width="140" height="150" fill="#ffdf8e" opacity="0.95"/>
  <rect x="490" y="700" width="200" height="60" rx="18" fill="#20384a"/>
  <rect x="470" y="1420" width="240" height="70" rx="20" fill="#20384a"/>
  <rect x="0" y="1560" width="1179" height="996" fill="url(#sea)"/>
  <g stroke="#ffe7a8" stroke-opacity="0.25" stroke-width="4">
    <line x1="300" y1="1760" x2="700" y2="1760"/><line x1="380" y1="1880" x2="820" y2="1880"/>
    <line x1="260" y1="2020" x2="660" y2="2020"/><line x1="460" y1="2180" x2="900" y2="2180"/>
  </g>
  <g fill="#0b1b2b" opacity="0.55">
    <path d="M0 1560 Q220 1450 420 1560 T820 1540 T1179 1560 L1179 1620 L0 1620 Z"/>
  </g>
</svg>`);
    return;
  }
  const coverMatch = pathname.match(/^\/static\/cover\/(\d+)\.svg$/);
  if (coverMatch) {
    res.writeHead(200, { ...cors, 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' });
    res.end(await coverSvg(coverMatch[1]));
    return;
  }

  let body = { raw: '', json: null };
  if (req.method === 'POST' || req.method === 'PUT') {
    try {
      body = await readBody(req);
    } catch (error) {
      const status = error.statusCode || 400;
      res.writeHead(status, {
        ...cors,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(fail(status, error.message)));
      return;
    }
  }

  let payload = null;
  let status = 200;
  if (pathname.startsWith('/api/')) {
    try {
      payload = await sessions.run(req, pathname, body.json, ok,
        () => handleApi(pathname, query, req, body)) ?? ok(null);
    } catch (error) {
      if (error instanceof sessions.ReaderError) {
        status = error.status;
        payload = fail(status, error.message);
        if (error.reason) payload.reason = error.reason;
      } else if (error.code === '25006') {
        status = 401;
        payload = fail(status, 'reader credential required');
      } else {
        status = 500;
        console.error(`[${now()}] API error`, req.method, error.code || error.name);
        payload = fail(500, 'internal server error');
      }
    }
  } else {
    status = 404;
    payload = fail(404, 'not found');
  }

  const json = JSON.stringify(payload);
  res.writeHead(status, {
    ...cors,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(json);
});

startServer().catch((error) => {
  console.error('failed to start server', error);
  process.exit(1);
});
