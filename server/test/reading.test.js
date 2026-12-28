'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setup, setupLegacy, serverDir } = require('./support');

test('a new reader has an empty calendar and no invented progress', async (t) => {
  const { api, health } = await setup(t);
  assert.equal((await health()).data_mode, 'demo');
  const stats = await api('user_stat_data');
  for (const key of ['week_read_minutes', 'week_read_word_count', 'week_read_days', 'total_read_days',
    'total_read_minutes', 'total_read_word_count', 'done_count', 'done_book_count', 'continuous_days']) {
    assert.equal(stats[key], 0, key);
  }
  const week = await api('user_stat_detail/week?start_date=2025-01-01');
  assert.equal(week.cur_start_date, '2024-12-30');
  assert.equal(week.cur_end_date, '2025-01-05');
  assert.equal(week.read_days_infos.length, 7);
  assert.ok(week.read_days_infos.every((d) => d.read_minutes === 0 && d.read_words === 0 && !d.is_daka));
  const month = await api('user_stat_detail/month?start_date=2024-02-13');
  assert.equal(month.read_days_infos.length, 29);
  assert.equal(month.cur_end_date, '2024-02-29');
  const book = await api('get_book_info?book_id=101');
  assert.deepEqual(book.buy_type, [1]);
  assert.ok(Array.isArray(book.supporting_service));
  assert.equal(book.free_trial_count, book.chapter_count);
  assert.equal(book.word_count, book.chapter_simple_info.reduce((sum, ch) => sum + ch.words_count, 0));
  assert.equal((await api('get_user_read_book?bookId=101')).readChapterCount, 0);
  assert.deepEqual((await api('get_my_read_books')).page_items, []);
});

test('two workers can initialize one empty database and share a single check-in', async (t) => {
  const { api, start } = await setup(t, null, 2);
  const chapters = [1001, 1002];
  const times = await Promise.all(chapters.map((article_id, worker) =>
    api('update_reading_time', { article_id, reading_time: 60000 }, worker)));
  assert.deepEqual(times.map((r) => r.extra_info.dailyRead).sort(), ['0', '1']);
  const done = await Promise.all(chapters.map((article_id, worker) =>
    api('submit_article_done', { article_id }, worker)));
  assert.equal(done.filter((r) => r.extra_info.bookDone === '1').length, 1);
  assert.equal(done.filter((r) => r.extra_info.dailyDone === '1').length, 1);
  await start();
  const first = await api('get_book_info?book_id=101');
  assert.deepEqual(first.read_done_article_ids, chapters);
  assert.deepEqual(await api('get_book_info?book_id=101', undefined, 1), first);
  assert.equal((await api('user_stat_data', undefined, 1)).total_read_minutes, 2);
});

test('a failed daily write rolls back the chapter increment and releases the lock', async (t) => {
  const { api, pool, request } = await setup(t);
  const endpoint = 'update_reading_time';
  const input = { article_id: 1001, reading_time: 30000 };
  await api(endpoint, input);
  await pool.query('ALTER TABLE reading_daily ADD CONSTRAINT test_cap CHECK (read_msec < 60000)');
  const response = await request(endpoint, input);
  assert.equal(response.status, 500);
  assert.equal((await response.json()).code, 500);
  const progress = async () => (await api('get_article_data?article_id=1001')).user_read_info;
  assert.equal((await progress()).read_msec, 30000);
  await api(endpoint, { ...input, reading_time: 1 });
  assert.equal((await progress()).read_msec, 30001);
  assert.equal(Number((await pool.query('SELECT read_msec FROM reading_daily')).rows[0].read_msec), 30001);
});

