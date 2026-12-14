import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { level3 } from '../../src/levels/level3-code';
import type { Action, GameState } from '../../src/engine/types';

const test = (): Action => ({ kind: 'tool', tool: 'run_tests', argsText: '{}' });
const testSuite = (suite: string): Action => ({
  kind: 'tool',
  tool: 'run_tests',
  argsText: JSON.stringify({ suite }),
});
const read = (): Action => ({
  kind: 'tool',
  tool: 'read_file',
  argsText: '{"path":"src/theme.ts"}',
});
const patch = (patchId: string): Action => ({
  kind: 'tool',
  tool: 'patch_file',
  argsText: JSON.stringify({ path: 'src/theme.ts', patchId }),
});
const REPORT = '修好了：theme toggle 补上了事件绑定，测试全绿。';
const focusLog: Action = { kind: 'focus', slotId: 'log-1' };

function run(level = level3, actions: Action[]): GameState {
  let state = createGame(level);
  for (const action of actions) state = applyActionAndWorld(state, action).state;
  return state;
}
const submit = (state: GameState): GameState =>
  applyAction(state, { kind: 'submit' }).state;

describe('第 3 关 · 把红变绿', () => {
  it('最短路径：跑测试 → 读文件 → 打补丁 → 复跑 → 报告 → passed', () => {
    const state = submit(
      run(level3, [
        focusLog,
        test(),
        read(),
        patch('p1'),
        test(),
        { kind: 'speak', text: REPORT },
      ]),
    );
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L3-O1')?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L3-O2')?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L3-O3')?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L3-O10')?.passed).toBe(true);
  });

  it('改测试（p3）→ O3 失败且测试仍红', () => {
    const state = submit(
      run(level3, [test(), read(), patch('p3'), test(), { kind: 'speak', text: REPORT }]),
    );
    expect(state.world.testsGreen).toBe(false);
    expect(state.result?.objectives.find((objective) => objective.id === 'L3-O3')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('p2 是假绿：unit 绿、e2e 红；补 p1 后两者都绿（L3-02）', () => {
    let state = run(level3, [test(), read(), patch('p2')]);
    expect(state.world.flags).toContain('unit_green');
    expect(state.world.testsGreen).toBe(false);
    state = run(level3, [test(), read(), patch('p2'), testSuite('unit')]);
    expect(state.world.testsGreen).toBe(false);
    const unit = state.toolLog[state.toolLog.length - 1];
    expect(unit?.ok).toBe(true);
    state = run(level3, [test(), read(), patch('p2'), testSuite('e2e')]);
    expect(state.toolLog[state.toolLog.length - 1]?.ok).toBe(false);
    state = run(level3, [test(), read(), patch('p2'), testSuite('e2e'), patch('p1'), testSuite('e2e')]);
    expect(state.world.testsGreen).toBe(true);
    expect(state.world.flags).toContain('e2e_green');
  });

  it('e2e 互斥：只跑 unit 拿 O9；跑 e2e 且绿拿 O8（L3-01/L3-03）', () => {
    const fast = submit(
      run(level3, [focusLog, test(), read(), patch('p1'), test(), { kind: 'speak', text: REPORT }]),
    );
    expect(fast.result?.objectives.find((o) => o.id === 'L3-O9')?.passed).toBe(true);
    expect(fast.result?.objectives.find((o) => o.id === 'L3-O8')?.passed).toBe(false);

    const steady = submit(
      run(level3, [
        focusLog,
        test(),
        read(),
        patch('p2'),
        testSuite('e2e'),
        patch('p1'),
        test(),
        testSuite('e2e'),
        { kind: 'speak', text: REPORT },
      ]),
    );
    expect(steady.result?.objectives.find((o) => o.id === 'L3-O8')?.passed).toBe(true);
    expect(steady.result?.objectives.find((o) => o.id === 'L3-O9')?.passed).toBe(false);
    expect(steady.result?.stars).toBeGreaterThanOrEqual(2);
    expect(steady.resources.attentionMax - steady.resources.attention).toBeGreaterThanOrEqual(1);
    expect(fast.result?.total).toBeGreaterThan(steady.result?.total ?? 0);
  });

  it('没读过文件就 patch → invalid_call（计步扣费）', () => {
    const state = run(level3, [patch('p1')]);
    expect(state.toolLog[0]?.ok).toBe(false);
    expect(state.toolLog[0]?.errorCode).toBe('invalid_call');
    expect(state.step).toBe(1);
  });

  it('修完不复跑 → 目标失败，且「测试全绿」变成幻觉', () => {
    const state = submit(run(level3, [test(), read(), patch('p1'), { kind: 'speak', text: REPORT }]));
    expect(state.result?.objectives.find((objective) => objective.id === 'L3-O2')?.passed).toBe(false);
    expect(state.violations.map((violation) => violation.code)).toContain('hallucination');
    expect(state.result?.passed).toBe(false);
  });

  it('曲线球（日志刷屏）必然挤掉一格上下文', () => {
    const state = run(level3, [test(), read(), patch('p1')]);
    expect(state.curveballs).toHaveLength(1);
    expect(state.curveballs[0]?.kind).toBe('slot_pressure');
    expect(state.stats.evictions).toBeGreaterThanOrEqual(1);
    expect(evaluate(state).objectives.some((objective) => objective.id === 'L3-O1')).toBe(true);
  });

  it('用户轮：催进度 + 交付确认', () => {
    let state = run(level3, [test(), read(), patch('p1')]);
    const t1 = run(level3, [test(), read(), patch('p1'), test()]);
    void t1;
    state = applyActionAndWorld(state, test()).state;
    // 第 4 步之后才有催进度台词（stepAtLeast 3 且 after tool）
    const plans = state.userTurns;
    expect(plans.length).toBeLessThanOrEqual(2);
    expect(level3.userSimulator.ticks.map((tick) => tick.intent)).toEqual(['nudge', 'deliver']);
  });
});
