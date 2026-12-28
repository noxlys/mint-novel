#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_PREFIX = '/api/ireading/new_reading';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, child, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`server.js exited early with code ${child.exitCode}`);
    }
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) {
        const body = await res.json();
        if (body && body.ok === true) return;
      }
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/health`);
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  assert.equal(res.status, 200, `Expected HTTP 200 for ${url}, got ${res.status}`);
  return res.json();
}

async function main() {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mint-novel-smoke-'));
  const dbPath = path.join(tmpDir, 'reader.db');
  const apkPath = path.join(tmpDir, 'mint-novel.apk');
  const apkMetaPath = path.join(tmpDir, 'apk.json');

  const dummyApkBytes = Buffer.from('PK-dummy-apk-payload-for-smoke-test');
  fs.writeFileSync(apkPath, dummyApkBytes);
  fs.writeFileSync(
    apkMetaPath,
    JSON.stringify({
      versionCode: 10012,
      versionName: '1.0.12',
      notes: 'smoke test release',
      sha256: '0'.repeat(64),
      publishedAt: '2026-12-18T00:00:00Z',
    }),
  );

  let stderr = '';
  const env = { ...process.env };
  // The smoke test must never connect to the developer's PostgreSQL instance.
  delete env.DATABASE_URL;
  const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    cwd: __dirname,
    env: {
      ...env,
      HOST: '127.0.0.1',
      PORT: String(port),
      DB_PATH: dbPath,
      APK_PATH: apkPath,
      APK_META_PATH: apkMetaPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await waitForHealth(baseUrl, child);

    // 1. Landing page & OTA endpoints
    const homeHtmlRes = await fetch(`${baseUrl}/`);
    assert.equal(homeHtmlRes.status, 200);
    const homeHtml = await homeHtmlRes.text();
    assert.match(homeHtml, /1\.0\.12/);

    const versionRes = await fetchJson(`${baseUrl}/api/app/version`);
    assert.equal(versionRes.code, 1);
    assert.equal(versionRes.data.versionCode, 10012);
    assert.equal(versionRes.data.versionName, '1.0.12');
    assert.equal(versionRes.data.size, dummyApkBytes.length);
    assert.equal(versionRes.data.apkUrl, '/apk');

    const apkRes = await fetch(`${baseUrl}/apk`);
    assert.equal(apkRes.status, 200);
    const apkBuf = Buffer.from(await apkRes.arrayBuffer());
    assert.deepEqual(apkBuf, dummyApkBytes);

    const avatarRes = await fetch(`${baseUrl}/static/avatar.svg`);
    assert.equal(avatarRes.status, 200);
    assert.match(avatarRes.headers.get('content-type') || '', /image\/svg\+xml/);

    // 2. Core read endpoints (seeded DB)
    const readChecks = [
      'get_user_info',
      'get_settings',
      'home/today_commend',
      'get_books',
      'get_article_data?article_id=1001&book_id=101',
      'query_word_dict?word=gift',
      'interactive_story/books',
    ];
    for (const ep of readChecks) {
      const json = await fetchJson(`${baseUrl}${API_PREFIX}/${ep}`);
      assert.equal(json.code, 1, `Expected code=1 for ${ep}`);
      assert.notEqual(json.data, null, `Expected non-null data for ${ep}`);
    }

    // 3. Star word write/read/delete roundtrip
    const testWord = 'present';
    const addStar = await fetchJson(`${baseUrl}${API_PREFIX}/add_star_word`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word: testWord, translate: 'test' }),
    });
    assert.equal(addStar.code, 1);

    const starsAfterAdd = await fetchJson(`${baseUrl}${API_PREFIX}/get_my_star_words`);
    assert.equal(starsAfterAdd.code, 1);
    assert.ok(
      Array.isArray(starsAfterAdd.data) && starsAfterAdd.data.some((item) => item.word === testWord),
      'Expected added star word to be returned',
    );
    const saved = starsAfterAdd.data.find((item) => item.word === testWord);
    assert.equal(JSON.parse(saved.word_attr).mean, '礼物');
    assert.equal(saved.translate, 'test');

    const delStar = await fetchJson(`${baseUrl}${API_PREFIX}/del_star_word?word=${encodeURIComponent(testWord)}`);
    assert.equal(delStar.code, 1);

    const starsAfterDel = await fetchJson(`${baseUrl}${API_PREFIX}/get_my_star_words`);
    assert.ok(
      Array.isArray(starsAfterDel.data) && !starsAfterDel.data.some((item) => item.word === testWord),
      'Expected deleted star word to be removed',
    );

    // 4. Note write/read/delete roundtrip
    const addNote = await fetchJson(`${baseUrl}${API_PREFIX}/add_note`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ article_id: 1001, sentence_id: 'smoke-1', content: 'smoke note' }),
    });
    assert.equal(addNote.code, 1);
    const noteId = addNote.data?.cid || addNote.data?.id;
    assert.ok(noteId > 0, 'Expected positive note id');

    const notesRes = await fetchJson(`${baseUrl}${API_PREFIX}/get_notes?article_id=1001`);
    assert.equal(notesRes.code, 1);

    const delNote = await fetchJson(`${baseUrl}${API_PREFIX}/del_note?cid=${noteId}`);
    assert.equal(delNote.code, 1);

    console.log(`Server smoke test passed (${readChecks.length} read endpoints + OTA + star_words/notes CRUD)`);
  } catch (err) {
    if (stderr) {
      console.error('--- server.js stderr ---\n' + stderr);
    }
    throw err;
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
          resolve();
        }, 3000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
