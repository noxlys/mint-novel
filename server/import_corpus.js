#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const db = require('./db');
const dictionary = require('./import_dictionary');
const { articleBrief, stripReaderState } = require('./library');
const culture = require('./culture');
const { chapterGraph, trace } = require('./story-graph');
const { StoryCatalog } = require('./story-catalog');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function compact(value) {
  return JSON.stringify(value);
}

function phraseNames(articleInfo) {
  const result = {};
  const content = (articleInfo && articleInfo.content) || {};
  for (const phrase of content.phrases || []) {
    if (!phrase || typeof phrase !== 'object') continue;
    for (const relationId of phrase.relationIds || []) {
      result[String(relationId)] = phrase.text || '';
    }
  }
  return result;
}

function* cardCandidates(article) {
  for (const ref of culture.references(article)) {
    const card = culture.cultureCard(ref);
    if (card) yield { card, cardId: card.id, projectId: ref.projectId };
  }
  const info = article.article_info || {};
  const relationMap = info.relationMap || {};
  const names = phraseNames(info);
  for (const relationType of ['phrase', 'word', 'sentence', 'pastExam']) {
    const entries = relationMap[relationType] || {};
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
    for (const [relationId, entry] of Object.entries(entries)) {
      if (!entry || typeof entry !== 'object') continue;
      const points = entry.point || [];
      const pointInfos = entry.pointInfo || [];
      const infoById = Object.fromEntries(pointInfos.filter((p) => p && typeof p === 'object').map((p) => [String(p.id), p]));
      for (const pointId of points) {
        const pointInfo = infoById[String(pointId)] || {};
        let cardId = pointInfo.id != null ? pointInfo.id : pointId;
        cardId = Number(cardId);
        if (!Number.isFinite(cardId)) continue;
        const label = pointInfo.label || pointInfo.displayName || '';
        let name = names[String(relationId)] || entry.name || '';
        const translate = entry.translate || '';
        let explain = entry.explain || translate;
        if (relationType === 'word' && !name) name = label && label !== 'abandon' ? label : '';
        if (relationType === 'sentence' || relationType === 'pastExam') explain = explain || translate;
        yield {
          cardId,
          projectId: pointInfo.projectId,
          card: {
            id: cardId,
            bizType: 1,
            componentName: 'articlePhrase',
            attrs: {
              name: name || (label !== 'abandon' ? label : ''),
              types: [6],
              cultureTypes: null,
              translate,
              explain,
            },
          },
        };
      }
    }
  }
}

function walkJson(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJson(full));
    else if (entry.name.endsWith('.json')) out.push(full);
  }
  return out;
}

// Only revisit chapters with a save. Preserve the actual nodes so that
// restoring a previous edition can restore the old route as well.
async function refreshStory(client, article) {
  const paths = await client.query(`
    SELECT reader_id, version_id, entry, nodes, is_complete, end_key FROM story_paths
    WHERE book_id = $1 AND article_id = $2`, [article.book_id, article.id]);
  const graph = article.article_info?.pages?.length ? chapterGraph(article) : null;
  for (const save of paths.rows) {
    // Migrated chapters can be complete without ever having had a terminal node.
    if (!Object.values(save.nodes).some((node) => node.toPageId === null)) continue;
    const route = graph && trace(graph, save);
    const endKey = route?.endKey ?? null;
    const complete = !!route?.complete;
    if (endKey === save.end_key && complete === save.is_complete) continue;
    await client.query(`
      UPDATE story_paths SET is_complete = $4, end_key = $5
      WHERE book_id = $1 AND version_id = $2 AND article_id = $3 AND reader_id = $6`,
      [article.book_id, save.version_id, article.id, complete, endKey, save.reader_id]);
  }
}