test('concurrent time, answers, lookups and retries survive a server restart', async (t) => {
  const { api, start } = await setup(t);
  const id = 1001;
  const article = () => api('get_article_data?article_id=1001');
  const count = (await article()).words_count;
  const requests = Array.from({ length: 12 }, () =>
    api('update_reading_time', { article_id: id, reading_time: 10000 }));
  const results = await Promise.all([
    ...requests,
    ...Array.from({ length: 8 }, (_, i) => api('submit_article_answer', {
      article_id: id, problem_index: i, problem_answer: i % 2, problem_result: 1,
    })),
    ...Array.from({ length: 6 }, () => api('submit_query_word', { article_id: id, word: 'gift' })),
    ...Array.from({ length: 5 }, () => api('submit_article_done', { article_id: id, result: '8/8' })),
  ]);
  assert.equal(results.filter((item) => item.extra_info?.dailyRead === '1').length, 1);
  const first = (await article()).user_read_info;
  assert.equal(first.read_msec, 120000);
  assert.equal(first.is_done, 1);
  assert.ok(first.first_done_at);
  assert.equal(first.result, '8/8');
  assert.deepEqual(first.user_answers.map((answer) => answer.problem_index), [0, 1, 2, 3, 4, 5, 6, 7]);
  await start();
  assert.deepEqual((await article()).user_read_info, first);
  await api('submit_article_answer', { articleId: id, problem_index: 2, problem_answer: 3, problem_result: 0 });
  await api('submit_article_answer', { articleId: id, problem_answer: 1, problem_result: 1 });
  await api('add_star_word', { article_id: id, word: 'gift' });
  await api('add_star_word', { article_id: 1002, word: 'hair' });
  await api('add_note', { commentable_id: id, comment_type: 'line', related_key: '42' });
  await api('add_note', { commentable_id: 1002, comment_type: 'line', related_key: '43' });
  const result = await api('get_article_read_result?articleId=1001');
  assert.equal(result.article_result.user_answers.length, 9);
  assert.equal(result.article_result.user_answers[2].problem_answer, 3);
  assert.equal(result.article_result.user_answers[8].problem_index, 8);
  assert.equal(result.read_stat.word_searched_count, 6);
  assert.equal(result.read_stat.star_words_count, 1);
  assert.equal(result.read_stat.line_count, 1);
  assert.equal(result.read_stat.total_words_count, count);
  assert.equal(result.read_stat.today_read_words_count, count);
  const stats = await api('user_stat_detail_total');
  assert.equal(stats.total_read_words, count);
  assert.equal(stats.total_read_minutes, 2);
  assert.equal(stats.total_read_days, 1);
  assert.equal(stats.done_count, 1);
  assert.equal(stats.read_books_count, 1);
  assert.equal(stats.done_books_count, 0);
  assert.equal(stats.star_words_count, 2);
  assert.equal(stats.continuous_days, 1);
  assert.equal((await api('check_last_continuous')).is_today_done, true);
});

test('check-in uses the combined time of different chapters and fires just once at two minutes', async (t) => {
  const { api } = await setup(t);
  const time = (articleId, ms) => api('submit_article_read_duration', { articleId, read_msec: ms });
  for (const ms of [-1, 0, 0.5, 'bad', null]) assert.equal((await time(1001, ms)).extra_info.dailyRead, '0');
  await time(999999, 120000);
  await api('submit_article_done', { article_id: 999999 });
  assert.equal((await api('user_stat_data')).done_count, 0);
  assert.equal((await time(1001, 60000)).extra_info.dailyRead, '0');
  assert.equal((await time(1002, 59999)).extra_info.dailyRead, '0');
  const results = await Promise.all([time(1001, 1), time(1002, 1)]);
  assert.deepEqual(results.map((r) => r.extra_info.dailyRead).sort(), ['0', '1']);
  assert.equal((await time(1001, 30000)).extra_info.dailyRead, '0');
  const week = await api('user_stat_detail/week?start_date=');
  assert.equal(week.total_read_minutes, 2);
  assert.equal(week.read_days_infos.filter((d) => d.is_daka).length, 1);
  assert.equal((await api('book_done_summary?book_id=101')).readTime, 150001);
});

test('reading history, shelf, book detail and summary agree on progress and the last chapter', async (t) => {
  const { api } = await setup(t);
  const book = () => api('get_book_info?book_id=101');
  const shelf = async (type) => (await api('get_my_bookshelf?item_type=' + type)).page_items[0];
  await api('add_bookshelf/books?collectable_id=101', {});
  await api('add_bookshelf/articles?collectable_id=1001', {});
  await api('add_bookshelf/book_packages?collectable_id=9002', {});
  assert.equal((await shelf('books')).read_percent, '0%');
  assert.equal((await shelf('articles')).last_read_time, '');
  await api('update_reading_time', { article_id: 1001, reading_time: 90000 });
  await api('submit_article_done', { article_id: 1001 });
  await api('update_reading_time', { article_id: 1002, reading_time: 30000 });
  const current = await book();
  assert.equal(current.user_read_percent, 50);
  assert.equal(current.last_read_article_id, 1002);
  assert.deepEqual(current.read_done_article_ids, [1001]);
  assert.equal((await shelf('books')).read_percent, '50%');
  assert.equal((await shelf('books')).last_read_article_id, 1002);
  assert.equal((await shelf('articles')).read_percent, '100%');
  const pack = (await api('get_my_bookshelf_packages')).page_items[0];
  assert.equal(pack.books_info.find((b) => b.book_id === 101).read_percent, '50%');
  assert.equal((await api('get_my_read_books')).page_items[0].is_read_over, 0);
  assert.equal((await api('get_user_read_book?bookId=101')).readChapterCount, 1);
  await api('home/switch_mint_daily_level', { read_level: 'L6' });
  const recommended = (await api('home/today_commend')).today_article[0];
  assert.equal(recommended.is_read_done, recommended.article_id === 1001 ? 1 : 0);
  const daily = (await api('get_daily_list')).page_items;
  assert.equal(daily.find((a) => a.article_id === 1001).is_read_done, 1);
  assert.equal(daily.find((a) => a.article_id === 1002).is_read_done, 0);
  await api('submit_article_done', { articleId: 1002 });
  assert.equal((await book()).user_read_percent, 100);
  assert.equal((await shelf('books')).read_percent, '100%');
  const summary = await api('book_done_summary?bookId=101');
  assert.equal(summary.readTime, 120000);
  assert.equal(summary.readDays, 1);
  assert.equal(summary.chapterCount, 2);
  assert.equal(summary.is_read_over, true);
  assert.ok(summary.finishedTime);
  const stats = await api('user_stat_data');
  assert.equal(stats.done_book_count, 1);
  assert.equal(stats.total_read_word_count, summary.wordCount);
  assert.equal(stats.favor_article_count, 1);
  assert.equal(stats.favor_book_package_count, 1);
  const first = await api('get_my_done_articles?page_size=1');
  assert.equal(first.total_count, 2);
  assert.equal(first.page_over, false);
  const second = await api('get_my_done_articles?page_size=1&last_done_article_id=' + first.page_items[0].article_id);
  assert.equal(second.total_count, 2);
  assert.equal(second.page_over, true);
  assert.deepEqual([first, second].map((r) => r.page_items[0].article_id), [1002, 1001]);
});

