#!/usr/bin/env node
'use strict';

const { DatabaseSync } = require('node:sqlite');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const db = require('./db');

function openSnapshot(file) {
  const sqlite = new DatabaseSync(file, { readOnly: true });
  sqlite.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON; BEGIN');
  return sqlite;
}

// The SQLite importer merges a contextual phrase into the first ECDICT
// sense. Keep the two sources independent so either can be refreshed.
function* dictionaryRows(sqlite) {
  for (const { word, data } of sqlite.prepare('SELECT word, data FROM dict').iterate()) {
    const entry = JSON.parse(data);
    if (!word.trim() || !['corpus', 'ecdict'].includes(entry.source) ||
        !Array.isArray(entry.means) || !entry.means.length ||
        entry.means.some((m) => typeof m?.means !== 'string' || !m.means.trim())) {
      throw new Error('Invalid dictionary entry: ' + word);
    }
    if (entry.source === 'corpus' && word.includes(' ')) entry.phrase = true;
    if (entry.source === 'ecdict' && entry.corpusTranslation) {
      const translation = entry.corpusTranslation;
      yield { word, source: 'corpus', data: term(translation, true) };
      entry.means = entry.means.filter((m) => m.means !== translation);
      delete entry.corpusTranslation;
    }
    if (entry.means.length) yield { word, source: entry.source, data: entry };
  }
}

function term(translation, phrase, exams = []) {
  return { translation, phrase, exams, means: [{ type: '', means: translation }] };
}

// Relation maps may live outside the paragraph that uses them, especially
// in interactive dialogues. Inspect one chapter at a time.
function collectTerms(info, terms) {
  const words = new Map(), phrases = new Map(), tokens = [];
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    for (const [id, entry] of Object.entries(value.relationMap?.word || {})) words.set(id, entry);
    for (const [id, entry] of Object.entries(value.relationMap?.phrase || {})) phrases.set(id, entry);
    if (Array.isArray(value.phrases)) for (const p of value.phrases) tokens.push([p, true]);
    if (Array.isArray(value.sentences)) {
      for (const sentence of value.sentences) {
        for (const w of sentence?.words || []) if (w?.type === 0) tokens.push([w, false]);
      }
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(info);
  for (const [token, phrase] of tokens) {
    const word = String(token?.text || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!word || (terms.has(word) && (!phrase || terms.get(word).phrase))) continue;
    for (const id of token.relationIds || []) {
      const key = String(id);
      const entry = phrase ? phrases.get(key) || words.get(key) : words.get(key) || phrases.get(key);
      const translation = entry?.translate;
      if (typeof translation !== 'string' || !translation.trim()) continue;
      terms.set(word, term(translation.trim(), phrase, token.exams));
      break;
    }
  }
}

async function insertRows(client, rows) {
  let batch = [];
  async function flush() {
    await client.query(
      'INSERT INTO dict(word, source, data) SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(word text, source text, data jsonb)',
      [JSON.stringify(batch)]);
    batch = [];
  }
  for (const row of rows) {
    batch.push(row);
    if (batch.length === 2000) await flush();
  }
  if (batch.length) await flush();
}

async function replaceDictionary(client, sqlite, onlyEcdict = false) {
  const count = sqlite.prepare('SELECT COUNT(*) AS n FROM dict').get().n;
  if (!count) throw new Error('Empty dictionary');
  await client.query(onlyEcdict ? "DELETE FROM dict WHERE source = 'ecdict'" : 'DELETE FROM dict');
  await insertRows(client, dictionaryRows(sqlite));
}

async function replaceTerms(client, terms) {
  await client.query("DELETE FROM dict WHERE source = 'corpus'");
  function* rows() {
    for (const [word, data] of terms) yield { word, source: 'corpus', data };
  }
  await insertRows(client, rows());
}

async function saveStats(client) {
  await client.query('ANALYZE dict');
  const { rows: [stats] } = await client.query(
    "SELECT count(DISTINCT word)::int AS total, count(*) FILTER (WHERE source='ecdict')::int AS ecdict, " +
    "count(*) FILTER (WHERE source='corpus')::int AS corpus FROM dict");
  await client.query(
    "INSERT INTO meta(key, value) VALUES ('dictionary', $1) ON CONFLICT (key) DO UPDATE SET value=excluded.value",
    [JSON.stringify(stats)]);
  return stats;
}

// Reuse the SQLite CSV parser (quoted commas, embedded newlines, POS tags).
// A malformed replacement never touches either live database.
function withEcdict(csv, tmp) {
  const file = path.join(tmp, 'ecdict.sqlite');
  execFileSync('python3', [path.join(__dirname, 'import_dict.py'), '--db', file, '--ecdict', csv, '--skip-corpus']);
  return openSnapshot(file);
}

async function main() {
  const [, , flag, csv] = process.argv;
  if (flag !== '--ecdict' || !csv || process.argv.length !== 4) {
    throw new Error('Usage: node import_dictionary.js --ecdict /path/to/ecdict.csv');
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mint-dict-'));
  let source;
  try {
    source = withEcdict(csv, tmp);
    await db.initSchema();
    const stats = await db.transaction(async (client) => {
      await client.query('LOCK TABLE books IN SHARE ROW EXCLUSIVE MODE');
      await replaceDictionary(client, source, true);
      return saveStats(client);
    });
    console.log(JSON.stringify(stats));
  } finally {
    source?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    await db.close();
  }
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { openSnapshot, collectTerms, replaceDictionary, replaceTerms, withEcdict, saveStats };