function zipSource(archive, tmp) {
  execFileSync('unzip', ['-q', path.resolve(archive), '-d', tmp]);
  const catalogFile = walkJson(tmp).find((file) => path.basename(file) === 'catalog.json');
  if (!catalogFile) throw new Error('ZIP does not contain catalog.json');
  const root = path.dirname(catalogFile);
  const booksAll = readJson(path.join(root, 'bookscan/books_all.json'));
  const catalog = readJson(catalogFile);
  const packages = readJson(path.join(root, 'packages.json'));
  const readable = new Map(catalog.map((book) => [Number(book.book_id), book]));
  const rawRoot = path.join(root, 'raw');
  const rawFiles = fs.existsSync(rawRoot) ? walkJson(rawRoot).sort() : [];
  if (!readable.size || !booksAll.length || !rawFiles.length) {
    throw new Error('Incomplete corpus: expected a catalog, books and raw chapter files');
  }

  function* books() {
    for (const base of booksAll) {
      const id = Number(base.book_id);
      const info = readJson(path.join(root, 'bookscan/info', id + '.json')).data || {};
      yield {
        ...base, ...info, id, readable: readable.has(id), catalog: readable.get(id) || null,
        option_tags: info.optionTags || base.option_tags || [], status: info.status || 0,
      };
    }
  }
  function* articles() {
    for (const file of rawFiles) {
      const article = readJson(file).data;
      if (!article?.id) continue;
      article.book_id = Number(article.book?.book_id || path.basename(path.dirname(file)));
      yield article;
    }
  }
  return { books: books(), articles: articles(), packages, meta: { corpus: 'mint-novel-2026-12-17' } };
}

function sqliteSource(sqlite) {
  const meta = Object.fromEntries(sqlite.prepare(
    "SELECT key, value FROM meta WHERE key IN ('corpus','book_count','readable_book_count','article_count','package_count','card_count','dict_count')"
  ).all().map(({ key, value }) => [key, value]));
  if (!meta.corpus) throw new Error('Expected an imported SQLite corpus, not a demo database');
  // Only project the resource columns, even when the file is a live reader DB.
  function* records(table) {
    for (const row of sqlite.prepare('SELECT id, data FROM ' + table).iterate()) {
      const data = JSON.parse(row.data);
      if (row.id !== Number(data.id)) throw new Error('Mismatched resource ID in ' + table);
      yield data;
    }
  }
  const packages = sqlite.prepare('SELECT data FROM packages ORDER BY sort_order, pack_id').all()
    .map((row) => JSON.parse(row.data));
  return { books: records('books'), articles: records('articles'), packages, meta, sqlite };
}

async function copyCards(client, sqlite) {
  // Keep canonical card IDs, associations and project IDs from the old edition.
  async function copy(select, insert) {
    let count = 0, batch = [];
    for (const row of sqlite.prepare(select).iterate()) {
      if (row.data) row.data = JSON.parse(row.data);
      batch.push(row);
      if (batch.length === 1000) {
        count += (await client.query(insert, [compact(batch)])).rowCount;
        batch = [];
      }
    }
    if (batch.length) count += (await client.query(insert, [compact(batch)])).rowCount;
    return count;
  }
  const count = await copy('SELECT id, article_id, data FROM cards',
    'INSERT INTO cards(id, article_id, data) SELECT * FROM jsonb_to_recordset($1::jsonb) AS c(id int, article_id int, data jsonb)');
  await copy('SELECT article_id, card_id, project_id FROM article_cards',
    'INSERT INTO article_cards(article_id, card_id, project_id) SELECT * FROM jsonb_to_recordset($1::jsonb) AS c(article_id int, card_id int, project_id int)');
  return count;
}

