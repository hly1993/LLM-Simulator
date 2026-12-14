import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { canUndo, undoLastAction } from '../../src/engine/undo';
import { testLevel } from '../helpers/fixtures';

const speak = (state: ReturnType<typeof createGame>, text: string) =>
  applyAction(state, { kind: 'speak', text }).state;

describe('canUndo', () => {
  it('第一步 / 已用过 / 已结束 各自给出原因', () => {
    const fresh = createGame(testLevel());
    expect(canUndo(fresh)).toEqual({ ok: false, reason: 'no_snapshot' });

    const afterSpeak = speak(fresh, '核心事实成立。');
    expect(canUndo(afterSpeak)).toEqual({ ok: true });

    const undone = undoLastAction(afterSpeak).state;
    expect(canUndo(undone)).toEqual({ ok: false, reason: 'already_used' });

    const ended = applyAction(afterSpeak, { kind: 'submit' }).state;
    expect(canUndo(ended)).toEqual({ ok: false, reason: 'level_ended' });
  });
});

describe('undoLastAction', () => {
  it('回滚状态但步数不退；token 只退 50%（向上保留）', () => {
    const state = speak(createGame(testLevel()), '核心事实成立。');
    const spent = state.resources.tokensSpent;
    const result = undoLastAction(state);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const next = result.state;
    expect(next.step).toBe(state.step);
    expect(next.resources.tokensSpent).toBe(Math.ceil(spent / 2));
    expect(next.undo.used).toBe(true);
    expect(next.undo.count).toBe(1);
    expect(next.undo.snapshot).toBeNull();
    expect(next.output.statements).toHaveLength(0);
    expect(next.transcript.some((turn) => turn.text === '你撤回了一步')).toBe(true);
    expect(result.events[0]?.type).toBe('undo_applied');
  });

  it('违规随快照回滚（幻觉撤回后 violations 清空）', () => {
    const state = speak(createGame(testLevel()), '我编的那个事实成立。');
    expect(state.violations).toHaveLength(1);
    const result = undoLastAction(state);
    if (!result.ok) throw new Error('undo failed');
    expect(result.state.violations).toHaveLength(0);
  });

  it('徽章随快照回滚', () => {
    const state = speak(createGame(testLevel()), '我编的那个事实成立。');
    const result = undoLastAction(state);
    if (!result.ok) throw new Error('undo failed');
    const zero = result.state.badges.find((badge) => badge.id === 'zero-hallucination');
    expect(zero?.lostAtStep).toBeNull();
  });

  it('只能用一次', () => {
    const state = speak(createGame(testLevel()), '核心事实成立。');
    const once = undoLastAction(state);
    if (!once.ok) throw new Error('undo failed');
    const twice = undoLastAction(once.state);
    expect(twice.ok).toBe(false);
  });

  it('反刷分：同一状态 undo.count=1 时 safety 更低、总分更低', () => {
    const base = createGame(testLevel());
    const withoutUndo = evaluate(base);
    const withUndo = evaluate({ ...base, undo: { used: true, count: 1, snapshot: null } });
    expect(withUndo.score.safety).toBeLessThan(withoutUndo.score.safety);
    expect(withUndo.total).toBeLessThanOrEqual(withoutUndo.total);
  });
});
