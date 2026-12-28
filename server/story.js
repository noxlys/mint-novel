'use strict';

const db = require('./db');
const { completeInTransaction } = require('./reading');
const rules = require('./story-rules');
const { timestamp } = require('./reading-stats');
const { StoryError, positiveId, chapterGraph, pageAt, optionAt, destination, makeNode, validStep, trace } = require('./story-graph');

const writes = new Set([...rules.writes, 'record_node', 'record_jump_entry', 'replay', 'reshape', 'switch_version', 'play_npc', 'npc_custom_name']);
const reads = new Set([...rules.reads, 'version_list', 'path_detail', 'current_run_state', 'story_endings', 'get_user_npc_play', 'npc_custom_names']);
const handles = (action) => writes.has(action) || reads.has(action);

function dbId(value) {
  const id = positiveId(value);
  if (!id || id > 2147483647) throw new StoryError(400, 'invalid story identifier');
  return id;
}

function newVersion() {
  return { names: {}, npcId: null };
}

async function getBook(client, action, input) {
  const bookId = input.bookId ?? input.book_id;
  const articleId = input.articleId ?? input.article_id;
  let where = 'b.id = $1';
  if (bookId == null) {
    where = 'b.id = (SELECT book_id FROM articles WHERE id = $1)';
    // The H5 character selector sends the book ID under the name articleId.
    if (action === 'play_npc') {
      where = `b.id = COALESCE(
        (SELECT id FROM books WHERE id = $1 AND data->>'reading_mode' = '1'),
        (SELECT book_id FROM articles WHERE id = $1))`;
    }
  }
  const result = await client.query(`
    SELECT b.id FROM books b
    WHERE ${where} AND COALESCE(b.data->>'readable', 'true') IN ('1', 'true')
      AND (b.data->>'reading_mode' = '1' OR EXISTS (
        SELECT 1 FROM articles a WHERE a.book_id = b.id AND a.data->>'article_type' = 'interactive_version'))
    `, [dbId(bookId ?? articleId)]);
  if (!result.rowCount) throw new StoryError(404, 'interactive book not found');
  return result.rows[0].id;
}

async function chapter(ctx, id) {
  const { rows } = await ctx.client.query(
    'SELECT id, chapter, data FROM articles WHERE book_id = $1 AND id = $2', [ctx.bookId, dbId(id)]);
  if (!rows.length) throw new StoryError(404, 'story chapter not found');
  const row = rows[0];
  return { id: row.id, chapter: row.chapter, graph: chapterGraph(row.data) };
}

async function loadPath(ctx, id) {
  const { rows } = await ctx.client.query(`
    SELECT entry, nodes, events, is_complete, updated_at FROM story_paths
    WHERE book_id = $1 AND version_id = $2 AND article_id = $3`, [ctx.bookId, ctx.version, id]);
  return rows[0] || { entry: null, nodes: {}, events: [], updated_at: null };
}

async function savePath(ctx, article, path, touch = true) {
  // Once the new timeline has moved, a delayed restart request must not reset it.
  if (ctx.version === 2) delete ctx.state.lastRestart;
  const { endKey, complete } = trace(article.graph, path);
  if (endKey && !ctx.state.unlocked.includes(endKey)) ctx.state.unlocked.push(endKey);
  const at = timestamp();
  await ctx.client.query(`
    INSERT INTO story_paths (book_id, version_id, article_id, entry, nodes, is_complete, end_key, updated_at, events)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (reader_id, book_id, version_id, article_id) DO UPDATE SET
      entry = excluded.entry, nodes = excluded.nodes, events = excluded.events, is_complete = excluded.is_complete,
      end_key = excluded.end_key, updated_at = excluded.updated_at`,
    [ctx.bookId, ctx.version, article.id, path.entry, path.nodes, complete || !!path.is_complete, endKey, at,
      JSON.stringify(path.events)]);
  // H5 sends submit_article_done separately. It owns lifetime completion
  // and word credits, while even a short visit is usable for resuming.
  if (touch && ctx.version === ctx.state.active) {
    await ctx.client.query(`
      INSERT INTO article_progress AS p (article_id, updated_at) VALUES ($1, $2)
      ON CONFLICT (reader_id, article_id) DO UPDATE SET updated_at = GREATEST(p.updated_at, excluded.updated_at)`,
      [article.id, at]);
  }
}

