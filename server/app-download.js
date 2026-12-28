'use strict';

const fs = require('node:fs');
const path = require('node:path');

const APK_PATH = process.env.APK_PATH || path.join(__dirname, 'mint-novel.apk');
const APK_META_PATH = process.env.APK_META_PATH || path.join(__dirname, 'apk.json');

function getApkMeta() {
  let meta = {};
  try {
    meta = JSON.parse(fs.readFileSync(APK_META_PATH, 'utf8')) || {};
  } catch {}
  let size = Number(meta.size || 0);
  try {
    size = fs.statSync(APK_PATH).size;
  } catch {}
  return {
    versionCode: Number(meta.versionCode || 0),
    versionName: String(meta.versionName || ''),
    notes: String(meta.notes || ''),
    size,
    sha256: String(meta.sha256 || ''),
    publishedAt: String(meta.publishedAt || ''),
    apkUrl: '/apk',
  };
}

function serveAppDownload(pathname, res, cors) {
  const headers = { ...cors, 'Cache-Control': 'no-store' };
  if (pathname === '/') {
    const version = (getApkMeta().versionName || '未知').replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>彗星英语</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f5f7f8;color:#222}main{text-align:center;padding:32px;background:white;border-radius:16px}a{display:inline-block;padding:12px 28px;border-radius:999px;background:#008578;color:white;text-decoration:none}</style></head>
<body><main><h1>彗星英语</h1><a href="./apk">下载最新 APK（${version}）</a></main></body></html>`);
  } else if (pathname === '/api/app/version' || pathname === '/app/version') {
    res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ code: 1, message: 'success', data: getApkMeta() }));
  } else if (pathname === '/apk' || pathname === '/download/apk') {
    let stat;
    try {
      stat = fs.statSync(APK_PATH);
    } catch {
      // An unavailable APK should not take down the reading API.
    }
    if (!stat?.isFile()) {
      res.writeHead(404, { ...headers, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 404, message: 'apk not found', data: null }));
      return true;
    }
    res.writeHead(200, {
      ...headers,
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="mint-novel.apk"',
      'Content-Length': stat.size,
    });
    const apk = fs.createReadStream(APK_PATH);
    apk.on('error', () => res.destroy());
    res.on('close', () => apk.destroy());
    apk.pipe(res);
  } else {
    return false;
  }
  return true;
}

module.exports = { serveAppDownload };