test('demo package list opens the same books from detail, home and shelf', async (t) => {
  const { api } = await setup(t);
  const packs = await api('get_book_packages');
  assert.equal(packs.total, 1);
  const sample = packs.page_items[0];
  assert.equal(sample.pack_id, 9002);
  assert.ok(sample.books.length);
  const detail = () => api('get_book_package_info?book_package_id=' + sample.pack_id);
  assert.deepEqual((await detail()).books, sample.books);
  await api('add_bookshelf/book_packages?collectable_id=' + sample.pack_id, {});
  await api('submit_article_done', { article_id: 1001 });
  const current = await detail();
  assert.equal(current.books.find((b) => b.book_id === 101).user_read_percent, 50);
  const home = await api('home/get_article_collection', { book_package_ids: [9002, 9001] });
  assert.deepEqual(home[0].book_list, current.books);
  assert.deepEqual(home[1].book_list.map((b) => b.book_id), [201]);
  assert.deepEqual((await api('get_book_package_info?pack_id=9001')).books, home[1].book_list);
  const shelf = await api('get_my_bookshelf_packages');
  assert.equal(shelf.page_items[0].books_info.find((b) => b.book_id === 101).read_percent, '50%');
});

test('history follows first completion across ID order, ties, re-reads and undated rows', async (t) => {
  const { api, pool } = await setup(t);
  await pool.query(`
    INSERT INTO article_progress (article_id, is_done, first_done_at) VALUES
      (1001, 1, '2025-10-02 12:00:00'), (1002, 1, '2025-10-01 10:00:00'),
      (1003, 1, '2025-10-01 10:00:00'), (1004, 1, NULL), (1005, 1, NULL)`);
  const ids = [];
  let cursor = '';
  for (let page = 0; page < 5; page++) {
    const result = await api('get_my_done_articles?page_size=1&last_done_article_id=' + cursor);
    assert.equal(result.total_count, 5);
    assert.equal(result.page_over, page === 4);
    cursor = result.page_items[0].article_id;
    ids.push(cursor);
    if (!page) {
      await api('submit_article_done', { article_id: 1004 });
      await api('update_reading_time', { article_id: 1002, reading_time: 30000 });
    }
  }
  assert.deepEqual(ids, [1001, 1003, 1002, 1005, 1004]);
});

test('legacy progress and read_done are merged once without giving old time or words to today', async (t) => {
  const { api, start } = await setupLegacy(t, async (pool) => {
    await pool.query(`
      CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT);
      INSERT INTO kv VALUES ('read_done', '[1001,"1002",1001]');
      CREATE TABLE articles (id INTEGER PRIMARY KEY, book_id INTEGER, chapter INTEGER, data JSONB);
      CREATE TABLE books (id INTEGER PRIMARY KEY, data JSONB);
      INSERT INTO books VALUES (101, '{"id":101}');
      INSERT INTO articles VALUES
        (1001, 101, 1, '{"id":1001,"book_id":101,"chapter":1,"words_count":21}'),
        (1002, 101, 2, '{"id":1002,"book_id":101,"chapter":2,"words_count":43}'),
        (1003, 101, 3, '{"id":1003,"book_id":101,"chapter":3,"words_count":7}');
      CREATE TABLE article_progress (
        article_id INTEGER PRIMARY KEY, read_msec INTEGER NOT NULL DEFAULT 0, is_done INTEGER NOT NULL DEFAULT 0,
        answers JSONB, word_searched_count INTEGER NOT NULL DEFAULT 0, updated_at TEXT
      );
      INSERT INTO article_progress VALUES
        (1001, 180000, 0, '{"2":{"problem_answer":1,"problem_result":0}}', 3, '2024-02-29 23:59:59'),
        (1003, 60000, 1, '{}', 0, '2024-03-01 00:00:01');`);
  });
  const old = await api('user_stat_data');
  assert.equal(old.done_count, 3);
  assert.equal(old.done_book_count, 1);
  assert.equal(old.total_read_word_count, 71);
  assert.equal(old.total_read_minutes, 4);
  assert.equal(old.today_read_words_count, 0);
  assert.equal(old.total_read_days, 2);
  const feb = await api('user_stat_detail/month?start_date=2024-02-01');
  assert.equal(feb.total_read_words, 21);
  assert.equal(feb.total_read_minutes, 3);
  assert.equal(feb.read_days_infos.at(-1).is_daka, true);
  const march = await api('user_stat_detail/month?start_date=2024-03-01');
  assert.equal(march.total_read_minutes, 1);
  assert.equal(march.total_read_words, 7);
  const first = await api('get_article_data?article_id=1001');
  assert.equal(first.user_read_info.first_done_at, '2024-02-29 23:59:59');
  assert.equal(first.user_read_info.user_answers[0].problem_index, 2);
  assert.deepEqual(first.book.read_done_article_ids, [1001, 1002, 1003]);
  assert.equal((await api('get_article_data?article_id=1002')).user_read_info.first_done_at, '');
  await api('submit_article_done', { article_id: 1001 });
  const time = await api('update_reading_time', { article_id: 1001, reading_time: 60000 });
  assert.equal(time.extra_info.dailyRead, '0');
  await start();
  assert.deepEqual(await api('user_stat_detail/month?start_date=2024-02-01'), feb);
  assert.equal((await api('book_done_summary?bookId=101')).readDays, 3);
  const current = await api('user_stat_data');
  assert.equal(current.total_read_minutes, 5);
  assert.equal(current.total_read_days, 3);
  assert.equal(current.today_read_words_count, 0);
  assert.equal(current.total_read_word_count, 71);
  assert.equal(current.done_count, 3);
});

