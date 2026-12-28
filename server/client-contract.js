'use strict';

// Run each real client against the same isolated PostgreSQL fixture as the
// server tests. No emulator, device or live API is involved.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const path = require('node:path');
const { setup } = require('./test/support');

async function execute(program, args, cwd, env) {
  const task = spawn(program, args, { cwd, env, stdio: 'inherit' });
  const [code, signal] = await once(task, 'exit');
  if (code !== 0) throw new Error(program + ' failed: ' + (signal || code));
}

async function run() {
  const [client, ...args] = process.argv.slice(2);
  if (!['android', 'web', 'handoff'].includes(client)) throw new Error('Expected android, web or handoff');
  let cleanup;
  try {
    const backend = await setup({ after(fn) { cleanup = fn; } });
    // Exercise a database-only word and a phrase shared by both sources.
    await backend.pool.query(`
      INSERT INTO dict (word, source, data) VALUES
        ('orbit', 'ecdict', '{"phonetic":"ɔːbɪt","means":[{"type":"n.","means":"轨道"},{"type":"v.","means":"绕行"}]}'),
        ('look up', 'ecdict', '{"means":[{"type":"","means":"查阅"}]}'),
        ('look up', 'corpus', '{"phrase":true,"translation":"抬头看","means":[{"type":"","means":"抬头看"}]}')
    `);
    const root = path.resolve(__dirname, '..');
    const ui = path.join(root, 'ui');
    const pair = () => backend.api('reader/pair', {}).then((result) => result.code);
    const env = { ...process.env, MINT_TEST_API_BASE: backend.baseUrl, MINT_TEST_PAIR_CODE: await pair() };
    delete env.TEST_DATABASE_URL;
    delete env.DATABASE_URL;
    delete env.MINT_LIBRARY_API_BASE;
    delete env.MINT_TEST_READBACK_BASE;
    if (client === 'web') await execute('npm', ['test', '--', ...args], ui, env);
    else await execute('sh', ['gradlew', ':app:testDebugUnitTest', ...args], root, env);
    // A filtered, skipped or cached test must not be reported as a live run.
    const stats = await backend.api('user_stat_data');
    assert.equal(stats.done_count, 2, 'Expected one chapter and one story in the test database');
    assert.equal(stats.total_read_minutes, 2);
    const result = await backend.api('get_article_read_result?article_id=1001');
    assert.deepEqual(result.article_result.user_answers.map((a) => a.problem_result), [1, 1]);
    const endings = await backend.api('interactive_story/story_endings?bookId=201');
    assert.equal(endings.endings.length, 2);
    console.log((client === 'web' ? 'web' : 'android') + ' → HTTP → PostgreSQL contract passed');
    if (client === 'handoff') {
      await backend.start();
      delete env.MINT_TEST_API_BASE;
      env.MINT_TEST_READBACK_BASE = backend.baseUrl;
      env.MINT_TEST_PAIR_CODE = await pair();
      await execute('npm', ['test', '--', 'tests/handoff.test.ts'], ui, env);
      const changed = await backend.api('get_article_read_result?article_id=1001');
      assert.deepEqual(changed.article_result.user_answers.map((a) => a.problem_result), [0, 1]);
      assert.equal((await backend.api('user_stat_data')).total_note_count, 101);
      console.log('Android → server restart → WebView client readback and update passed');
    }
  } finally {
    await cleanup?.();
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
