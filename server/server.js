'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { buildBooks, buildStory } = require('./seed');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'mint.db');
const APK_PATH = process.env.APK_PATH || path.join(__dirname, 'mint-novel.apk');
const APK_META_PATH = process.env.APK_META_PATH || path.join(__dirname, 'apk.json');

const db = new DatabaseSync(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY,
    book_id INTEGER NOT NULL,
    chapter INTEGER NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY,
    article_id INTEGER,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id INTEGER,
    sentence_id TEXT,
    content TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS star_words (
    word TEXT PRIMARY KEY,
    data TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS bookshelf (
    book_id INTEGER PRIMARY KEY,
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
  CREATE TABLE IF NOT EXISTS packages (pack_id INTEGER PRIMARY KEY, sort_order INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS article_cards (article_id INTEGER NOT NULL, card_id INTEGER NOT NULL, project_id INTEGER, PRIMARY KEY(article_id, card_id));
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS dict (word TEXT PRIMARY KEY, data TEXT NOT NULL);
`);

// Legacy demo metadata is used only when a database has no imported corpus.
let STORY_META = {};

function seedDatabase() {
  if (db.prepare("SELECT 1 FROM meta WHERE key = 'corpus'").get()) return;
  const count = db.prepare('SELECT COUNT(*) AS n FROM books').get().n;
  if (count > 0) return;
  const { books, articles } = buildBooks();
  const insBook = db.prepare('INSERT INTO books (id, data) VALUES (?, ?)');
  const insArticle = db.prepare('INSERT INTO articles (id, book_id, chapter, data) VALUES (?, ?, ?, ?)');
  const insCard = db.prepare('INSERT OR REPLACE INTO cards (id, article_id, data) VALUES (?, ?, ?)');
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
    };
    insBook.run(book.id, JSON.stringify(meta));
  }
  for (const article of articles) {
    const cards = article._cards || [];
    const copy = { ...article };
    delete copy._cards;
    insArticle.run(copy.id, copy.book_id, copy.chapter, JSON.stringify(copy));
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
      insCard.run(card.id, copy.id, JSON.stringify(full));
    }
  }
  // Story book + interactive article
  const story = buildStory();
  STORY_META[201] = {
    id: 201, name: story.article.title, name_cn: story.article.title_cn, author: story.article.author,
    author_en: 'Mint Original', nationality: '中国', grade: 500, grade_show_name: '中阶', douban_score: '9.1',
    recommend_percent: 92, intro_detail: '互动故事', tags: ['悬疑', '奇幻'], option_tags: ['上新'], chapter_count: 1,
  };
  insBook.run(201, JSON.stringify(STORY_META[201]));
  insArticle.run(story.article.id, story.article.book_id, story.article.chapter, JSON.stringify(story.article));
  // Default story state
  console.log(`[seed] seeded ${books.length} books / ${articles.length} articles / 1 interactive story`);
}
seedDatabase();
if (!STORY_META[201]) STORY_META[201] = getBookMeta(201) || {};

function now() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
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

function getBookMeta(id) {
  const row = db.prepare('SELECT data FROM books WHERE id = ?').get(Number(id));
  return row ? JSON.parse(row.data) : null;
}

function hasCorpus() {
  return !!db.prepare("SELECT 1 FROM meta WHERE key = 'corpus'").get();
}

function getArticle(id) {
  const row = db.prepare('SELECT data FROM articles WHERE id = ?').get(Number(id));
  if (!row) return null;
  const article = JSON.parse(row.data);
  if (article.id == null) article.id = Number(id);
  return article;
}

function getBookPublic(id, req) {
  const meta = getBookMeta(id);
  if (!meta) return null;
  const chapters = db.prepare('SELECT id, chapter, data FROM articles WHERE book_id = ? ORDER BY chapter, id').all(Number(id));
  const articleById = new Map(chapters.map((row) => [Number(row.id), JSON.parse(row.data)]));
  const original = Array.isArray(meta.chapter_simple_info) ? meta.chapter_simple_info : [];
  const chapterInfo = original.filter((item) => articleById.has(Number(item.chapter_id)))
    .map((item) => ({ ...item, chapter_num: Number(item.chapter_num || articleById.get(Number(item.chapter_id)).chapter || 0) }));
  const chapterIds = new Set(chapterInfo.map((item) => Number(item.chapter_id)));
  for (const row of chapters) {
    if (chapterIds.has(Number(row.id))) continue;
    const a = articleById.get(Number(row.id));
    chapterInfo.push({
      chapter_id: Number(a.id), sku_lesson_id: a.sku_lesson_id || null,
      chapter_num: Number(a.chapter || row.chapter), is_online: 1,
      chapter_title: a.title || '', chapter_title_cn: a.title_cn || '', chapter_author: a.author || null,
      chapter_over_img: a.cover_img || null, chapter_thumbnail_img: a.thumbnail || null,
      words_count: a.words_count || 0,
    });
  }
  chapterInfo.sort((a, b) => Number(a.chapter_num || 0) - Number(b.chapter_num || 0) || Number(a.chapter_id) - Number(b.chapter_id));
  const doneRow = db.prepare("SELECT value FROM kv WHERE key = 'read_done'").get();
  const readDone = doneRow ? JSON.parse(doneRow.value) : [];
  const inShelf = !!db.prepare('SELECT 1 AS x FROM bookshelf WHERE book_id = ?').get(Number(id));
  const info = { ...meta };
  delete info.id;
  delete info.readable;
  delete info.catalog;
  info.option_tags = info.option_tags || info.optionTags || [];
  const readable = meta.readable !== false;
  const book = {
    ...info,
    book_version_id: meta.id,
    book_id: meta.id,
    sku_chapter_id: meta.sku_chapter_id || (chapters.length ? articleById.get(Number(chapters[0].id)).sku_chapter_id : meta.id * 100),
    chapter_count: Number(meta.chapter_count || chapterInfo.length),
    chapter_simple_info: chapterInfo,
    reading_mode: Number(meta.reading_mode || 0),
    cover_img: meta.cover_img || '',
    thumbnail_img: meta.thumbnail_img || meta.cover_img || '',
    intro: meta.intro || meta.intro_detail || '',
    tags: meta.tags || [],
    made_type: meta.made_type || meta.madeType || '原版',
    option_tags: info.option_tags,
    buy_status: readable ? Number(meta.buy_status || 1) : 0,
    readable,
    is_in_bookshelf: inShelf,
    read_done_article_ids: [...new Set([...(meta.read_done_article_ids || []), ...readDone])].filter((x) => articleById.has(Number(x))),
    word_count: Number(meta.word_count || 0),
    words_count: Number(meta.word_count || 0),
  };
  return absolutize(book, baseUrl(req));
}

function getArticlePublic(id, req) {
  const article = getArticle(id);
  if (!article) return null;
  const book = getBookPublic(article.book_id, req);
  const info = article.article_info || {};
  if (!info.content && article.article_type !== 'interactive_version') info.content = { id: null, text: null, paragraphs: [], phrases: [] };
  article.article_info = info;
  const next = db.prepare('SELECT id FROM articles WHERE book_id = ? AND chapter > ? ORDER BY chapter, id LIMIT 1').get(Number(article.book_id), Number(article.chapter || 0));
  const prev = db.prepare('SELECT id FROM articles WHERE book_id = ? AND chapter < ? ORDER BY chapter DESC, id DESC LIMIT 1').get(Number(article.book_id), Number(article.chapter || 0));
  article.has_next_article = !!next;
  article.next_article_is_online = !!next;
  article.previous_article_id = prev ? Number(prev.id) : null;
  const articleId = Number(article.id);
  article.is_in_bookshelf = getArticleShelfIds().includes(articleId) ? 1 : 0;
  article.user_read_info = {
    ...(article.user_read_info || {}),
    is_done: getReadDoneSet().has(articleId) ? 1 : 0,
  };
  const starRows = db.prepare('SELECT word, data FROM star_words').all();
  const out = {
    ...article,
    book,
    user_star_words: starRows.map((r) => {
      let d = {};
      try { d = JSON.parse(r.data || '{}'); } catch {}
      const attr = typeof d.word_attr === 'string' ? d.word_attr : JSON.stringify(d.word_attr || d || {});
      return { word: r.word, word_attr: attr, word_variants: [] };
    }),
  };
  delete out.book_id_ref;
  delete out.book_version;
  return absolutize(out, baseUrl(req));
}

function getBookList(req) {
  const rows = db.prepare(hasCorpus() ? "SELECT id FROM books WHERE json_extract(data,'$.readable') = 1 ORDER BY id DESC" : 'SELECT id FROM books ORDER BY id').all();
  return rows.map((r) => {
    const b = getBookPublic(r.id, req);
    return {
      book_id: b.book_id,
      book_version_id: b.book_version_id,
      name: b.name,
      name_cn: b.name_cn,
      title: b.name,
      title_cn: b.name_cn,
      author: b.author,
      author_en: b.author_en,
      nationality: b.nationality,
      cover_img: b.cover_img,
      thumbnail_img: b.thumbnail_img,
      intro_detail: b.intro_detail,
      intro: b.intro_detail,
      desc: b.intro_detail,
      grade: b.grade,
      grade_show_name: b.grade_show_name,
      douban_score: b.douban_score,
      recommend_percent: b.recommend_percent,
      tags: b.tags,
      option_tags: b.option_tags,
      words_count: b.words_count,
      word_count: b.word_count,
      chapter_count: b.chapter_count,
      comment_count: b.comment_count,
      read_count: b.read_count,
      is_in_bookshelf: b.is_in_bookshelf,
      has_read_service: b.has_read_service || 0,
      sell_template_id: b.sell_template_id,
      buy_type: b.buy_type || [],
      reading_mode: b.reading_mode || 0,
      article_id: b.last_read_article_id || (b.chapter_simple_info[0] && b.chapter_simple_info[0].chapter_id),
      is_editor_selected: b.is_editor_commend || 0,
      has_explain: 1,
      bohe_score: b.bohe_score || b.bohe_socre || '',
      last_read_article_id: b.last_read_article_id || 0,
      buy_status: b.buy_status,
    };
  });
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({ raw: '', json: null });
      try {
        resolve({ raw, json: JSON.parse(raw) });
      } catch {
        resolve({ raw, json: null });
      }
    });
    req.on('error', () => resolve({ raw: '', json: null }));
  });
}

function ok(data) {
  return { code: 1, message: 'success', data };
}

function fail(code, message) {
  return { code, message, data: null };
}

function getApkMeta() {
  let meta = {};
  try {
    meta = JSON.parse(fs.readFileSync(APK_META_PATH, 'utf8'));
  } catch {}
  let size = Number(meta.size || 0);
  try {
    size = fs.statSync(APK_PATH).size;
  } catch {}
  return {
    versionCode: Number(meta.versionCode || 0),
    versionName: String(meta.versionName || ''),
    notes: String(meta.notes || ''),
    size,
    sha256: String(meta.sha256 || ''),
    publishedAt: String(meta.publishedAt || ''),
    apkUrl: '/apk',
  };
}

function lookupDictWord(raw) {
  const original = String(raw || '').trim();
  if (!original) return null;
  const lower = original.toLowerCase();
  const compactKey = lower.replace(/\s+/g, ' ');
  const stripped = compactKey.replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
  const noPossessive = compactKey.replace(/['’]s$/, '');
  const candidates = [];
  for (const key of [compactKey, stripped, noPossessive]) {
    if (key && !candidates.includes(key)) candidates.push(key);
  }
  for (const key of candidates) {
    const row = db.prepare('SELECT data FROM dict WHERE word = ?').get(key);
    if (row) {
      try {
        return JSON.parse(row.data);
      } catch {}
    }
  }
  return null;
}

function getKv(key, fallback) {
  const row = db.prepare('SELECT value FROM kv WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

function setKv(key, value) {
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

const SURVEY_KV_KEY = 'welcome_survey';
const DEFAULT_SURVEY = {
  has_done_survey: true,
  read_level: 'L3',
  word_level: 'L3',
  last_word_level: 'L3',
  learn_goal: ['保持语感', '提升词汇量'],
  interest: ['小说故事', '文学名著'],
  profession: ['大学生'],
  target: '"小步坚持"',
  learn_time: '晚上（18:00-22:00）',
  app_source: '应用商店',
};
const LEVEL_TO_READ_LEVEL = {
  '小学': 'L1',
  '初中': 'L2',
  '高中': 'L4',
  '四级': 'L5',
  '六级考研': 'L6',
  '出国专业': 'L7',
  'L1': 'L1', 'L2': 'L2', 'L3': 'L3', 'L4': 'L4', 'L5': 'L5', 'L6': 'L6', 'L7': 'L7',
};
const READ_LEVEL_TO_WORD_LEVEL = {
  L1: '小学', L2: '初中', L3: '初中', L4: '高中', L5: '四级', L6: '六级考研', L7: '出国专业',
};

function toStringList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v)).filter((v) => v.trim() !== '');
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return toStringList(parsed);
    } catch {}
    return [value];
  }
  return [];
}

function getSurvey() {
  const stored = getKv(SURVEY_KV_KEY, null);
  const survey = { ...DEFAULT_SURVEY, ...(stored && typeof stored === 'object' ? stored : {}) };
  survey.learn_goal = toStringList(survey.learn_goal);
  survey.interest = toStringList(survey.interest);
  survey.profession = toStringList(survey.profession);
  const rawLevel = String(survey.read_level || survey.word_level || '').replace(/\s+/g, '');
  const readLevel = LEVEL_TO_READ_LEVEL[rawLevel] || survey.read_level || 'L3';
  survey.read_level = readLevel;
  survey.word_level = survey.word_level || readLevel;
  survey.last_word_level = survey.last_word_level || readLevel;
  const savedMintLevel = normalizeMintDailyLevel(getKv('mint_daily_level', ''));
  if (savedMintLevel) {
    survey.read_level = savedMintLevel;
    survey.last_word_level = savedMintLevel;
    survey.word_level = READ_LEVEL_TO_WORD_LEVEL[savedMintLevel] || savedMintLevel;
  }
  survey.has_done_survey = true;
  return survey;
}

function saveSurvey(payload) {
  const b = payload && typeof payload === 'object' ? payload : {};
  const next = getSurvey();
  const pick = (keys) => {
    for (const key of keys) {
      const value = b[key];
      if (value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '')) return value;
    }
    return undefined;
  };
  const learnGoal = pick(['learn_goal', 'purpose']);
  if (learnGoal !== undefined) next.learn_goal = toStringList(learnGoal);
  const interest = pick(['interest']);
  if (interest !== undefined) next.interest = toStringList(interest);
  const profession = pick(['profession', 'identity']);
  if (profession !== undefined) next.profession = toStringList(profession);
  const target = pick(['target', 'goal']);
  if (target !== undefined) next.target = String(target);
  const learnTime = pick(['learn_time']);
  if (learnTime !== undefined) next.learn_time = String(learnTime);
  const appSource = pick(['app_source']);
  if (appSource !== undefined) next.app_source = String(appSource);
  const vocabulary = pick(['vocabulary']);
  if (vocabulary !== undefined) next.vocabulary = Number(vocabulary) || vocabulary;

  const rawLevel = pick(['read_level', 'word_level', 'last_word_level']);
  if (rawLevel !== undefined) {
    const compact = String(rawLevel).replace(/\s+/g, '');
    const readLevel = LEVEL_TO_READ_LEVEL[compact] || next.read_level || 'L3';
    next.read_level = readLevel;
    next.last_word_level = readLevel;
    next.word_level = READ_LEVEL_TO_WORD_LEVEL[readLevel] || readLevel;
  }
  next.has_done_survey = true;
  setKv(SURVEY_KV_KEY, next);
  return next;
}



function coverSvg(id) {
  const meta = getBookMeta(id);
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


const DICT = {
  one: { type: 'num. ', means: '一；一个', uk: '/wʌn/', us: '/wʌn/' },
  dollar: { type: 'n. ', means: '美元', uk: '/ˈdɒlə/', us: '/ˈdɑːlər/' },
  and: { type: 'conj. ', means: '和；并且', uk: '/ænd/', us: '/ænd/' },
  eighty: { type: 'num. ', means: '八十', uk: '/ˈeɪti/', us: '/ˈeɪti/' },
  seven: { type: 'num. ', means: '七', uk: '/ˈsevn/', us: '/ˈsevn/' },
  cents: { type: 'n. ', means: '分（货币单位）', uk: '/sents/', us: '/sents/' },
  that: { type: 'pron. ', means: '那；那个', uk: '/ðæt/', us: '/ðæt/' },
  was: { type: 'v. ', means: '是（be 的过去式）', uk: '/wɒz/', us: '/wʌz/' },
  all: { type: 'pron. ', means: '全部；所有', uk: '/ɔːl/', us: '/ɔːl/' },
  della: { type: 'n. ', means: '德拉（人名）', uk: '/ˈdelə/', us: '/ˈdelə/' },
  counted: { type: 'v. ', means: '数；计算', uk: '/ˈkaʊntɪd/', us: '/ˈkaʊntɪd/' },
  it: { type: 'pron. ', means: '它', uk: '/ɪt/', us: '/ɪt/' },
  three: { type: 'num. ', means: '三', uk: '/θriː/', us: '/θriː/' },
  times: { type: 'n. ', means: '次；倍数', uk: '/taɪmz/', us: '/taɪmz/' },
  still: { type: 'adv. ', means: '仍然；还', uk: '/stɪl/', us: '/stɪl/' },
  only: { type: 'adv. ', means: '仅仅；只', uk: '/ˈəʊnli/', us: '/ˈoʊnli/' },
  tomorrow: { type: 'n. ', means: '明天', uk: '/təˈmɒrəʊ/', us: '/təˈmɑːroʊ/' },
  would: { type: 'aux. ', means: '将会；愿意', uk: '/wʊd/', us: '/wʊd/' },
  be: { type: 'v. ', means: '是；成为', uk: '/biː/', us: '/biː/' },
  christmas: { type: 'n. ', means: '圣诞节', uk: '/ˈkrɪsməs/', us: '/ˈkrɪsməs/' },
  day: { type: 'n. ', means: '天；日子', uk: '/deɪ/', us: '/deɪ/' },
  she: { type: 'pron. ', means: '她', uk: '/ʃiː/', us: '/ʃiː/' },
  had: { type: 'v. ', means: '有（have 的过去式）', uk: '/hæd/', us: '/hæd/' },
  buy: { type: 'v. ', means: '买；购买', uk: '/baɪ/', us: '/baɪ/' },
  jim: { type: 'n. ', means: '吉姆（人名）', uk: '/dʒɪm/', us: '/dʒɪm/' },
  present: { type: 'n. ', means: '礼物', uk: '/ˈpreznt/', us: '/ˈpreznt/' },
  sat: { type: 'v. ', means: '坐（sit 的过去式）', uk: '/sæt/', us: '/sæt/' },
  down: { type: 'adv. ', means: '向下；坐下', uk: '/daʊn/', us: '/daʊn/' },
  by: { type: 'prep. ', means: '在……旁边', uk: '/baɪ/', us: '/baɪ/' },
  window: { type: 'n. ', means: '窗户', uk: '/ˈwɪndəʊ/', us: '/ˈwɪndoʊ/' },
  looked: { type: 'v. ', means: '看；注视', uk: '/lʊkt/', us: '/lʊkt/' },
  out: { type: 'adv. ', means: '向外；在外', uk: '/aʊt/', us: '/aʊt/' },
  at: { type: 'prep. ', means: '在；向', uk: '/æt/', us: '/æt/' },
  grey: { type: 'adj. ', means: '灰色的', uk: '/ɡreɪ/', us: '/ɡreɪ/' },
  street: { type: 'n. ', means: '街道', uk: '/striːt/', us: '/striːt/' },
  then: { type: 'adv. ', means: '然后；那时', uk: '/ðen/', us: '/ðen/' },
  stood: { type: 'v. ', means: '站立（stand 的过去式）', uk: '/stʊd/', us: '/stʊd/' },
  up: { type: 'adv. ', means: '向上；起来', uk: '/ʌp/', us: '/ʌp/' },
  let: { type: 'v. ', means: '让；允许', uk: '/let/', us: '/let/' },
  her: { type: 'pron. ', means: '她的；她', uk: '/hɜː/', us: '/hɜːr/' },
  long: { type: 'adj. ', means: '长的', uk: '/lɒŋ/', us: '/lɔːŋ/' },
  beautiful: { type: 'adj. ', means: '美丽的', uk: '/ˈbjuːtɪfl/', us: '/ˈbjuːtɪfl/' },
  hair: { type: 'n. ', means: '头发', uk: '/heə/', us: '/her/' },
  shop: { type: 'n. ', means: '商店', uk: '/ʃɒp/', us: '/ʃɑːp/' },
  across: { type: 'prep. ', means: '穿过；在……对面', uk: '/əˈkrɒs/', us: '/əˈkrɔːs/' },
  bought: { type: 'v. ', means: '买（buy 的过去式）', uk: '/bɔːt/', us: '/bɔːt/' },
  knew: { type: 'v. ', means: '知道（know 的过去式）', uk: '/njuː/', us: '/nuː/' },
  what: { type: 'pron. ', means: '什么', uk: '/wɒt/', us: '/wʌt/' },
  have: { type: 'v. ', means: '有；拥有', uk: '/hæv/', us: '/hæv/' },
  do: { type: 'v. ', means: '做；干', uk: '/duː/', us: '/duː/' },
  storm: { type: 'n. ', means: '暴风雨', uk: '/stɔːm/', us: '/stɔːrm/' },
  lighthouse: { type: 'n. ', means: '灯塔', uk: '/ˈlaɪthaʊs/', us: '/ˈlaɪthaʊs/' },
  traveller: { type: 'n. ', means: '旅人；旅行者', uk: '/ˈtrævələ/', us: '/ˈtrævələr/' },
  letter: { type: 'n. ', means: '信；字母', uk: '/ˈletə/', us: '/ˈletər/' },
  promise: { type: 'n. ', means: '承诺；诺言', uk: '/ˈprɒmɪs/', us: '/ˈprɑːmɪs/' },
  lamp: { type: 'n. ', means: '灯', uk: '/læmp/', us: '/læmp/' },
  statue: { type: 'n. ', means: '雕像', uk: '/ˈstætʃuː/', us: '/ˈstætʃuː/' },
  swallow: { type: 'n. ', means: '燕子', uk: '/ˈswɒləʊ/', us: '/ˈswɑːloʊ/' },
  prince: { type: 'n. ', means: '王子', uk: '/prɪns/', us: '/prɪns/' },
  city: { type: 'n. ', means: '城市', uk: '/ˈsɪti/', us: '/ˈsɪti/' },
  kindness: { type: 'n. ', means: '善良；善意', uk: '/ˈkaɪndnəs/', us: '/ˈkaɪndnəs/' },
  praise: { type: 'v. ', means: '称赞；表扬', uk: '/preɪz/', us: '/preɪz/' },
  cheese: { type: 'n. ', means: '奶酪', uk: '/tʃiːz/', us: '/tʃiːz/' },
  tortoise: { type: 'n. ', means: '乌龟', uk: '/ˈtɔːtəs/', us: '/ˈtɔːrtəs/' },
  race: { type: 'n. ', means: '赛跑；比赛', uk: '/reɪs/', us: '/reɪs/' },
  hare: { type: 'n. ', means: '野兔', uk: '/heə/', us: '/her/' },
};

const todayArticleId = 1001;

function corpusBooks(readableOnly = true) {
  const rows = db.prepare(readableOnly
    ? "SELECT id, data FROM books WHERE json_extract(data,'$.readable') = 1 ORDER BY id DESC"
    : 'SELECT id, data FROM books ORDER BY id DESC').all();
  return rows.map((r) => JSON.parse(r.data));
}

function corpusArticles() {
  return db.prepare('SELECT id, book_id, chapter, data FROM articles ORDER BY id DESC').all().map((r) => ({ ...JSON.parse(r.data), id: Number(r.id), book_id: Number(r.book_id), chapter: Number(r.chapter) }));
}

function splitFilter(value) {
  return String(value || '').split(',').map((v) => v.trim()).filter(Boolean);
}

const FICTION_TAGS = ['小说', '名著', '童话', '寓言', '悬疑', '爱情', '奇幻', '冒险', '影视'];
const FICTION_TAGS_SQL = FICTION_TAGS.map((t) => `'${t}'`).join(',');
const ARTICLE_TYPE_EXCLUDE_SQL = "COALESCE(json_extract(a.data,'$.article_type'),'') NOT IN ('interactive_version','exam_version')";
const ARTICLE_BOOK_FILTER_SQL = `NOT EXISTS (SELECT 1 FROM json_each(COALESCE(json_extract(b.data,'$.tags'),'[]')) ft WHERE ft.value IN (${FICTION_TAGS_SQL}))`;

function bookHasAnyTag(book, tags) {
  const set = new Set((book && book.tags) || []);
  return tags.some((t) => set.has(t));
}

function isFictionBook(book) {
  return bookHasAnyTag(book, FICTION_TAGS);
}

function formatOnlineTime(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(raw)) return raw.replace('T', ' ').slice(0, 19);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw} 00:00:00`;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function getReadDoneSet() {
  const list = getKv('read_done', []);
  return new Set((Array.isArray(list) ? list : []).map(Number).filter(Boolean));
}

function getArticleShelfIds() {
  const list = getKv('article_shelf', []);
  return (Array.isArray(list) ? list : []).map(Number).filter(Boolean);
}

function getCompletedBookIds(doneSet) {
  const totals = db.prepare('SELECT book_id, COUNT(*) AS n FROM articles GROUP BY book_id').all();
  const doneByBook = new Map();
  const doneIds = [...doneSet];
  if (doneIds.length) {
    const rows = db.prepare(`SELECT book_id, id FROM articles WHERE id IN (${doneIds.map(() => '?').join(',')})`).all(...doneIds);
    for (const row of rows) {
      const bid = Number(row.book_id);
      doneByBook.set(bid, (doneByBook.get(bid) || 0) + 1);
    }
  }
  return totals
    .filter((row) => Number(row.n) > 0 && (doneByBook.get(Number(row.book_id)) || 0) >= Number(row.n))
    .map((row) => Number(row.book_id));
}

function filterCorpusBooks(books, tags, grades) {
  const category = tags.includes('28') ? 'novel' : '';
  const tagSet = new Set(tags.filter((t) => t !== '28' && t !== '34' && t !== '35'));
  const gradeSet = new Set(grades.map(Number));
  return books.filter((b) => {
    const bookTags = [...(b.tags || []), ...(b.option_tags || [])].map(String);
    const categoryMatch = !category || FICTION_TAGS.some((t) => bookTags.includes(t));
    return categoryMatch && (!tagSet.size || bookTags.some((t) => tagSet.has(t))) && (!gradeSet.size || gradeSet.has(Number(b.grade)));
  });
}

function packageData(pack, req) {
  const data = { ...pack };
  data.desc = data.desc || data.detail || data.subtitle || '';
  data.books = (data.books || []).flatMap((item) => {
    const actual = getBookMeta(item.book_id);
    if (!actual || actual.readable === false) return [];
    return [absolutize({ ...item,
      book_id: item.book_id, book_version_id: item.book_version_id || actual.book_version_id || item.book_id,
      name: item.name || actual.name, name_cn: item.name_cn || actual.name_cn,
      reading_mode: Number(item.reading_mode || actual.reading_mode || 0),
      tags: item.tags || actual.tags || [], option_tags: item.option_tags || actual.option_tags || actual.optionTags || [],
      status: actual.status, readable: true,
    }, baseUrl(req))];
  });
  return absolutize(data, baseUrl(req));
}

function articleListItem(article, req, doneSet) {
  const book = getBookMeta(article.book_id) || {};
  const tags = Array.isArray(article.tags) && article.tags.length ? article.tags : (book.tags || []);
  const done = doneSet || getReadDoneSet();
  const id = Number(article.id);
  return absolutize({
    article_id: id, book_id: Number(article.book_id), book_version_id: article.book_version_id || book.book_version_id || book.book_id,
    chapter: Number(article.chapter || 0), title: article.title || '', title_cn: article.title_cn || '', author: article.author || book.author || '',
    cover_img: article.cover_img || book.cover_img || '', thumbnail: article.thumbnail || book.thumbnail_img || article.cover_img || book.cover_img || '',
    words_count: article.words_count || 0, grade: book.grade, grade_show_name: book.grade_show_name,
    tags, reading_mode: book.reading_mode || 0,
    name: book.name, name_cn: book.name_cn, intro: book.intro, intro_detail: book.intro_detail,
    can_read: article.can_read, online_time: article.online_time || formatOnlineTime(book.online_time),
    article_type: article.article_type, is_read_done: done.has(id),
  }, baseUrl(req));
}

let articleMetaCache = null;

function buildArticleMetaCache() {
  const books = new Map();
  for (const row of db.prepare('SELECT id, data FROM books').all()) {
    try { books.set(Number(row.id), JSON.parse(row.data)); } catch {}
  }
  const articles = [];
  const rows = db.prepare(`SELECT id, book_id, chapter,
      json_extract(data,'$.article_type','$.online_time','$.grade','$.tags') AS meta
    FROM articles`).all();
  for (const row of rows) {
    let meta = [];
    try { meta = JSON.parse(row.meta || '[]'); } catch {}
    if (!Array.isArray(meta)) meta = [];
    const [articleType, onlineTime, grade, tags] = meta;
    const book = books.get(Number(row.book_id)) || {};
    const articleTags = Array.isArray(tags) ? tags.filter(Boolean) : [];
    const bookTags = Array.isArray(book.tags) ? book.tags.filter(Boolean) : [];
    articles.push({
      id: Number(row.id),
      book_id: Number(row.book_id),
      chapter: Number(row.chapter || 0),
      article_type: articleType || '',
      online_time: formatOnlineTime(onlineTime || ''),
      effective_time: formatOnlineTime(onlineTime || book.online_time || ''),
      grade: grade != null ? Number(grade) : Number(book.grade || 0),
      book_grade: Number(book.grade || 0),
      article_tags: articleTags,
      tags: articleTags.length ? articleTags : bookTags,
      reading_mode: Number(book.reading_mode || 0),
      readable: book.readable !== false,
      fiction: isFictionBook(book),
    });
  }
  return { books, articles };
}

function getArticleMetaCache() {
  const stampRow = db.prepare("SELECT value FROM meta WHERE key = 'imported_at'").get();
  const stamp = stampRow ? stampRow.value : '';
  if (!articleMetaCache || articleMetaCache.stamp !== stamp) {
    articleMetaCache = { stamp, ...buildArticleMetaCache() };
  }
  return articleMetaCache;
}

function getArticleRowsByIds(ids) {
  const byId = new Map();
  if (!ids.length) return byId;
  const rows = db.prepare(`SELECT id, book_id, chapter, data FROM articles WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids);
  for (const row of rows) byId.set(Number(row.id), row);
  return byId;
}

function articleListItemFromRow(row, req, doneSet) {
  return articleListItem({ ...JSON.parse(row.data), id: Number(row.id), book_id: Number(row.book_id), chapter: Number(row.chapter) }, req, doneSet);
}

function isArticleMetaBase(meta) {
  if (meta.article_type === 'interactive_version' || meta.article_type === 'exam_version') return false;
  if (hasCorpus() && (!meta.readable || meta.fiction)) return false;
  return true;
}

function queryAllArticles(req, query) {
  const tags = splitFilter(query.get('tag_ids'));
  const grades = splitFilter(query.get('grades')).map(Number).filter(Number.isFinite);
  const gradeSet = new Set(grades);
  const cursor = Number(query.get('last_article_id') || 0);
  const size = Math.min(100, Math.max(1, Number(query.get('page_size') || 10)));
  const cache = getArticleMetaCache();
  const filtered = cache.articles.filter((meta) => {
    if (!isArticleMetaBase(meta)) return false;
    if (cursor && meta.id >= cursor) return false;
    if (gradeSet.size && !gradeSet.has(meta.book_grade)) return false;
    if (tags.length && !tags.some((tag) => meta.tags.includes(tag))) return false;
    return true;
  }).sort((a, b) => b.id - a.id);
  const pageMeta = filtered.slice(0, size);
  const byId = getArticleRowsByIds(pageMeta.map((meta) => meta.id));
  const doneSet = getReadDoneSet();
  const page = pageMeta.map((meta) => byId.get(meta.id)).filter(Boolean).map((row) => articleListItemFromRow(row, req, doneSet));
  return { page_items: page, page_over: filtered.length <= size };
}

function buildDailyArticleList(req, query) {
  const size = Math.min(100, Math.max(1, Number(query.get('page_size') || 10)));
  const cursor = Number(query.get('last_article_id') || 0);
  const cache = getArticleMetaCache();
  const rows = cache.articles.filter((meta) => isArticleMetaBase(meta) && meta.online_time);
  const byDate = new Map();
  for (const meta of rows) {
    const date = String(meta.online_time || '').slice(0, 10);
    if (!date) continue;
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(meta);
  }
  const collapsed = [];
  for (const date of [...byDate.keys()].sort().reverse()) {
    const items = byDate.get(date).slice().sort((x, y) => Number(x.grade || 0) - Number(y.grade || 0) || Number(y.id) - Number(x.id));
    const first = items[0];
    const last = items[items.length - 1];
    collapsed.push({ id: Number(first.id) });
    if (last && Number(last.id) !== Number(first.id) && Number(last.grade) !== Number(first.grade)) collapsed.push({ id: Number(last.id) });
  }
  let start = 0;
  if (cursor) {
    const idx = collapsed.findIndex((item) => item.id === cursor);
    if (idx >= 0) start = idx + 1;
  }
  const pageIds = collapsed.slice(start, start + size).map((item) => item.id);
  const byId = getArticleRowsByIds(pageIds);
  const doneSet = getReadDoneSet();
  const page = pageIds.map((id) => byId.get(id)).filter(Boolean).map((row) => articleListItemFromRow(row, req, doneSet));
  return { page_items: page, page_over: start + size >= collapsed.length };
}

function getMyDoneArticles(req, query) {
  const size = Math.min(100, Math.max(1, Number(query.get('page_size') || 20)));
  const cursor = Number(query.get('last_done_article_id') || 0);
  const doneSet = getReadDoneSet();
  const doneIds = [...doneSet].sort((a, b) => b - a);
  const filtered = cursor ? doneIds.filter((id) => id < cursor) : doneIds;
  const pageIds = filtered.slice(0, size);
  const byId = new Map();
  if (pageIds.length) {
    const rows = db.prepare(`SELECT id, book_id, chapter, data FROM articles WHERE id IN (${pageIds.map(() => '?').join(',')})`).all(...pageIds);
    for (const row of rows) byId.set(Number(row.id), row);
  }
  const page = pageIds.map((id) => byId.get(id)).filter(Boolean).map((row) => {
    const item = articleListItem({ ...JSON.parse(row.data), id: Number(row.id), book_id: Number(row.book_id), chapter: Number(row.chapter) }, req, doneSet);
    item.is_read_done = true;
    return item;
  });
  return { total_count: doneIds.length, page_items: page, page_over: filtered.length <= size };
}

function getMyReadBooks(req) {
  const doneSet = getReadDoneSet();
  const completed = getCompletedBookIds(doneSet);
  const page = completed.map((id) => getBookMeta(id)).filter(Boolean).map((b) => ({
    book_id: Number(b.book_id || b.id),
    book_version_id: b.book_version_id || b.id,
    name: b.name || '',
    name_cn: b.name_cn || b.name || '',
    cover_img: b.cover_img || '',
    is_read_over: 1,
    sell_template_id: b.sell_template_id || '',
    buy_type: Array.isArray(b.buy_type) ? b.buy_type : [],
  }));
  return { page_items: page, page_over: true };
}

const ARTICLE_TAG_ALIASES = {
  '科技': '科普',
  '实事': '时事',
  '时政': '时事',
  '人物': '名人传记',
  '文学': '文学诗歌',
  '考试': '教育考试',
};

function queryLatestArticles(req, query) {
  const page = Math.max(1, Number(query.get('page') || 1));
  const size = Math.min(50, Math.max(1, Number(query.get('page_size') || 20)));
  const rawTag = String(query.get('tag') || query.get('category') || '').trim();
  const tag = ARTICLE_TAG_ALIASES[rawTag] || rawTag;
  const cache = getArticleMetaCache();
  const base = cache.articles.filter((meta) => isArticleMetaBase(meta));
  const useArticleTags = base.some((meta) => meta.article_tags.length > 0);
  const tagsOf = (meta) => (useArticleTags ? meta.article_tags : meta.tags);
  const filtered = tag ? base.filter((meta) => tagsOf(meta).includes(tag)) : base;
  const sorted = filtered.slice().sort((a, b) => b.effective_time.localeCompare(a.effective_time) || b.id - a.id);
  const total = sorted.length;
  const pageMeta = sorted.slice((page - 1) * size, (page - 1) * size + size);
  const byId = getArticleRowsByIds(pageMeta.map((meta) => meta.id));
  const doneSet = getReadDoneSet();
  const pageItems = pageMeta.map((meta) => byId.get(meta.id)).filter(Boolean).map((row) => articleListItemFromRow(row, req, doneSet));
  const counts = new Map();
  for (const meta of base) {
    for (const t of tagsOf(meta)) counts.set(t, (counts.get(t) || 0) + 1);
  }
  const categories = [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, 16)
    .map(([name, count]) => ({ name, count }));
  return {
    page_items: pageItems,
    page_over: (page - 1) * size + pageMeta.length >= total,
    total,
    page,
    categories,
  };
}

function articleShelfItems() {
  const ids = getArticleShelfIds();
  if (!ids.length) return [];
  const rows = db.prepare(`SELECT id, book_id, data FROM articles WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids);
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  return ids.map((id) => byId.get(id)).filter(Boolean).map((row) => {
    let article = {};
    try { article = JSON.parse(row.data || '{}'); } catch {}
    const book = getBookMeta(row.book_id) || {};
    return {
      item_type: 'articles',
      book_id: Number(row.book_id || 0),
      article_id: Number(row.id),
      name: article.title || article.name_en || article.name || '',
      name_cn: article.title_cn || article.name_cn || article.title || article.name || '',
      cover_img: article.cover_img || book.cover_img || article.thumbnail || '',
      read_percent: 100,
      last_read_article_id: Number(row.id),
      last_read_time: '',
    };
  });
}

const MINT_DAILY_LEVELS = [
  { read_level: 'L1', display_name: '0-0.5k', order: 1, grade: 100 },
  { read_level: 'L2', display_name: '0.5-1k', order: 2, grade: 200 },
  { read_level: 'L3', display_name: '1-2k', order: 3, grade: 300 },
  { read_level: 'L4', display_name: '2-3.5k', order: 4, grade: 400 },
  { read_level: 'L5', display_name: '3.5-4.5k', order: 5, grade: 500 },
  { read_level: 'L6', display_name: '4.5-6k', order: 6, grade: 600 },
  { read_level: 'L7', display_name: '6k+', order: 7, grade: 700 },
];

function normalizeMintDailyLevel(value) {
  const raw = String(value || '').trim().toUpperCase();
  return MINT_DAILY_LEVELS.some((item) => item.read_level === raw) ? raw : '';
}

function getMintDailyLevel() {
  const saved = normalizeMintDailyLevel(getKv('mint_daily_level', ''));
  if (saved) return saved;
  try {
    const survey = getSurvey();
    const fromSurvey = normalizeMintDailyLevel(survey && survey.read_level);
    if (fromSurvey) return fromSurvey;
  } catch {}
  return 'L3';
}

function handleCorpusApi(api, query, req, body) {
  const base = baseUrl(req);
  const books = corpusBooks(true);
  if (api === 'get_books') {
    let items = filterCorpusBooks(books, splitFilter(query.get('tag_ids')), splitFilter(query.get('grades')));
    const cursor = Number(query.get('last_book_id') || 0);
    if (cursor) items = items.filter((b) => Number(b.book_id) < cursor);
    const size = Math.min(100, Math.max(1, Number(query.get('page_size') || 10)));
    const page = items.slice(0, size).map((b) => ({ ...b, article_id: b.last_read_article_id || b.sku_chapter_id }));
    return ok({ page_items: page, page_over: items.length <= size });
  }
  if (api === 'get_book_packages') {
    const size = Math.min(100, Math.max(1, Number(query.get('page_size') || 10)));
    const page = Math.max(1, Number(query.get('page') || 1));
    const rows = db.prepare('SELECT data FROM packages ORDER BY sort_order').all();
    const all = rows.map((r) => packageData(JSON.parse(r.data), req)).filter((p) => (p.books || []).length > 0);
    const start = (page - 1) * size;
    return ok({ page_items: all.slice(start, start + size), page_over: start + size >= all.length, cur_page: page, total: all.length });
  }
  if (api === 'get_book_package_info') {
    const id = Number(query.get('book_package_id') || query.get('pack_id') || 0);
    const row = db.prepare('SELECT data FROM packages WHERE pack_id = ?').get(id);
    if (!row) return fail(404, 'book package not found');
    const pack = packageData(JSON.parse(row.data), req);
    return ok({ ...pack, book_package_id: pack.pack_id, books: pack.books || [] });
  }
  if (api === 'get_book_info') {
    const id = Number(query.get('book_id'));
    const book = getBookPublic(id, req);
    return book ? ok(book) : fail(404, 'book not found');
  }
  if (api === 'get_article_data') {
    const article = getArticlePublic(Number(query.get('article_id')), req);
    return article ? ok(article) : fail(404, 'article not found');
  }
  if (api === 'get_book_article') {
    const bookId = Number(query.get('book_id'));
    const chapter = Number(query.get('chapter') || 1);
    let row = db.prepare('SELECT id FROM articles WHERE book_id = ? AND chapter = ? ORDER BY id LIMIT 1').get(bookId, chapter);
    if (!row) row = db.prepare('SELECT id FROM articles WHERE book_id = ? ORDER BY chapter, id LIMIT 1 OFFSET ?').get(bookId, Math.max(chapter - 1, 0));
    if (!row) return fail(404, 'chapter not found');
    return ok(getArticlePublic(row.id, req));
  }
  if (api === 'user_books/book_comments') {
    return ok({ book_comments: [], top_comment_count: 0 });
  }
  if (api === 'get_tags' || api === 'get_book_mall_tags') {
    const all = [...new Set(books.flatMap((b) => [...(b.tags || []), ...(b.option_tags || [])]))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const mode = query.get('tag_id');
    let selected = all;
    if (mode === '28') selected = [...new Set(books.filter((b) => isFictionBook(b)).flatMap((b) => b.tags || []))];
    if (mode === '34') selected = [...new Set(books.filter((b) => Number(b.reading_mode || 0) === 0 && !isFictionBook(b)).flatMap((b) => b.tags || []))];
    if (mode === '35') selected = [...new Set(books.filter((b) => Number(b.grade) >= 600).flatMap((b) => b.tags || []))];
    return ok({ page_items: selected.map((name) => ({ id: name, name })) });
  }
  if (api === 'get_grades') return ok({ page_items: [100,200,300,400,500,600,700,800].map((code, i) => ({ code, name: ['入门','初阶','初阶+','中阶','中阶+','高阶','高阶+','精通'][i], grade_name: ['入门','初阶','初阶+','中阶','中阶+','高阶','高阶+','精通'][i], sub_codes: '[]' })) });
  if (api === 'home/recommend_novels' || api === 'home/monthly_top_novels') return ok(books.slice().sort((a,b) => Number(b.read_count||0)-Number(a.read_count||0)).slice(0, api.endsWith('monthly_top_novels') ? 30 : 12));
  if (api === 'home/daily_free_book') {
    const b = books.find((x) => Number(x.reading_mode) === 0) || books[0];
    return ok({ free_date: new Date().toISOString().slice(0,10), title: `今日推荐 · ${b.name_cn}`, book_id: b.book_id, cover_img: b.cover_img, book_intro: b.intro_detail || b.intro, background_color: '#D3AF73', editor_note: b.editor_note, author: b.author, nationality: b.nationality });
  }
  if (api === 'home/daily_quote') {
    const candidateRows = db.prepare("SELECT id,book_id,data FROM articles WHERE json_extract(data,'$.article_type')!='interactive_version' ORDER BY id DESC LIMIT 150").all();
    let a, sentence;
    for (const row of candidateRows) {
      const candidate = JSON.parse(row.data);
      const found = ((((candidate.article_info||{}).content||{}).paragraphs||[]).flatMap((p)=>p.sentences||[]).find((s)=>s.text&&s.translate));
      if (found) { a = candidate; sentence = found; break; }
    }
    if (!a) return ok(null);
    const b = getBookMeta(a.book_id) || {};
    return ok({ online_date: new Date().toISOString().slice(0,10), sentence: sentence.text, translate: sentence.translate, editor_note: '每日金句', book_id: a.book_id, title_cn: b.name_cn, name_cn: b.name_cn, title: b.name, author: b.author, cover_img: b.cover_img, background_color: '#F2E7D5' });
  }
  if (api === 'home/switch_mint_daily_level') {
    const requested = normalizeMintDailyLevel((body.json || {}).read_level);
    if (!requested) return fail(400, 'invalid read_level');
    setKv('mint_daily_level', requested);
    try { saveSurvey({ read_level: requested }); } catch {}
    return ok({ is_success: true, extra_info: null });
  }
  if (api === 'home/today_commend') {
    const level = getMintDailyLevel();
    const levelInfo = MINT_DAILY_LEVELS.find((item) => item.read_level === level) || MINT_DAILY_LEVELS[2];
    const targetGrade = levelInfo.grade;
    const nonInteractiveBooks = books.filter((b) => Number(b.reading_mode || 0) === 0 && Number(b.grade || 0) > 0);
    const availableGrades = [...new Set(nonInteractiveBooks.map((b) => Number(b.grade)))].sort((a, b) => Math.abs(a - targetGrade) - Math.abs(b - targetGrade) || a - b);
    let row = null;
    let a = null;
    for (const grade of availableGrades) {
      const bookIds = nonInteractiveBooks.filter((b) => Number(b.grade) === grade).map((b) => Number(b.book_id || b.id)).filter(Boolean);
      if (!bookIds.length) continue;
      const candidates = db.prepare(`SELECT id, book_id, chapter FROM articles WHERE book_id IN (${bookIds.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 30`).all(...bookIds);
      for (const candidate of candidates) {
        const full = db.prepare('SELECT data FROM articles WHERE id = ?').get(candidate.id);
        if (!full) continue;
        let article = null;
        try { article = JSON.parse(full.data); } catch {}
        if (!article) continue;
        const type = article.article_type || '';
        if (type === 'interactive_version' || type === 'exam_version') continue;
        a = article;
        row = { id: Number(candidate.id), book_id: Number(candidate.book_id), chapter: Number(candidate.chapter) };
        break;
      }
      if (a) break;
    }
    if (!a) return ok({ current_time: now(), read_level_assessment: level, cur_mint_daily_level: level, mint_daily_levels: MINT_DAILY_LEVELS.map(({ read_level, display_name, order }) => ({ read_level, display_name, order })), today_article: [] });
    a.id = row.id;
    a.book_id = row.book_id;
    a.chapter = row.chapter;
    const p = articleListItem(a, req);
    return ok({
      current_time: now(),
      read_level_assessment: level,
      cur_mint_daily_level: level,
      mint_daily_levels: MINT_DAILY_LEVELS.map(({ read_level, display_name, order }) => ({ read_level, display_name, order })),
      today_article: [{ ...p, recommend: p.title, thumbnail: p.thumbnail, is_editor_selected: 1, is_read_done: p.is_read_done ? 1 : 0, has_explain: 1 }],
    });
  }
  if (api === 'home/hot_read_books' || api === 'home/recent_online_books') {
    const mode = Number(query.get('reading_mode') || (body.json || {}).reading_mode || 0);
    const count = Math.max(1, Math.min(50, Number(query.get('n') || (body.json || {}).n || 3)));
    return ok(books.filter((b) => Number(b.reading_mode || 0) === mode).sort((a,b) => String(b.online_time||'').localeCompare(String(a.online_time||''))).slice(0,count));
  }
  if (api === 'home/get_article_collection') {
    const ids = (body.json && body.json.book_package_ids) || [];
    const result = [];
    for (const id of ids) {
      const row = db.prepare('SELECT data FROM packages WHERE pack_id = ?').get(Number(id));
      if (!row) continue;
      const pack = packageData(JSON.parse(row.data), req);
      const members = pack.books || [];
      if (members.length) result.push({ book_package_id: pack.pack_id, book_package_name: pack.name, book_list: members, article_map: {} });
    }
    return ok(result);
  }
  if (api === 'home/get_article_briefs') {
    return ok(((body.json || {}).article_ids || []).map((id) => { const a = getArticle(id); return a ? articleListItem(a, req) : null; }).filter(Boolean));
  }
  if (api === 'home/get_book_briefs') {
    const input = body.json || {};
    const ids = input.book_ids || [];
    const skuIds = new Set(input.sku_chapter_ids || []);
    return ok(corpusBooks(false).filter((b) => ids.map(Number).includes(Number(b.book_id)) || skuIds.has(Number(b.sku_chapter_id))).map((b) => ({ ...b, book_id: b.book_id })));
  }
  if (api === 'get_book_recommend') return ok([]);
  if (api === 'get_my_bookshelf') {
    const type = query.get('item_type') || '';
    const shelfRows = db.prepare('SELECT book_id FROM bookshelf ORDER BY created_at DESC').all();
    const shelf = shelfRows.map((r) => getBookMeta(r.book_id)).filter(Boolean).map((b) => ({ item_type:'books', book_id:b.book_id, name:b.name, name_cn:b.name_cn, cover_img:b.cover_img, read_percent:0, book_buy_type:0, last_read_article_id:b.last_read_article_id||0, last_read_time:'', book_reading_mode:Number(b.reading_mode||0) }));
    const articles = articleShelfItems();
    const items = type === 'books' ? shelf : type === 'articles' ? articles : [...shelf, ...articles];
    return ok({ page_items: items, page_over: true });
  }
  if (api === 'user_stat_data') {
    const starCount = db.prepare('SELECT COUNT(*) AS n FROM star_words').get().n;
    const noteCount = db.prepare('SELECT COUNT(*) AS n FROM notes').get().n;
    const doneSet = getReadDoneSet();
    const completedBooks = getCompletedBookIds(doneSet);
    return ok({
      week_read_minutes: 12,
      week_read_word_count: 800,
      week_read_days: 3,
      today_read_words_count: 120,
      total_read_minutes: 60,
      total_read_word_count: 5000,
      total_read_days: 7,
      max_continuous_days: 7,
      star_word_count: starCount,
      total_note_count: noteCount,
      favor_article_count: getArticleShelfIds().length,
      favor_book_package_count: 0,
      done_count: doneSet.size,
      done_book_count: completedBooks.length,
      user_credit: 100,
      article_record_count: 0,
    });
  }
  if (api === 'adv_material/get') {
    const advId = query.get('advId');
    if (advId === '40') return ok([{material:JSON.stringify({name:'推荐',url:'/free-read/recommend',order:1})},{material:JSON.stringify({name:'文章',url:'/free-read/articles',order:2})},{material:JSON.stringify({name:'互动小说',url:'/free-read/interactive-fiction',order:3})}]);
    if (advId === '41') return ok([{elementId:'home_novel',elementTitle:'编辑推荐',order:1,templateId:'div_novel'},{elementId:'home_rank',elementTitle:'本月热读榜',order:2,templateId:'div_rank'},{elementId:'home_free',elementTitle:'今日限免',order:3,templateId:'div_freelimit'},{elementId:'home_quote',elementTitle:'金句日历',order:4,templateId:'div_higsentence'}].map((x)=>({material:JSON.stringify(x)})));
    if (advId === '49') {
      const interactive = books.filter((b) => Number(b.reading_mode) === 1);
      const packs = db.prepare('SELECT data FROM packages ORDER BY sort_order').all().map((r) => packageData(JSON.parse(r.data), req)).filter((p) => (p.books||[]).some((b) => Number(b.reading_mode) === 1));
      const sections = [];
      if (packs.length) sections.push({materialId:1,materialVersion:1,material:JSON.stringify({elementId:'interactive_bookList_model',elementTitle:'互动小说书单',elementSubTitle:'选择改变故事',order:1,extra:packs.slice(0,8).map((p)=>({id:p.pack_id,title:p.name,subtitle:p.editor_note||''}))})});
      if (interactive.length) sections.push({materialId:2,materialVersion:1,material:JSON.stringify({elementId:'interactive_latest_model',elementTitle:'最新上架',order:2,ids:interactive.slice(0,5).map((b)=>b.book_id),image:interactive[0].cover_img})});
      return ok(sections);
    }
    return ok([]);
  }
  if (api === 'get_knowledge_cards' || api === 'get_knowledge_cards_preview') {
    const ids = splitFilter(query.get('point_ids')).map(Number).filter(Number.isFinite);
    const articleId = Number(query.get('article_id') || 0);
    let rows;
    if (articleId && ids.length) rows = db.prepare(`SELECT c.data FROM article_cards ac JOIN cards c ON c.id=ac.card_id WHERE ac.article_id=? AND ac.card_id IN (${ids.map(()=>'?').join(',')})`).all(articleId, ...ids);
    else if (articleId) rows = db.prepare('SELECT c.data FROM article_cards ac JOIN cards c ON c.id=ac.card_id WHERE ac.article_id=?').all(articleId);
    else rows = ids.length ? ids.map((id)=>db.prepare('SELECT data FROM cards WHERE id=?').get(id)).filter(Boolean) : [];
    return ok(rows.map((r)=>JSON.parse(r.data)));
  }
  if (api.startsWith('interactive_story/')) {
    const sub = api.slice('interactive_story/'.length);
    const interactive = books.filter((b) => Number(b.reading_mode) === 1);
    if (sub === 'books') return ok({ books: interactive.map((b)=>({ ...b, tags:(b.tags||[]).map(String), extra_attrs:typeof b.extra_attrs==='string'?b.extra_attrs:JSON.stringify(b.extra_attrs||{}), sub_item_id:0, price:19.9, original_price:29.9, sell_id:b.sell_template_id||'' })), tags:[...new Set(interactive.flatMap((b)=>b.tags||[]))].map(String), bought_book_ids:interactive.map((b)=>b.book_id) });
    if (sub === 'version_list') return ok({versions:[{versionId:1,originVersion:true,name:'初次记忆版'}],activeVersionId:1});
    if (sub === 'path_detail') {
      const a = getArticle(query.get('articleId'));
      const nodes = (((a||{}).article_info||{}).graphMap||{}).nodes||[];
      const target = nodes.find((n)=>n.pageIsChapterStartPoint) || ((((a||{}).article_info||{}).pages||[])[0]);
      return ok({storyEntry:target?{targetPageId:target.id}:null,pathNodes:[],storyPath:{isComplete:false}});
    }
    if (sub === 'story_endings') return ok({endings:[],outcomesTotalNumber:0,currentRunStoryEndKey:null});
    if (sub === 'summary') return ok({cultureCardIds:[],wordCount:0,lineCount:0,starWordCount:0,queryWordList:[]});
    if (sub === 'get_user_culture_cards') {
      const bookId = Number(query.get('bookId') || query.get('book_id') || 0);
      const rows = db.prepare('SELECT data FROM articles WHERE book_id=? ORDER BY chapter LIMIT 30').all(bookId);
      const cards = [];
      for (const row of rows) cards.push(...((((JSON.parse(row.data).article_info||{}).cultureCards)||[])));
      return ok(cards);
    }
    if (sub === 'book_done_summary') return ok({});
    if (sub === 'current_run_state') return ok({isEnded:false,endingChapter:null,endingArticleId:null});
    if (sub === 'book_capacities' || sub === 'capacities_list') return ok({capacities:[]});
    if (sub === 'book_tasks') return ok({versionId:1,tasks:[],activedTasks:[]});
    if (sub === 'npc_custom_names') return ok([]);
    if (sub === 'get_user_npc_play') return ok({});
    if (sub === 'play_npc_current_task') return ok({task:null,relatedStats:[]});
    if (sub === 'record_node' || sub === 'record_jump_entry' || sub === 'reshape' || sub === 'switch_version' ||
        sub === 'replay' || sub === 'capacity_change' || sub === 'play_npc_start_tasks' ||
        sub === 'play_npc_task_over' || sub === 'play_npc' || sub === 'npc_custom_name') return ok({success:true});
    return ok({});
  }
  if (api === 'home/book_friend_recommend') return ok([]);
  if (api === 'exam_article/current_attempt') {
    const articleId = Number(query.get('article_id') || 0);
    return ok({ article_id: articleId, attempt_no: 1, status: 0, question_type: null, answer_json: null, duration_ms: null, submitted_at: null });
  }
  return null;
}

function handleApi(pathname, query, req, body) {
  const base = baseUrl(req);
  const api = pathname.replace(/^\/api\/ireading\/new_reading\//, '');
  if (hasCorpus()) {
    const result = handleCorpusApi(api, query, req, body);
    if (result !== null) return result;
  }
  const card = (name) => api === name;

  if (card('get_user_info')) {
    return ok(absolutize({
      id: 10001,
      bczId: 10001,
      userId: 10001,
      user_id: 10001,
      nickname: 'Mint Reader',
      name: '薄荷读者',
      wordLevel: getMintDailyLevel(),
      wordsLevel: getMintDailyLevel(),
      word_level: getMintDailyLevel(),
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
  if (card('user_stat_data')) {
    const starCount = db.prepare('SELECT COUNT(*) AS n FROM star_words').get().n;
    const noteCount = db.prepare('SELECT COUNT(*) AS n FROM notes').get().n;
    const doneSet = getReadDoneSet();
    return ok({
      week_read_minutes: 12,
      week_read_word_count: 800,
      week_read_days: 3,
      today_read_words_count: 120,
      total_read_minutes: 60,
      total_read_word_count: 5000,
      total_read_days: 7,
      max_continuous_days: 7,
      star_word_count: starCount,
      total_note_count: noteCount,
      favor_article_count: getArticleShelfIds().length,
      favor_book_package_count: 0,
      done_count: doneSet.size,
      done_book_count: getCompletedBookIds(doneSet).length,
      user_credit: 100,
      article_record_count: 0,
    });
  }
  if (card('user_stat_detail/week')) {
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      days.push({
        date: d.toISOString().slice(0, 10),
        read_minutes: i < 3 ? 10 : 0,
        is_daka: i < 3,
      });
    }
    return ok({ read_days_infos: days, week_read_minutes: 30, week_read_days: 3 });
  }
  if (card('user_stat_detail/month') || card('user_stat_detail_total')) {
    return ok({ items: [], read_days_infos: [] });
  }
  if (card('user_read_plan/query_plan_cards')) return ok([]);
  if (card('get_survey_result')) return ok(getSurvey());
  if (card('submit_welcome_survey')) return ok({ ...saveSurvey(body.json || {}), is_success: true });
  if (card('check_migrate/mint_reading') || card('check_migrate/ireading')) return ok({ status: -1 });
  if (card('get_test_group')) return ok({});
  if (card('mint_im/access')) return ok({ status: 'disabled' });
  if (card('get_ad_item')) return ok({});
  if (api.startsWith('get_award_event/')) return ok({ canAward: false });
  if (card('check_last_continuous')) return ok({ has_continuous: false, continuous_days: 0, can_replenish: false });
  if (card('user_read_plan/check')) return ok({ has_plan: false, plan: null });

  if (card('adv_material/get')) {
    const advId = query.get('advId');
    if (advId === '40') {
      const channels = [
        { name: '推荐', url: '/free-read/recommend', order: 1 },
        { name: '文章', url: '/free-read/articles', order: 2 },
        { name: '互动小说', url: '/free-read/interactive-fiction', order: 3 },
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

  if (card('home/recommend_novels')) return ok(getBookList(req));
  if (card('home/monthly_top_novels')) return ok(getBookList(req));
  if (card('home/daily_free_book')) {
    const b = getBookPublic(101, req);
    return ok({
      free_date: '2026-12-17',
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
      online_date: '2026-12-17',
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
  if (card('home/switch_mint_daily_level')) {
    const requested = normalizeMintDailyLevel((body.json || {}).read_level);
    if (!requested) return fail(400, 'invalid read_level');
    setKv('mint_daily_level', requested);
    try { saveSurvey({ read_level: requested }); } catch {}
    return ok({ is_success: true, extra_info: null });
  }
  if (card('home/today_commend')) {
    const level = getMintDailyLevel();
    const levelInfo = MINT_DAILY_LEVELS.find((item) => item.read_level === level) || MINT_DAILY_LEVELS[2];
    let articleId = todayArticleId;
    try {
      const demoBooks = db.prepare('SELECT id, data FROM books').all()
        .map((r) => ({ id: Number(r.id), ...JSON.parse(r.data) }))
        .filter((b) => Number(b.id) !== 201 && Number(b.reading_mode || 0) === 0)
        .sort((a, b) => Math.abs(Number(a.grade || 0) - levelInfo.grade) - Math.abs(Number(b.grade || 0) - levelInfo.grade));
      for (const book of demoBooks) {
        const row = db.prepare("SELECT id FROM articles WHERE book_id = ? AND COALESCE(json_extract(data,'$.article_type'),'article') NOT IN ('interactive_version','exam_version') ORDER BY chapter, id LIMIT 1").get(book.id);
        if (row) { articleId = Number(row.id); break; }
      }
    } catch {}
    const a = getArticlePublic(articleId, req);
    const book = a.book;
    return ok({
      current_time: now(),
      read_level_assessment: level,
      cur_mint_daily_level: level,
      mint_daily_levels: MINT_DAILY_LEVELS.map(({ read_level, display_name, order }) => ({ read_level, display_name, order })),
      today_article: [{
        article_id: a.id,
        sku_chapter_id: 0,
        sku_lesson_id: 0,
        book_id: book.book_id,
        book_version_id: book.book_version_id,
        title: a.title,
        title_cn: a.title_cn,
        recommend: a.title,
        author: a.author || '',
        thumbnail: a.thumbnail,
        cover_img: a.cover_img,
        words_count: a.words_count,
        online_time: a.online_time,
        is_editor_selected: 1,
        is_read_done: 0,
        read_count: 0,
        comment_count: 0,
        tags: book.tags || [],
        has_explain: 0,
        grade: book.grade,
        grade_show_name: book.grade_show_name,
      }],
    });
  }
  if (card('home/book_friend_recommend')) return ok([]);
  if (card('home/recent_online_books')) return ok([]);
  if (card('home/hot_read_books')) {
    const b = body.json || {};
    const mode = Number(b.reading_mode || 0);
    if (mode === 1) {
      const st = STORY_META[201];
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
    return ok(getBookList(req).map((x) => ({ ...x, share_img: x.cover_img })));
  }
  if (card('home/get_article_briefs')) return ok([]);
  if (card('home/get_book_briefs')) return ok([]);

  if (card('get_books')) return ok(getBookList(req));
  if (card('get_book_packages')) return ok([]);
  if (card('get_all_articles')) return ok(queryAllArticles(req, query));
  if (card('get_latest_articles')) return ok(queryLatestArticles(req, query));
  if (card('get_daily_list')) return ok(buildDailyArticleList(req, query));
  if (card('get_my_done_articles')) return ok(getMyDoneArticles(req, query));
  if (card('get_my_read_books')) return ok(getMyReadBooks(req));
  if (card('get_tags') || card('get_book_mall_tags')) {
    return ok([
      { id: 1, name: '小说' }, { id: 2, name: '童话' }, { id: 3, name: '寓言' },
      { id: 4, name: '经典' }, { id: 5, name: '温情' },
    ]);
  }
  if (card('get_grades')) return ok([]);
  if (card('get_book_recommend')) return ok([]);

  if (card('get_book_info')) {
    const id = Number(query.get('book_id'));
    const b = getBookPublic(id, req);
    if (!b) return fail(404, 'book not found');
    if (id === 201) {
      b.reading_mode = 1;
      b.comment_count = 5;
      b.like_count = 12;
      b.is_liked = 0;
      b.word_count = 1200;
    }
    return ok(b);
  }

  if (card('home/get_article_collection')) {
    const ids = (body.json && (body.json.book_package_ids || body.json.ids)) || [];
    const out = [];
    if (ids.map(Number).includes(9001)) {
      const s = STORY_META[201];
      out.push({
        book_package_id: 9001,
        book_package_name: '精选互动小说',
        book_list: [{
          book_id: s.id,
          reading_mode: 1,
          name: s.name,
          name_cn: s.name_cn,
          title: s.name,
          title_cn: s.name_cn,
          intro: s.intro_detail,
          intro_detail: s.intro_detail,
          cover_img: `/static/cover/${s.id}.svg`,
          thumbnail_img: `/static/cover/${s.id}.svg`,
          option_tags: s.option_tags,
          tags: s.tags,
          update_status: 0,
          chapter_count: s.chapter_count,
          author: s.author,
          word_count: 1200,
          grade: s.grade,
          grade_show_name: s.grade_show_name,
          comment_count: 5,
          like_count: 12,
          is_liked: 0,
        }],
        article_map: {},
      });
    }
    return ok(absolutize(out, base));
  }

  if (card('get_book_package_info')) {
    const packageId = Number(query.get('book_package_id') || 0);
    if (packageId === 9001) {
      const s = STORY_META[201];
      return ok(absolutize({
        book_package_id: 9001,
        book_package_name: '精选互动小说',
        books: [{
          book_id: s.id,
          book_version_id: s.id,
          name: s.name,
          name_cn: s.name_cn,
          cover_img: `/static/cover/${s.id}.svg`,
          thumbnail_img: `/static/cover/${s.id}.svg`,
          intro: s.intro_detail,
          comment_count: 5,
          like_count: 12,
          is_liked: 0,
          reading_mode: 1,
        }],
      }, base));
    }
    return ok({ book_package_id: packageId, book_package_name: '', books: [] });
  }

  if (card('get_article_data')) {
    const id = Number(query.get('article_id'));
    const a = getArticlePublic(id, req);
    if (!a) return fail(404, 'article not found');
    return ok(a);
  }

  if (card('get_book_article')) {
    const bookId = Number(query.get('book_id'));
    const chapter = Number(query.get('chapter') || 1);
    const rows = db.prepare('SELECT id FROM articles WHERE book_id = ? ORDER BY chapter').all(bookId);
    if (!rows.length) return fail(404, 'book not found');
    const pick = rows[Math.min(Math.max(chapter - 1, 0), rows.length - 1)];
    return ok(getArticlePublic(pick.id, req));
  }

  if (card('get_knowledge_cards') || card('get_knowledge_cards_preview')) {
    const ids = (query.get('point_ids') || '').split(',').map((s) => Number(s.trim())).filter(Boolean);
    const articleId = Number(query.get('article_id') || 0);
    let rows;
    if (ids.length) {
      rows = ids.map((id) => db.prepare('SELECT data FROM cards WHERE id = ?').get(id)).filter(Boolean);
    } else if (articleId) {
      rows = db.prepare('SELECT data FROM cards WHERE article_id = ?').all(articleId);
    } else {
      rows = db.prepare('SELECT data FROM cards').all();
    }
    return ok(rows.map((r) => JSON.parse(r.data)));
  }

  if (card('get_article_comments')) {
    return ok({ related_info: {}, user_comments: [] });
  }
  if (card('list_comments') || card('get_book_comments')) return ok([]);

  if (card('get_notes')) {
    const articleId = Number(query.get('article_id') || 0);
    const sentenceId = query.get('sentence_id');
    const rows = sentenceId
      ? db.prepare('SELECT * FROM notes WHERE article_id = ? AND sentence_id = ? ORDER BY id').all(articleId, String(sentenceId))
      : db.prepare('SELECT * FROM notes WHERE article_id = ? ORDER BY id').all(articleId);
    return ok(rows.map((r) => ({
      cid: r.id,
      id: r.id,
      article_id: r.article_id,
      sentence_id: r.sentence_id,
      content: r.content,
      created_at: r.created_at,
    })));
  }
  if (card('get_my_notes')) {
    const rows = db.prepare('SELECT * FROM notes ORDER BY id DESC').all();
    return ok(rows.map((r) => ({
      cid: r.id,
      id: r.id,
      article_id: r.article_id,
      sentence_id: r.sentence_id,
      content: r.content,
      created_at: r.created_at,
    })));
  }
  if (card('add_note')) {
    const b = body.json || {};
    const info = db.prepare('INSERT INTO notes (article_id, sentence_id, content, created_at) VALUES (?, ?, ?, ?)')
      .run(Number(b.article_id || b.articleId || 0), String(b.sentence_id || b.sentenceId || ''), String(b.content || b.note || ''), now());
    return ok({ cid: Number(info.lastInsertRowid), id: Number(info.lastInsertRowid) });
  }
  if (card('del_note')) {
    const cid = Number(query.get('cid') || (body.json && (body.json.cid || body.json.id)) || 0);
    db.prepare('DELETE FROM notes WHERE id = ?').run(cid);
    return ok({});
  }
  if (card('query_word_dict')) {
    const word = (query.get('word') || '').trim();
    const key = word.toLowerCase();
    const local = lookupDictWord(word);
    if (local) {
      const phonetic = local.phonetic
        ? (local.phonetic.startsWith('/') ? local.phonetic : '/' + local.phonetic + '/')
        : '';
      const means = Array.isArray(local.means) && local.means.length
        ? local.means
        : [{ type: '', means: local.translation || '' }];
      return ok({
        origin_word: key,
        is_valid: 1,
        topic_id: 100000 + key.length * 31,
        mean_info: means,
        audio_info: { uk: { accent: phonetic, audio: '' }, us: { accent: phonetic, audio: '' } },
        ukPhonetic: { accent: phonetic, audio: '' },
        usPhonetic: { accent: phonetic, audio: '' },
      });
    }
    const e = DICT[key];
    return ok({
      origin_word: key,
      is_valid: e ? 1 : 0,
      topic_id: e ? 100000 + key.length * 31 : 0,
      mean_info: e ? [{ type: e.type || '', means: e.means }] : [{ type: '', means: '本地词典暂未收录' }],
      audio_info: { uk: { accent: e ? e.uk : '', audio: '' }, us: { accent: e ? e.us : '', audio: '' } },
      ukPhonetic: { accent: e ? e.uk : '', audio: '' },
      usPhonetic: { accent: e ? e.us : '', audio: '' },
    });
  }
  if (card('submit_query_word')) {
    const b = body.json || {};
    const w = String(b.word || '').trim();
    const starred = !!db.prepare('SELECT 1 AS x FROM star_words WHERE word = ?').get(w);
    return ok({ extra_info: { is_star_word: starred ? '1' : '0' } });
  }
  if (card('add_thumb') || card('cancel_thumb') || card('submit_sentence_feedback')) return ok({});

  if (card('add_star_word')) {
    const b = body.json || {};
    const word = String(b.word || '').trim();
    if (word) {
      db.prepare('INSERT INTO star_words (word, data, created_at) VALUES (?, ?, ?) ON CONFLICT(word) DO UPDATE SET data = excluded.data')
        .run(word, JSON.stringify(b), now());
    }
    return ok({});
  }
  if (card('del_star_word')) {
    const word = query.get('word') || '';
    db.prepare('DELETE FROM star_words WHERE word = ?').run(word);
    return ok({});
  }
  if (card('batch_del_star_words')) {
    const b = body.json || {};
    const words = b.words || b.word_list || [];
    for (const w of words) db.prepare('DELETE FROM star_words WHERE word = ?').run(String(w));
    return ok({});
  }
  if (card('get_my_star_words') || card('get_star_words')) {
    const rows = db.prepare('SELECT * FROM star_words ORDER BY created_at DESC').all();
    return ok(rows.map((r) => ({ word: r.word, ...JSON.parse(r.data || '{}'), created_at: r.created_at })));
  }

  if (card('get_settings')) {
    const rows = db.prepare('SELECT value FROM settings ORDER BY key').all();
    return ok(rows.map((r) => {
      try { return JSON.parse(r.value); } catch { return null; }
    }).filter(Boolean));
  }
  if (card('submit_setting')) {
    const b = body.json || {};
    const name = String(b.button_name || '').trim();
    if (name) {
      const item = {
        button_name: name,
        button_status: Number(b.button_status ?? 1),
        setting_detail: String(b.setting_detail || ''),
      };
      db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(name, JSON.stringify(item));
    }
    return ok({});
  }

  if (card('submit_article_answer')) return ok({});
  if (card('submit_article_done')) {
    const b = body.json || {};
    const articleId = Number(b.article_id || b.articleId || 0);
    if (articleId) {
      const done = (Array.isArray(getKv('read_done', [])) ? getKv('read_done', []) : []).map(Number).filter(Boolean);
      setKv('read_done', [articleId, ...done.filter((id) => id !== articleId)]);
    }
    return ok({});
  }
  if (card('get_article_read_result')) return ok({});
  if (card('submit_article_read_duration')) return ok({});

  if (card('get_my_bookshelf')) {
    const itemType = query.get('item_type') || '';
    const rows = db.prepare('SELECT book_id FROM bookshelf ORDER BY created_at DESC').all();
    const books = rows
      .map((r) => getBookList(req).find((b) => b.book_id === r.book_id))
      .filter(Boolean)
      .map((b) => ({
        item_type: 'books',
        book_id: b.book_id,
        name: b.name,
        name_cn: b.name_cn,
        cover_img: b.cover_img,
        read_percent: 0,
        book_buy_type: 0,
        last_read_article_id: 0,
        last_read_time: '',
        book_reading_mode: 0,
      }));
    const articles = articleShelfItems();
    let items = [];
    if (itemType === 'books') items = books;
    else if (itemType === 'articles') items = articles;
    else items = [...books, ...articles];
    return ok({ page_items: items, page_over: true });
  }
  if (card('user_import/book/list')) {
    return ok({ page_items: [], cur_page: 1, page_over: true, total: 0 });
  }
  if (card('user_import/book/quota')) {
    return ok({ vip: true, quota_period: 'MONTHLY', limit: 10, used: 0, remaining: 10 });
  }
  if (card('add_bookshelf/books')) {
    const id = Number(query.get('collectable_id') || 0);
    if (id) db.prepare('INSERT OR IGNORE INTO bookshelf (book_id, created_at) VALUES (?, ?)').run(id, now());
    return ok({});
  }
  if (card('cancel_bookshelf/books')) {
    const id = Number(query.get('collectable_id') || 0);
    db.prepare('DELETE FROM bookshelf WHERE book_id = ?').run(id);
    return ok({});
  }
  if (card('add_bookshelf/articles')) {
    const id = Number(query.get('collectable_id') || 0);
    if (id) setKv('article_shelf', [id, ...getArticleShelfIds().filter((x) => x !== id)]);
    return ok({});
  }
  if (card('cancel_bookshelf/articles')) {
    const id = Number(query.get('collectable_id') || 0);
    if (id) setKv('article_shelf', getArticleShelfIds().filter((x) => x !== id));
    return ok({});
  }
  if (card('add_bookshelf/book_packages') || card('cancel_bookshelf/book_packages')) return ok({});

  if (card('get_user_read_plan_cards')) return ok([]);
  if (card('get_read_users')) return ok({ users: [], total: 0 });
  if (card('get_try_vip_info')) return ok({ is_try_vip: false, try_vip_expire: null, can_try: false });
  if (card('get_user_challenges') || card('new_user_challenge_page')) return ok({});

  if (card('update_reading_time') || card('set_read_mode')) return ok({});
  if (api.startsWith('group_buy/')) return ok({});

  if (card('star_words')) {
    const rows = db.prepare('SELECT rowid AS id, word, data, created_at FROM star_words ORDER BY created_at DESC').all();
    const items = rows.map((r) => {
      let d = {};
      try { d = JSON.parse(r.data || '{}'); } catch {}
      return {
        id: r.id,
        word: r.word,
        word_attr: typeof d.word_attr === 'string' ? d.word_attr : JSON.stringify(d.word_attr || d || {}),
        sub_related_key: '',
        sentence: d.sentence || '',
        translate: d.translate || '',
        created_at: r.created_at,
      };
    });
    const count = items.length;
    return ok({
      star_words_count: count,
      new_star_words_count: count,
      statistic_overall: { learned: 0, learning: 0, not_learned: count },
      statistic_by_exam: [{ exam: '高考', learned: 0, learning: 0, not_learned: count }],
      star_words_list: items,
    });
  }
  if (card('clean_new_star_words')) return ok({});
  if (card('submit_assess_result')) return ok({});
  if (api.startsWith('collect_words/statistics')) {
    const count = db.prepare('SELECT COUNT(*) AS n FROM star_words').get().n;
    return ok({ star_words_count: count, statistic_overall: { learned: 0, learning: 0, not_learned: count } });
  }
  if (api.startsWith('collect_words/list')) return ok({ items: [], has_more: false, next_cursor: null });
  if (api.startsWith('collect_words/')) return ok({ success: true, is_success: true, deleted_count: 0 });

  if (card('interactive_story/version_list')) {
    return ok({
      versions: [{ versionId: 1, originVersion: true, name: '初次记忆版' }],
      activeVersionId: 1,
    });
  }
  if (card('interactive_story/current_run_state')) {
    return ok({ isEnded: false, endingChapter: null, endingArticleId: null });
  }
  if (card('interactive_story/path_detail')) {
    const articleId = Number(query.get('articleId'));
    const a = getArticle(articleId);
    let targetPageId = null;
    if (a && a.article_info && a.article_info.graphMap) {
      const start = (a.article_info.graphMap.nodes || []).find((n) => n.pageIsChapterStartPoint);
      targetPageId = start ? start.id : (a.article_info.pages && a.article_info.pages[0] ? a.article_info.pages[0].id : null);
    }
    return ok({
      storyEntry: targetPageId != null ? { targetPageId } : null,
      pathNodes: [],
      storyPath: { isComplete: false },
    });
  }
  if (card('interactive_story/book_capacities')) return ok({ capacities: [] });
  if (card('interactive_story/book_tasks')) return ok({ versionId: 1, tasks: [], activedTasks: [] });
  if (card('interactive_story/play_npc_current_task')) return ok({ task: null, relatedStats: [] });
  if (card('interactive_story/get_user_npc_play')) return ok({});
  if (card('interactive_story/npc_custom_names')) return ok([]);
  if (card('interactive_story/record_node')) return ok({ success: true });
  if (card('interactive_story/reshape') || card('interactive_story/switch_version') ||
      card('interactive_story/replay') || card('interactive_story/record_jump_entry') ||
      card('interactive_story/capacity_change') || card('interactive_story/play_npc_start_tasks') ||
      card('interactive_story/play_npc_task_over') || card('interactive_story/play_npc')) {
    return ok({ success: true });
  }
  if (card('interactive_story/summary')) {
    return ok({
      cultureCardIds: [],
      wordCount: 42,
      lineCount: 6,
      starWordCount: 0,
      queryWordList: [
        { word: 'lighthouse', accentUsa: '/ˈlaɪthaʊs/', usaAudioUrl: '', exams: ['高考'], means: [{ meanTypeStr: 'n.', mean: '灯塔' }] },
        { word: 'traveller', accentUsa: '/ˈtrævələr/', usaAudioUrl: '', exams: ['中考'], means: [{ meanTypeStr: 'n.', mean: '旅人' }] },
        { word: 'storm', accentUsa: '/stɔːrm/', usaAudioUrl: '', exams: ['中考', '高考'], means: [{ meanTypeStr: 'n.', mean: '暴风雨' }] },
      ],
    });
  }
  if (card('interactive_story/story_endings')) return ok([]);
  if (card('interactive_story/book_done_summary')) return ok({});
  if (card('interactive_story/get_user_culture_cards')) return ok([]);

  if (card('interactive_story/books')) {
    const s = STORY_META[201];
    return ok({
      books: [{
        book_id: s.id,
        book_version_id: s.id,
        name: s.name,
        name_cn: s.name_cn,
        title: s.name,
        title_cn: s.name_cn,
        cover_img: `/static/cover/${s.id}.svg`,
        thumbnail_img: `/static/cover/${s.id}.svg`,
        intro: s.intro_detail,
        intro_detail: s.intro_detail,
        author: s.author,
        tags: s.tags,
        option_tags: s.option_tags,
        chapter_count: s.chapter_count,
        update_status: 1,
        is_read_over: 0,
        sell_template_id: '',
        price: 0,
        original_price: 0,
        grade: s.grade,
        grade_show_name: s.grade_show_name,
        douban_score: s.douban_score,
        recommend_percent: s.recommend_percent,
      }],
      tags: ['悬疑', '奇幻', '经典'],
      bought_book_ids: [201],
    });
  }

  return null;
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const query = url.searchParams;
  const origin = req.headers.origin || '';
  const cors = {
    'Access-Control-Allow-Origin': origin || 'https://reading.baicizhan.com',
    'Access-Control-Allow-Credentials': 'true',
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
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (pathname === '/') {
    const apkMeta = getApkMeta();
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>薄荷小说</title>
<style>body{font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f5f7f8;color:#222}.box{text-align:center;padding:32px 24px;background:#fff;border-radius:16px;box-shadow:0 8px 30px #0001}a{display:inline-block;margin-top:16px;padding:12px 28px;border-radius:999px;background:#00b4aa;color:#fff;text-decoration:none;font-size:16px}p{color:#666;font-size:14px;line-height:1.6}</style></head>
<body><div class="box"><h1>薄荷小说</h1><p>全库后端已就绪 · 193.112.22.24:8787</p><a href="/apk">下载最新 APK（${apkMeta.versionName || '未知'}）</a></div></body></html>`;
    res.writeHead(200, { ...cors, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }
  if (pathname === '/api/app/version' || pathname === '/app/version') {
    const meta = getApkMeta();
    console.log(`[${now()}] ${req.method} ${pathname} -> v${meta.versionName} (${meta.versionCode})`);
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(ok(meta)));
    return;
  }
  if (pathname === '/apk' || pathname === '/download/apk') {
    try {
      const stat = fs.statSync(APK_PATH);
      console.log(`[${now()}] ${req.method} ${pathname} -> apk ${stat.size}`);
      res.writeHead(200, {
        ...cors,
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="mint-novel.apk"',
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(APK_PATH).pipe(res);
    } catch {
      res.writeHead(404, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 404, message: 'apk not found', data: null }));
    }
    return;
  }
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
    res.end(coverSvg(coverMatch[1]));
    return;
  }

  const body = req.method === 'POST' || req.method === 'PUT' ? await readBody(req) : { raw: '', json: null };

  let payload = null;
  let status = 200;
  if (pathname.startsWith('/api/')) {
    payload = handleApi(pathname, query, req, body);
    if (payload === null) {
      console.log(`[${now()}] UNHANDLED ${req.method} ${pathname}${url.search}`);
      payload = ok(null);
    } else {
      console.log(`[${now()}] ${req.method} ${pathname}${url.search} -> ok`);
    }
  } else {
    status = 404;
    payload = fail(404, 'not found');
    console.log(`[${now()}] 404 ${req.method} ${pathname}`);
  }

  const json = JSON.stringify(payload);
  res.writeHead(status, {
    ...cors,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(json);
});

server.listen(PORT, HOST, () => {
  console.log(`Mint Novel self-hosted backend listening on http://${HOST}:${PORT}`);
  console.log(`DB: ${DB_PATH}`);
});
