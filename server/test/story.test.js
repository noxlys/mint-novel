'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setup, setupLegacy, serverDir } = require('./support');
const { buildStory } = require('../seed');

const story = 'interactive_story/';
const bookId = 201;
const articleId = 3001;
const first = 42725;
const choice = 42726;
const steady = 42727;
const signal = 42728;

function reader({ api, request }, worker = 0) {
  const call = (endpoint, input) => api(story + endpoint, input, worker);
  return {
    call,
    async error(endpoint, input, code) {
      const response = await request(story + endpoint, input, worker);
      const value = await response.json();
      assert.equal(value.code, code, endpoint + ': ' + value.message);
    },
    list: () => call('version_list?bookId=201'),
    path: (version = 1, id = articleId) => call('path_detail?articleId=' + id + '&versionId=' + version),
    current: (version = 1) => call('current_run_state?bookId=201&versionId=' + version),
    endings: (version = 1) => call('story_endings?bookId=201&versionId=' + version),
    open: () => call('record_node', { articleId, versionId: 1, fromPageId: 0, attributeStates: {}, content: '' }),
    step: (fromPageId, toPageId, extra = {}) =>
      call('record_node', { articleId, versionId: 1, fromPageId, toPageId, content: '', ...extra }),
    replay: (extra = {}) => call('replay', {
      articleId, versionId: 1, fromPageId: choice, toPageId: signal, content: '1', replayComponentId: 100004, ...extra,
    }),
  };
}

async function original(r) {
  await r.open();
  await r.step(first, choice);
  await r.step(choice, steady, { content: '0', attributeStates: { capacities: [{ id: 'lamp', currentValue: 1 }] } });
  await r.step(steady, null, { isStoryEnd: true, storyEndKey: '100003', endingContent: { titleCn: 'Do not trust this title' } });
}

test('demo pages resume after restart, preserve the zero option and unlock only the actual ending', async (t) => {
  const app = await setup(t);
  const r = reader(app);
  const article = await app.api('get_article_data?article_id=3001');
  const pages = article.article_info.pages;
  const options = pages[1].items.find((item) => item.selectData).selectData.options;
  assert.deepEqual(options.map((item) => item.nextPage), [steady, signal]);
  assert.equal(article.sku_lesson_id, pages[0].lessonId);
  assert.deepEqual((await r.list()).versions[0].paths, []);
  assert.equal((await r.list()).versions[0].resumeArticleId, null);
  assert.equal((await r.path()).storyPath.hasProgress, false);
  assert.deepEqual(await r.endings(), { endings: [], outcomesTotalNumber: 2, currentRunStoryEndKey: null });
  assert.equal((await r.path()).storyEntry.targetPageId, first);
  await r.open();
  assert.deepEqual((await r.path()).pathNodes, []);
  assert.equal((await r.path()).storyPath.hasProgress, true);
  await r.step(first, choice);
  const before = await r.path();
  assert.equal(before.pathNodes.at(-1).toPageId, choice);
  assert.equal(before.storyPath.isComplete, false);
  assert.equal((await app.api('get_book_info?book_id=201')).last_read_article_id, articleId);
  await app.start();
  await r.open();
  assert.deepEqual(await r.path(), before);
  await original(r);
  const path = await r.path();
  assert.deepEqual(path.pathNodes.map((n) => n.fromPageId), [first, choice, steady]);
  assert.equal(path.pathNodes[1].content, '0');
  assert.equal(path.storyPath.isComplete, true);
  assert.equal((await r.list()).versions[0].paths[0].isComplete, true);
  const endings = await r.endings();
  assert.equal(endings.endings.length, 1);
  assert.equal(endings.endings[0].endingContent.titleCn, '灯亮着');
  assert.equal(endings.currentRunStoryEndKey, '100003');
  assert.deepEqual(await r.current(), { isEnded: true, endingChapter: 1, endingArticleId: articleId });
  const finish = () => app.api('submit_article_done', { article_id: articleId, book_id: bookId, result: '' });
  const results = await Promise.all([finish(), finish(), finish()]);
  assert.equal(results.filter((x) => x.extra_info.firstDone === '1').length, 1);
  assert.equal(results.filter((x) => x.extra_info.bookDone === '1').length, 1);
  assert.equal((await app.api('user_stat_data')).total_read_word_count, article.words_count);
});

