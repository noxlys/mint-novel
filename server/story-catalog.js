'use strict';

const list = (value) => Array.isArray(value) ? value : [];
const key = (bookId) => 'story_rules:v1:' + bookId;

// Extract once during import. The three H5 requests for stats, tasks and the
// current task should not each decompress every chapter of a long book.
class StoryCatalog {
  constructor() {
    this.fields = new Map();
    this.tasks = new Map();
    this.referenced = new Set();
  }

  add(data) {
    const attrs = data.sku_chapter_attrs || data;
    // Names follow the preview format, including the spelling of "capacitys".
    for (const field of list(attrs.capacityInformation?.capacitys)) {
      const id = String(field?.id ?? field?.capacityId ?? '').trim();
      if (id && !this.fields.has(id)) this.fields.set(id, { ...field, id });
    }
    for (const task of list(attrs.taskInformation?.tasks)) {
      if (task?.id && !this.tasks.has(task.id)) this.tasks.set(task.id, task);
    }

    // Some exports contain the changes and gates but omit their labels.
    // Explicit metadata from any chapter always wins over an inferred ID.
    const remember = (entries) => {
      for (const entry of list(entries)) {
        if (typeof entry?.capacityId === 'string' && entry.capacityId.trim()) this.referenced.add(entry.capacityId);
      }
    };
    for (const page of list(data.article_info?.pages)) {
      for (const item of list(page.items)) {
        remember(item.capacityList);
        for (const line of list(item.dialogueData?.dialogueOptions)) remember(line.capacityList);
        for (const option of list(item.selectData?.options)) {
          remember(option.capacityList);
          for (const group of list(option.optionConditionList)) remember(group.conditions);
        }
      }
    }
  }

  definitions() {
    const capacities = [...this.fields.values()];
    for (const id of this.referenced) {
      if (!this.fields.has(id)) capacities.push({ id });
    }
    return { capacities, tasks: [...this.tasks.values()] };
  }

  async save(client, bookId) {
    await client.query('INSERT INTO meta(key, value) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [key(bookId), JSON.stringify(this.definitions())]);
  }
}

async function definitions({ client, bookId }) {
  const { rows: [record] } = await client.query(`
    SELECT (SELECT value FROM meta WHERE key = $1) AS rules,
           EXISTS(SELECT 1 FROM meta WHERE key = 'corpus') AS imported`, [key(bookId)]);
  if (record.rules) return JSON.parse(record.rules);

  // Earlier imports have no projection. Read in batches on the first visit.
  // Keep demo data live so changes to a hand-edited seed take effect directly.
  const catalog = new StoryCatalog();
  const book = await client.query('SELECT data FROM books WHERE id = $1', [bookId]);
  catalog.add(book.rows[0].data);
  let last = 0;
  for (;;) {
    const result = await client.query(`
      SELECT id, data FROM articles WHERE book_id = $1 AND id > $2 ORDER BY id LIMIT 16`, [bookId, last]);
    for (const chapter of result.rows) catalog.add(chapter.data);
    if (result.rowCount < 16) break;
    last = result.rows.at(-1).id;
  }
  // Production grants the API read-only access to the imported catalog.
  if (record.imported && process.env.MINT_MANAGED_SCHEMA !== '1' &&
      (await client.query("SELECT current_setting('transaction_read_only') AS mode")).rows[0].mode === 'off') {
    await catalog.save(client, bookId);
  }
  return catalog.definitions();
}

module.exports = { StoryCatalog, definitions };
