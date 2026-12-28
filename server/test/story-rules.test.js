'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./support');

const bookId = 201;
const articleId = 3001;
const first = 42725;
const choice = 42726;
const steady = 42727;
const signal = 42728;
const taskId = 6102;
const start = { triggerType: 'PAGE_ENTER', triggerId: '42726:100002', bookTaskIds: [taskId] };
const finish = { triggerType: 'PAGE_NEXT', triggerId: '42726:100004', bookTaskIds: [taskId] };
const flash = (index) => ({
  triggerType: 'OPTION_SELECT', triggerId: '42726:100004:' + index,
  changes: [{ capacityId: 'flashes', changeValue: index === 0 ? 0 : 3 }],
});

function player({ api, request }, versionId = 1, worker = 0) {
  const payload = (input) => ({ bookId, articleId, versionId, pageId: choice, ...input });
  const call = (name, input) => api('interactive_story/' + name, payload(input), worker);
  const get = (name) => api('interactive_story/' + name + '?bookId=201&versionId=' + versionId, undefined, worker);
  return {
    call, get,
    async error(name, input, code) {
      const response = await request('interactive_story/' + name, payload(input), worker);
      const value = await response.json();
      assert.equal(value.code, code, name + ': ' + value.message);
    },
    step: (fromPageId, toPageId, content = '') => call('record_node', { fromPageId, toPageId, content }),
    task: async () => (await get('play_npc_current_task')).task,
    capacity: async () => (await get('book_capacities')).capacities[0],
    start: async () => (await call('play_npc_start_tasks', start)).results[0],
    finish: async () => (await call('play_npc_task_over', finish)).results[0],
    change: async (index) => (await call('capacity_change', flash(index))).results[0],
  };
}

test('stats and tasks settle once, roll back at the choice and lead to two different endings', async (t) => {
  const app = await setup(t, null, 2);
  const a = player(app);
  const b = player(app, 1, 1);
  assert.equal((await a.capacity()).activated, false);
  assert.equal((await a.get('book_tasks')).tasks[0].name, 'Keep the Promise');
  assert.equal(await a.task(), null);
  await a.step(first, choice);
  const accepted = await Promise.all([a.start(), b.start()]);
  assert.deepEqual(accepted.map((x) => x.status).sort(), [0, 1]);
  const active = await b.task();
  assert.equal(active.bookTaskId, taskId);
  assert.equal(active.relatedCapacities[0].totalValue, 0);
  assert.equal((await a.capacity()).activated, true);
  assert.equal((await a.change(0)).status, 0);
  const completed = await Promise.all([a.finish(), b.finish()]);
  assert.deepEqual(completed.map((x) => x.status).sort(), [0, 1]);
  for (const result of completed) {
    assert.deepEqual(result.settlement, { resultStatus: 1, isJumpDone: false, jumpPageId: steady });
  }
  assert.equal(await b.task(), null);
  await a.step(choice, steady, '0');
  await a.step(steady, null);
  assert.equal((await a.get('story_endings')).currentRunStoryEndKey, '100003');
  const replay = { fromPageId: choice, toPageId: signal, content: '1', replayComponentId: 100004 };
  await a.call('replay', replay);
  const c = player(app, 2);
  const d = player(app, 2, 1);
  assert.deepEqual(await c.task(), active);
  assert.equal((await c.capacity()).totalValue, 0);
  await c.error('capacity_change', flash(0), 409);
  const applied = await Promise.all([c.change(1), d.change(1), c.change(1)]);
  assert.deepEqual(applied.map((x) => x.status).sort(), [0, 1, 1]);
  assert.equal(applied.filter((x) => x.changeValue === 3).length, 1);
  assert.ok(applied.every((x) => x.isActivated && x.totalValue === 3));
  assert.deepEqual((await d.finish()).settlement, { resultStatus: 2, isJumpDone: false, jumpPageId: signal });
  await c.step(choice, signal, '1');
  await c.step(signal, null);
  await app.start();
  assert.deepEqual((await c.get('book_tasks')).activedTasks.map((x) => x.resultStatus), [2]);
  assert.equal((await c.get('story_endings')).currentRunStoryEndKey, '100005');
  assert.equal((await c.change(1)).totalValue, 3);
  assert.equal((await c.finish()).status, 1);
  assert.equal((await a.capacity()).totalValue, 0);
  assert.equal((await a.get('book_tasks')).activedTasks[0].resultStatus, 1);
  await c.call('replay', { ...replay, content: '0', toPageId: steady });
  assert.equal((await c.capacity()).totalValue, 0);
  assert.equal((await c.task()).bookTaskId, taskId);
  assert.equal((await c.get('current_run_state')).isEnded, false);
  assert.equal((await c.get('story_endings')).endings.length, 2);
});

