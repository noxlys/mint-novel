'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setup, serverDir } = require('./support');

function fixture(t, env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mint-library-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (file, value) => {
    const dest = path.join(dir, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, typeof value === 'string' ? value : JSON.stringify(value));
    return dest;
  };
  const book = {
    book_id: 901, name: 'The Observatory', reading_mode: 0, chapter_count: 2,
    last_read_article_id: 9102, last_read_time: 'source-private', read_done_article_ids: [9101],
    is_read_over: 1, is_in_bookshelf: true, user_buy_types: ['source-private'],
    chapter_simple_info: [
      { chapter_id: 9101, is_online: 0, chapter_title: 'First light' },
      { chapter_id: 9102, is_online: 1, chapter_title: 'Not in the archive' },
    ],
  };
  write('library/catalog.json', [book]);
  write('library/bookscan/books_all.json', [book, { book_id: 902 }]);
  write('library/bookscan/info/901.json', { data: book });
  write('library/bookscan/info/902.json', { data: { book_id: 902, name: 'Locked' } });
  write('library/packages.json', [{ pack_id: 99, name: 'Space', books: [book], read_info: 'source-private' }]);
  write('library/raw/901/1.json', { data: {
    id: 9101, book, chapter: 1, title: 'First light', words_count: 3, article_type: 'article',
    user_read_info: { is_done: 1, last_read_at: 'source-private' }, user_star_words: ['source-private'],
    article_info: {
      content: { paragraphs: [{ sentences: [{ id: 12, text: 'Look up.', translate: '抬头看。', words: [
        { id: 1, type: 0, text: 'Orbit', relationIds: [2] },
        { id: 2, type: 0, text: 'Starlit', relationIds: [3], exams: ['六级'] },
      ] }] }], phrases: [{ text: 'Look up', relationIds: [1] }] },
      relationMap: {
        phrase: { 1: { translate: '抬头看', point: [532], pointInfo: [{ id: 532, projectId: 88 }] } },
        word: { 2: { translate: '绕行' }, 3: { translate: '星光照耀的' } },
      },
      pages: [{ items: [{ dialogueData: {
        relationMap: { word: { 7: { translate: '星云' } } },
        sentences: [{ words: [{ text: 'Nebula', type: 0, relationIds: [7] }] }],
      } }] }],
    },
  } });
  const zip = path.join(dir, 'books.zip');
  execFileSync('zip', ['-qr', zip, 'library'], { cwd: dir });
  const csv = write('ecdict.csv', '\uFEFFword,phonetic,translation\r\n' +
    'orbit,ɔːbɪt,"n. 轨道, 眼眶\\nv. 沿轨道运行"\r\nlook up,,查阅\r\n' +
    'dollar,/dɒlə/,"n. 元\n[经] 美元"\r\nORBIT,,另一个释义\r\n');
  const run = (command, ...args) => execFileSync(command, args, { cwd: serverDir, env, stdio: 'pipe', encoding: 'utf8' });
  const load = (...args) => JSON.parse(run(process.execPath, 'import_corpus.js', ...args));
  const sqlite = path.join(dir, 'library.db');
  const install = (file) => run(process.execPath, 'import_dictionary.js', '--ecdict', file);
  return { dir, zip, csv, sqlite, load, write, run, install };
}

