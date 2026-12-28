'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { Pool } = require('pg');
const { setup } = require('./support');
const { tables } = require('../reader-schema');

const prefix = '/api/ireading/new_reading/';
const note = (content) => ({ article_id: 1001, comment_type: 'note', related_key: '42', content });

// Wait for the actual PostgreSQL lock dependency, independent of HTTP timing.
async function blockedBy(pool, blocker) {
  const deadline = Date.now() + 10_000;
  do {
    const { rows } = await pool.query(
      'SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)) LIMIT 1', [blocker]);
    if (rows.length) return rows[0].pid;
    await delay(15);
  } while (Date.now() < deadline);
  assert.fail('request did not reach the expected reader lock');
}

test('no credentials can read resources but never receive archived or active reader data', async (t) => {
  const app = await setup(t, (pool) => pool.query(`
    CREATE TABLE kv(key TEXT PRIMARY KEY, value TEXT);
    INSERT INTO kv VALUES ('recent_search', '["unclaimed"]');
    CREATE TABLE bookshelf(book_id INTEGER PRIMARY KEY, created_at TEXT);
    INSERT INTO bookshelf VALUES (101, '2025-01-01')`));
  const anon = (name, data) => app.request(name, data, 0, null);
  assert.equal((await app.health()).reader_mode, 'isolated');
  assert.deepEqual((await app.api('search')).recentSearch, []);
  assert.deepEqual((await app.api('get_my_bookshelf')).page_items, []);
  await app.api('add_note', note('private notes'));
  await app.api('search?keyword=private');
  const spoof = await fetch(app.baseUrl + prefix + 'get_my_notes?user_id=1&reader_id=1&token=' + app.token,
    { headers: { 'X-Reader-Id': '1', 'X-User-Id': '1' } });
  assert.equal((await spoof.json()).data.total_count, 0);
  assert.equal((await (await anon('get_article_data?article_id=1001')).json()).data.id, 1001);
  assert.equal((await anon('add_note', note('guest'))).status, 401);
  assert.equal((await anon('reader/status')).status, 401);
  assert.equal((await anon('del_note?cid=1')).status, 401);
  assert.equal((await app.request('get_my_notes', undefined, 0, 'unknown')).status, 401);
  assert.equal((await app.request('get_my_notes', undefined, 0, 'x'.repeat(43))).status, 401);
  await anon('search?keyword=guest');
  assert.deepEqual((await (await anon('search')).json()).data.recentSearch, []);
  assert.deepEqual((await app.api('search')).recentSearch, ['private']);
  assert.equal((await app.api('get_my_notes')).total_count, 1);
  const { rows } = await app.pool.query('SELECT token_hash FROM reader_devices');
  assert.deepEqual(rows, [{ token_hash: createHash('sha256').update(app.token).digest('hex') }]);
});