test('invalid or partial event batches do not grant points or activate a task', async (t) => {
  const app = await setup(t);
  const a = player(app);
  await a.error('play_npc_task_over', finish, 409);
  await a.error('play_npc_start_tasks', { ...start, triggerId: '42726:100004' }, 400);
  await a.error('play_npc_start_tasks', { ...start, bookTaskIds: [taskId, 9999] }, 400);
  assert.equal(await a.task(), null);
  await a.error('capacity_change', { ...flash(1), changes: [{ capacityId: 'flashes', changeValue: 99 }] }, 400);
  await a.error('capacity_change', { ...flash(1), changes: [...flash(1).changes, null] }, 400);
  await a.error('capacity_change', { ...flash(1), pageId: first }, 400);
  await a.error('capacity_change', { ...flash(1), triggerId: '42726:0100004:1' }, 400);
  await a.error('capacity_change', { ...flash(1), triggerId: '42726:100004:0' }, 400);
  assert.deepEqual((await a.get('version_list')).versions[0].paths, []);
  assert.equal((await a.capacity()).totalValue, null);
  await a.change(1);
  await a.error('record_node', { fromPageId: choice, toPageId: steady, content: '0' }, 409);
  await a.error('capacity_change', flash(0), 409);
  assert.equal((await a.capacity()).totalValue, 3);
});

test('dialogue, narration and gated choices use the configured trigger and the active NPC name', async (t) => {
  const app = await setup(t);
  const a = player(app);
  const { data } = (await app.pool.query('SELECT data FROM articles WHERE id = 3001')).rows[0];
  data.sku_chapter_attrs.capacityInformation.capacitys.push(
    { id: 'trust', label: '信任', defaultNumer: 4, capacityMode: 'relateNpc', npcInfo: { id: 11, name: 'Traveler' } },
    { id: 'key', label: '钥匙', defaultNumer: 1 });
  const [p1, p2] = data.article_info.pages;
  p1.items[0].dialogueData.dialogueOptions[1].capacityList = [{ capacityId: 'trust', capacityValue: 2 }];
  p2.items[0].capacityList = [
    { capacityId: 'trust', capacityValue: -1, triggerType: 'enterComponent' },
    { capacityId: 'trust', capacityValue: 3, triggerType: 'clickNext' },
  ];
  p2.items[1].selectData.options[1].optionConditionList = [
    { conditions: [{ capacityId: 'key', conditionOperator: 'gte', capacityValue: 1 }] },
  ];
  await app.pool.query('UPDATE articles SET data = $1 WHERE id = 3001', [data]);
  await a.call('npc_custom_name', { npcId: 11, nameEn: 'Alex', nameZh: '旅人' });
  const delta = async (pageId, triggerType, triggerId, changeValue, capacityId = 'trust') => {
    const response = await a.call('capacity_change', { pageId, triggerType, triggerId, changes: [{ capacityId, changeValue }] });
    return response.results[0];
  };
  assert.equal((await delta(first, 'CLICK_NEXT', '42725:100001:1', 2)).totalValue, 6);
  await a.step(first, choice);
  assert.equal((await delta(choice, 'PAGE_ENTER', '42726:100002', -1)).totalValue, 5);
  assert.equal((await delta(choice, 'CLICK_NEXT', '42726:100002', 3)).totalValue, 8);
  assert.equal((await delta(choice, 'PAGE_ENTER', '42726:100004', 0, 'key')).totalValue, 1);
  assert.equal((await delta(choice, 'PAGE_ENTER', '42726:100004', 0, 'key')).status, 1);
  await a.change(1);
  await a.step(choice, signal, '1');
  await a.call('replay', { fromPageId: choice, toPageId: steady, content: '0', replayComponentId: 100004 });
  const alt = player(app, 2);
  const fields = (await alt.get('capacities_list')).capacities;
  assert.equal(fields[0].activated, false);
  assert.equal(fields[1].npcInfo.customName.nameEn, 'Alex');
  assert.equal(fields[1].totalValue, 8);
  assert.equal(fields[2].activated, true);
  assert.equal(fields[2].totalValue, 1);
  assert.equal((await a.capacity()).totalValue, 3);
});