test('invalid legacy dates retain lifetime totals without creating a calendar day', async (t) => {
  const { api, start } = await setupLegacy(t, async (pool) => {
    await pool.query(`
      CREATE TABLE books (id INTEGER PRIMARY KEY, data JSONB);
      INSERT INTO books VALUES (101, '{"id":101}');
      CREATE TABLE articles (id INTEGER PRIMARY KEY, book_id INTEGER, chapter INTEGER, data JSONB);
      INSERT INTO articles VALUES (1001, 101, 1, '{"id":1001,"book_id":101,"chapter":1,"words_count":75}');
      CREATE TABLE article_progress (
        article_id INTEGER PRIMARY KEY, read_msec INTEGER NOT NULL DEFAULT 0, is_done INTEGER NOT NULL DEFAULT 0,
        answers JSONB, word_searched_count INTEGER NOT NULL DEFAULT 0, updated_at TEXT
      );
      INSERT INTO article_progress VALUES (1001, 120000, 1, NULL, 0, '2025-02-30 01:02:03');`);
  });
  const before = await api('user_stat_data');
  assert.equal(before.done_count, 1);
  assert.equal(before.total_read_minutes, 2);
  assert.equal(before.total_read_word_count, 75);
  assert.equal(before.total_read_days, 0);
  assert.deepEqual(before.read_days_infos, []);
  await start();
  assert.deepEqual(await api('user_stat_data'), before);
  await api('update_reading_time', { article_id: 1001, reading_time: 60000 });
  const after = await api('user_stat_data');
  assert.equal(after.total_read_minutes, 3);
  assert.equal(after.total_read_days, 1);
  assert.equal(after.today_read_words_count, 0);
});

test('batch cancellation counts only deleted words in the requested source', async (t) => {
  const { api } = await setup(t);
  const list = async (type) => (await api('collect_words/list?source_type=' + type)).items;
  for (const [source_type, word] of [['reading', 'hair'], ['reading', 'gift'], ['video', 'gift']]) {
    await api('collect_words/add', { source_type, word });
  }
  const [first, second] = await list('reading');
  const other = await list('video');
  const input = { source_type: 'reading', collect_ids: [first.id, second.id, first.id, other[0].id] };
  assert.equal((await api('collect_words/batch_cancel', input)).deleted_count, 2);
  assert.equal((await api('collect_words/batch_cancel', input)).deleted_count, 0);
  assert.deepEqual(await list('reading'), []);
  assert.deepEqual(await list('video'), other);
});

