'use strict';

const db = require('./db');

function cardId(ref) {
  const id = Number(ref?.id ?? ref?.cardId ?? ref);
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

function cultureCard(ref) {
  const id = cardId(ref);
  const body = ref?.cardBody || ref?.attrs || ref;
  if (!id || !(body?.title || body?.enTitle || body?.bodyText)) return null;
  const images = (value) => Array.isArray(value) ? value.filter((item) => item?.url) : [];
  return {
    id, bizType: 1, componentName: 'cultureCard',
    attrs: {
      title: body.title || '', enTitle: body.enTitle || '', subTitle: body.subTitle || '',
      bodyText: body.bodyText || '', shadeImgs: images(body.shadeImgs), landmarkImgs: images(body.landmarkImgs),
    },
  };
}

function references(article) {
  const refs = article.article_info?.cultureCards;
  return Array.isArray(refs) ? refs : [];
}

async function seedCards(client, article) {
  for (const ref of references(article)) {
    const card = cultureCard(ref);
    if (!card) continue;
    await client.query('INSERT INTO cards (id, article_id, data) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [card.id, article.id, card]);
    await client.query('INSERT INTO article_cards (article_id, card_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [article.id, card.id]);
  }
}

// A card can appear in more than one chapter. Show it once, in the order
// encountered, unlocked if any of those chapters has been finished.
async function collection(bookId) {
  const rows = await db.all(`
    SELECT a.data#>'{article_info,cultureCards}' AS refs, p.is_done
    FROM articles a JOIN books b ON b.id = a.book_id
    LEFT JOIN article_progress p ON p.article_id = a.id
    WHERE a.book_id = ? AND COALESCE(b.data->>'readable', 'true') IN ('1', 'true')
    ORDER BY a.chapter, a.id`, [bookId]);
  const cards = new Map();
  for (const row of rows) {
    if (!Array.isArray(row.refs)) continue;
    for (const ref of row.refs) {
      const id = cardId(ref);
      if (!id) continue;
      const known = cards.get(id);
      cards.set(id, {
        id, acquired: !!(known?.acquired || row.is_done),
        cardBody: known?.cardBody || cultureCard(ref)?.attrs || null,
      });
    }
  }
  const missing = [...cards.values()].filter((item) => item.acquired && !item.cardBody);
  if (missing.length) {
    const stored = await db.all('SELECT id, data FROM cards WHERE id = ANY(?::int[])', [missing.map((item) => item.id)]);
    for (const row of stored) cards.get(row.id).cardBody = cultureCard(row.data)?.attrs || null;
  }
  return [...cards.values()].map((card) => card.acquired && card.cardBody
    ? card : { id: card.id, acquired: false, cardBody: null });
}

module.exports = { references, cardId, cultureCard, collection, seedCards };
