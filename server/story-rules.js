'use strict';

const { StoryError, positiveId, pageAt, trace } = require('./story-graph');
const { timestamp } = require('./reading-stats');
const { definitions } = require('./story-catalog');

const reads = new Set(['book_capacities', 'capacities_list', 'book_tasks', 'play_npc_current_task']);
const writes = new Set(['capacity_change', 'play_npc_start_tasks', 'play_npc_task_over']);

function list(value) {
  return Array.isArray(value) ? value : [];
}

async function load(ctx, beforeChapter) {
  const catalog = await definitions(ctx);
  const state = { capacities: new Map(), tasks: new Map(), started: new Map() };
  const names = ctx.state.versions[ctx.version].names;
  for (const field of catalog.capacities) {
    const { id, npcInfo: npc } = field;
    state.capacities.set(id, {
      capacityId: id, label: field.label || id, labelEn: field.labelEn || field.label || id,
      description: field.description || '', capacityMode: field.capacityMode || 'person',
      npcInfo: npc ? { ...npc, customName: names[npc.id] ?? npc.customName } : null,
      defaultNumer: Number.isFinite(field.defaultNumer) ? field.defaultNumer : 0,
      activated: false, totalValue: null, activedAt: null, updatedAt: null,
    });
  }
  for (const task of catalog.tasks) {
    const endTrigger = task.endTrigger || { endList: list(task.endList) };
    state.tasks.set(task.id, { ...task, endTrigger });
  }
  if (!state.capacities.size && !state.tasks.size) return state;
  const params = [ctx.bookId, ctx.version];
  if (beforeChapter) params.push(beforeChapter.chapter, beforeChapter.id);
  const paths = await ctx.client.query(`
    SELECT p.events FROM story_paths p JOIN articles a ON a.id = p.article_id AND a.book_id = p.book_id
    WHERE p.book_id = $1 AND p.version_id = $2 AND p.events <> '[]'::jsonb
      ${beforeChapter ? 'AND (a.chapter, a.id) < ($3, $4)' : ''}
    ORDER BY a.chapter, a.id`, params);
  for (const { events } of paths.rows) {
    for (const event of events) applyEvent(state, event);
  }
  return state;
}

function activate(capacity, delta, at) {
  if (!capacity) return;
  const total = (capacity.totalValue ?? capacity.defaultNumer) + delta;
  if (!Number.isFinite(total)) throw new StoryError(400, 'invalid capacity total');
  capacity.totalValue = total;
  if (!capacity.activated || delta !== 0) capacity.updatedAt = at;
  capacity.activedAt ??= at;
  capacity.activated = true;
}

// Save causes, not a cumulative balance. Copying or dropping part of a
// chapter on replay then naturally rolls its stats and tasks back together.
function applyEvent(state, event) {
  const { id, at } = event;
  if (event.kind === 'change') return activate(state.capacities.get(id), event.delta, at);
  const task = state.tasks.get(id);
  if (!task) return;
  if (event.kind === 'start') {
    state.started.set(id, { taskId: id, resultStatus: 0, activeOrder: event.order, activedAt: at });
    for (const field of list(task.activeValues)) activate(state.capacities.get(field.categoryId), 0, at);
  } else if (event.kind === 'finish' && state.started.has(id)) {
    const active = state.started.get(id);
    active.resultStatus = event.settlement.resultStatus;
    active.settlement = event.settlement;
  }
}

function related(task) {
  const ids = new Set(list(task.activeValues).map((entry) => entry.categoryId));
  for (const side of [task.judgements?.success, task.judgements?.failure]) {
    for (const group of list(side?.groups)) {
      for (const c of list(group.conditions)) ids.add(c.categoryId ?? c.capacityId);
    }
  }
  return ids;
}