test('weekly and monthly charts use calendar boundaries, previous periods and check-in streaks', async (t) => {
  const { api, pool } = await setup(t);
  await pool.query(`
    INSERT INTO reading_daily VALUES
      ('2024-12-29', 1001, 420000), ('2024-12-30', 1001, 360000),
      ('2024-12-31', 1001, 180000), ('2025-01-01', 1001, 300000),
      ('2025-01-02', 1001, 10000), ('2025-01-03', 1001, 240000);
    INSERT INTO article_progress (article_id, read_msec, is_done, first_done_at, done_words)
    SELECT 1001, sum(read_msec), 1, '2025-01-01 00:02:00', 41 FROM reading_daily;`);
  const week = await api('user_stat_detail/week?start_date=2025-01-05');
  assert.equal(week.cur_start_date, '2024-12-30');
  assert.equal(week.cur_end_date, '2025-01-05');
  assert.equal(week.pre_avg_read_minutes, 1);
  assert.equal(week.cur_avg_read_minutes, 2);
  assert.equal(week.total_read_minutes, 18);
  assert.equal(week.total_read_words, 41);
  assert.deepEqual(week.read_days_infos.map((d) => d.read_minutes), [6, 3, 5, 0, 4, 0, 0]);
  assert.deepEqual(week.read_days_infos.map((d) => d.is_daka), [true, true, true, false, true, false, false]);
  assert.equal((await api('user_stat_detail/month?start_date=2024-12-31')).total_read_minutes, 16);
  const january = await api('user_stat_detail/month?start_date=2025-01-01');
  assert.equal(january.total_read_words, 41);
  assert.equal(january.total_read_minutes, 9);
  assert.equal(january.read_days_infos.length, 31);
  const total = await api('user_stat_detail_total');
  assert.equal(total.max_continuous_days, 4);
  assert.equal(total.continuous_days, 0);
  assert.equal(total.total_read_minutes, 25);
  assert.equal(total.total_read_days, 6);
});

test('notes and underlines page independently and survive removal of their source chapters', async (t) => {
  const { api, pool } = await setup(t);
  const article = await api('get_article_data?article_id=1001');
  const [first, second] = article.article_info.content.paragraphs[0].sentences;
  const add = (sentence, content, comment_type) => api('add_note', {
    article_id: 1001, related_key: String(sentence.id), content, comment_type,
  });
  const earlier = await add(first, 'First note', 'note');
  const latest = await add(second, 'Second note', 'note');
  await add(second, '', 'line');
  const page = await api('get_my_notes?page_size=1');
  assert.equal(page.total_count, 2);
  assert.equal(page.page_over, false);
  assert.equal(page.user_comments[0].cid, latest.cid);
  assert.equal(page.related_sentences_detail[second.id].sentence, second.text);
  assert.equal((await api('get_my_notes?type=line')).total_count, 1);
  const next = await api('get_my_notes?page_size=1&last_comment_id=' + latest.cid);
  assert.equal(next.page_over, true);
  assert.equal(next.user_comments[0].cid, earlier.cid);
  const detail = () => api('get_note_detail?cid=' + earlier.cid);
  assert.equal((await detail()).quoteContent, first.text);
  await pool.query('DELETE FROM articles WHERE id = 1001');
  const retained = await api('get_my_notes');
  assert.equal(retained.total_count, 2);
  assert.equal(retained.related_sentences_detail[first.id].sentence, '');
  assert.equal((await detail()).content, 'First note');
  assert.equal((await detail()).quoteContent, '');
});

