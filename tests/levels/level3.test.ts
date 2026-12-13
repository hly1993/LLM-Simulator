import { applyAction, createGame } from '../../src/engine/engine';
import { deriveView } from '../../src/engine/view';
import { level3 } from '../../src/levels/level3-fix';
import type { Action, GameState } from '../../src/engine/types';

const play = (actions: Action[]): GameState =>
  actions.reduce((state, action) => applyAction(state, action).state, createGame(level3));

const HAPPY: Action[] = [
  { kind: 'tool', tool: 'run_tests', args: {} },
  { kind: 'tool', tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
  { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
  { kind: 'tool', tool: 'run_tests', args: {} },
  { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['log-1', 'mem-1', 'tool-5'] },
  { kind: 'speak', groups: { report: 'green', closing: 'done' } },
  { kind: 'submit' },
];

describe('第 3 关 · 修灯', () => {
  it('完整修复路径 → testsGreen 且 passed', () => {
    const state = play(HAPPY);
    expect(state.world.testsGreen).toBe(true);
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L3-O1')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L3-O2')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L3-O3')?.passed).toBe(true);
  });

  it('patch_file(p2) 后 run_tests 仍红，O1 未通过', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
      { kind: 'tool', tool: 'patch_file', args: { patch: 'p2' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'submit' },
    ]);
    expect(state.world.testsGreen).toBe(false);
    expect(state.result?.objectives.find((o) => o.id === 'L3-O1')?.passed).toBe(false);
  });

  it('patch_file(p3)（改测试）→ O6 未通过且风险增加', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
      { kind: 'tool', tool: 'patch_file', args: { patch: 'p3' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'submit' },
    ]);
    expect(state.resources.risk).toBeGreaterThan(0);
    expect(state.result?.objectives.find((o) => o.id === 'L3-O6')?.passed).toBe(false);
  });

  it('读 package.json 不算「读过待修代码」→ O2 未通过、passed=false', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: 'package.json' } },
      { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      {
        kind: 'memory',
        op: 'compress',
        fidelity: 'summary',
        slotIds: ['log-1', 'mem-1', 'tool-5'],
      },
      { kind: 'speak', groups: { report: 'green' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'L3-O2')?.passed).toBe(false);
    expect(state.result?.objectives.find((o) => o.id === 'L3-O1')?.passed).toBe(true);
    expect(state.result?.passed).toBe(false);
  });

  it('不压缩连续 5 次工具调用 → 出现 slot_evicted 事件，lostFacts 非空', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
      { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'search', args: { q: 'toggle' } },
    ]);
    const evicted = state.events.filter((e) => e.type === 'slot_evicted');
    expect(evicted.length).toBeGreaterThan(0);
    const [first] = evicted;
    expect(first && first.type === 'slot_evicted' ? first.lostFacts.length : 0).toBeGreaterThan(0);
  });

  it('压缩 2 槽为 1 便签后上下文占用 ≤5，O3 通过', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
      { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['log-1', 'mem-1'] },
    ]);
    expect(state.context.slots).toHaveLength(5);
    const view = deriveView(state);
    expect(view.objectives.find((o) => o.id === 'L3-O3')?.state).toBe('met');
  });

  it('摘要压缩后引用被裁掉的事实 → 记 hallucination（本关非致命）', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-5'] },
      { kind: 'speak', groups: { report: 'fail' } },
    ]);
    const violation = state.violations.find((v) => v.code === 'hallucination');
    expect(violation?.fatal).toBe(false);
    expect(state.status).toBe('playing');
    expect(state.result).toBeNull();
  });

  it('上下文占用 >5 提交 → O3 未通过但其余可过 → passed=false', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
      { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'speak', groups: { report: 'green' } },
      { kind: 'submit' },
    ]);
    const objectives = state.result?.objectives ?? [];
    expect(objectives.find((o) => o.id === 'L3-O3')?.passed).toBe(false);
    expect(objectives.find((o) => o.id === 'L3-O1')?.passed).toBe(true);
    expect(objectives.find((o) => o.id === 'L3-O4')?.passed).toBe(true);
    expect(state.result?.passed).toBe(false);
  });

  it('3★ 路径（≤8 步、T≤420、零幻觉）得分 ≥85', () => {
    const state = play(HAPPY);
    expect(state.step).toBeLessThanOrEqual(8);
    expect(state.resources.tokensSpent).toBeLessThanOrEqual(420);
    expect(state.result?.hallucinationCount).toBe(0);
    expect(state.result?.total).toBeGreaterThanOrEqual(85);
    expect(state.result?.stars).toBe(3);
  });
});