async function read(ctx, action) {
  const { capacities, tasks, started } = await load(ctx);
  if (action === 'book_tasks') {
    return { versionId: ctx.version, tasks: [...tasks.values()], activedTasks: [...started.values()] };
  }
  if (action === 'play_npc_current_task') {
    const active = [...started.values()].filter((t) => !t.resultStatus).sort((a, b) => b.activeOrder - a.activeOrder)[0];
    if (!active) return { task: null, relatedStats: [] };
    const task = tasks.get(active.taskId);
    const relatedCapacities = [...related(task)].map((id) => capacities.get(id)).filter(Boolean);
    return { task: {
      bookTaskId: task.id, taskName: task.name, description: task.description,
      activeOrder: active.activeOrder, activedAt: active.activedAt, relatedCapacities,
    } };
  }
  return { capacities: [...capacities.values()] };
}

function trigger(graph, input) {
  const page = pageAt(graph, input.pageId);
  const parts = String(input.triggerId ?? '').split(':');
  const pageId = positiveId(parts[0]);
  const componentId = positiveId(parts[1]);
  const component = list(page.items).find((item) => Number(item.id) === componentId);
  if (pageId !== Number(page.id) || !component || parts[0] !== String(pageId) ||
      parts[1] !== String(componentId) || parts.length > 3 ||
      (parts.length === 3 && !/^(0|[1-9]\d*)$/.test(parts[2]))) {
    throw new StoryError(400, 'invalid story trigger');
  }
  return {
    component, index: parts[2] == null ? null : Number(parts[2]),
    origin: { pageId, componentId, triggerType: input.triggerType, triggerId: parts.join(':') },
  };
}

function configuredChanges({ component, index, origin }) {
  const type = origin.triggerType;
  if (type === 'OPTION_SELECT' && index != null) return list(component.selectData?.options?.[index]?.capacityList);
  if (type === 'CLICK_NEXT' && index != null) return list(component.dialogueData?.dialogueOptions?.[index]?.capacityList);
  if (index == null && (type === 'PAGE_ENTER' || type === 'CLICK_NEXT')) {
    const timing = type === 'PAGE_ENTER' ? 'enterComponent' : 'clickNext';
    // Entering a gated choice also reveals its required stats without
    // awarding points. An explicit enter effect overrides that zero delta.
    const required = type !== 'PAGE_ENTER' ? [] : list(component.selectData?.options)
      .flatMap((option) => list(option.optionConditionList))
      .flatMap((group) => list(group.conditions))
      .map((condition) => ({ capacityId: condition.capacityId, capacityValue: 0 }));
    return [...required, ...list(component.capacityList).filter((c) => c.triggerType === timing)];
  }
  return [];
}

function configuredDeltas(source) {
  return new Map(configuredChanges(source).map((c) => [c.capacityId, c.capacityValue ?? 0]));
}

function change(state, path, source, input, add) {
  const { origin, index } = source;
  const changes = list(input.changes);
  if (!changes.length || changes.length > 20) throw new StoryError(400, 'invalid changes');
  const allowed = configuredDeltas(source);
  if (origin.triggerType === 'OPTION_SELECT') {
    const recorded = path.nodes[origin.pageId]?.content;
    const different = path.events.some((e) => e.pageId === origin.pageId && e.componentId === origin.componentId &&
      e.triggerType === 'OPTION_SELECT' && e.triggerId !== origin.triggerId);
    if (different || (recorded != null && recorded !== String(index))) {
      throw new StoryError(409, 'choose replay to change a recorded branch');
    }
    // Retrying an option that spent its last ticket must still succeed.
    if (!path.events.some((event) => event.triggerId === origin.triggerId && event.triggerType === origin.triggerType)) {
      checkRequirements(source.component.selectData?.options?.[index], state);
    }
  }
  return changes.map((entry) => {
    const { capacityId: id, changeValue: delta } = entry || {};
    const capacity = state.capacities.get(id);
    if (!capacity || !Number.isFinite(delta) || allowed.get(id) !== delta) {
      throw new StoryError(400, 'capacity change does not match story');
    }
    const existing = path.events.some((e) => e.kind === 'change' && e.id === id &&
      e.triggerId === origin.triggerId && e.triggerType === origin.triggerType);
    if (!existing) add({ kind: 'change', id, delta });
    return {
      capacityId: id, status: existing ? 1 : 0, changeValue: existing ? 0 : delta,
      isActivated: capacity.activated, totalValue: capacity.totalValue,
    };
  });
}

