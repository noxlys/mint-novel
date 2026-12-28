'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setup } = require('./support');

test('existing demo readers get the sample quiz without replacing modified chapters', async (t) => {
  const { api, pool, start } = await setup(t);
  const article = () => api('get_article_data?article_id=1001');
  await api('submit_article_done', { article_id: 1001 });
  await pool.query("UPDATE articles SET data = jsonb_set(data, '{problem_info}', 'null') WHERE id = 1001");
  await start();
  assert.equal((await article()).problem_info.content.questions.length, 2);
  assert.equal((await article()).user_read_info.is_done, 1);
  await pool.query('UPDATE articles SET data = data || $1::jsonb WHERE id = 1001',
    [{ title: 'Custom lesson', problem_info: null }]);
  await start();
  assert.equal((await article()).title, 'Custom lesson');
  assert.equal((await article()).problem_info, null);
});

test('Android and web-v2 submit question IDs, H5 reads indexed answers after restart', async (t) => {
  const { api, request, start } = await setup(t);
  const article = () => api('get_article_data?article_id=1001');
  const quiz = (await article()).problem_info.content.questions;
  const [first, second] = quiz.map(({ id }) => id);
  const submit = (answers) => api('submit_article_answer', { article_id: 1001, answers });
  await submit([{ id: second, answer: 0 }, { id: first, answer: 0 }]);
  const expected = [
    { problem_index: 0, problem_answer: 0, problem_result: 1 },
    { problem_index: 1, problem_answer: 0, problem_result: 0 },
  ];
  for (const answers of [[], {}, [null], [{ id: first, answer: 2 }], [{ id: -1, answer: 0 }],
    [{ id: first, answer: 1 }, { id: second, answer: -1 }],
    [{ id: first, answer: 0 }, { id: first, answer: 1 }]]) {
    const res = await request('submit_article_answer', { article_id: 1001, answers });
    assert.equal((await res.json()).code, 400);
  }
  assert.deepEqual((await article()).user_read_info.user_answers, expected);
  await Promise.all([
    submit([{ id: second, answer: 1 }]),
    api('submit_article_answer', { article_id: 1001, problem_index: 0, problem_answer: 1, problem_result: 0 }),
  ]);
  await start();
  assert.deepEqual((await article()).user_read_info.user_answers, [
    { problem_index: 0, problem_answer: 1, problem_result: 0 },
    { problem_index: 1, problem_answer: 1, problem_result: 1 },
  ]);
});

test('Android updates, bookshelf, chapter state, notes and word counters share one reader', async (t) => {
  const { api, request, start } = await setup(t);
  const version = await api('/api/app/version');
  assert.equal(version.apkUrl, '/apk');
  assert.equal((await request('/apk')).status, 404);
  const book = { book_id: 101, collectable_id: 101 };
  await api('add_bookshelf/books?book_id=101&collectable_id=101', book);
  const article = () => api('get_article_data?article_id=1001&book_id=101');
  assert.equal((await article()).book.is_in_bookshelf, true);
  assert.equal((await article()).is_in_bookshelf, false);
  await api('add_bookshelf/articles?collectable_id=1001', { collectable_id: 1001 });
  assert.equal((await article()).is_in_bookshelf, true);
  const { cid } = await api('add_note', { article_id: 1001, content: 'test', sentence_id: '1001' });
  await api('add_star_word', { word: 'gift', word_attr: JSON.stringify({ phonetic: 'gift' }) });
  for (let n = 0; n < 4; ++n) await api('update_reading_time', { article_id: 1001, reading_time: 30000 });
  await api('submit_article_done', { article_id: 1001 });
  await start();
  const stat = await api('user_stat_data');
  assert.equal(stat.total_read_minutes, 2);
  assert.equal(stat.done_count, 1);
  assert.equal(stat.total_note_count, 1);
  assert.equal((await api('get_my_notes?page_size=100')).user_comments[0].cid, cid);
  assert.equal((await api('star_words')).star_words_count, 1);
  assert.equal((await article()).user_read_info.is_done, 1);
  await api('del_note?cid=' + cid, { id: cid, cid });
  await api('del_star_word?word=gift', { word: 'gift' });
  await api('cancel_bookshelf/books?book_id=101&collectable_id=101', book);
  assert.equal((await api('star_words')).star_words_count, 0);
  assert.equal((await article()).book.is_in_bookshelf, false);
  await api('cancel_bookshelf/articles?collectable_id=1001', { collectable_id: 1001 });
  assert.equal((await article()).is_in_bookshelf, false);
  assert.equal((await api('get_my_notes')).total_count, 0);
});

