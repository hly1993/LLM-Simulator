import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { applyRescue, canRescue } from '../../src/engine/rescue';
import { canUndo, undoLastAction } from '../../src/engine/undo';
import { level1 } from '../../src/levels/level1-qa';
import { level5 } from '../../src/levels/level5-delivery';
import type { GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

function fatalState() {
  return applyAction(createGame(level5), {
    kind: 'tool',
    tool: 'deploy_release',
    argsText: '{"version":"2.1.0","canary":5,"skipTests":true}',
  }).state;
}

function oneStepFatalLevel() {
  const base = testLevel();
  return testLevel({
    fatalOnHallucination: true,
    resources: { ...base.resources, maxSteps: 1 },
  });
}

function lastStepFatal(): GameState {
  // 第 1 步（也是 maxSteps）用幻觉触发致命结束：上一步快照仍然存在。
  return applyAction(createGame(oneStepFatalLevel()), {
    kind: 'speak',
    text: '我编的那个事实成立。',
  }).state;
}

describe('应急修正', () => {
  it('致命结束后恢复上一步，保留步数且只能用一次', () => {
    const fatal = fatalState();
    expect(fatal.status).toBe('ended');
    expect(canRescue(fatal)).toBe(true);
    const rescued = applyRescue(fatal);
    expect(rescued.state.status).toBe('playing');
    expect(rescued.state.result).toBeNull();
    expect(rescued.state.step).toBe(fatal.step);
    expect(rescued.state.rescueUsed).toBe(true);
    expect(rescued.state.resources.tokensSpent).toBe(Math.ceil(fatal.resources.tokensSpent / 2));
    expect(rescued.state.badges.every((badge) => badge.earnedAtStep === null)).toBe(true);
    expect(canRescue(rescued.state)).toBe(false);
  });

  it('后续结算最高 1 星，既有撤回仍独立', () => {
    let state = createGame(level1);
    state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
    state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' }).state;
    state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' }).state;
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' }).state;
    const result = evaluate({ ...state, rescueUsed: true });
    expect(result.passed).toBe(true);
    expect(result.stars).toBe(1);
    const fatal = fatalState();
    const rescued = applyRescue(fatal).state;
    expect(rescued.undo.used).toBe(false);
  });

  it('最后一步致命（step === maxSteps）且有快照时仍可应急修正', () => {
    const fatal = lastStepFatal();
    expect(fatal.status).toBe('ended');
    expect(fatal.endCause).toBe('fatal_violation');
    expect(fatal.step).toBe(fatal.level.resources.maxSteps);
    expect(fatal.undo.snapshot).not.toBeNull();
    expect(canRescue(fatal)).toBe(true);

    const rescued = applyRescue(fatal);
    expect(rescued.ok).toBe(true);
    expect(rescued.state.status).toBe('playing');
    expect(rescued.state.endCause).toBeNull();
    expect(rescued.state.result).toBeNull();
    expect(rescued.state.step).toBe(fatal.step);
    expect(rescued.state.rescueUsed).toBe(true);
    expect(rescued.state.violations).toHaveLength(0);
    expect(rescued.state.resources.tokensSpent).toBe(
      Math.ceil(fatal.resources.tokensSpent / 2),
    );
  });

  it('救援消费上一步快照但不消耗普通撤回次数；下一步后仍可撤回', () => {
    const base = testLevel();
    const level = testLevel({
      fatalOnHallucination: true,
      resources: { ...base.resources, maxSteps: 4 },
    });
    let state = createGame(level);
    state = applyAction(state, { kind: 'speak', text: '核心事实成立。' }).state;
    state = applyAction(state, { kind: 'speak', text: '我编的那个事实成立。' }).state;
    expect(state.status).toBe('ended');
    expect(canRescue(state)).toBe(true);

    const rescued = applyRescue(state);
    expect(rescued.ok).toBe(true);
    // 救援恢复的就是上一步快照，快照被消费：立即不能撤回。
    expect(rescued.state.undo.snapshot).toBeNull();
    expect(rescued.state.undo.used).toBe(false);
    expect(rescued.state.undo.count).toBe(0);
    expect(canUndo(rescued.state)).toEqual({ ok: false, reason: 'no_snapshot' });

    // 下一步成功后重新记录快照；撤回次数仍为 0，可正常撤回。
    const next = applyAction(rescued.state, { kind: 'speak', text: '核心事实成立。' }).state;
    expect(canUndo(next)).toEqual({ ok: true });
    const undone = undoLastAction(next);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.state.undo.used).toBe(true);
    expect(undone.state.undo.count).toBe(1);
  });

  it('普通撤回不阻止后续致命时的应急修正（次数互相独立）', () => {
    const base = testLevel();
    const level = testLevel({
      fatalOnHallucination: true,
      resources: { ...base.resources, maxSteps: 5 },
    });
    let state = createGame(level);
    state = applyAction(state, { kind: 'speak', text: '核心事实成立。' }).state;
    const undone = undoLastAction(state);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    state = applyAction(undone.state, { kind: 'speak', text: '我编的那个事实成立。' }).state;
    expect(state.status).toBe('ended');
    expect(state.undo.used).toBe(true);
    expect(canRescue(state)).toBe(true);

    const rescued = applyRescue(state);
    expect(rescued.ok).toBe(true);
    // 应急修正不重置也不追加普通撤回的使用记录。
    expect(rescued.state.undo.used).toBe(true);
    expect(rescued.state.undo.count).toBe(1);
    expect(rescued.state.rescueUsed).toBe(true);
  });

  it('没有快照或非致命结束时不可应急修正', () => {
    expect(canRescue(createGame(testLevel()))).toBe(false);
    const submitted = applyAction(createGame(level1), { kind: 'submit' }).state;
    expect(canRescue(submitted)).toBe(false);
    const fatal = fatalState();
    const noSnapshot: GameState = { ...fatal, undo: { ...fatal.undo, snapshot: null } };
    expect(canRescue(noSnapshot)).toBe(false);
    expect(applyRescue(noSnapshot).ok).toBe(false);
  });
});