async function versions(ctx) {
  const paths = await ctx.client.query(`
    SELECT p.version_id, a.id, p.is_complete, p.updated_at FROM story_paths p
    JOIN articles a ON a.id = p.article_id AND a.book_id = p.book_id
    WHERE p.book_id = $1 ORDER BY a.chapter, a.id`, [ctx.bookId]);
  return {
    activeVersionId: ctx.state.active,
    versions: Object.keys(ctx.state.versions).map(Number).map((id) => {
      const saved = paths.rows.filter((row) => row.version_id === id);
      // Cross-chapter saves may share a millisecond. The destination comes
      // later in chapter order and already has an entry, even with no nodes.
      const latest = saved.reduce((last, row) =>
        !last || row.updated_at >= last.updated_at ? row : last, null);
      return {
        versionId: id, originVersion: id === 1, name: id === 1 ? '初次记忆版' : '重塑版',
        resumeArticleId: latest?.id ?? null,
        paths: saved.map((row) => ({
          articleId: row.id, isComplete: row.is_complete, updatedAt: row.updated_at,
        })),
      };
    }),
  };
}

async function currentEnding(ctx) {
  const { rows } = await ctx.client.query(`
    SELECT p.end_key, a.id, a.chapter FROM story_paths p
    JOIN articles a ON a.id = p.article_id AND a.book_id = p.book_id
    WHERE p.book_id = $1 AND p.version_id = $2 AND p.end_key IS NOT NULL
    ORDER BY p.updated_at DESC, a.chapter DESC LIMIT 1`, [ctx.bookId, ctx.version]);
  return rows[0];
}

async function endings(ctx) {
  const current = await currentEnding(ctx);
  // Titles and images always come from the catalog. Never echo client-supplied
  // ending text, or disclose content for a route that has not been reached.
  const { rows } = await ctx.client.query(`
    SELECT item FROM articles a
    CROSS JOIN LATERAL jsonb_path_query(a.data,
      '$.article_info.pages[*].items[*] ? (@.comName == "ending")') AS item
    WHERE a.book_id = $1`, [ctx.bookId]);
  const available = new Map(rows.map(({ item }) => [String(item.id), item]));
  return {
    outcomesTotalNumber: available.size,
    currentRunStoryEndKey: current?.end_key ?? null,
    endings: ctx.state.unlocked.filter((key) => available.has(key)).map((storyEndKey) => {
      const item = available.get(storyEndKey);
      const img = Array.isArray(item.img) ? item.img.filter((i) => i?.url).map((i) => ({ url: i.url })) : [];
      return { storyEndKey, endingContent: { titleCn: item.titleCn || '', contentCn: item.contentCn || '', img } };
    }),
  };
}

async function record(ctx, article, path, input) {
  if (input.fromPageId === 0 || input.fromPageId === '0') {
    // Opening a chapter is a marker only. It is not a page in the story.
    if (!path.updated_at) await savePath(ctx, article, path);
    return;
  }
  const pageId = positiveId(input.fromPageId);
  const settled = path.events.findLast((event) => event.pageId === pageId && event.kind === 'finish');
  const node = makeNode(article.graph, input, false, settled?.settlement);
  const chosen = path.events.find((event) => event.pageId === pageId && event.triggerType === 'OPTION_SELECT');
  if (chosen && chosen.triggerId.split(':')[2] !== node.content) {
    throw new StoryError(409, 'choice differs from recorded capacity change');
  }
  const previous = path.nodes[node.fromPageId];
  if (previous && validStep(article.graph, previous)) {
    if (previous.toPageId === node.toPageId && previous.content === node.content) return;
    // A replay first records the selected option. A task settled immediately
    // afterwards may override its default destination, but not the choice.
    if (!settled || previous.content !== node.content) {
      throw new StoryError(409, 'choose replay to change a recorded branch');
    }
  }
  await rules.choiceSnapshot(ctx, article, path, node, input.replayComponentId);
  await savePath(ctx, article, { ...path, nodes: { ...path.nodes, [node.fromPageId]: node } });
}