test('replay keeps the original and an independent alternate version across restarts and retries', async (t) => {
  const app = await setup(t);
  const r = reader(app);
  await original(r);
  const previous = await r.path();
  assert.deepEqual(await r.replay(), { success: true, versionId: 2 });
  const list = await r.list();
  assert.equal(list.activeVersionId, 2);
  assert.deepEqual(list.versions.map((v) => v.originVersion), [true, false]);
  assert.deepEqual(list.versions.map((v) => v.paths[0].isComplete), [true, false]);
  const alternate = await r.path(2);
  assert.deepEqual(alternate.pathNodes.map((n) => n.toPageId), [choice, signal]);
  assert.equal(alternate.pathNodes[1].content, '1');
  assert.deepEqual(alternate.pathNodes[1].attributeStates, previous.pathNodes[1].attributeStates);
  assert.equal((await r.current(2)).isEnded, false);
  assert.equal((await r.endings(2)).currentRunStoryEndKey, null);
  await r.step(signal, null, { versionId: 2, isStoryEnd: true, storyEndKey: '100005' });
  await r.replay();
  assert.equal((await r.path(2)).storyPath.isComplete, true);
  await app.start();
  assert.deepEqual(await r.path(), previous);
  assert.equal((await r.endings(2)).currentRunStoryEndKey, '100005');
  assert.equal((await r.endings(1)).currentRunStoryEndKey, '100003');
  assert.deepEqual((await r.endings()).endings.map((e) => e.endingContent.titleCn), ['灯亮着', '海上的回信']);
  await r.call('switch_version?bookId=201&versionId=1', {});
  assert.equal((await r.list()).activeVersionId, 1);
  await app.api('/api/v1/interactive_fiction/switch_version', { book_id: bookId, version: 2 });
  assert.equal((await r.list()).activeVersionId, 2);
  await app.api('/api/v1/interactive_fiction/reshape', { book_id: bookId, from_page_id: choice, option_id: 0 });
  assert.equal((await r.path(2)).pathNodes.at(-1).toPageId, steady);
  assert.equal((await r.current(2)).isEnded, false);
  assert.deepEqual(await r.path(), previous);
});

test('concurrent out-of-order submissions are connected once and do not overwrite a branch', async (t) => {
  const app = await setup(t, null, 2);
  const a = reader(app);
  const b = reader(app, 1);
  await b.step(steady, null, { isStoryEnd: true, storyEndKey: '100003' });
  assert.equal((await a.current()).isEnded, false);
  assert.deepEqual((await a.path()).pathNodes, []);
  await Promise.all([a.open(), b.open(), a.step(first, choice), b.step(first, choice),
    a.step(choice, steady, { content: 0 }), b.step(choice, steady, { content: '0' })]);
  const route = await a.path();
  assert.deepEqual(route.pathNodes.map((n) => n.fromPageId), [first, choice, steady]);
  assert.equal(route.storyPath.isComplete, true);
  assert.equal((await b.endings()).endings.length, 1);
  await b.error('record_node', { articleId, fromPageId: choice, toPageId: signal, content: '1' }, 409);
  assert.deepEqual(await a.path(), route);
  await Promise.all([a.replay(), b.replay()]);
  assert.equal((await a.list()).versions.length, 2);
  assert.equal((await b.path(2)).pathNodes.length, 2);
});