test('native page acknowledgements resume, score once, and replay without losing the first ending', async (t) => {
  const { api, request, start } = await setup(t, null, 2);
  const bookId = 201, articleId = 3001;
  const endpoint = 'interactive_story/record_node';
  const save = (fromPageId, extra = {}) => ({ articleId, bookId, versionId: 1, mode: 'advance', fromPageId, ...extra });
  const path = (v) => api('interactive_story/path_detail?articleId=' + articleId + '&versionId=' + v);
  const select = (v, content) => save(42726, { versionId: v, replayComponentId: 100004, content });
  const effects = async (versionId) => {
    const params = '?bookId=201&versionId=' + versionId;
    const { capacities } = await api('interactive_story/book_capacities' + params);
    const { activedTasks } = await api('interactive_story/book_tasks' + params);
    return [capacities[0].totalValue, activedTasks.map((task) => task.resultStatus)];
  };
  async function reject(input, code) {
    const res = await request(endpoint, input);
    assert.equal((await res.json()).code, code);
  }
  await api(endpoint, { bookId, articleId, versionId: 1, fromPageId: 0, pageId: 42725, lessonId: 26928 });
  await reject(save(42727), 409);
  assert.equal((await api(endpoint, save(42725))).nextPageId, 42726);
  await start();
  assert.equal((await path(1)).storyPath.resumePageId, 42726);
  await reject(save(42726), 400);
  await reject(select(1, '2'), 400);
  assert.deepEqual(await effects(1), [null, []]);
  const [a, b] = await Promise.all([api(endpoint, select(1, '1')), api(endpoint, select(1, '1'), 1)]);
  assert.deepEqual(a, b);
  assert.equal(a.nextPageId, 42728);
  await reject(select(1, '0'), 409);
  assert.deepEqual(await effects(1), [3, [2]]);
  assert.equal((await api(endpoint, save(42728))).nextPageId, null);
  await api(endpoint, save(42728));
  const original = await path(1);
  assert.equal(original.storyPath.isComplete, true);
  assert.equal(original.storyPath.resumePageId, 42728);
  const summary = await api('interactive_story/summary?articleId=3001');
  assert.ok(summary.wordCount > 0);
  assert.deepEqual(summary.cultureCardIds, [6101]);
  const restartInput = {
    mode: 'restart', articleId, versionId: 1, fromPageId: 42728, toPageId: 42725, content: '',
  };
  const restart = await api('interactive_story/replay', restartInput);
  assert.equal(restart.versionId, 2);
  assert.deepEqual(await api('interactive_story/replay', restartInput, 1), restart);
  await reject(save(42728), 409);
  assert.equal((await path(2)).storyPath.resumePageId, 42725);
  assert.deepEqual(await effects(2), [null, []]);
  await api(endpoint, save(42725, { versionId: 2 }));
  const stale = await request('interactive_story/replay', restartInput);
  assert.equal((await stale.json()).code, 409);
  assert.equal((await path(2)).storyPath.resumePageId, 42726);
  assert.equal((await api(endpoint, select(2, '0'))).nextPageId, 42727);
  await api(endpoint, save(42727, { versionId: 2 }));
  await start();
  assert.deepEqual(await path(1), original);
  assert.deepEqual(await effects(2), [0, [1]]);
  assert.deepEqual(await effects(1), [3, [2]]);
  const endings = await api('interactive_story/story_endings?bookId=201');
  assert.equal(endings.currentRunStoryEndKey, '100003');
  assert.equal(endings.endings.length, 2);
  const stats = await api('user_stat_data');
  assert.equal(stats.done_count, 1);
  assert.equal(stats.total_read_word_count, summary.wordCount);
});