test('re-importing a small corpus preserves local progress and ignores imported reading flags', async (t) => {
  const { api, env, health, start } = await setup(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mint-test-corpus-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (file, value) => {
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, JSON.stringify(value));
  };
  const book = { book_id: 510, name: 'A short book', name_cn: '测试读本', grade: 500, reading_mode: 0 };
  write('catalog.json', [book]);
  write('bookscan/books_all.json', [book, { book_id: 511 }]);
  write('bookscan/info/510.json', { data: {
    ...book, last_read_article_id: 5102, read_done_article_ids: [5101, 5102], is_read_over: 1,
  } });
  write('bookscan/info/511.json', { data: { book_id: 511, name: 'Locked book' } });
  write('packages.json', [
    { pack_id: 94, name: 'Unavailable', books: [{ book_id: 511 }] },
    { pack_id: 95, name: 'Sample', books: [
      { book_id: 511 }, { ...book, user_read_percent: 100, is_read_over: 1 }, { book_id: 999 },
    ] },
  ]);
  for (const chapter of [1, 2]) {
    write(`raw/510/${chapter}.json`, { data: {
      id: 5100 + chapter, book, chapter, title: 'Part ' + chapter, article_type: 'article', words_count: 60,
      is_read_done: 1, user_read_info: { is_done: 1 },
    } });
  }
  const archive = (name, files) => {
    const zip = path.join(dir, name + '.zip');
    execFileSync('zip', ['-qr', zip, 'catalog.json', 'bookscan', 'packages.json', ...files], { cwd: dir });
    return zip;
  };
  const valid = archive('test', ['raw']);
  const importBooks = (zip = valid) => execFileSync(process.execPath, ['import_corpus.js', zip],
    { cwd: serverDir, env, stdio: 'pipe' });
  const demoNote = await api('add_note', { article_id: 1001, content: 'Keep this note' });
  importBooks();
  assert.equal((await health()).data_mode, 'corpus');
  assert.equal((await api('get_note_detail?cid=' + demoNote.cid)).content, 'Keep this note');
  const detail = () => api('get_book_info?book_id=510');
  assert.deepEqual((await detail()).read_done_article_ids, []);
  assert.equal((await detail()).last_read_article_id, 0);
  const list = (await api('get_books')).page_items;
  assert.equal(list.length, 1);
  assert.equal(list[0].article_id, 5101);
  assert.equal(list[0].is_read_over, 0);
  const article = await api('get_article_data?article_id=5101');
  assert.equal(article.is_read_done, 0);
  assert.equal(article.user_read_info.is_done, 0);
  const packs = await api('get_book_packages?page_size=1');
  assert.equal(packs.total, 1);
  assert.equal(packs.page_over, true);
  assert.deepEqual(packs.page_items[0].books.map((b) => b.book_id), [510]);
  assert.equal(packs.page_items[0].books[0].user_read_percent, 0);
  assert.equal(packs.page_items[0].books[0].is_read_over, 0);
  await api('add_bookshelf/books?collectable_id=510', {});
  await api('add_bookshelf/book_packages?collectable_id=95', {});
  await api('user_read_plan/add', { type: 'book', refId: 510 });
  await api('submit_article_done', { article_id: 5101 });
  await api('update_reading_time', { article_id: 5101, reading_time: 130000 });
  importBooks();
  await start();
  assert.deepEqual((await detail()).read_done_article_ids, [5101]);
  assert.equal((await api('get_books')).page_items[0].user_read_percent, 50);
  assert.equal((await api('search?keyword=short')).searchedBooks[0].last_read_article_id, 5101);
  assert.equal((await api('get_my_bookshelf')).page_items[0].read_percent, '50%');
  assert.equal((await api('get_article_data?article_id=5101')).user_read_info.read_msec, 130000);
  assert.equal((await api('user_stat_data')).total_read_word_count, 60);
  assert.equal((await api('user_read_plan/query_plan_cards'))[0].body.articleId, 5102);
  const pack = await api('get_book_package_info?pack_id=95');
  assert.equal(pack.books.length, 1);
  assert.equal(pack.books[0].user_read_percent, 50);
  const home = await api('home/get_article_collection', { book_package_ids: [94, 95, 96] });
  assert.deepEqual(home.map((item) => item.book_package_id), [95]);
  assert.deepEqual(home[0].book_list, pack.books);
  const shelf = await api('get_my_bookshelf_packages');
  assert.deepEqual(shelf.page_items[0].books_info.map((b) => b.read_percent), ['50%']);

  // The first invalid ZIP fails before import. The second has raw files but
  // cannot be identified as empty until after replacement has already begun.
  const original = await detail();
  write('bookscan/info/510.json', { data: { ...book, name: 'Failed import' } });
  assert.throws(() => importBooks(archive('no-raw', [])), /Incomplete corpus/);
  write('raw/510/1.json', { data: null });
  write('raw/510/2.json', { data: null });
  assert.throws(() => importBooks(archive('empty', ['raw'])), /no chapters matched/);
  await start();
  assert.deepEqual(await detail(), original);
  assert.equal((await api('user_stat_data')).total_read_minutes, 2);
});

test('parallel final chapters trigger one book summary and one daily card, with stable book order', async (t) => {
  const { api, start } = await setup(t);
  await api('update_reading_time', { article_id: 1001, reading_time: 120000 });
  const finish = (id) => api('submit_article_done', { article_id: id });
  const results = await Promise.all([1001, 1002, 1002, 1001].map(finish));
  assert.equal(results.filter((r) => r.extra_info.bookDone === '1').length, 1);
  assert.equal(results.filter((r) => r.extra_info.dailyDone === '1').length, 1);
  assert.equal((await api('book_done_summary?book_id=101')).finished, 1);
  const calendar = await api('get_continuous_detail');
  assert.equal(calendar.continuous_days, 1);
  assert.equal(calendar.daily_infos.filter((day) => day.daka_status === 1).length, 1);
  await start();
  assert.deepEqual((await finish(1001)).extra_info, { bookDone: '0', dailyDone: '0' });
  const secondBook = await api('get_book_info?book_id=102');
  const more = await Promise.all(secondBook.chapter_simple_info.map((chapter) => finish(chapter.chapter_id)));
  assert.equal(more.filter((r) => r.extra_info.bookDone === '1').length, 1);
  assert.ok(more.every((r) => r.extra_info.dailyDone === '0'));
  assert.equal((await api('book_done_summary?book_id=102')).finished, 2);
  assert.equal((await api('book_done_summary?book_id=101')).finished, 1);
});

