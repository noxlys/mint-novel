'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { Pool } = require('pg');

const serverDir = path.resolve(__dirname, '..');
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL test database. DATABASE_URL is never used for tests.');

// Each test gets its own schema. Do not inherit public in the search path: even
// unqualified queries in the server and importer must only see our fixtures.
async function setup(t, prepare, workers = 1) {
  const schema = 'mint_test_' + randomUUID().replaceAll('-', '');
  const admin = new Pool({ connectionString: testUrl });
  const url = new URL(testUrl);
  // CI connects as the cluster administrator. Run the application as a
  // restricted role so that every existing contract also exercises RLS.
  const elevated = (await admin.query(
    'SELECT rolsuper OR rolbypassrls AS elevated FROM pg_roles WHERE rolname = current_user')).rows[0].elevated;
  const options = '-c search_path=' + schema + (elevated ? ' -c role=' + schema : '');
  url.searchParams.set('options', options);
  const env = {
    ...process.env, DATABASE_URL: url.href, HOST: '127.0.0.1', PORT: '0', TZ: 'Asia/Shanghai',
    APK_PATH: path.join(serverDir, schema, 'test.apk'), APK_META_PATH: path.join(serverDir, schema, 'apk.json'),
  };
  delete env.MINT_PUBLIC_ONLY;
  delete env.MINT_MANAGED_SCHEMA;
  delete env.MINT_TRUST_HTTPS_PROXY;
  url.searchParams.set('options', options + ' -c mint.reader_id=1');
  const pool = new Pool({ connectionString: url.href });
  const children = [];
  let bases;
  let logs = '';

  async function stop() {
    await Promise.all(children.splice(0).map(async (child) => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const stopped = once(child, 'exit');
      child.kill();
      await stopped;
    }));
  }
  t.after(async () => {
    await stop();
    await pool.end();
    try {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      if (elevated) await admin.query(`DROP ROLE IF EXISTS ${schema}`);
    } finally {
      await admin.end();
    }
  });
  if (elevated) await admin.query(`CREATE ROLE ${schema} NOLOGIN`);
  await admin.query(`CREATE SCHEMA ${schema}` + (elevated ? ' AUTHORIZATION ' + schema : ''));
  assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema);
  if (prepare) await prepare(pool);

  function launch(at) {
    // Only the test server's Date is frozen, never PostgreSQL or the host clock.
    const args = at ? ['-e', `
      require('node:test').mock.timers.enable({ apis: ['Date'], now: Date.parse(process.argv[1]) });
      require('./server.js');
    `, at] : ['server.js'];
    const child = spawn(process.execPath, args, { env, cwd: serverDir, stdio: ['ignore', 'pipe', 'pipe'] });
    children.push(child);
    let startup = '';
    child.stderr.on('data', (data) => { logs += data; });
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Server did not start: ' + logs)), 15000);
      child.once('error', reject);
      child.once('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error('Server exited with code ' + code + ': ' + logs));
      });
      child.stdout.on('data', (data) => {
        logs += data;
        if (startup === null) return;
        startup += data;
        const match = startup.match(/listening on (http:\/\/127\.0\.0\.1:\d+)\s/);
        if (match) {
          startup = null;
          clearTimeout(timeout);
          resolve(match[1]);
        }
      });
    });
  }
  async function start(at) {
    await stop();
    logs = '';
    bases = await Promise.all(Array.from({ length: workers }, () => launch(at)));
    assert.equal(new Set(bases).size, workers);
  }
  await start();

  async function session() {
    const response = await fetch(bases[0] + '/api/ireading/new_reading/reader/session', { method: 'POST' });
    assert.equal(response.status, 200, logs);
    return (await response.json()).data;
  }
  const { token, readerId } = await session();
  assert.equal(readerId, 1);

  function request(endpoint, input, worker = 0, credential = token) {
    const uri = endpoint.startsWith('/') ? endpoint : '/api/ireading/new_reading/' + endpoint;
    const headers = credential ? { Authorization: 'Bearer ' + credential } : {};
    if (input === undefined) return fetch(bases[worker] + uri, { headers });
    return fetch(bases[worker] + uri, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    });
  }
  async function api(endpoint, input, worker = 0, credential = token) {
    const response = await request(endpoint, input, worker, credential);
    const payload = await response.json();
    assert.equal(response.status, 200, endpoint + '\n' + logs);
    assert.equal(payload.code, 1, endpoint + ': ' + payload.message);
    assert.notEqual(payload.data, null, endpoint);
    return payload.data;
  }
  const health = async () => (await fetch(bases[0] + '/health')).json();
  return { api, request, pool, env, start, health, session, token, get baseUrl() { return bases[0]; } };
}

// Only these hand-authored fixtures have a known single owner. The application
// never adopts rows from a previous shared installation automatically.
async function setupLegacy(t, prepare, workers) {
  const app = await setup(t, prepare, workers);
  const { tables } = require('../reader-schema');
  const client = await app.pool.connect();
  try {
    await client.query('BEGIN');
    for (const table of tables) {
      await client.query(`ALTER TABLE ${table} NO FORCE ROW LEVEL SECURITY;
        UPDATE ${table} SET reader_id = 1 WHERE reader_id = 0;
        ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return app;
}

module.exports = { setup, setupLegacy, serverDir };