async function replaceLibrary(client, source, ecdict) {
  const { sqlite, books, articles, packages, meta } = source;
  // Readers see either the old library or the whole new edition, including
  // its word list. Never truncate the user's progress or saved words.
  await client.query("SET LOCAL mint.library_refresh = 'on'");
  await client.query('LOCK TABLE books IN SHARE ROW EXCLUSIVE MODE');
  await client.query(`DELETE FROM article_cards; DELETE FROM cards; DELETE FROM articles;
    DELETE FROM books; DELETE FROM packages;
    DELETE FROM meta WHERE key IN ('corpus','book_count','readable_book_count','article_count','package_count','card_count','imported_at')
    OR starts_with(key, 'story_rules:v1:')`);
  const storyCatalogs = new Map();
  const readableIds = new Set();
  let bookCount = 0;
  for (const book of books) {
    stripReaderState(book);
    const id = Number(book.id);
    if (book.readable) readableIds.add(id);
    if (Number(book.reading_mode) === 1 || book.sku_chapter_attrs || book.capacityInformation || book.taskInformation) {
      const rules = new StoryCatalog();
      rules.add(book);
      storyCatalogs.set(id, rules);
    }
    await client.query('INSERT INTO books(id, data) VALUES($1, $2::jsonb)', [id, compact(book)]);
    bookCount++;
  }

  for (const [index, pack] of packages.entries()) {
    stripReaderState(pack);
    await client.query('INSERT INTO packages(pack_id, sort_order, data) VALUES($1, $2, $3::jsonb)', [Number(pack.pack_id), index, compact(pack)]);
  }

  const terms = new Map();
  const canonical = new Set();
  const saved = await client.query("SELECT DISTINCT article_id FROM story_paths WHERE nodes <> '{}'::jsonb");
  const savedIds = new Set(saved.rows.map((row) => row.article_id));
  let articleCount = 0, hasReadableChapter = false;
  for (const article of articles) {
    stripReaderState(article);
    const bid = Number(article.book_id);
    const aid = Number(article.id);
    const chapter = Number(article.chapter || 0);
    if (article.article_type === 'interactive_version' && !storyCatalogs.has(bid)) {
      storyCatalogs.set(bid, new StoryCatalog());
    }
    storyCatalogs.get(bid)?.add(article);
    if (readableIds.has(bid)) hasReadableChapter = true;
    await client.query('INSERT INTO articles(id, book_id, chapter, data, brief) VALUES($1, $2, $3, $4::jsonb, $5::jsonb)',
      [aid, bid, chapter, compact(article), articleBrief(article)]);
    if (savedIds.has(aid)) await refreshStory(client, article);
    articleCount += 1;
    if (sqlite) continue;
    dictionary.collectTerms(article.article_info, terms);
    for (const item of cardCandidates(article)) {
      if (!canonical.has(item.cardId)) {
        canonical.add(item.cardId);
        await client.query('INSERT INTO cards(id, article_id, data) VALUES($1, $2, $3::jsonb)', [item.cardId, aid, compact(item.card)]);
      }
      await client.query(
        'INSERT INTO article_cards(article_id, card_id, project_id) VALUES($1, $2, $3) ON CONFLICT DO NOTHING',
        [aid, item.cardId, item.projectId || null],
      );
    }
  }
  if (!hasReadableChapter) throw new Error('Incomplete corpus: no chapters matched a readable book');
  for (const [bookId, rules] of storyCatalogs) await rules.save(client, bookId);
  const cardCount = sqlite ? await copyCards(client, sqlite) : canonical.size;
  if (sqlite) await dictionary.replaceDictionary(client, sqlite);
  else {
    await dictionary.replaceTerms(client, terms);
    if (ecdict) await dictionary.replaceDictionary(client, ecdict, true);
  }
  const stats = await dictionary.saveStats(client);
  const counts = { book_count: bookCount, readable_book_count: readableIds.size, article_count: articleCount,
    package_count: packages.length, card_count: cardCount };
  for (const [key, value] of Object.entries({ ...counts, dict_count: stats.total })) {
    if (meta[key] != null && Number(meta[key]) !== value) throw new Error('Incomplete library: mismatched ' + key);
  }
  for (const [key, value] of Object.entries({ corpus: meta.corpus, ...counts, imported_at: new Date().toISOString() })) {
    await client.query('INSERT INTO meta(key, value) VALUES($1, $2)', [key, String(value)]);
  }
  await client.query('ANALYZE books, articles, packages');
  return { database: 'postgresql', books: bookCount, readable_books: readableIds.size,
    articles: articleCount, packages: packages.length, cards: cardCount, dictionary: stats };
}

async function main() {
  const args = process.argv.slice(2);
  const sqliteMode = args[0] === '--sqlite';
  if (!args[0] || (sqliteMode ? args.length > 2 : args.length !== 1 && (args.length !== 3 || args[1] !== '--ecdict'))) {
    throw new Error('Usage: node import_corpus.js --sqlite [reader.db] | corpus.zip [--ecdict ecdict.csv]');
  }
  const started = Date.now();
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mint-corpus-'));
  let sqlite, ecdict;
  try {
    if (sqliteMode) sqlite = dictionary.openSnapshot(args[1] || path.join(__dirname, 'reader.db'));
    const source = sqlite ? sqliteSource(sqlite) : zipSource(args[0], tmp);
    if (args[2]) ecdict = dictionary.withEcdict(args[2], tmp);
    await db.initSchema();
    const summary = await db.transaction((client) => replaceLibrary(client, source, ecdict));
    console.log(JSON.stringify({ ...summary, elapsed_seconds: Number(((Date.now() - started) / 1000).toFixed(1)) }));
  } finally {
    sqlite?.close();
    ecdict?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