test('character selection and custom names follow the active version', async (t) => {
  const app = await setup(t);
  const r = reader(app);
  const names = (v) => r.call('npc_custom_names?bookId=201&versionId=' + v);
  const npc = (v) => r.call('get_user_npc_play?bookId=201&versionId=' + v);
  const save = (id, nameEn) => r.call('npc_custom_name', { bookId, npcId: id, nameEn, nameZh: '灯塔' });
  await r.call('play_npc', { articleId: bookId, npcId: 11, versionId: 1 });
  await Promise.all([save(11, 'One'), save(12, 'Two')]);
  await original(r);
  await r.replay();
  assert.deepEqual(await npc(2), { npcId: 11 });
  assert.deepEqual(await names(1), await names(2));
  await r.call('play_npc', { articleId, npcId: 12, versionId: 2 });
  await save(11, 'Other');
  await app.start();
  assert.deepEqual(await npc(1), { npcId: 11 });
  assert.deepEqual(await npc(2), { npcId: 12 });
  assert.deepEqual((await names(1)).map((n) => n.nameEn), ['One', 'Two']);
  assert.deepEqual((await names(2)).map((n) => n.nameEn), ['Other', 'Two']);
});

test('invalid page, book, ending, version and replay requests cannot create phantom progress', async (t) => {
  const app = await setup(t);
  const r = reader(app);
  await r.error('record_node', { articleId, fromPageId: first, toPageId: 999 }, 400);
  await r.error('record_node', { articleId, fromPageId: first, toPageId: signal }, 400);
  await r.error('record_node', { articleId, fromPageId: first, toPageId: null }, 400);
  await r.error('record_node', { articleId, fromPageId: steady, toPageId: choice }, 400);
  await r.error('record_node', { articleId, fromPageId: first, toPageId: null, isStoryEnd: true, storyEndKey: '100003' }, 400);
  await r.error('record_node', { articleId, fromPageId: choice, content: '1', toPageId: steady }, 400);
  await r.error('record_node', { articleId: 1001, fromPageId: 0 }, 404);
  await r.error('record_node', { articleId: 1001, bookId, fromPageId: 0 }, 404);
  await r.error('replay', { articleId, fromPageId: choice, content: '1', toPageId: signal }, 409);
  await r.error('switch_version?bookId=201&versionId=2', {}, 404);
  await r.error('npc_custom_name', { bookId, npcId: 11, nameEn: '  ' }, 400);
  assert.equal((await r.list()).versions.length, 1);
  assert.deepEqual((await r.list()).versions[0].paths, []);
  assert.equal((await app.api('user_stat_data')).read_books_count, 0);
});

test('upgrading an old interactive book preserves chapter completion without inventing a route', async (t) => {
  const app = await setupLegacy(t, async (pool) => {
    await pool.query(`
      CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT);
      INSERT INTO kv VALUES ('read_done', '[3001,1001]');
      CREATE TABLE books (id INTEGER PRIMARY KEY, data JSONB NOT NULL);
      INSERT INTO books VALUES (201, '{"id":201,"reading_mode":1}'), (101, '{"id":101}');
      CREATE TABLE articles (id INTEGER PRIMARY KEY, book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, data JSONB NOT NULL);
      INSERT INTO articles VALUES (1001, 101, 1, '{"article_type":"article","words_count":20}');
    `);
    const old = buildStory({ legacy: true }).article;
    await pool.query('INSERT INTO articles VALUES (3001, 201, 1, $1), (3002, 201, 2, $2)',
      [old, { ...old, id: 3002, chapter: 2 }]);
  }, 2);
  const r = reader(app);
  await r.step(0, first, { articleId: 3002 });
  const before = (await r.list()).versions[0].paths;
  assert.deepEqual(before.map((p) => [p.articleId, p.isComplete]), [[3001, true], [3002, false]]);
  assert.equal(before[0].updatedAt, '');
  assert.deepEqual((await r.path()).pathNodes, []);
  assert.equal((await r.path()).storyPath.isComplete, true);
  assert.deepEqual((await r.endings()).endings, []);
  assert.equal((await r.current()).isEnded, false);
  await r.open();
  await r.step(first, choice);
  await app.start();
  assert.equal((await r.path()).storyPath.isComplete, true);
  assert.equal((await r.path()).pathNodes.length, 1);
  assert.equal((await app.pool.query('SELECT 1 FROM story_paths')).rowCount, 2);
  assert.equal((await app.api('submit_article_done', { article_id: articleId })).extra_info.firstDone, '0');
  assert.equal((await app.api('user_stat_data')).total_read_words, 440);
});

