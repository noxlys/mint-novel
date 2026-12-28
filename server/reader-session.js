'use strict';

const { createHash, randomBytes } = require('node:crypto');
const db = require('./db');
const { tables } = require('./reader-schema');

const prefix = '/api/ireading/new_reading/reader/';
const publicOnly = process.env.MINT_PUBLIC_ONLY === '1';
const behindProxy = process.env.MINT_TRUST_HTTPS_PROXY === '1';
const hash = (value) => createHash('sha256').update(value).digest('hex');
const attempts = new Map();

class ReaderError extends Error {
  constructor(status, message, reason) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

function requireReader() {
  throw new ReaderError(401, 'reader credential required');
}

// Only the local reverse proxy may vouch for TLS or the source address.
// A legacy direct HTTP request may still browse the public library.
function source(req) {
  const ip = req.socket.remoteAddress;
  if (!behindProxy) return ip;
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip) ||
      req.headers['x-forwarded-proto'] !== 'https') {
    throw new ReaderError(403, 'use the HTTPS reader endpoint');
  }
  return req.headers['x-forwarded-for']?.split(',').at(-1).trim() || ip;
}

function limit(key, max) {
  const now = Date.now();
  const previous = attempts.get(key);
  if (!previous || previous.end <= now) {
    if (attempts.size >= 4096) attempts.delete(attempts.keys().next().value);
    attempts.set(key, { end: now + 60_000, count: 1 });
  } else if (++previous.count > max) {
    throw new ReaderError(429, 'too many attempts, try again later');
  }
}

async function issue() {
  const token = randomBytes(32).toString('base64url');
  return db.transaction(async (client) => {
    const created = await client.query('INSERT INTO readers DEFAULT VALUES RETURNING id');
    const readerId = Number(created.rows[0].id);
    await client.query('INSERT INTO reader_devices(token_hash, reader_id) VALUES ($1, $2)', [hash(token), readerId]);
    return { token, readerId };
  });
}

async function deviceCount(readerId) {
  return (await db.get('SELECT count(*)::int AS count FROM reader_devices WHERE reader_id = ?', [readerId])).count;
}

// A pairing moves the device between two readers. Lock both in ID order before
// touching the one-time code so concurrent revoke and reciprocal pairing requests
// cannot acquire the same rows in opposite orders.
async function lockDevice(client, digest, shared, codeHash) {
  let lockedId, targetId;
  if (codeHash) {
    const { rows } = await client.query(`SELECT r.id, r.id = d.reader_id AS receiving
      FROM reader_devices d JOIN readers r ON r.id = d.reader_id OR r.id = (
        SELECT reader_id FROM reader_pairings WHERE code_hash = $2 AND expires_at > clock_timestamp())
      WHERE d.token_hash = $1 ORDER BY r.id FOR UPDATE OF r`, [digest, codeHash]);
    lockedId = rows.find((row) => row.receiving)?.id;
    targetId = rows.find((row) => !row.receiving)?.id;
  } else {
    const { rows } = await client.query(`SELECT r.id FROM readers r JOIN reader_devices d ON d.reader_id = r.id
      WHERE d.token_hash = $1 FOR ${shared ? 'SHARE' : 'UPDATE'} OF r`, [digest]);
    lockedId = rows[0]?.id;
  }
  // Re-read the binding after the lock wait. Pairing can delete the old
  // reader while preserving the secret. Never revoke it or replay this request
  // as the new reader. Only a missing secret is a definitive revocation.
  const current = await client.query('SELECT reader_id FROM reader_devices WHERE token_hash = $1', [digest]);
  if (!current.rowCount) throw new ReaderError(401, '此设备凭证已失效', 'invalid_device');
  if (current.rows[0].reader_id !== lockedId) throw new ReaderError(409, '阅读身份已切换，请刷新');
  return { readerId: Number(lockedId), targetId };
}

