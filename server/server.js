'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { buildBooks, buildStory } = require('./seed');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'reader.db');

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
`);

const STORY_META = {
  201: {
    id: 201,
    name: 'The Lantern Keeper',
    name_cn: '守灯人',
    author: '原创',
    author_en: 'Reader Original',
    nationality: '中国',
    grade: 500,
    grade_show_name: '中阶',
    douban_score: '9.1',
    recommend_percent: 92,
    intro_detail: '海边灯塔的守灯人，在暴风雨之夜遇到一位寻找失落记忆的旅人。你的每一次选择，都会改变故事的走向。',
    tags: ['悬疑', '奇幻'],
    option_tags: ['上新'],
    chapter_count: 1,
  },
};

function seedDatabase() {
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
  insBook.run(201, JSON.stringify(STORY_META[201]));
  insArticle.run(story.article.id, story.article.book_id, story.article.chapter, JSON.stringify(story.article));
  // Default story state
  console.log(`[seed] seeded ${books.length} books / ${articles.length} articles / 1 interactive story`);
}
seedDatabase();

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

function getArticle(id) {
  const row = db.prepare('SELECT data FROM articles WHERE id = ?').get(Number(id));
  return row ? JSON.parse(row.data) : null;
}

function getBookPublic(id, req) {
  const meta = getBookMeta(id);
  if (!meta) return null;
  const chapters = db.prepare('SELECT id, chapter, data FROM articles WHERE book_id = ? ORDER BY chapter').all(Number(id));
  const chapterInfo = chapters.map((row) => {
    const a = JSON.parse(row.data);
    return {
      chapter_id: a.id,
      chapter_title: a.title,
      chapter_title_cn: a.title_cn,
      chapter_author: a.author,
      chapter_over_img: a.cover_img,
      chapter_thumbnail_img: null,
      words_count: a.words_count,
    };
  });
  const doneRow = db.prepare("SELECT value FROM kv WHERE key = 'read_done'").get();
  const readDone = doneRow ? JSON.parse(doneRow.value) : [];
  const inShelf = !!db.prepare('SELECT 1 AS x FROM bookshelf WHERE book_id = ?').get(Number(id));
  const wordCount = chapters.reduce((sum, row) => sum + (JSON.parse(row.data).words_count || 0), 0);
  const book = {
    book_version_id: meta.id,
    book_id: meta.id,
    sku_chapter_id: chapters.length ? chapters[0].id : meta.id * 100,
    chapter_count: chapters.length,
    chapter_simple_info: chapterInfo,
    status: 0,
    grade: meta.grade,
    grade_show_name: meta.grade_show_name,
    name: meta.name,
    name_cn: meta.name_cn,
    cover_img: `/static/cover/${meta.id}.svg`,
    thumbnail_img: `/static/cover/${meta.id}.svg`,
    author: meta.author,
    author_en: meta.author_en,
    producer: null,
    audio_producer: null,
    content_producer: null,
    is_editor_commend: 1,
    editor_note: null,
    update_status: 2,
    intro: null,
    intro_detail: meta.intro_detail,
    pronunciation: '',
    nationality: meta.nationality,
    word_count: wordCount,
    is_restricted: 0,
    douban_score: meta.douban_score,
    bohe_score: '',
    can_free_trial: 1,
    free_trial_count: 10,
    sell_template_id: null,
    has_read_service: 0,
    book_package_id: 0,
    buy_type: [2],
    buy_extra: { book_id: String(meta.id) },
    tags: meta.tags || [],
    option_tags: meta.option_tags || [],
    supporting_service: [2, 3, 1, 4],
    comment_count: 128,
    read_count: 1024,
    buy_status: 1,
    is_in_bookshelf: inShelf,
    read_done_article_ids: readDone.filter((x) => chapters.some((c) => c.id === x)),
    recommend_percent: meta.recommend_percent,
    words_count: wordCount,
  };
  if (meta.id === 201) {
    book.update_status = 0;
    book.reading_mode = 1;
    book.is_in_bookshelf = true;
    book.buy_status = 1;
    book.free_trial_count = 10;
    book.exclusiveSellId = '';
    book.comment_count = 5;
    book.like_count = 12;
    book.is_liked = 0;
    book.last_read_article_id = 0;
  }
  return absolutize(book, baseUrl(req));
}

function getArticlePublic(id, req) {
  const article = getArticle(id);
  if (!article) return null;
  const book = getBookPublic(article.book_id, req);
  const info = article.article_info || {};
  const content = info.content || { id: null, text: null, paragraphs: [] };
  if (!content.phrases) content.phrases = null;
  if (!info.articleDetails) {
    info.articleDetails = {
      title: article.title,
      title_cn: article.title_cn,
      online_time: article.online_time,
      hasAudio: 0,
      hasExplain: 1,
      hasSentenceBySentenceTranslation: 1,
      recommend: article.title_cn || article.title,
      election: false,
      tags: [],
      source: null,
      difficulty: 0,
      surfacePlot: null,
      img: null,
      skeleton: null,
      plot_cdn_name: [],
      oneSentencePlot: null,
      shareText: null,
      relationshipImg: null,
      recording_music: null,
      pronunciation: 0,
      translationOrNot: false,
      culturalExpansion: null,
      producer: null,
      content_producer: null,
      audio_producer: null,
      audioType: 1,
      summaryType: null,
      summaryLink: null,
      summaryText: null,
    };
  }
  if (!info.relationMap) info.relationMap = { phrase: null, sentence: null, word: null };
  if (!info.problems) info.problems = { questions: [] };
  if (!info.audio_list) info.audio_list = {};
  info.content = content;
  article.article_info = info;
  if (article.article_type !== 'interactive_version') {
    article.article_type = 'xcourse';
  }
  if (!article.problem_info) article.problem_info = { content: { sku_name: 'mint', questions: [] } };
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
  const rows = db.prepare('SELECT id FROM books WHERE id != 201 ORDER BY id').all();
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
      has_read_service: 0,
      sell_template_id: null,
      buy_status: 1,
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



function coverSvg(id) {
  const meta = getBookMeta(id) || STORY_META[id];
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
  const title = meta ? meta.name_cn || meta.name : '纸页阅读';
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
  <text x="300" y="130" text-anchor="middle" font-family="'PingFang SC','Noto Sans SC',sans-serif" font-size="24" letter-spacing="4" fill="#ffffff" opacity="0.75">PAGE TURN READER</text>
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

function handleApi(pathname, query, req, body) {
  const base = baseUrl(req);
  const api = pathname.replace(/^\/api\/ireading\/new_reading\//, '');
  const card = (name) => api === name;

  if (card('get_user_info')) {
    return ok(absolutize({
      id: 10001,
      bczId: 10001,
      userId: 10001,
      user_id: 10001,
      nickname: '纸页读者',
      name: '纸页读者',
      wordLevel: 'L3',
      wordsLevel: 'L3',
      word_level: 'L3',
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
      favor_article_count: 0,
      favor_book_package_count: 0,
      done_count: 1,
      done_book_count: 0,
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
  if (card('get_survey_result')) return ok({ has_done_survey: true, read_level: 'L3', word_level: '3000', last_word_level: '3000' });
  if (card('check_migrate/mint_reading') || card('check_migrate/ireading')) return ok({ status: -1 });
  if (card('get_test_group')) return ok({});
  if (card('mint_im/access')) return ok({ status: 'disabled' });
  if (card('get_ad_item')) return ok({});
  if (card('get_survey_result')) return ok({ has_done_survey: true });
  if (api.startsWith('get_award_event/')) return ok({ canAward: false });
  if (card('check_last_continuous')) return ok({ has_continuous: false, continuous_days: 0, can_replenish: false });
  if (card('user_read_plan/check')) return ok({ has_plan: false, plan: null });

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
  if (card('home/today_commend')) {
    const a = getArticlePublic(todayArticleId, req);
    const book = a.book;
    return ok({
      current_time: now(),
      read_level_assessment: 'L3',
      cur_mint_daily_level: 'L3',
      mint_daily_levels: [
        { read_level: 'L1', display_name: '0-0.5k', order: 1 },
        { read_level: 'L2', display_name: '0.5-1k', order: 2 },
        { read_level: 'L3', display_name: '1-2k', order: 3 },
      ],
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
  if (card('get_all_articles')) return ok([]);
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
    const e = DICT[key];
    return ok({
      origin_word: key,
      is_valid: e ? 1 : 0,
      topic_id: e ? 100000 + key.length * 31 : 0,
      mean_info: e ? [{ type: e.type || '', means: e.means }] : [{ type: '', means: '本地示例词典暂未收录' }],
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

  if (card('get_settings')) return ok([]);
  if (card('submit_setting')) return ok({});

  if (card('submit_article_answer')) return ok({});
  if (card('submit_article_done')) {
    const b = body.json || {};
    const articleId = Number(b.article_id || b.articleId || 0);
    if (articleId) {
      const done = new Set(getKv('read_done', []));
      done.add(articleId);
      setKv('read_done', [...done]);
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
    const doneIds = new Set(getKv('read_done', []).map(Number));
    const articleRows = db.prepare('SELECT id, book_id, data FROM articles ORDER BY id DESC').all();
    const articles = articleRows
      .filter((r) => doneIds.has(Number(r.id)))
      .map((r) => {
        let a = {};
        try { a = JSON.parse(r.data || '{}'); } catch {}
        return {
          item_type: 'articles',
          book_id: Number(r.book_id || 0),
          article_id: Number(r.id),
          name: a.name_en || a.name || a.title || '',
          name_cn: a.name_cn || a.title_cn || a.title || a.name || '',
          cover_img: a.cover_img || '',
          read_percent: 100,
          last_read_article_id: Number(r.id),
          last_read_time: '',
        };
      });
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
  if (card('add_bookshelf/articles') || card('cancel_bookshelf/articles') || card('add_bookshelf/book_packages') || card('cancel_bookshelf/book_packages')) return ok({});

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
  console.log(`PageTurn Reader self-hosted backend listening on http://${HOST}:${PORT}`);
  console.log(`DB: ${DB_PATH}`);
});