test('all personal tables enforce RLS, identical keys, IDs, two workers and pooled connections stay isolated', async (t) => {
  const app = await setup(t, null, 2);
  const other = await app.session();
  const a = app.api;
  const b = (endpoint, data) => app.api(endpoint, data, 1, other.token);
  const first = await a('add_note', note('A'));
  assert.equal((await b('get_my_notes')).total_count, 0);
  assert.equal((await (await app.request('get_note_detail?cid=' + first.cid, undefined, 1, other.token)).json()).code, 404);
  assert.equal((await (await app.request('update_note', { cid: first.cid, content: 'B' }, 0, other.token)).json()).code, 404);
  await b('del_note', { cid: first.cid });
  await b('add_note', { ...note('B'), reader_id: 1, user_id: 1 });
  assert.equal((await a('get_note_detail?cid=' + first.cid)).content, 'A');
  assert.equal((await b('get_my_notes')).total_count, 1);
  const write = async (api, name, number) => {
    await api('search?keyword=' + name);
    await api('submit_setting', { button_name: 'sound', button_status: number });
    await api('add_star_word', { article_id: 1001, word: 'gift' });
    await api('collect_words/add', { source_type: 'reading', word: 'gift' });
    await api('preview_done', { articleId: 1001, knownWords: [name] });
    await api('user_read_plan/add', { type: 'book', refId: 101 });
    await api('add_bookshelf/books?collectable_id=101', {});
    await api('add_bookshelf/articles?collectable_id=1001', {});
    await api('add_bookshelf/book_packages?collectable_id=9002', {});
    await api('update_reading_time', { article_id: 1001, reading_time: 1000 * (number + 1) });
    await api('submit_article_answer', { article_id: 1001, problem_index: 0, problem_answer: number });
    await api('submit_query_word', { article_id: 3001, word: 'gift' });
    await api('interactive_story/record_node', { articleId: 3001, versionId: 1, fromPageId: 0, content: '' });
    await api('interactive_story/npc_custom_name', { bookId: 201, npcId: 11, nameEn: name });
  };
  await Promise.all([write(a, 'Alpha', 0), write(b, 'Beta', 1)]);
  const plan = (await a('user_read_plan/query_plan_cards'))[0];
  await b('user_read_plan/remove?planCardId=' + plan.id, {});
  assert.equal((await a('user_read_plan/query_plan_cards')).length, 1);
  const id = (await a('collect_words/list?source_type=reading')).items[0].id;
  assert.equal((await b('collect_words/batch_cancel', { source_type: 'reading', collect_ids: [id] })).deleted_count, 0);
  const unscoped = new Pool({ connectionString: app.env.DATABASE_URL });
  try {
    for (const table of tables) {
      const { rows } = await app.pool.query(`SELECT DISTINCT reader_id FROM ${table}`);
      assert.deepEqual(rows.map((row) => Number(row.reader_id)), [1], table);
      assert.equal((await unscoped.query(`SELECT 1 FROM ${table}`)).rowCount, 0, table);
    }
    await assert.rejects(app.pool.query('INSERT INTO bookshelf(reader_id, book_id) VALUES(2, 102)'), { code: '42501' });
    await assert.rejects(unscoped.query("INSERT INTO notes(content) VALUES ('invalid')"), { code: '42501' });
  } finally {
    await unscoped.end();
  }
  await app.start();
  await Promise.all(Array.from({ length: 24 }, async (_, i) => {
    const which = i % 2;
    const token = which ? other.token : app.token;
    const read = (action) => app.api(action, undefined, (i >> 1) % 2, token);
    const article = await read('get_article_data?article_id=1001');
    assert.equal(article.user_read_info.read_msec, 1000 * (which + 1));
    assert.equal(article.user_read_info.user_answers[0].problem_answer, which);
    assert.deepEqual((await read('search')).recentSearch, [which ? 'Beta' : 'Alpha']);
    assert.equal((await read('get_settings'))[0].button_status, which);
  }));
  await b('del_star_word', { word: 'gift' });
  assert.equal((await a('get_my_star_words')).length, 1);
  assert.equal((await b('get_my_star_words')).length, 0);
});

test('production refuses cleartext credentials and still serves legacy public reads', async (t) => {
  const app = await setup(t);
  await app.api('add_note', note('only over HTTPS'));
  app.env.MINT_TRUST_HTTPS_PROXY = '1';
  await app.start();
  assert.equal((await app.request('reader/session', {}, 0, null)).status, 403);
  assert.equal((await app.request('get_my_notes')).status, 403);
  assert.equal((await app.api('get_my_notes', undefined, 0, null)).total_count, 0);
  const response = await fetch(app.baseUrl + prefix + 'get_my_notes', {
    headers: { 'X-Forwarded-Proto': 'https', Authorization: 'Bearer ' + app.token },
  });
  assert.equal((await response.json()).data.total_count, 1);
  app.env.MINT_PUBLIC_ONLY = '1';
  await app.start();
  assert.equal((await app.request('reader/session', {}, 0, null)).status, 503);
  assert.equal((await app.request('add_note', note('test'))).status, 503);
  assert.equal((await app.request('reader/status')).status, 503);
  assert.equal((await app.request('get_my_notes')).status, 503);
  assert.equal((await app.api('get_my_notes', undefined, 0, null)).total_count, 0);
  assert.equal((await app.health()).reader_mode, 'public');
});

test('maintenance and missing authorization do not revoke or reset a device', async (t) => {
  const app = await setup(t);
  await app.api('add_note', note('kept through maintenance'));
  for (const credential of [null, 'malformed']) {
    const denied = await app.request('reader/status', undefined, 0, credential);
    assert.equal(denied.status, 401);
    assert.equal((await denied.json()).reason, undefined);
  }
  app.env.MINT_PUBLIC_ONLY = '1';
  await app.start();
  const paused = await app.request('add_note', note('should not be written'));
  assert.equal(paused.status, 503);
  assert.equal((await paused.json()).reason, undefined);
  assert.equal((await app.api('get_article_data?article_id=1001', undefined, 0, null)).id, 1001);
  delete app.env.MINT_PUBLIC_ONLY;
  await app.start();
  assert.equal((await app.api('reader/status')).devices, 1);
  assert.equal((await app.api('get_my_notes')).total_count, 1);
});