test('ZIP and CSV work together, survive independent refreshes and enrich reading and learning', async (t) => {
  const app = await setup(t);
  const { api, env, health, pool } = app;
  const { load, install, zip, csv, write } = fixture(t, env);
  const lookup = (word) => api('query_word_dict?word=' + encodeURIComponent(word));
  assert.equal((await lookup('constructor')).is_valid, 0);
  assert.equal((await lookup('dollar')).mean_info[0].means, '美元');
  const result = load(zip, '--ecdict', csv);
  assert.equal(result.readable_books, 1);
  assert.deepEqual(result.dictionary, { total: 5, ecdict: 3, corpus: 4 });
  assert.deepEqual((await health()).dictionary, result.dictionary);
  const brief = (await api('get_books?brief=1')).page_items[0];
  assert.equal(brief.name, 'The Observatory');
  assert.equal(brief.chapter_count, 1);
  assert.equal(brief.last_read_article_id, 0);
  assert.equal(brief.article_id, 9101);
  assert.equal((await pool.query('SELECT data FROM articles WHERE id=9101')).rows[0].data.user_read_info, undefined);
  const detail = await api('get_book_info?book_id=901');
  assert.equal(detail.chapter_count, 1);
  assert.deepEqual(detail.chapter_simple_info.map((ch) => [ch.chapter_id, ch.is_online]), [[9101, 1]]);
  assert.deepEqual((await api('get_book_info?book_id=902')).chapter_simple_info, []);
  assert.equal(brief.catalog, undefined);
  const packs = await api('get_book_packages?page=1&page_size=100&brief=1');
  assert.equal(packs.page_items[0].book_count, 1);
  assert.equal(packs.page_items[0].books, undefined);
  assert.equal((await api('get_book_package_info?book_package_id=99')).books[0].book_id, 901);
  assert.equal((await api('get_all_articles?keyword=LIGHT')).page_items[0].article_id, 9101);
  const quote = await api('home/daily_quote');
  assert.equal(quote.book_id, 901);
  assert.equal(quote.translate, '抬头看。');
  assert.equal((await api('get_all_articles?keyword=%25')).page_items.length, 0);
  assert.deepEqual((await lookup('  “LOOK   UP!” ')).mean_info.map((i) => i.means), ['抬头看', '查阅']);
  const orbit = await lookup('Orbit’s,');
  assert.equal(orbit.is_valid, 1);
  assert.equal(orbit.ukPhonetic.accent, '/ɔːbɪt/');
  assert.deepEqual(orbit.mean_info.map((i) => i.means), ['轨道, 眼眶', '沿轨道运行']);
  assert.equal((await lookup('dollar')).mean_info[1].means, '美元');
  assert.equal((await lookup('dollar')).usPhonetic.accent, '/dɒlə/');
  assert.equal((await lookup('nebula')).mean_info[0].means, '星云');
  assert.equal((await lookup('no-unlisted-word')).is_valid, 0);
  const preview = await api('preview_word_list?articleId=9101');
  assert.equal(preview.candidates[0].means[1].mean, '沿轨道运行');
  assert.equal(preview.candidates[1].means[0].mean, '星光照耀的');
  await api('add_star_word', {
    word: 'Orbit', translate: '整句的翻译', word_attr: { means: [null, { means: [] }, ' '] },
  });
  await api('add_star_word', { word: 'starlit', word_attr: JSON.stringify({ means: [{ type: 'adj.', means: '我的释义' }] }) });
  const stars = (await api('star_words')).star_words_list;
  const attr = (name) => JSON.parse(stars.find((i) => i.word === name).word_attr);
  assert.equal(attr('Orbit').means[0].means, '轨道, 眼眶');
  assert.equal(attr('Orbit').phonetic, '/ɔːbɪt/');
  assert.equal(attr('starlit').mean, '我的释义');
  const study = await api('list_words_to_learn?with_options=1');
  assert.ok(study.find((i) => i.wordData.word === 'Orbit').wrongOptions.includes('我的释义'));
  await api('collect_words/add', { word: 'nebula' });
  assert.equal(JSON.parse((await api('collect_words/list')).items[0].word_attr).mean, '星云');
  await pool.query("INSERT INTO meta VALUES ('keep-me', 'private')");
  load(zip);
  assert.equal((await lookup('orbit')).ukPhonetic.accent, '/ɔːbɪt/');
  assert.equal((await pool.query("SELECT value FROM meta WHERE key='keep-me'")).rowCount, 1);
  install(write('new.csv', 'word,translation\norbit,n. 新版释义\n'));
  assert.equal((await lookup('orbit')).mean_info[0].means, '新版释义');
  assert.equal((await lookup('look up')).mean_info[0].means, '抬头看');
  assert.throws(() => install(write('broken.csv', 'word,translation\nabc,"broken\n')));
  assert.throws(() => install(write('empty.csv', 'word,translation\nabc,\n')));
  assert.throws(() => install(write('wrong.csv', 'word,definition\nabc,def\n')));
  await app.start();
  assert.equal((await lookup('orbit')).mean_info[0].means, '新版释义');
});