const operators = new Map([
  ['gt', (a, b) => a > b], ['lt', (a, b) => a < b], ['eq', (a, b) => a === b],
  ['gte', (a, b) => a >= b], ['lte', (a, b) => a <= b],
]);

function checkRequirements(option, state) {
  const requirements = list(option?.optionConditionList).flatMap((group) => list(group.conditions))
    .filter((c) => c.capacityId && c.conditionOperator != null);
  if (!requirements.length) return;
  const matches = (c) => {
    const field = state.capacities.get(c.capacityId);
    const compare = operators.get(c.conditionOperator);
    return field && compare && compare(field.totalValue ?? field.defaultNumer, Number(c.capacityValue ?? 0));
  };
  const required = requirements.filter((c) => c.conditionRelation !== 'or');
  if ((required.length && required.every(matches)) ||
      requirements.some((c) => c.conditionRelation === 'or' && matches(c))) return;
  throw new StoryError(409, 'choice requirements not met');
}

// A choice may consume the very item that unlocked it. The WebView needs the
// values from before selection when the reader returns to that choice later.
async function choiceSnapshot(ctx, article, path, node, componentId, priorEvents) {
  const page = pageAt(article.graph, node.fromPageId);
  const component = list(page.items).find((item) => item.selectData?.options &&
    (componentId == null || Number(item.id) === Number(componentId)));
  const options = list(component?.selectData?.options);
  if (!options.some((option) => list(option.optionConditionList).length)) return;
  if (node.content === '') throw new StoryError(400, 'missing choice');
  const events = priorEvents ?? beforeChoice(path.events, trace(article.graph, path).nodes, page, componentId);
  const state = await load(ctx, article);
  for (const event of events) applyEvent(state, event);
  checkRequirements(options[Number(node.content)], state);
  node.attributeStates = {
    capacities: [...state.capacities.values()].filter((field) => field.activated)
      .map((field) => ({ id: field.capacityId, nameEn: field.labelEn, currentValue: field.totalValue })),
    tasks: [...state.started.values()].filter((item) => !item.resultStatus)
      .map((item) => ({ id: item.taskId, nameEn: state.tasks.get(item.taskId).name })),
  };
}

function matches(side, capacities) {
  return list(side?.groups).some((group) => {
    const conditions = list(group.conditions).filter((c) => operators.has(c.operator) && (c.categoryId || c.capacityId));
    const check = (c) => {
      const field = capacities.get(c.categoryId ?? c.capacityId);
      return operators.get(c.operator)(field?.totalValue ?? field?.defaultNumer ?? 0, Number(c.value ?? c.capacityValue ?? 0));
    };
    return conditions.length && (group.operator === 'or' ? conditions.some(check) : conditions.every(check));
  });
}

function settle(task, capacities, graph) {
  // The preview evaluates success groups before failure groups. A task with
  // no matching failure condition is complete once the end trigger is hit.
  const failed = !matches(task.judgements?.success, capacities) && matches(task.judgements?.failure, capacities);
  const target = failed ? task.failureResult : task.result;
  const isJumpDone = target?.isJumpDone === true;
  const jumpPageId = isJumpDone ? null : positiveId(target?.page?.pageId);
  if (jumpPageId != null) pageAt(graph, jumpPageId);
  return { resultStatus: failed ? 2 : 1, isJumpDone, jumpPageId };
}

function taskMatches(task, origin, start) {
  const end = task.endTrigger;
  const triggers = start ? [task.startTrigger] : list(end?.endList).length ? end.endList : [end];
  return triggers.some((point) => {
    if (!point || Number(point.pageId) !== origin.pageId || Number(point.componentId) !== origin.componentId) return false;
    const enter = start ? point.triggerType !== 'clickNext' : point.triggerType === 'enterComponent';
    return origin.triggerType === (enter ? 'PAGE_ENTER' : 'PAGE_NEXT');
  });
}

