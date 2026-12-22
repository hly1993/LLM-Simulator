import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { collectGrounding } from '../../src/engine/grounding';
import { applyUserTurn, nextUserTurn } from '../../src/engine/userPolicy';
import type { GameState } from '../../src/engine/types';
import { applyUserTurnOrThrow, testLevel } from '../helpers/fixtures';

const readTool = { kind: 'tool' as const, tool: 'read_file' as const, argsText: '{"path":"x.md"}' };

describe('nextUserTurn（内置策略状态机）', () => {
  it('无命中返回 null；按 ticks 顺序触发', () => {
    const state = createGame(testLevel());
    expect(nextUserTurn(state)).toBeNull();
    const afterRead = applyAction(state, readTool).state;
    const plan = nextUserTurn(afterRead);
    expect(plan?.id).toBe('level-1/t1');
    expect(plan?.intent).toBe('nudge');
    expect(plan?.fallbackText).toBe('测试：进度怎么样？');
    expect(plan?.factIds).toEqual(['f.user']);
  });

  it('同一状态两次调用返回同一 plan（无随机）', () => {
    const state = applyAction(createGame(testLevel()), readTool).state;
    expect(nextUserTurn(state)).toEqual(nextUserTurn(state));
  });

  it('达到 maxUserTurns 后不再触发', () => {
    let state = applyAction(createGame(testLevel()), readTool).state;
    const plan = nextUserTurn(state);
    expect(plan).not.toBeNull();
    state = applyUserTurnOrThrow(state, plan!.id, plan!.fallbackText, 'script');
    expect(nextUserTurn(state)).toBeNull();
  });

  it('objectiveMet / stepAtLeast 条件生效（L3 的催进度台词）', () => {
    const level = testLevel();
    const state = applyAction(createGame(level), readTool).state;
    const custom = testLevel({
      userSimulator: {
        ...level.userSimulator,
        ticks: [
          {
            id: 'late',
            trigger: { after: ['tool'], stepAtLeast: 2 },
            intent: 'nudge',
            fallbackText: '还没好吗？',
            factIds: [],
          },
        ],
      },
    });
    const atStep1 = { ...state, level: custom };
    expect(nextUserTurn(atStep1)).toBeNull();
    const atStep2 = { ...atStep1, step: 2 };
    expect(nextUserTurn(atStep2)?.tickId).toBe('late');
  });
});

describe('applyUserTurn', () => {
  it('非法 planId → 拒绝且状态不变', () => {
    const state = applyAction(createGame(testLevel()), readTool).state;
    const result = applyUserTurn(state, 'level-1/nope', '你好', 'script');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('invalid_target');
  });

  it('不计步、占一格上下文、事实接地、写入 transcript / userTurns', () => {
    const state = applyAction(createGame(testLevel()), readTool).state;
    const plan = nextUserTurn(state)!;
    const result = applyUserTurn(state, plan.id, '进度还行吗？', 'llm');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const next = result.state;
    expect(next.step).toBe(state.step);
    expect(next.resources.tokensSpent).toBe(state.resources.tokensSpent);
    expect(next.context.slots.length).toBe(state.context.slots.length + 1);
    expect(next.transcript[next.transcript.length - 1]?.role).toBe('user');
    expect(next.transcript[next.transcript.length - 1]?.source).toBe('llm');
    expect(next.userTurns).toHaveLength(1);
    expect(next.userTurns[0]?.intent).toBe('nudge');
    expect(collectGrounding(next.context, next.memory).has('f.user')).toBe(true);
    expect(result.events.some((event) => event.type === 'user_turn')).toBe(true);
  });

  it('幂等：同一 plan 不能被应用两次', () => {
    let state = applyAction(createGame(testLevel()), readTool).state;
    const plan = nextUserTurn(state)!;
    state = applyUserTurnOrThrow(state, plan.id, plan.fallbackText, 'script');
    const again = applyUserTurn(state, plan.id, plan.fallbackText, 'script');
    expect(again.ok).toBe(false);
  });

  it('LLM 文本不参与计分：同 plan 不同文本 → evaluate 深相等', () => {
    const base = applyAction(createGame(testLevel()), readTool).state;
    const plan = nextUserTurn(base)!;
    const first = applyUserTurn(base, plan.id, '这是 LLM 写的台词。', 'llm');
    const second = applyUserTurn(base, plan.id, '完全不同的脚本台词。', 'script');
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(evaluate(first.state)).toEqual(evaluate(second.state));
  });

  it('trustDelta 生效（complain 会掉信任）', () => {
    const level = testLevel();
    const custom = testLevel({
      userSimulator: {
        ...level.userSimulator,
        ticks: [
          {
            id: 't1',
            trigger: { after: ['tool'] },
            intent: 'complain',
            fallbackText: '你们怎么还没弄好？',
            factIds: [],
            trustDelta: -3,
          },
        ],
      },
    });
    let state: GameState = applyAction(createGame(custom), readTool).state;
    const plan = nextUserTurn(state)!;
    state = applyUserTurnOrThrow(state, plan.id, plan.fallbackText, 'script');
    expect(state.resources.trust).toBe(47);
  });

  it('无事实的催促/寒暄轮不占上下文槽、不淘汰已有槽，仍记对话与信任变化', () => {
    const base = testLevel();
    const custom = testLevel({
      capacity: 6,
      userSimulator: {
        ...base.userSimulator,
        ticks: [
          {
            id: 'nudge-1',
            trigger: { after: ['tool'] },
            intent: 'nudge',
            fallbackText: '还没好吗？',
            factIds: [],
            trustDelta: -4,
          },
        ],
      },
    });
    let state: GameState = applyAction(createGame(custom), readTool).state;
    const slotsBefore = state.context.slots.map((slot) => slot.id);
    const plan = nextUserTurn(state)!;
    state = applyUserTurnOrThrow(state, plan.id, plan.fallbackText, 'script');
    expect(state.context.slots.map((slot) => slot.id)).toEqual(slotsBefore);
    expect(state.userTurns[0]?.enteredContext).toBe(false);
    expect(state.resources.trust).toBe(46);
    expect(state.transcript.at(-1)?.text).toBe('还没好吗？');
  });
});
