'use strict';

class StoryError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function positiveId(value) {
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(String(value))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function chapterGraph(article) {
  const info = article.article_info || {};
  const pages = new Map((info.pages || []).map((page) => [Number(page.id), page]));
  const nodes = info.graphMap?.nodes || [];
  const start = nodes.find((node) => node.pageIsChapterStartPoint && pages.has(Number(node.id)));
  const first = start ? Number(start.id) : pages.keys().next().value;
  if (!first) throw new StoryError(404, 'story chapter has no pages');
  const lessonId = positiveId(article.sku_lesson_id ?? pages.get(first).lessonId ?? start?.lessonId);
  return { pages, first, lessonId, edges: info.graphMap?.edges || [] };
}

function pageAt(graph, value) {
  const page = graph.pages.get(positiveId(value));
  if (!page) throw new StoryError(400, 'unknown story page');
  return page;
}

// The WebView submits a zero-based option index as a string. The option's
// own database ID is not the index displayed to the reader.
function optionAt(page, componentId, content) {
  const item = (page.items || []).find((candidate) =>
    candidate.selectData?.options && (componentId == null || Number(candidate.id) === Number(componentId)));
  if (!item || !/^\d+$/.test(String(content))) throw new StoryError(400, 'invalid story choice');
  const option = item.selectData.options[Number(content)];
  if (!option) throw new StoryError(400, 'unknown story choice');
  return option;
}

function destination(graph, page, option) {
  const [lesson, target] = option?.nextPageItems || [];
  if (lesson && target && Number(lesson) !== graph.lessonId) {
    return { lesson: Number(lesson), target: Number(target), crossChapter: true };
  }
  const next = positiveId(option?.nextPage);
  if (next) return { target: next, crossChapter: false };
  if (Number(lesson) === graph.lessonId && positiveId(target)) {
    return { target: Number(target), crossChapter: false };
  }
  const edges = graph.edges.filter((edge) => Number(edge.source) === Number(page.id));
  const local = edges.find((edge) => edge.sourceLessonId === edge.targetLessonId);
  if (local) return { target: Number(local.target), crossChapter: false };
  const cross = edges.find((edge) => edge.targetLessonId != null);
  if (cross) return { lesson: Number(cross.targetLessonId), target: Number(cross.target), crossChapter: true };
  return null;
}

function makeNode(graph, input, replay = false, settlement = null) {
  const from = positiveId(input.fromPageId);
  const page = pageAt(graph, from);
  const content = input.content == null ? '' : String(input.content);
  const option = replay || content !== '' ? optionAt(page, input.replayComponentId, content) : null;
  const expected = destination(graph, page, option);
  let to = input.toPageId;
  // For a cross-chapter replay the WebView can send the local fallback edge.
  // Its actual target is recorded separately as the next chapter's entry.
  if (replay && (expected?.crossChapter || to === 0 || to === '0')) to = null;
  if (to !== null) {
    to = positiveId(to);
    if (!to || from === to || !graph.pages.has(to)) throw new StoryError(400, 'invalid story destination');
  }
  const ending = (page.items || []).find((item) => item.comName === 'ending' &&
    (input.storyEndKey == null || String(item.id) === String(input.storyEndKey)));
  if (((input.isStoryEnd || input.storyEndKey != null) && !ending) || (ending && to !== null)) {
    throw new StoryError(400, 'ending does not match page');
  }
  const target = settlement?.isJumpDone || expected?.crossChapter ? null : settlement?.jumpPageId ?? expected?.target;
  if (!ending && target !== undefined && to !== target) {
    throw new StoryError(400, 'destination does not match story route');
  }
  const node = {
    fromPageId: from, toPageId: to, content,
    attributeStates: input.attributeStates || {},
    statDeltaStates: Array.isArray(input.statDeltaStates) ? input.statDeltaStates : [],
  };
  if (ending && to === null) {
    node.isStoryEnd = true;
    node.storyEndKey = String(ending.id);
  }
  return node;
}

// A catalog update can retire a destination or replace the ending component
// on the same page. Keep the old save but resume before the missing step.
function validStep(graph, node) {
  const page = graph.pages.get(node.fromPageId);
  if (!page || (node.toPageId !== null && !graph.pages.has(node.toPageId))) return false;
  return !node.storyEndKey || (page.items || []).some((item) =>
    item.comName === 'ending' && String(item.id) === node.storyEndKey);
}

// Follow the connected path from the actual entry, not HTTP arrival order.
// The client can submit consecutive pages without waiting for the first POST.
function trace(graph, path) {
  const entry = path.entry && graph.pages.has(path.entry.targetPageId)
    ? path.entry : { targetPageId: graph.first };
  const nodes = [];
  const seen = new Set();
  let page = entry.targetPageId;
  while (page && path.nodes[page] && !seen.has(page)) {
    const node = path.nodes[page];
    if (!validStep(graph, node)) break;
    seen.add(page);
    nodes.push(node);
    page = node.toPageId;
  }
  const last = nodes.at(-1);
  return {
    entry, nodes, complete: last?.toPageId === null,
    endKey: last?.storyEndKey ?? null,
  };
}

module.exports = { StoryError, positiveId, chapterGraph, pageAt, optionAt, destination, makeNode, validStep, trace };