test('only untouched legacy demo content is upgraded to the two-choice story', async (t) => {
  const app = await setup(t);
  const old = buildStory({ legacy: true }).article;
  await app.pool.query('UPDATE articles SET data = $1 WHERE id = 3001', [old]);
  await app.pool.query("UPDATE books SET data = data || '{\"word_count\":420}' WHERE id = 201");
  await app.start();
  const updated = await app.api('get_article_data?article_id=3001');
  assert.equal(updated.article_info.pages.length, 4);
  assert.equal(updated.book.word_count, updated.words_count);
  await app.pool.query('UPDATE articles SET data = $1 WHERE id = 3001', [{ ...old, title_cn: '自定义版本' }]);
  await app.start();
  const custom = await app.api('get_article_data?article_id=3001');
  assert.equal(custom.article_info.pages.length, 3);
  assert.equal(custom.title_cn, '自定义版本');
});

test('story summary uses chapter activity and one culture card, including after re-reading', async (t) => {
  const app = await setup(t);
  const { api } = app;
  const r = reader(app);
  const summary = () => r.call('summary?articleId=3001&versionId=1');
  const cards = () => r.call('get_user_culture_cards?bookId=201');
  assert.deepEqual(await summary(), { cultureCardIds: [], wordCount: 0, lineCount: 0, starWordCount: 0, queryWordList: [] });
  assert.deepEqual(await cards(), [{ id: 6101, acquired: false, cardBody: null }]);
  const book = (await r.call('books')).books[0];
  assert.equal(book.reading_mode, 1);
  assert.equal(book.book_id, bookId);
  assert.ok(book.cover_img.startsWith('/h5/static/'));
  const article = await api('get_article_data?article_id=3001');
  const lookup = (word, id = articleId) => api('submit_query_word', { article_id: id, word });
  await Promise.all([lookup('Storm'), lookup('storm'), lookup('promise'), lookup('gift', 1001)]);
  await api('add_star_word', { article_id: articleId, word: 'promise', word_attr: JSON.stringify({ mean: '约定', exams: ['中考'] }) });
  await api('add_star_word', { article_id: 1001, word: 'gift' });
  await api('add_note', { article_id: articleId, comment_type: 'line', related_key: '7000000' });
  await api('add_note', { article_id: articleId, comment_type: 'note', content: 'My note' });
  await api('add_note', { article_id: 1001, comment_type: 'line' });
  await original(r);
  const finish = () => api('submit_article_done', { article_id: articleId });
  assert.equal((await finish()).extra_info.firstDone, '1');
  assert.equal((await finish()).extra_info.firstDone, '0');
  await app.start();
  const result = await summary();
  assert.equal(result.wordCount, article.words_count);
  assert.equal(result.lineCount, 1);
  assert.equal(result.starWordCount, 1);
  assert.deepEqual(result.cultureCardIds, [6101]);
  assert.deepEqual(result.queryWordList.map((item) => item.word).sort(), ['promise', 'storm']);
  const storm = result.queryWordList.find((item) => item.word === 'storm');
  const promise = result.queryWordList.find((item) => item.word === 'promise');
  assert.equal(storm.means[0].mean, '暴风雨');
  assert.ok(storm.accentUsa);
  assert.equal(promise.means[0].mean, '约定');
  assert.deepEqual(promise.exams, ['中考']);
  assert.equal((await api('get_article_read_result?articleId=3001')).read_stat.word_searched_count, 3);
  const unlocked = await cards();
  assert.equal(unlocked[0].acquired, true);
  const knowledge = await api('get_knowledge_cards?point_ids=6101');
  assert.deepEqual(knowledge[0].attrs, unlocked[0].cardBody);
  assert.deepEqual(await api('get_knowledge_cards?article_id=3001&point_ids=6101'), knowledge);
  assert.deepEqual(await api('get_knowledge_cards?article_id=1001&point_ids=6101'), []);
  assert.equal((await r.call('books')).books[0].is_read_over, 1);
});