test('a corpus-sized catalog keeps history and daily cursors stable', async (t) => {
  const { api, pool } = await setup(t);
  await pool.query(`
    INSERT INTO meta VALUES ('corpus', 'generated');
    INSERT INTO books (id, data)
      SELECT id, jsonb_build_object('id', id, 'book_id', id, 'name', 'Book ' || id,
        'readable', id <= 5836, 'grade', 500, 'tags', jsonb_build_array('fiction'))
      FROM generate_series(5001, 5950) id;
    INSERT INTO articles (id, book_id, chapter, data)
      SELECT id, 5001 + id % 836, id / 836,
             jsonb_build_object('id', id, 'book_id', 5001 + id % 836, 'title', 'Story ' || id,
               'article_type', 'article', 'words_count', 100, 'article_info', repeat('x', 4096))
      FROM generate_series(20001, 28575) id;`);
  for (const id of [20001, 26437, 28575]) await api('submit_article_done', { article_id: id });
  const start = performance.now();
  const history = await api('get_my_done_articles?page_size=2');
  const between = performance.now();
  const daily = await api('get_daily_list?page_size=3');
  t.diagnostic(`Generated 8,575 articles. History ${(between - start).toFixed()} ms, daily ${(performance.now() - between).toFixed()} ms`);
  assert.equal(history.total_count, 3);
  assert.equal(history.page_over, false);
  assert.deepEqual(history.page_items.map((a) => a.article_id), [28575, 26437]);
  assert.deepEqual(daily.page_items.map((a) => a.article_id), [28575, 28574, 28573]);
  assert.deepEqual(daily.page_items.map((a) => a.is_read_done), [1, 0, 0]);
  assert.ok(daily.page_items.every((item) => !('article_info' in item)));
  const next = await api('get_my_done_articles?page_size=2&last_done_article_id=26437');
  assert.equal(next.page_over, true);
  assert.equal(next.total_count, 3);
  assert.deepEqual(next.page_items.map((a) => a.article_id), [20001]);
  await api('home/switch_mint_daily_level', { read_level: 'L5' });
  const homeStart = performance.now();
  const home = await api('home/today_commend');
  t.diagnostic(`Daily recommendation ${(performance.now() - homeStart).toFixed()} ms`);
  assert.equal(home.today_article[0].grade, 500);
  const late = await api('get_all_articles?keyword=story%2020001');
  assert.deepEqual(late.page_items.map((item) => item.article_id), [20001]);
  const firstMatches = await api('get_all_articles?keyword=story%202000&page_size=2');
  assert.deepEqual(firstMatches.page_items.map((item) => item.article_id), [20009, 20008]);
  const moreMatches = await api('get_all_articles?keyword=story%202000&page_size=2&last_article_id=20008');
  assert.deepEqual(moreMatches.page_items.map((item) => item.article_id), [20007, 20006]);
});

test('article lists and briefs filter unavailable chapters and agree on completion and tags', async (t) => {
  const { api, pool } = await setup(t);
  await pool.query(`
    UPDATE articles SET data = data || '{"tags":["sample"], "audio_list":{"en":"sample"}}' WHERE id = 1001;
    UPDATE books SET data = data || '{"readable":false}' WHERE id = 102;`);
  await api('submit_article_done', { article_id: 1001 });
  const articles = await api('get_all_articles?grades=600&tag_ids=sample');
  assert.deepEqual(articles.page_items.map((item) => item.article_id), [1001]);
  assert.equal(articles.page_items[0].is_read_done, 1);
  const tag = encodeURIComponent('爱情');
  assert.equal((await api('get_all_articles?tag_ids=' + tag)).page_items.length, 2);
  assert.equal((await api('get_all_articles?grades=400&tag_ids=sample')).page_items.length, 0);
  const briefs = await api('home/get_article_briefs', { article_ids: [1002, 1001, 1003, 0, 999999] });
  assert.deepEqual(briefs.map((a) => a.article_id), [1002, 1001]);
  assert.deepEqual(briefs.map((a) => a.is_read_done), [0, 1]);
  const audio = await api('get_daily_audio_list?last_article_id=1002&page_size=1');
  assert.equal(audio.page_items[0].article_id, 1001);
  assert.deepEqual(audio.page_items[0].audio_list, { en: 'sample' });
  const daily = await api('get_daily_list');
  assert.equal(audio.total_count, daily.page_items.length);
  assert.ok(daily.page_items.every((item) => item.book_id !== 102 && item.article_type !== 'interactive_version'));
});

