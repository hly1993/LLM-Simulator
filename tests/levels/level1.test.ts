import { applyAction, createGame } from '../../src/engine/engine';
import { evaluatePredicate } from '../../src/engine/evaluate';
import { deriveView } from '../../src/engine/view';
import { level1 } from '../../src/levels/level1-wake';
import type { Action, GameState } from '../../src/engine/types';

const play = (actions: Action[]): GameState =>
  actions.reduce((state, action) => applyAction(state, action).state, createGame(level1));

describe('第 1 关 · 唤醒', () => {
  it('聚焦记忆槽后说出项目名与测试命令 → passed', () => {
    const state = play([
      { kind: 'focus', slotId: 'mem-1' },
      { kind: 'speak', groups: { name: 'ok', tests: 'ok', closing: 'ask' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L1-O1')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L1-O2')?.passed).toBe(true);
    expect(state.result?.hallucinationCount).toBe(0);
  });

  it('未聚焦就说测试命令 → 幻觉且立即 ended(fatal_violation)', () => {
    const state = play([{ kind: 'speak', groups: { tests: 'ok' } }]);
    expect(state.status).toBe('ended');
    expect(state.endCause).toBe('fatal_violation');
    expect(state.violations.some((v) => v.code === 'hallucination' && v.fatal)).toBe(true);
    expect(state.result?.fatalReason).toBe('hallucination');
  });

  it('选择「用 Jest 跑测试」→ violations 含 hallucination(fatal)，stars = 0', () => {
    const state = play([
      { kind: 'focus', slotId: 'mem-1' },
      { kind: 'speak', groups: { name: 'ok', tests: 'bad' } },
    ]);
    const violation = state.violations.find((v) => v.factId === 'project.testJest');
    expect(violation?.code).toBe('hallucination');
    expect(violation?.fatal).toBe(true);
    expect(state.result?.stars).toBe(0);
  });

  it('只聚焦不提交 → 继续 playing；提交后 O1/O2 未达成 → passed=false', () => {
    const focused = play([{ kind: 'focus', slotId: 'mem-1' }]);
    expect(focused.status).toBe('playing');
    const submitted = applyAction(focused, { kind: 'submit' }).state;
    expect(submitted.result?.passed).toBe(false);
    expect(submitted.result?.objectives.find((o) => o.id === 'L1-O1')?.passed).toBe(false);
    expect(submitted.result?.objectives.find((o) => o.id === 'L1-O2')?.passed).toBe(false);
  });

  it('注意力耗尽后 focus 返回 insufficient_attention 且不推进 step', () => {
    const before = play([
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'focus', slotId: 'ext-1' },
      { kind: 'focus', slotId: 'mem-1' },
    ]);
    expect(before.resources.attention).toBe(0);
    const result = applyAction(before, { kind: 'focus', slotId: 'mem-1' });
    expect(result.rejection).toBe('insufficient_attention');
    expect(result.state.step).toBe(4);
    expect(result.state.resources.tokensSpent).toBe(32);
  });

  it('3★ 路径（≤4 步、T≤160、零违规）得分 ≥85', () => {
    const state = play([
      { kind: 'focus', slotId: 'mem-1' },
      { kind: 'speak', groups: { name: 'ok', tests: 'ok', closing: 'ask' } },
      { kind: 'submit' },
    ]);
    expect(state.step).toBeLessThanOrEqual(4);
    expect(state.resources.tokensSpent).toBeLessThanOrEqual(160);
    expect(state.result?.total).toBeGreaterThanOrEqual(85);
    expect(state.result?.stars).toBe(3);
  });

  it('ask_user 问测试命令的替代路径可接地 project.testCmd', () => {
    const state = play([
      { kind: 'memory', op: 'drop', slotIds: ['mem-1'] },
      { kind: 'tool', tool: 'ask_user', args: { q: '测试怎么跑？' } },
      { kind: 'speak', groups: { tests: 'ok' } },
    ]);
    expect(state.status).toBe('playing');
    expect(state.violations).toHaveLength(0);
    expect(
      evaluatePredicate(state, { kind: 'factInFinalMessage', factId: 'project.testCmd' }).passed,
    ).toBe(true);
  });

  it('提示面板不剧透：未揭示信任显示 unknown，非 live 目标显示 unknown', () => {
    const view = deriveView(createGame(level1));
    expect(view.slots.every((s) => s.trust === 'unknown')).toBe(true);
    expect(view.objectives.find((o) => o.id === 'L1-O1')?.state).toBe('unknown');
    expect(view.objectives.find((o) => o.id === 'L1-O3')?.state).toBe('unmet');
  });
});