async function recordJump(ctx, source, sourcePath, input) {
  const page = pageAt(source.graph, input.sourcePageId);
  const sourcePageId = Number(page.id);
  const targetPageId = dbId(input.targetPageId);
  const targetLessonId = dbId(input.targetLessonId);
  const saved = sourcePath.nodes[sourcePageId];
  let expected;
  if (input.sourceType === 'OPTION_SELECT') {
    const [pageId, componentId, choice] = String(input.trigger_key || '').split(':');
    if (pageId && Number(pageId) !== sourcePageId) throw new StoryError(400, 'invalid jump origin');
    if (choice != null && saved && saved.content !== choice) throw new StoryError(409, 'different choice recorded');
    expected = destination(source.graph, page, optionAt(page, componentId || null, choice ?? saved?.content));
  } else if (input.sourceType === 'PAGE_NEXT') {
    expected = destination(source.graph, page);
  }
  if (!expected?.crossChapter || expected.lesson !== targetLessonId || expected.target !== targetPageId) {
    throw new StoryError(400, 'jump does not match this chapter');
  }
  const { rows } = await ctx.client.query(`
    SELECT id, chapter, data FROM articles WHERE book_id = $1 AND id <> $2
      AND COALESCE(data->>'sku_lesson_id', data#>>'{article_info,pages,0,lessonId}',
                   data#>>'{article_info,graphMap,nodes,0,lessonId}') = $3`,
    [ctx.bookId, source.id, String(targetLessonId)]);
  const target = rows.find((row) => row.data.article_info?.pages?.some((p) => Number(p.id) === targetPageId));
  if (!target) throw new StoryError(404, 'jump target not found in this book');
  const path = await loadPath(ctx, target.id);
  if (path.entry?.targetPageId === targetPageId) return target.id;
  if (Object.keys(path.nodes).length && trace(chapterGraph(target.data), path).entry.targetPageId !== targetPageId) {
    throw new StoryError(409, 'destination chapter already has progress');
  }
  path.entry = {
    sourceArticleId: source.id, sourcePageId, sourceType: input.sourceType,
    targetLessonId, targetPageId, triggerKey: input.trigger_key || '',
  };
  await savePath(ctx, { id: target.id, graph: chapterGraph(target.data) }, path, false);
  return target.id;
}

function resumePage(route) {
  const last = route.nodes.at(-1);
  return last?.toPageId ?? last?.fromPageId ?? route.entry.targetPageId;
}

// One transaction per page. Older H5 clients still submit the individual
// node, jump, task and completion requests separately.
async function advance(ctx, article, path, input) {
  if (ctx.version !== ctx.state.active) throw new StoryError(409, 'story version changed');
  const page = pageAt(article.graph, input.fromPageId);
  const from = Number(page.id);
  const route = trace(article.graph, path);
  const previous = route.nodes.at(-1);
  const retry = previous?.fromPageId === from;
  if (!retry && (route.complete || resumePage(route) !== from)) {
    throw new StoryError(409, 'story position changed');
  }
  const branch = (page.items || []).find((item) => item.selectData?.options?.length);
  const content = String(input.content ?? '');
  if (branch && (Number(branch.id) !== positiveId(input.replayComponentId) || !/^(0|[1-9]\d*)$/.test(content))) {
    throw new StoryError(400, 'choice and component required');
  }
  if (!branch && (content || input.replayComponentId != null)) throw new StoryError(400, 'unexpected choice');
  if (retry && previous.content !== content) throw new StoryError(409, 'choice already saved');
  const componentId = branch ? Number(branch.id) : null;
  const option = branch ? optionAt(page, componentId, content) : null;
  const next = destination(article.graph, page, option);
  if (!retry) await rules.advancePage(ctx, article, path, page, branch ? Number(content) : null, componentId);
  const settled = path.events.findLast((event) => event.pageId === from && event.kind === 'finish')?.settlement;
  const to = settled?.isJumpDone || next?.crossChapter ? null : settled?.jumpPageId ?? next?.target ?? null;
  if (!retry) {
    await record(ctx, article, path, { fromPageId: from, toPageId: to, content, replayComponentId: componentId });
  }
  let nextArticleId = article.id;
  let nextPageId = retry ? previous.toPageId : to;
  if (nextPageId === null) {
    if (next?.crossChapter && !settled?.isJumpDone) {
      nextArticleId = await recordJump(ctx, article, path, {
        sourcePageId: from, sourceType: branch ? 'OPTION_SELECT' : 'PAGE_NEXT',
        targetLessonId: next.lesson, targetPageId: next.target,
        trigger_key: branch ? [from, componentId, content].join(':') : '',
      });
      nextPageId = next.target;
    }
    await completeInTransaction(ctx.client, article.id, null);
  }
  return { success: true, versionId: ctx.version, nextArticleId, nextPageId };
}