function tasksAtTrigger(state, graph, source, ids, start, add) {
  const { origin, index } = source;
  if (index != null || !Array.isArray(ids) || !ids.length || ids.length > 10) {
    throw new StoryError(400, 'invalid task batch');
  }
  return ids.map((id) => {
    const task = state.tasks.get(id);
    if (!task) throw new StoryError(400, 'unknown story task');
    if (!taskMatches(task, origin, start)) throw new StoryError(400, 'task does not match trigger');

    const active = state.started.get(id);
    if (start) {
      if (!active) add({ kind: 'start', id, order: state.started.size + 1 });
      return { bookTaskId: id, status: active ? 1 : 0, task: state.started.get(id) };
    }
    if (!active) throw new StoryError(409, 'task has not started');
    if (active.settlement) return { bookTaskId: id, status: 1, settlement: active.settlement };
    const settlement = settle(task, state.capacities, graph);
    add({ kind: 'finish', id, settlement });
    return { bookTaskId: id, status: 0, settlement };
  });
}

// Native and web-v2 acknowledge a whole page at once. Derive its effects from
// the catalog, using exactly the same triggers and deduplication as H5.
async function advancePage(ctx, article, path, page, choice, componentId) {
  const state = await load(ctx, article);
  if (!state.capacities.size && !state.tasks.size) return;
  for (const event of path.events) applyEvent(state, event);
  const at = timestamp();
  function fire(component, triggerType, index = null) {
    const pageId = Number(page.id);
    const id = Number(component.id);
    const triggerId = [pageId, id, ...(index == null ? [] : [index])].join(':');
    const origin = { pageId, componentId: id, triggerType, triggerId };
    const source = { component, index, origin };
    const add = (values) => {
      const event = { ...origin, ...values, at };
      applyEvent(state, event);
      path.events.push(event);
    };
    const changes = Array.from(configuredDeltas(source), ([capacityId, changeValue]) => ({ capacityId, changeValue }));
    if (changes.length) change(state, path, source, { changes }, add);
    if (triggerType !== 'PAGE_ENTER' && triggerType !== 'PAGE_NEXT') return;
    for (const start of [true, false]) {
      for (const task of state.tasks.values()) {
        if (!taskMatches(task, origin, start) || (!start && !state.started.has(task.id))) continue;
        tasksAtTrigger(state, article.graph, source, [task.id], start, add);
      }
    }
  }
  for (const component of list(page.items)) {
    fire(component, 'PAGE_ENTER');
    list(component.dialogueData?.dialogueOptions).forEach((_, i) => fire(component, 'CLICK_NEXT', i));
    const selected = choice != null && Number(component.id) === componentId;
    if (selected) fire(component, 'OPTION_SELECT', choice);
    fire(component, 'CLICK_NEXT');
    fire(component, 'PAGE_NEXT');
    if (selected) break;
  }
}

async function write(ctx, action, input, graph, path) {
  const source = trigger(graph, input);
  const state = await load(ctx);
  const at = timestamp();
  const add = (values) => {
    const event = { ...source.origin, ...values, at };
    applyEvent(state, event);
    path.events.push(event);
  };
  const results = action === 'capacity_change' ? change(state, path, source, input, add) :
    tasksAtTrigger(state, graph, source, input.bookTaskIds, action === 'play_npc_start_tasks', add);
  return { success: true, results };
}

// H5 settles the replacement choice after replay. Keep effects that happened
// on entry to the choice, before either branch was selected.
function beforeChoice(events, prefix, page, componentId) {
  const earlier = new Set(prefix.map((node) => node.fromPageId));
  const index = page.items.findIndex((item) => item.selectData?.options &&
    (componentId == null || Number(item.id) === Number(componentId)));
  const ids = new Set(page.items.slice(0, index).map((item) => Number(item.id)));
  return events.filter((event) => earlier.has(event.pageId) || (event.pageId === Number(page.id) &&
    (ids.has(event.componentId) || (event.componentId === Number(page.items[index].id) && event.triggerType === 'PAGE_ENTER'))));
}

module.exports = { reads, writes, read, write, beforeChoice, choiceSnapshot, advancePage };