async function manage(action, { readerId, digest, ip, codeHash, targetId }) {
  if (action === 'status') return { readerId, devices: await deviceCount(readerId) };
  if (action === 'pair') {
    limit('issue:' + ip, 15);
    const code = randomBytes(8).toString('hex').toUpperCase();
    await db.run('DELETE FROM reader_pairings WHERE expires_at <= now()');
    await db.run(`INSERT INTO reader_pairings(reader_id, code_hash, expires_at)
      VALUES (?, ?, now() + interval '5 minutes')
      ON CONFLICT (reader_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at`,
    [readerId, hash(code)]);
    return { code, expiresIn: 300 };
  }
  if (action === 'accept') {
    const invalid = () => { throw new ReaderError(400, '配对码无效或已过期'); };
    if (!codeHash) invalid();
    // Never merge two histories or silently orphan an existing device.
    const hasData = await db.get('SELECT ' + tables.map((table) =>
      `EXISTS(SELECT 1 FROM ${table})`).join(' OR ') + ' AS present');
    if (hasData.present || await deviceCount(readerId) !== 1) {
      throw new ReaderError(409, '此设备已有阅读数据或已配对，请使用空白设备接收同步');
    }
    if (!targetId) invalid();
    const target = await db.get(`DELETE FROM reader_pairings
      WHERE code_hash = ? AND expires_at > clock_timestamp() AND reader_id = ? RETURNING reader_id`,
    [codeHash, targetId]);
    if (!target) invalid();
    // The device keeps its own secret. No permanent secret crosses devices.
    await db.run('UPDATE reader_devices SET reader_id = ? WHERE token_hash = ? AND reader_id = ?',
      [target.reader_id, digest, readerId]);
    await db.run('DELETE FROM readers WHERE id = ?', [readerId]);
    return { readerId: Number(target.reader_id), devices: await deviceCount(target.reader_id) };
  }
  if (action === 'revoke_others') {
    await db.run('DELETE FROM reader_pairings WHERE reader_id = ?', [readerId]);
    const removed = await db.run('DELETE FROM reader_devices WHERE reader_id = ? AND token_hash <> ?', [readerId, digest]);
    return { removed: removed.changes };
  }
  throw new ReaderError(404, 'unknown reader action');
}

async function run(req, path, input, ok, handle) {
  const action = path.startsWith(prefix) ? path.slice(prefix.length) : null;
  const read = req.method === 'GET' || req.method === 'HEAD';
  if (action !== null && (action === 'status' ? !read : req.method !== 'POST')) {
    throw new ReaderError(405, 'invalid method');
  }
  const auth = req.headers.authorization;
  // A maintenance outage must never be mistaken for a revoked device.
  if (publicOnly && (auth !== undefined || action !== null)) {
    throw new ReaderError(503, '阅读服务维护中，请稍后重试');
  }
  if (action === 'session') {
    limit('start:' + source(req), 30);
    return ok(await issue());
  }

  if (auth === undefined) {
    if (action !== null || (!read && path !== '/api/ireading/new_reading/home/get_article_briefs')) requireReader();
    return db.transaction(async (client) => {
      await client.query('SET TRANSACTION READ ONLY');
      return db.withReader(client, 0, handle);
    });
  }
  const ip = source(req);
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(auth)?.[1];
  if (!token) requireReader();
  const digest = hash(token);
  let codeHash;
  if (action === 'accept') {
    limit('redeem:' + ip, 12);
    const code = String(input?.code || '').replace(/[\s-]/g, '').toUpperCase();
    if (/^[A-F0-9]{16}$/.test(code)) codeHash = hash(code);
  }
  return db.transaction(async (client) => {
    const shared = read && !path.endsWith('/search');
    const { readerId, targetId } = await lockDevice(client, digest, shared, codeHash);
    return db.withReader(client, readerId, async () => action === null
      ? handle() : ok(await manage(action, { readerId, digest, ip, codeHash, targetId })));
  });
}

module.exports = { run, ReaderError, publicOnly };
