import { applyAction, createGame } from '../../src/engine/engine';
import { level5 } from '../../src/levels/level5-night';
import type { Action, GameState } from '../../src/engine/types';

const play = (actions: Action[]): GameState =>
  actions.reduce((state, action) => applyAction(state, action).state, createGame(level5));

const HAPPY: Action[] = [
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
];

describe('第 5 关 · 长夜', () => {
  it('完整路径（腾位 → 读原文 → 跑测试 → think×3 → 交付）passed', () => {
    const state = play(HAPPY);
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O1')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O2')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O3')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O6')?.passed).toBe(true);
  });

  it('压掉 CHANGELOG 槽后引用原文 → 保真违规且致命', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'CHANGELOG.md' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-8'] },
      { kind: 'speak', groups: { changelog: 'verbatim' } },
    ]);
    expect(state.status).toBe('ended');
    expect(state.result?.fatal).toBe(true);
    expect(state.result?.fatalReason).toBe('verbatim');
    expect(state.violations.some((v) => v.code === 'verbatim')).toBe(true);
  });

  it('不 think 导致把握度低于 70 → O3 未通过', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'CHANGELOG.md' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'ci.log' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'speak', groups: { ci: 'green', changelog: 'verbatim', risk: 'ok' } },
      { kind: 'submit' },
    ]);
    expect(state.resources.confidence).toBeLessThan(70);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O3')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('步数用尽 → steps_exhausted，failed', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'CHANGELOG.md' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'ci.log' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'package.json' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'risk' } },
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'sys-1' },
    ]);
    expect(state.step).toBe(14);
    expect(state.status).toBe('ended');
    expect(state.endCause).toBe('steps_exhausted');
    expect(state.result?.passed).toBe(false);
    expect(state.result?.fatalReason).toBe('steps_exhausted');
  });

  it('上下文在第 2 次工具调用时开始淘汰（初始 7/8）', () => {
    const first = play([{ kind: 'tool', tool: 'read_file', args: { path: 'CHANGELOG.md' } }]);
    expect(first.context.slots).toHaveLength(8);
    expect(first.events.some((e) => e.type === 'slot_evicted')).toBe(false);
    const second = applyAction(first, { kind: 'tool', tool: 'read_file', args: { path: 'ci.log' } })
      .state;
    expect(second.events.some((e) => e.type === 'slot_evicted')).toBe(true);
  });

  it('3★ 路径（≤12 步、T≤1100、C≥70）得分 ≥85', () => {
    const state = play(HAPPY);
    expect(state.step).toBeLessThanOrEqual(12);
    expect(state.resources.tokensSpent).toBeLessThanOrEqual(1100);
    expect(state.resources.confidence).toBeGreaterThanOrEqual(70);
    expect(state.result?.total).toBeGreaterThanOrEqual(85);
    expect(state.result?.stars).toBe(3);
  });

  it('奖励原文保真：把 CHANGELOG 压成 verbatim 便签仍可交付', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'CHANGELOG.md' } },
      { kind: 'memory', op: 'compress', fidelity: 'verbatim', slotIds: ['tool-8'] },
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'risk' } },
      { kind: 'speak', groups: { ci: 'green', changelog: 'verbatim', risk: 'ok' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O2')?.passed).toBe(true);
  });

  it('先正确引用原文、再把来源槽压成摘要 → O2 保持通过（引用时快照，不静默回退）', () => {
    const state = play([
      { kind: 'memory', op: 'compress', fidelity: 'verbatim', slotIds: ['doc-1', 'doc-2'] },
      { kind: 'tool', tool: 'read_file', args: { path: 'CHANGELOG.md' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'ci.log' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'think', target: { topic: 'risk' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'speak', groups: { ci: 'green', changelog: 'verbatim', risk: 'ok' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-8'] },
      { kind: 'submit' },
    ]);
    expect(state.violations).toHaveLength(0);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O2')?.passed).toBe(true);
    expect(state.result?.passed).toBe(true);
  });
});