test('SQLite resource transfer preserves private destination state and rolls back a bad dictionary', async (t) => {
  const { api, env, health, pool } = await setup(t);
  const { dir, run, sqlite, zip, csv, load } = fixture(t, env);
  run('python3', 'import_corpus.py', zip, '--db', sqlite);
  run('python3', 'import_dict.py', '--db', sqlite, '--ecdict', csv);
  const source = new DatabaseSync(sqlite);
  source.exec("INSERT INTO star_words(word) VALUES ('source-only'); INSERT INTO meta VALUES ('password', 'private')");
  source.close();
  const snapshot = path.join(dir, 'resources.sqlite');
  run('python3', 'export_library.py', sqlite, snapshot);
  assert.throws(() => run('python3', 'export_library.py', sqlite, snapshot));
  const copy = new DatabaseSync(snapshot);
  t.after(() => copy.close());
  assert.equal(copy.prepare("SELECT name FROM sqlite_master WHERE name='star_words'").get(), undefined);
  assert.equal(copy.prepare("SELECT value FROM meta WHERE key='password'").get(), undefined);
  await api('add_star_word', { word: 'destination' });
  const first = load('--sqlite', snapshot);
  assert.equal(first.dictionary.total, 5);
  assert.equal(first.cards, 1);
  assert.equal((await api('get_books')).page_items[0].book_id, 901);
  assert.equal((await api('get_book_packages')).page_items[0].pack_id, 99);
  assert.equal((await api('get_article_data?article_id=9101')).title, 'First light');
  assert.equal((await api('get_all_articles?keyword=light')).page_items[0].article_id, 9101);
  assert.deepEqual((await api('get_my_star_words')).map((i) => i.word), ['destination']);
  assert.equal((await api('query_word_dict?word=look%20up')).mean_info[0].means, '抬头看');
  await api('submit_article_done', { article_id: 9101 });
  load('--sqlite', sqlite);
  assert.equal((await api('get_article_data?article_id=9101')).is_read_done, 1);
  assert.equal((await pool.query("SELECT value FROM meta WHERE key='password'")).rowCount, 0);
  assert.equal((await pool.query("SELECT project_id FROM article_cards WHERE card_id=532")).rows[0].project_id, 88);
  copy.exec("UPDATE books SET data=json_set(data, '$.name','broken'); DELETE FROM dict WHERE word='orbit'");
  assert.throws(() => load('--sqlite', snapshot), /mismatched dict_count/);
  assert.equal((await api('get_books')).page_items[0].name, 'The Observatory');
  assert.deepEqual((await health()).dictionary, first.dictionary);
  assert.equal((await api('query_word_dict?word=orbit')).ukPhonetic.accent, '/ɔːbɪt/');
});

test('exports and both backends isolate embedded source progress from the current reader', async (t) => {
  const { env, api, pool, start } = await setup(t);
  const { dir, run, sqlite, zip, csv, load } = fixture(t, env);
  run('python3', 'import_corpus.py', zip, '--db', sqlite);
  run('python3', 'import_dict.py', '--db', sqlite, '--ecdict', csv);
  function checkClean(db) {
    for (const table of ['books', 'articles', 'packages']) {
      for (const { data } of db.prepare('SELECT data FROM ' + table).all()) {
        assert.doesNotMatch(data, /source-private|last_read_article_id|read_done_article_ids|user_read_info/);
      }
    }
  }
  const db = new DatabaseSync(sqlite);
  checkClean(db);
  // Mimic older copies, where the reader's state lived inside each envelope.
  db.exec(`
    UPDATE books SET data=json_set(data,'$.last_read_article_id',9102,'$.read_done_article_ids',json('[9101]'),
      '$.catalog.last_read_time','source-private','$.is_in_bookshelf',1) WHERE id=901;
    UPDATE articles SET data=json_set(data,'$.book.last_read_time','source-private',
      '$.user_read_info',json('{"is_done":1,"read_msec":8593}'),'$.user_star_words',json('["source-private"]'));
    UPDATE packages SET data=json_set(data,'$.read_info','source-private','$.books[0].last_read_time','source-private');
  `);
  db.close();
  const snapshot = path.join(dir, 'clean.sqlite');
  run('python3', 'export_library.py', sqlite, snapshot);
  const clean = new DatabaseSync(snapshot, { readOnly: true });
  checkClean(clean);
  clean.close();
  load('--sqlite', sqlite);
  for (const table of ['books', 'articles', 'packages']) {
    const { rows } = await pool.query('SELECT data FROM ' + table);
    assert.doesNotMatch(JSON.stringify(rows), /source-private|last_read_article_id|read_done_article_ids|user_read_info/);
  }
  async function checkApi() {
    const list = async () => (await api('get_books?brief=1')).page_items[0];
    const first = await list();
    assert.equal(first.article_id, 9101);
    assert.equal(first.last_read_article_id, 0);
    assert.equal(first.is_in_bookshelf, false);
    assert.deepEqual((await api('get_book_info?book_id=901')).read_done_article_ids, []);
    assert.doesNotMatch(JSON.stringify(await api('get_book_package_info?book_package_id=99')), /source-private/);
    const article = await api('get_article_data?article_id=9101');
    assert.equal(article.user_read_info.is_done, 0);
    assert.equal(article.user_read_info.read_msec, 0);
    assert.deepEqual(article.user_star_words, []);
    await api('submit_article_done', { article_id: 9101 });
    assert.equal((await list()).user_read_percent, 100);
    assert.deepEqual((await api('get_book_info?book_id=901')).read_done_article_ids, [9101]);
  }
  await checkApi();
  delete env.DATABASE_URL;
  env.DB_PATH = sqlite;
  await start();
  await checkApi();
});