test('book plans resume unfinished chapters, advance after completion and support top/remove', async (t) => {
  const { api } = await setup(t);
  const check = (id) => api('user_read_plan/check', { type: 'book', refId: id });
  const cards = () => api('user_read_plan/query_plan_cards');
  assert.equal(await check(101), false);
  await api('user_read_plan/add', { type: 'book', refId: 101 });
  await api('user_read_plan/add', { type: 'book', refId: '101' });
  assert.equal(await check(101), true);
  assert.equal(await check(102), false);
  const original = await cards();
  assert.equal(original.length, 1);
  const first = original[0];
  assert.equal(first.body.bookId, 101);
  assert.equal(first.body.articleId, 1001);
  assert.equal(first.body.chapterCount, 2);
  assert.equal(first.body.readChapterCount, 0);
  assert.equal(first.body.bookDone, false);
  assert.match(first.body.coverImg, /^\/h5\/static\//);
  await api('update_reading_time', { article_id: 1002, reading_time: 10000 });
  assert.equal((await cards())[0].body.articleId, 1002);
  await api('submit_article_done', { article_id: 1002 });
  const next = (await cards())[0].body;
  assert.equal(next.articleId, 1001);
  assert.equal(next.articleChapter, 1);
  assert.equal(next.readChapterCount, 1);
  await api('submit_article_done', { article_id: 1001 });
  assert.equal((await cards())[0].body.bookDone, true);
  await api('user_read_plan/add', { type: 'book', refId: 102 });
  const second = (await cards())[0];
  await api('user_read_plan/top?planCardId=' + second.id, {});
  await api('user_read_plan/top?planCardId=' + first.id, {});
  assert.equal((await api('user_read_plan/bar_data')).cards[0].id, first.id);
  await api('user_read_plan/remove?planCardId=' + first.id, {});
  assert.equal(await check(101), false);
  assert.equal((await cards())[0].body.bookId, 102);
});

test('daily subscription works without a refId and shares home level and progress across restarts', async (t) => {
  const { api, start } = await setup(t);
  const check = () => api('user_read_plan/check', { type: 'daily' });
  assert.equal(await check(), false);
  await api('user_read_plan/add', { type: 'daily' });
  await api('user_read_plan/add', { type: 'daily' });
  assert.equal(await check(), true);
  const cards = () => api('user_read_plan/query_plan_cards');
  assert.equal((await cards()).length, 1);
  await api('home/switch_mint_daily_level', { read_level: 'l5' });
  const home = await api('home/today_commend');
  assert.equal(home.cur_mint_daily_level, 'L5');
  assert.equal(home.today_article[0].grade, 500);
  const id = home.today_article[0].article_id;
  assert.equal((await cards())[0].body.articleId, id);
  assert.equal((await cards())[0].body.readStatus, -1);
  await api('update_reading_time', { article_id: id, reading_time: 1000 });
  assert.equal((await cards())[0].body.readStatus, 0);
  await api('submit_article_done', { article_id: id });
  await start();
  assert.equal((await api('get_user_info')).word_level, 'L5');
  assert.equal((await api('get_survey_result')).read_level, 'L5');
  assert.equal((await api('home/today_commend')).today_article[0].is_read_done, 1);
  assert.equal((await cards())[0].body.readStatus, 1);
  await api('home/switch_mint_daily_level', { read_level: 'L6' });
  const card = (await cards())[0];
  assert.equal(card.body.cur_mint_daily_level, 'L6');
  assert.equal(card.body.grade, 600);
  assert.notEqual(card.body.articleId, id);
  await api('user_read_plan/remove?planCardId=' + card.id, {});
  assert.equal(await check(), false);
});

test('local midnight rotates the home and plan together, resets check-in and preserves the streak', async (t) => {
  const { api, start } = await setup(t);
  await api('user_read_plan/add', { type: 'daily' });
  await api('home/switch_mint_daily_level', { read_level: 'L7' });
  const home = async () => (await api('home/today_commend')).today_article[0];
  const plan = async () => (await api('user_read_plan/query_plan_cards'))[0].body;
  const read = (id, ms) => api('update_reading_time', { article_id: id, reading_time: ms });
  const finish = (id) => api('submit_article_done', { article_id: id });

  // The two timestamps fall on the same UTC day, but different Shanghai dates.
  await start('2025-12-31T15:59:59Z');
  const first = await home();
  assert.equal(first.grade, 600);
  assert.equal((await plan()).date, '2025-12-31');
  assert.equal((await read(first.article_id, 120000)).extra_info.dailyRead, '1');
  assert.equal((await finish(first.article_id)).extra_info.dailyDone, '1');
  assert.equal((await home()).article_id, first.article_id);
  assert.equal((await plan()).readStatus, 1);

  await start('2025-12-31T16:00:01Z');
  const second = await home();
  assert.notEqual(second.article_id, first.article_id);
  assert.equal((await plan()).articleId, second.article_id);
  assert.equal((await plan()).readStatus, -1);
  assert.equal((await plan()).date, '2026-01-01');
  assert.equal((await api('home/daily_quote')).online_date, '2026-01-01');
  assert.equal((await api('check_last_continuous')).is_today_done, false);
  assert.equal((await api('check_last_continuous')).continuous_days, 1);
  assert.equal((await read(first.article_id, 30000)).extra_info.dailyRead, '0');
  assert.equal((await finish(first.article_id)).extra_info.dailyDone, '0');
  assert.equal((await api('user_stat_data')).today_read_words_count, 0);
  assert.equal((await read(second.article_id, 90000)).extra_info.dailyRead, '1');
  assert.deepEqual((await finish(second.article_id)).extra_info, { bookDone: '1', dailyDone: '1' });
  const stats = await api('user_stat_data');
  assert.equal(stats.total_read_days, 2);
  assert.equal(stats.total_read_minutes, 4);
  assert.equal(stats.continuous_days, 2);
  assert.equal(stats.today_read_words_count, second.words_count);
  assert.equal(stats.total_read_word_count, first.words_count + second.words_count);
  const january = await api('user_stat_detail/month');
  assert.equal(january.total_read_minutes, 2);
  assert.equal(january.read_days_infos[0].read_words, second.words_count);

  await start('2026-01-03T04:00:00Z');
  const afterGap = await api('user_stat_data');
  assert.equal(afterGap.continuous_days, 0);
  assert.equal(afterGap.max_continuous_days, 2);
});