function importedStory(t, env, { southEnding = 3011, fieldName = '船票' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mint-story-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (file, data) => {
    const dest = path.join(dir, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, JSON.stringify(data));
  };
  const book = { book_id: 902, reading_mode: 1, name: 'The Crossing', name_cn: '渡口' };
  write('catalog.json', [book]);
  write('bookscan/books_all.json', [book]);
  write('bookscan/info/902.json', { data: book });
  write('packages.json', []);
  const make = (chapter, pages, edges, cultureCards = []) => {
    const lessonId = 900 + chapter;
    write('raw/902/' + chapter + '.json', { data: {
      id: 8100 + chapter, chapter, book, sku_lesson_id: lessonId, title: 'Part ' + chapter,
      words_count: 100 + chapter, article_type: 'interactive_version',
      sku_chapter_attrs: chapter === 3 ? {
        capacityInformation: { capacitys: [{ id: 'tickets', label: fieldName, defaultNumer: 3 }] },
      } : undefined,
      article_info: {
        pages: pages.map(({ id, items = [] }) => ({ id, lessonId, items })),
        graphMap: {
          nodes: pages.map(({ id }, i) => ({ id, lessonId, pageIsChapterStartPoint: !i })),
          edges: edges.map(([source, target, lesson]) => ({ source, target, sourceLessonId: lessonId, targetLessonId: lesson })),
        }, cultureCards,
      },
    } });
  };
  const card = { id: 8801, cardBody: { title: '地名卡', bodyText: '渡口' } };
  make(1, [{ id: 101, items: [
    { id: 41, capacityList: [{ capacityId: 'tickets', triggerType: 'clickNext', capacityValue: -1 }] },
  ] }], [[101, 202, 902]], [card]);
  make(2, [{ id: 201 }, { id: 202, items: [{
    id: 55, type: 3, selectData: { options: [
      { nextPage: 203, nextPageItems: [902, 203], capacityList: [{ capacityId: 'distance', capacityValue: 4 }] },
      { nextPageItems: [903, 303], capacityList: [{ capacityId: 'distance', capacityValue: 6 }] },
    ] },
  }] }, { id: 203 }], [[202, 203, 902], [203, 301, 903]], [card, { id: 8802, attrs: { title: '天气卡' } }]);
  make(3, [
    { id: 301, items: [{ id: southEnding, comName: 'ending', titleCn: '南岸' }] },
    { id: 303, items: [{ id: 3031, comName: 'ending', titleCn: '北岸' }] },
  ], []);
  const zip = path.join(dir, 'story.zip');
  execFileSync('zip', ['-qr', zip, 'catalog.json', 'bookscan', 'packages.json', 'raw'], { cwd: dir });
  return () => execFileSync(process.execPath, ['import_corpus.js', zip], { cwd: serverDir, env, stdio: 'pipe' });
}

const transfer = {
  bookId: 902, versionId: 1, articleId: 8101, sourcePageId: 101, sourceType: 'PAGE_NEXT',
  trigger_key: '101', targetLessonId: 902, targetPageId: 202,
};
const fork = { articleId: 8102, versionId: 1, fromPageId: 202, toPageId: 0, content: '1', replayComponentId: 55 };
async function reachFork(r) {
  await r.step(101, null, { articleId: 8101 });
  await r.call('record_jump_entry', transfer);
  await r.step(202, 203, { articleId: 8102, content: '0' });
}

test('imported stories keep chapter entries and earlier paths when replaying a cross-chapter choice', async (t) => {
  const app = await setup(t);
  const r = reader(app);
  const reload = importedStory(t, app.env);
  reload();
  const list = () => r.call('version_list?bookId=902');
  const cards = () => r.call('get_user_culture_cards?bookId=902');
  const finish = (id) => app.api('submit_article_done', { article_id: id });
  await reachFork(r);
  await r.call('record_jump_entry', transfer);
  assert.equal((await r.path(1, 8102)).storyEntry.targetPageId, 202);
  assert.equal((await r.path(1, 8102)).pathNodes[0].fromPageId, 202);
  assert.deepEqual((await cards()).map((card) => card.acquired), [false, false]);
  await finish(8101);
  assert.deepEqual((await cards()).map((card) => card.acquired), [true, false]);
  await r.step(203, null, { articleId: 8102 });
  await finish(8102);
  await r.step(301, null, { articleId: 8103, isStoryEnd: true, storyEndKey: '3011' });
  await finish(8103);
  const knowledge = await app.api('get_knowledge_cards?article_id=8102&point_ids=8802,8801');
  assert.deepEqual(knowledge.map((card) => card.attrs.title), ['天气卡', '地名卡']);
  assert.deepEqual(knowledge[0].attrs.shadeImgs, []);
  assert.deepEqual((await cards()).map((card) => card.acquired), [true, true]);
  // When a local fallback exists H5 can send it alongside a cross-chapter choice.
  await r.replay({ ...fork, toPageId: 203 });
  const alternate = (await list()).versions[1];
  assert.deepEqual(alternate.paths.map((path) => [path.articleId, path.isComplete]), [[8101, true], [8102, true], [8103, false]]);
  assert.equal((await r.path(2, 8102)).storyEntry.targetPageId, 202);
  assert.equal((await r.path(2, 8103)).storyEntry.targetPageId, 303);
  assert.deepEqual((await r.path(2, 8103)).pathNodes, []);
  assert.equal((await r.path(1, 8103)).storyEntry.targetPageId, 301);
  await r.call('record_jump_entry', {
    bookId: 902, versionId: 2, articleId: 8102, sourcePageId: 202, sourceType: 'OPTION_SELECT',
    trigger_key: '202:55:1', targetLessonId: 903, targetPageId: 303,
  });
  await r.step(303, null, { articleId: 8103, versionId: 2, isStoryEnd: true, storyEndKey: '3031' });
  assert.equal((await finish(8103)).extra_info.firstDone, '0');
  reload();
  await app.start();
  assert.equal((await list()).activeVersionId, 2);
  assert.equal((await r.path(2, 8103)).pathNodes[0].fromPageId, 303);
  assert.equal((await r.call('story_endings?bookId=902&versionId=1')).currentRunStoryEndKey, '3011');
  assert.equal((await r.call('story_endings?bookId=902&versionId=2')).currentRunStoryEndKey, '3031');
  assert.equal((await app.api('user_stat_data')).total_read_words, 306);
  await r.replay({ ...fork, versionId: 2, toPageId: 203, content: '0' });
  assert.deepEqual((await list()).versions[1].paths.map((p) => p.articleId), [8101, 8102]);
  assert.equal((await r.path(1, 8103)).storyPath.isComplete, true);
});

test('invalid jumps and missing replay targets roll back without changing the active story', async (t) => {
  const app = await setup(t);
  const r = reader(app);
  importedStory(t, app.env)();
  await reachFork(r);
  const originalPath = await r.path(1, 8102);
  await r.error('record_jump_entry', { ...transfer, targetPageId: 201 }, 400);
  await app.pool.query('DELETE FROM articles WHERE id = 8103');
  await r.error('replay', fork, 404);
  const list = await r.call('version_list?bookId=902');
  assert.equal(list.activeVersionId, 1);
  assert.equal(list.versions.length, 1);
  assert.deepEqual(await r.path(1, 8102), originalPath);
  assert.equal((await app.pool.query('SELECT * FROM story_paths WHERE version_id=2')).rowCount, 0);
});

test('refreshing one changed ending keeps another reader’s save for the same chapter intact', async (t) => {
  const app = await setup(t);
  const { token } = await app.session();
  const a = reader(app);
  const b = reader({ api: (action, input) => app.api(action, input, 0, token) });
  const original = importedStory(t, app.env);
  const revision = importedStory(t, app.env, { southEnding: 3012 });
  original();
  await reachFork(a);
  await a.step(203, null, { articleId: 8102 });
  await a.step(301, null, { articleId: 8103, storyEndKey: '3011' });
  const advance = (articleId, fromPageId, option = {}) => b.call('record_node', {
    mode: 'advance', bookId: 902, versionId: 1, articleId, fromPageId, ...option,
  });
  await advance(8101, 101);
  const jump = await advance(8102, 202, { content: '1', replayComponentId: 55 });
  assert.equal(jump.nextPageId, 303);
  await advance(jump.nextArticleId, jump.nextPageId);
  const ending = async (r) => (await r.call('story_endings?bookId=902')).currentRunStoryEndKey;
  assert.equal(await ending(a), '3011');
  assert.equal(await ending(b), '3031');
  revision();
  assert.equal(await ending(a), null);
  assert.equal(await ending(b), '3031');
  assert.equal((await b.path(1, 8103)).storyPath.isComplete, true);
  original();
  assert.equal(await ending(a), '3011');
  assert.equal(await ending(b), '3031');
});

test('a revised ending stays locked until visited and an earlier edition can still be restored', async (t) => {
  const app = await setup(t);
  const r = reader(app);
  const old = importedStory(t, app.env);
  const revised = importedStory(t, app.env, { southEnding: 3012 });
  const endings = () => r.call('story_endings?bookId=902');
  const current = () => r.call('current_run_state?bookId=902');
  old();
  await reachFork(r);
  await r.step(203, null, { articleId: 8102 });
  await r.step(301, null, { articleId: 8103, storyEndKey: '3011' });
  const original = await r.path(1, 8103);
  assert.equal((await current()).isEnded, true);
  revised();
  assert.equal((await current()).isEnded, false);
  assert.deepEqual(await endings(), { outcomesTotalNumber: 2, currentRunStoryEndKey: null, endings: [] });
  assert.equal((await r.path(1, 8103)).storyPath.isComplete, false);
  assert.deepEqual((await r.path(1, 8103)).pathNodes, []);
  assert.equal((await r.path(1, 8102)).storyEntry.targetPageId, 202);
  old();
  assert.deepEqual(await r.path(1, 8103), original);
  assert.equal((await endings()).currentRunStoryEndKey, '3011');
  revised();
  await r.step(301, null, { articleId: 8103, storyEndKey: '3012' });
  assert.equal((await endings()).currentRunStoryEndKey, '3012');
  assert.deepEqual((await endings()).endings.map((e) => e.storyEndKey), ['3012']);
});

test('imported rules merge late definitions and bare IDs and retain only pre-choice values on replay', async (t) => {
  const app = await setup(t, null, 2);
  const r = reader(app);
  importedStory(t, app.env)();
  const capacities = async (versionId) => {
    const result = await r.call('book_capacities?bookId=902&versionId=' + versionId);
    return Object.fromEntries(result.capacities.map((item) => [item.capacityId, item]));
  };
  const initial = await capacities(1);
  assert.equal(initial.tickets.label, '船票');
  assert.equal(initial.tickets.defaultNumer, 3);
  assert.equal(initial.distance.label, 'distance');
  assert.equal(initial.distance.defaultNumer, 0);
  await r.call('capacity_change', {
    bookId: 902, articleId: 8101, versionId: 1, pageId: 101, triggerType: 'CLICK_NEXT',
    triggerId: '101:41', changes: [{ capacityId: 'tickets', changeValue: -1 }],
  });
  const choose = (versionId, index, changeValue) => r.call('capacity_change', {
    bookId: 902, articleId: 8102, versionId, pageId: 202, triggerType: 'OPTION_SELECT',
    triggerId: '202:55:' + index, changes: [{ capacityId: 'distance', changeValue }],
  });
  await r.step(101, null, { articleId: 8101 });
  await r.call('record_jump_entry', transfer);
  await choose(1, 0, 4);
  await r.step(202, 203, { articleId: 8102, content: '0' });
  await r.replay(fork);
  assert.equal((await capacities(2)).tickets.totalValue, 2);
  assert.equal((await capacities(2)).distance.activated, false);
  await choose(2, 1, 6);
  importedStory(t, app.env, { fieldName: '剩余船票' })();
  await app.start();
  assert.equal((await capacities(2)).tickets.label, '剩余船票');
  assert.equal((await capacities(1)).distance.totalValue, 4);
  assert.equal((await capacities(2)).distance.totalValue, 6);
  // A corpus from before rule extraction is upgraded lazily on first use.
  await app.pool.query("DELETE FROM meta WHERE key = 'story_rules:v1:902'");
  const expected = await Promise.all([capacities(1), reader(app, 1).call('book_tasks?bookId=902')]);
  assert.equal(expected[0].tickets.totalValue, 2);
  assert.equal((await app.pool.query("SELECT 1 FROM meta WHERE key = 'story_rules:v1:902'")).rowCount, 1);
});

test('native cross-chapter saves resolve article IDs and roll back if a destination is missing', async (t) => {
  const app = await setup(t);
  const reload = importedStory(t, app.env);
  reload();
  const step = (articleId, fromPageId, option = {}) => ({
    mode: 'advance', articleId, bookId: 902, versionId: 1, fromPageId, ...option,
  });
  const advance = (...args) => app.api(story + 'record_node', step(...args));
  const path = (id) => app.api(story + 'path_detail?articleId=' + id);
  const latest = async () => (await app.api(story + 'version_list?bookId=902')).versions[0].resumeArticleId;
  const next = await advance(8101, 101);
  assert.equal(next.nextArticleId, 8102);
  assert.equal(next.nextPageId, 202);
  assert.deepEqual(await advance(8101, 101), next);
  assert.equal((await path(8102)).storyPath.resumePageId, 202);
  assert.equal((await path(8102)).storyPath.hasProgress, true);
  assert.equal(await latest(), 8102);
  const option = { content: '1', replayComponentId: 55 };
  await app.pool.query('UPDATE articles SET data = data - $1::text WHERE id = 8103', ['article_info']);
  await reader(app).error('record_node', step(8102, 202, option), 404);
  assert.deepEqual((await path(8102)).pathNodes, []);
  assert.equal(await latest(), 8102);
  assert.equal((await app.api('user_stat_data')).done_count, 1);
  reload();
  const last = await advance(8102, 202, option);
  assert.equal(last.nextArticleId, 8103);
  assert.equal(last.nextPageId, 303);
  assert.equal((await path(8103)).storyEntry.targetPageId, 303);
  assert.equal(await latest(), 8103);
  await advance(8103, 303);
  const { capacities } = await app.api(story + 'book_capacities?bookId=902');
  assert.equal(capacities.find((c) => c.capacityId === 'distance').totalValue, 6);
  assert.equal((await app.api('user_stat_data')).done_count, 3);
});