test('native advance applies one entry effect when both options require the same item', async (t) => {
  const app = await setup(t);
  const a = player(app);
  const { data } = (await app.pool.query('SELECT data FROM articles WHERE id = 3001')).rows[0];
  const item = data.article_info.pages[1].items[1];
  data.sku_chapter_attrs.capacityInformation.capacitys.push({ id: 'ticket', labelEn: 'Ticket', defaultNumer: 0 });
  item.capacityList = [{ capacityId: 'ticket', capacityValue: 1, triggerType: 'enterComponent' }];
  for (const option of item.selectData.options) {
    option.optionConditionList = [
      { conditions: [{ capacityId: 'ticket', conditionOperator: 'gte', capacityValue: 1 }] },
    ];
  }
  await app.pool.query('UPDATE articles SET data = $1 WHERE id = 3001', [data]);
  await a.call('record_node', { mode: 'advance', fromPageId: first });
  const input = { mode: 'advance', fromPageId: choice, replayComponentId: item.id, content: '0' };
  assert.equal((await a.call('record_node', input)).nextPageId, steady);
  assert.equal((await a.call('record_node', input)).nextPageId, steady);
  const { capacities } = await a.get('book_capacities');
  assert.equal(capacities.find((c) => c.capacityId === 'ticket').totalValue, 1);
});

test('spending the last ticket keeps the pre-choice value and a locked replay leaves the old branch intact', async (t) => {
  const app = await setup(t);
  const a = player(app);
  const { data } = (await app.pool.query('SELECT data FROM articles WHERE id = 3001')).rows[0];
  const item = data.article_info.pages[1].items[1];
  const gate = (count) => [{ conditions: [{ capacityId: 'ticket', conditionOperator: 'gte', capacityValue: count }] }];
  data.sku_chapter_attrs.capacityInformation.capacitys.push({ id: 'ticket', labelEn: 'Ticket', defaultNumer: 1 });
  item.selectData.options[0].optionConditionList = gate(1);
  item.selectData.options[1].optionConditionList = gate(2);
  for (const option of item.selectData.options) option.capacityList = [{ capacityId: 'ticket', capacityValue: -1 }];
  await app.pool.query('UPDATE articles SET data = $1 WHERE id = 3001', [data]);
  await a.step(first, choice);
  await a.call('capacity_change', {
    triggerType: 'PAGE_ENTER', triggerId: '42726:100004', changes: [{ capacityId: 'ticket', changeValue: 0 }],
  });
  const spend = (index) => ({
    triggerType: 'OPTION_SELECT', triggerId: '42726:100004:' + index, changes: [{ capacityId: 'ticket', changeValue: -1 }],
  });
  const alt = { fromPageId: choice, toPageId: signal, content: '1', replayComponentId: 100004 };
  await a.error('record_node', alt, 409);
  await a.error('capacity_change', spend(1), 409);
  assert.equal((await a.call('capacity_change', spend(0))).results[0].totalValue, 0);
  assert.equal((await a.call('capacity_change', spend(0))).results[0].status, 1);
  await a.call('record_node', {
    fromPageId: choice, toPageId: steady, content: '0',
    attributeStates: { capacities: [{ id: 'ticket', currentValue: 0 }] },
  });
  const path = () => app.api('interactive_story/path_detail?articleId=3001&versionId=1');
  const previous = await path();
  assert.deepEqual(previous.pathNodes.at(-1).attributeStates.capacities,
    [{ id: 'ticket', nameEn: 'Ticket', currentValue: 1 }]);
  await a.error('replay', alt, 409);
  assert.equal((await a.get('version_list')).versions.length, 1);
  assert.deepEqual(await path(), previous);
  await a.call('replay', { ...alt, content: '0', toPageId: steady });
  const b = player(app, 2);
  assert.equal((await b.get('book_capacities')).capacities[1].totalValue, 1);
  assert.equal((await b.call('capacity_change', spend(0))).results[0].totalValue, 0);
  assert.equal((await a.get('book_capacities')).capacities[1].totalValue, 0);
});