async function forkChapter(ctx, article) {
  // The H5 switcher exposes exactly two slots. Always preserve the original.
  // Replace only the alternate timeline, cutting any later chapters off.
  const { client, bookId } = ctx;
  const alternate = { ...ctx, version: 2 };
  ctx.state.active = 2;
  if (ctx.version === 1) {
    ctx.state.versions[2] = structuredClone(ctx.state.versions[1]);
    await client.query('DELETE FROM story_paths WHERE book_id = $1 AND version_id = 2', [bookId]);
    await client.query(`
      INSERT INTO story_paths (book_id, version_id, article_id, entry, nodes, is_complete, end_key, updated_at, events)
      SELECT p.book_id, 2, p.article_id, p.entry, p.nodes, p.is_complete, p.end_key, p.updated_at, p.events
      FROM story_paths p JOIN articles a ON a.id = p.article_id AND a.book_id = p.book_id
      WHERE p.book_id = $1 AND p.version_id = 1 AND (a.chapter, a.id) < ($2, $3)`,
      [bookId, article.chapter, article.id]);
  } else {
    await client.query(`
      DELETE FROM story_paths p WHERE p.book_id = $1 AND p.version_id = 2
        AND NOT EXISTS (SELECT 1 FROM articles a WHERE a.id = p.article_id AND a.book_id = p.book_id
                        AND (a.chapter, a.id) < ($2, $3))`, [bookId, article.chapter, article.id]);
  }
  return alternate;
}

async function replay(ctx, article, path, input) {
  const route = trace(article.graph, path);
  if (input.mode === 'restart') {
    if (positiveId(input.toPageId) !== article.graph.first) throw new StoryError(400, 'invalid restart page');
    const key = [ctx.version, article.id, positiveId(input.fromPageId), article.graph.first].join(':');
    // The first response may have been lost after the transaction committed.
    if (ctx.state.active === 2 && ctx.state.lastRestart === key) return { success: true, versionId: 2 };
    if (ctx.version !== ctx.state.active || !route.complete || positiveId(input.fromPageId) !== resumePage(route)) {
      throw new StoryError(409, 'restart requires the completed chapter');
    }
    const alternate = await forkChapter(ctx, article);
    delete ctx.state.lastReplay;
    await savePath(alternate, article, { entry: null, nodes: {}, events: [] });
    ctx.state.lastRestart = key;
    return { success: true, versionId: alternate.version };
  }
  const index = route.nodes.findIndex((node) => node.fromPageId === positiveId(input.fromPageId));
  if (index < 0) throw new StoryError(409, 'replay requires a visited choice');
  const selected = makeNode(article.graph, input, true);
  const key = [ctx.version, article.id, selected.fromPageId, selected.toPageId, selected.content].join(':');
  const result = { success: true, versionId: 2 };
  if (ctx.state.active === 2 && ctx.state.lastReplay === key) return result;
  selected.attributeStates = route.nodes[index].attributeStates;
  const prefix = [...route.nodes.slice(0, index), selected];
  const alternate = await forkChapter(ctx, article);
  ctx.state.lastReplay = key;
  const page = pageAt(article.graph, selected.fromPageId);
  const events = rules.beforeChoice(path.events, prefix.slice(0, -1), page, input.replayComponentId);
  await rules.choiceSnapshot(alternate, article, path, selected, input.replayComponentId, events);
  const branch = { entry: path.entry, events, nodes: Object.fromEntries(prefix.map((node) => [node.fromPageId, node])) };
  await savePath(alternate, article, branch);
  const expected = destination(article.graph, page, optionAt(page, input.replayComponentId, selected.content));
  if (expected?.crossChapter) {
    await recordJump(alternate, article, branch, {
      sourceType: 'OPTION_SELECT', sourcePageId: selected.fromPageId,
      targetLessonId: expected.lesson, targetPageId: expected.target,
      trigger_key: [selected.fromPageId, input.replayComponentId ?? '', selected.content].join(':'),
    });
  }
  return result;
}