test('startup refuses an unprotected personal table', async (t) => {
  const app = await setup(t);
  await app.pool.query('ALTER TABLE notes DISABLE ROW LEVEL SECURITY');
  await assert.rejects(app.start(), /Reader isolation requires/);
});

// Pause redemption after it locks both readers. Issue the competing request
// through a second process and release the barrier only when it is queued.
async function duringPairing(app, receiver, startRequest) {
  const { code } = await app.api('reader/pair', {});
  const barrier = await app.pool.connect();
  let pairing, pending;
  try {
    await barrier.query('BEGIN');
    await barrier.query('SELECT reader_id FROM reader_pairings FOR UPDATE');
    pairing = app.request('reader/accept', { code }, 0, receiver.token);
    const pairingPid = await blockedBy(app.pool, barrier.processID);
    pending = startRequest();
    await blockedBy(app.pool, pairingPid);
  } finally {
    await barrier.query('ROLLBACK');
    barrier.release();
  }
  const [accepted, response] = await Promise.all([pairing, pending]);
  assert.equal(accepted.status, 200);
  return response;
}

test('a write queued behind pairing neither crosses identities nor revokes the receiving device', async (t) => {
  const app = await setup(t, null, 2);
  const receiver = await app.session();
  const stale = await duringPairing(app, receiver,
    () => app.request('add_note', note('stale write'), 1, receiver.token));
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).reason, undefined);
  assert.equal((await app.api('reader/status', undefined, 1, receiver.token)).devices, 2);
  assert.equal((await app.api('get_my_notes')).total_count, 0);
});

test('revoking during redemption waits for the pairing and removes the newly linked device', async (t) => {
  const app = await setup(t, null, 2);
  const receiver = await app.session();
  const revoke = await duringPairing(app, receiver, () => app.request('reader/revoke_others', {}, 1));
  assert.equal(revoke.status, 200);
  assert.equal((await revoke.json()).data.removed, 1);
  const revoked = await app.request('reader/status', undefined, 1, receiver.token);
  assert.equal(revoked.status, 401);
  assert.equal((await revoked.json()).reason, 'invalid_device');
  assert.equal((await app.api('reader/status')).devices, 1);
});

test('one-time pairing survives restart, rejects occupied devices and expires or revokes safely', async (t) => {
  const app = await setup(t, null, 2);
  const data = await app.api('add_note', note('pairing'));
  const [left, right, used] = await Promise.all([app.session(), app.session(), app.session()]);
  const accept = (token, code, worker = 1) => app.request('reader/accept', { code }, worker, token);
  await app.api('add_star_word', { word: 'gift' }, 1, used.token);
  const expired = await app.api('reader/pair', {});
  await app.pool.query("UPDATE reader_pairings SET expires_at = now() - interval '1 second'");
  assert.equal((await accept(left.token, expired.code)).status, 400);
  const old = await app.api('reader/pair', {});
  const fresh = await app.api('reader/pair', {});
  assert.equal((await accept(left.token, old.code)).status, 400);
  assert.equal((await accept(used.token, fresh.code)).status, 409);
  assert.equal((await accept(app.token, fresh.code)).status, 409);
  await app.start();
  const results = await Promise.all([accept(left.token, fresh.code, 0), accept(right.token, fresh.code, 1)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  const winner = results[0].ok ? left : right;
  assert.equal((await app.api('reader/status')).devices, 2);
  assert.equal((await app.api('get_note_detail?cid=' + data.cid, undefined, 1, winner.token)).content, 'pairing');
  await app.api('update_note', { cid: data.cid, content: 'synced' }, 1, winner.token);
  assert.equal((await app.api('get_note_detail?cid=' + data.cid)).content, 'synced');
  const pending = await app.api('reader/pair', {});
  assert.equal((await app.api('reader/revoke_others', {})).removed, 1);
  const revoked = await app.request('get_my_notes', undefined, 1, winner.token);
  assert.equal(revoked.status, 401);
  assert.equal((await revoked.json()).reason, 'invalid_device');
  assert.equal((await accept((await app.session()).token, pending.code)).status, 400);
  assert.equal((await app.api('get_my_notes')).total_count, 1);
});
