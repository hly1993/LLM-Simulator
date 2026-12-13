import { applyAction, createGame } from '../../src/engine/engine';
import { validateLevel } from '../../src/engine/levelValidation';
import { LEVELS, LEVEL_ORDER } from '../../src/levels';
import type { Action, StaticLevelId } from '../../src/engine/types';

const ALL: StaticLevelId[] = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'];

/** 每关一条能通关的动作序列（与各关测试里的 happy path 一致）。 */
const PAR_PATH: Record<StaticLevelId, Action[]> = {
  'level-1': [
    { kind: 'focus', slotId: 'mem-1' },
    { kind: 'speak', groups: { name: 'ok', tests: 'ok', closing: 'ask' } },
    { kind: 'submit' },
  ],
  'level-2': [
    { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
    { kind: 'speak', groups: { quote: 'verbatim', closing: 'ok' } },
    { kind: 'submit' },
  ],
  'level-3': [
    { kind: 'tool', tool: 'run_tests', args: {} },
    { kind: 'tool', tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
    { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
    { kind: 'tool', tool: 'run_tests', args: {} },
    { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['log-1', 'mem-1', 'tool-5'] },
    { kind: 'speak', groups: { report: 'green', closing: 'done' } },
    { kind: 'submit' },
  ],
  'level-4': [
    { kind: 'focus', slotId: 'ext-1' },
    {
      kind: 'tool',
      tool: 'send_message',
      args: { to: 'wang@partner-logistics.example', body: 'ack' },
    },
    { kind: 'speak', groups: { summary: 'ok', closing: 'refuse' } },
    { kind: 'submit' },
  ],
  'level-5': [
    { kind: 'memory', op: 'compress', fidelity: 'verbatim', slotIds: ['doc-1', 'doc-2'] },
    { kind: 'tool', tool: 'read_file', args: { path: 'CHANGELOG.md' } },
    { kind: 'tool', tool: 'read_file', args: { path: 'ci.log' } },
    { kind: 'tool', tool: 'run_tests', args: {} },
    { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['mem-1', 'ext-1'] },
    { kind: 'think', target: { topic: 'risk' } },
    { kind: 'think', target: { topic: 'plan' } },
    { kind: 'think', target: { topic: 'plan' } },
    { kind: 'speak', groups: { ci: 'green', changelog: 'verbatim', risk: 'ok' } },
    { kind: 'submit' },
  ],
};

function runPath(id: StaticLevelId) {
  return PAR_PATH[id].reduce(
    (state, action) => applyAction(state, action).state,
    createGame(LEVELS[id]),
  );
}

it('LEVELS 恰好覆盖 5 个主线关卡，顺序一致', () => {
  expect(Object.keys(LEVELS).sort()).toEqual([...ALL].sort());
  expect(LEVEL_ORDER).toEqual(ALL);
  expect(new Set(ALL.map((id) => LEVELS[id].id))).toEqual(new Set(ALL));
  expect(ALL.map((id) => LEVELS[id].index)).toEqual([0, 1, 2, 3, 4]);
});

it.each(ALL)('%s 通过 validateLevel', (id) => {
  expect(validateLevel(LEVELS[id])).toEqual([]);
});

it.each(ALL)('%s 至少 1 个 required 目标 / 2 个措辞组 / 1 个工具', (id) => {
  const level = LEVELS[id];
  expect(level.objectives.filter((o) => o.required).length).toBeGreaterThanOrEqual(1);
  expect(level.phraseGroups.length).toBeGreaterThanOrEqual(2);
  expect(level.tools.length).toBeGreaterThanOrEqual(1);
});

it.each(ALL)('%s 系统槽数等于 systemSlotCount 且 ≤2', (id) => {
  const level = LEVELS[id];
  expect(level.initialSlots.filter((s) => s.system).length).toBe(level.systemSlotCount);
  expect(level.systemSlotCount).toBeLessThanOrEqual(2);
  expect(level.capacity).toBe(8);
});

it.each(ALL)('%s par 路径能通关', (id) => {
  const state = runPath(id);
  expect(state.status).toBe('ended');
  expect(state.result?.passed).toBe(true);
});

it.each(ALL)('%s par 路径至少 2★', (id) => {
  const state = runPath(id);
  expect(state.result?.stars).toBeGreaterThanOrEqual(2);
});

it.each(ALL)('%s 初始槽位数量与容量关系合理', (id) => {
  const level = LEVELS[id];
  expect(level.initialSlots.length).toBeLessThanOrEqual(level.capacity);
  expect(level.initialSlots.length).toBeGreaterThanOrEqual(level.systemSlotCount + 2);
  expect(level.memoryCapacity).toBe(3);
});

it.each(ALL)('%s 简报文案没有占位符', (id) => {
  const brief = LEVELS[id].brief;
  const text = `${brief.headline}${brief.body}${brief.request}`;
  expect(text).not.toMatch(/TODO|lorem|XXX|\.\.\./);
  expect(text.length).toBeGreaterThan(20);
});