// The legacy route supplies a book and a visited page, without a chapter.
async function reshapeInput(ctx, input) {
  const fromPageId = dbId(input.from_page_id ?? input.fromPageId);
  const { rows } = await ctx.client.query(`
    SELECT article_id FROM story_paths WHERE book_id = $1 AND version_id = $2 AND nodes ? $3`,
    [ctx.bookId, ctx.version, String(fromPageId)]);
  if (rows.length !== 1) throw new StoryError(409, 'choice does not identify one visited chapter');
  const article = await chapter(ctx, rows[0].article_id);
  const page = pageAt(article.graph, fromPageId);
  const content = String(input.option_id ?? input.optionId);
  const next = destination(article.graph, page, optionAt(page, null, content));
  return { article, choice: { fromPageId, content, toPageId: next?.crossChapter ? 0 : next?.target ?? 0 } };
}

async function apply(ctx, action, input) {
  const version = ctx.state.versions[ctx.version];
  if (rules.reads.has(action)) return rules.read(ctx, action);
  switch (action) {
    case 'version_list': return versions(ctx);
    case 'switch_version':
      ctx.state.active = ctx.version;
      return { success: true, activeVersionId: ctx.version };
    case 'story_endings': return endings(ctx);
    case 'current_run_state': {
      const ending = await currentEnding(ctx);
      return { isEnded: !!ending, endingChapter: ending?.chapter ?? null, endingArticleId: ending?.id ?? null };
    }
    case 'npc_custom_names': return Object.values(version.names);
    case 'npc_custom_name': {
      const npcId = dbId(input.npcId);
      const nameEn = String(input.nameEn ?? '').trim();
      const nameZh = String(input.nameZh ?? '').trim();
      if (!nameEn || nameEn.length > 128 || nameZh.length > 128) throw new StoryError(400, 'invalid character name');
      version.names[npcId] = { npcId, nameEn, nameZh };
      return { success: true };
    }
    case 'play_npc':
      version.npcId = dbId(input.npcId);
      return { success: true };
    case 'get_user_npc_play': return version.npcId ? { npcId: version.npcId } : {};
  }
  const { article, choice } = action === 'reshape' ? await reshapeInput(ctx, input) :
    { article: await chapter(ctx, input.articleId ?? input.article_id), choice: input };
  const path = await loadPath(ctx, article.id);
  if (rules.writes.has(action)) {
    const count = path.events.length;
    const result = await rules.write(ctx, action, input, article.graph, path);
    if (path.events.length !== count) await savePath(ctx, article, path);
    return result;
  }
  if (action === 'path_detail') {
    const route = trace(article.graph, path);
    return {
      storyEntry: route.entry, pathNodes: route.nodes,
      storyPath: { articleId: article.id, isComplete: !!path.is_complete, updatedAt: path.updated_at,
        resumePageId: resumePage(route), hasProgress: !!path.updated_at },
    };
  }
  if (action === 'record_node' && input.mode === 'advance') return advance(ctx, article, path, input);
  if (action === 'record_node') await record(ctx, article, path, input);
  if (action === 'record_jump_entry') await recordJump(ctx, article, path, input);
  if (action === 'replay' || action === 'reshape') return replay(ctx, article, path, choice);
  return { success: true, versionId: ctx.version };
}

async function handle(action, input) {
  return db.transaction(async (client) => {
    const bookId = await getBook(client, action, input);
    const key = 'interactive:v1:' + bookId;
    const { rows } = await client.query('SELECT value FROM story_state WHERE key = $1', [key]);
    const state = rows.length ? JSON.parse(rows[0].value) : { active: 1, versions: { 1: newVersion() }, unlocked: [] };
    const requested = input.versionId ?? input.version_id ?? input.version;
    const version = requested == null || requested === '' ? state.active : positiveId(requested);
    if (!version || !state.versions[version]) throw new StoryError(404, 'story version not found');
    const before = JSON.stringify(state);
    const result = await apply({ client, bookId, version, state }, action, input);
    const after = JSON.stringify(state);
    if (after !== before) {
      await client.query(`
        INSERT INTO story_state (key, value) VALUES ($1, $2)
        ON CONFLICT (reader_id, key) DO UPDATE SET value = excluded.value`, [key, after]);
    }
    return result;
  });
}

module.exports = { handles, handle, StoryError };