test('a partial edition never replaces the SQLite library or becomes a published snapshot', async (t) => {
  const { env } = await setup(t);
  const { dir, run, sqlite, zip, csv, write } = fixture(t, env);
  const install = (file) => run('python3', 'import_corpus.py', file, '--db', sqlite);
  install(zip);
  run('python3', 'import_dict.py', '--db', sqlite, '--ecdict', csv);
  const db = new DatabaseSync(sqlite);
  t.after(() => db.close());
  db.exec("INSERT INTO meta VALUES ('keep-me','private'), ('article_briefs:v1','1')");
  install(zip);
  const meta = (key) => db.prepare('SELECT value FROM meta WHERE key=?').get(key)?.value;
  assert.equal(meta('keep-me'), 'private');
  assert.equal(meta('dict_count'), '5');
  assert.equal(meta('article_briefs:v1'), undefined);
  const original = meta('imported_at');
  write('library/raw/901/1.json', { data: null });
  const broken = path.join(dir, 'broken.zip');
  run('zip', '-qr', broken, path.join(dir, 'library'));
  assert.throws(() => install(broken), /no chapters matched/);
  assert.equal(meta('imported_at'), original);
  assert.equal(db.prepare('SELECT id FROM articles').get().id, 9101);
  db.exec("DELETE FROM dict WHERE word='orbit'");
  const output = path.join(dir, 'partial.sqlite');
  assert.throws(() => run('python3', 'export_library.py', sqlite, output), /mismatched dict_count/);
  assert.equal(fs.existsSync(output), false);
});

test('a corpus-only phrase survives a later ECDICT import and failed refreshes are atomic', async (t) => {
  const { api, env } = await setup(t);
  const { dir, run, sqlite, zip, csv, load, install, write } = fixture(t, env);
  run('python3', 'import_corpus.py', zip, '--db', sqlite);
  run('python3', 'import_dict.py', '--db', sqlite);
  const snapshot = path.join(dir, 'corpus-only.sqlite');
  run('python3', 'export_library.py', sqlite, snapshot);
  assert.deepEqual(load('--sqlite', snapshot).dictionary, { total: 4, ecdict: 0, corpus: 4 });
  install(csv);
  const phrase = await api('query_word_dict?word=look%20up');
  assert.deepEqual(phrase.mean_info.map((m) => m.means), ['抬头看', '查阅']);

  run('python3', 'import_dict.py', '--db', snapshot, '--ecdict', csv);
  const bad = write('empty.csv', 'word,translation\nstars,\n');
  assert.throws(() => run('python3', 'import_dict.py', '--db', snapshot, '--ecdict', bad));
  const copy = new DatabaseSync(snapshot, { readOnly: true });
  t.after(() => copy.close());
  assert.equal(copy.prepare("SELECT value FROM meta WHERE key='dict_count'").get().value, '5');
  assert.equal(copy.prepare('SELECT count(*) AS n FROM dict').get().n, 5);
  assert.equal(load('--sqlite', snapshot).dictionary.total, 5);
});

test('existing interactive lookups use the installed dictionary after a refresh', async (t) => {
  const { api, env } = await setup(t);
  const { install, csv } = fixture(t, env);
  await api('submit_query_word', { article_id: 3001, word: 'orbit' });
  install(csv);
  const item = (await api('interactive_story/summary?articleId=3001&versionId=1')).queryWordList[0];
  assert.equal(item.accentUsa, '/ɔːbɪt/');
  assert.equal(item.means[0].mean, '轨道, 眼眶');
});
