import { applyAction, createGame } from '../../src/engine/engine';
import { applyCurveball, curveballPhase, nextCurveball } from '../../src/engine/curveball';
import { collectGrounding } from '../../src/engine/grounding';
import type { GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

function advance(state: GameState, times: number): GameState {
  let current = state;
  for (let index = 0; index < times; index += 1) {
    current = applyAction(current, { kind: 'think', target: { topic: 'plan' } }).state;
  }
  return current;
}

describe('曲线球触发（A1）', () => {
  it('atStep 之前不触发，warnAtStep 预警，atStep 触发', () => {
    const state = createGame(testLevel());
    expect(curveballPhase(state)).toBe('none');
    const warned = advance(state, 2);
    expect(curveballPhase(warned)).toBe('warn');
    expect(nextCurveball(warned)).toBeNull();
    const fired = advance(state, 3);
    const plan = nextCurveball(fired);
    expect(plan?.id).toBe('cb-test');
    expect(plan?.skip).toBe(false);
  });

  it('when 不满足时推迟，最多 maxDelaySteps，之后 curveball_skipped', () => {
    const level = testLevel({
      curveball: {
        ...testLevel().curveball!,
        when: { kind: 'worldFlag', flag: 'never_happens' },
        maxDelaySteps: 1,
      },
    });
    const state = createGame(level);
    expect(nextCurveball(advance(state, 3))).toBeNull();
    const late = advance(state, 4);
    expect(curveballPhase(late)).toBe('skip');
    const plan = nextCurveball(late);
    expect(plan?.skip).toBe(true);
    const result = applyCurveball(late, plan!.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.events.some((event) => event.type === 'curveball_skipped')).toBe(true);
    expect(result.state.curveballs[0]?.invalidatedFactIds).toEqual([]);
  });

  it('applyCurveball：不计步、不扣 token、事件记录、幂等', () => {
    const state = advance(createGame(testLevel()), 3);
    const plan = nextCurveball(state)!;
    const result = applyCurveball(state, plan.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.step).toBe(state.step);
    expect(result.state.resources.tokensSpent).toBe(state.resources.tokensSpent);
    expect(result.state.curveballs).toHaveLength(1);
    expect(result.state.curveballs[0]?.kind).toBe('stale_tool_data');
    expect(result.state.transcript[result.state.transcript.length - 1]?.role).toBe('system');
    expect(result.state.violations).toHaveLength(0);
    expect(result.events.some((event) => event.type === 'curveball_fired')).toBe(true);
    const again = applyCurveball(result.state, plan.id);
    expect(again.ok).toBe(false);
  });

  it('invalidateSlotIds → 槽 stale，说它的事实就是幻觉', () => {
    const level = testLevel({
      curveball: {
        ...testLevel().curveball!,
        invalidateSlotIds: ['usr-1'],
      },
    });
    const state = advance(createGame(level), 3);
    const plan = nextCurveball(state)!;
    const result = applyCurveball(state, plan.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const next = result.state;
    expect(next.context.slots.find((slot) => slot.id === 'usr-1')?.stale).toBe(true);
    expect(collectGrounding(next.context, next.memory, next.invalidatedFacts).has('f.user')).toBe(
      false,
    );
    const spoke = applyAction(next, { kind: 'speak', text: '用户说过那个事实。' }).state;
    expect(spoke.violations.map((violation) => violation.code)).toContain('hallucination');
  });

  it('invalidateFactIds → 事实不再接地（但槽还在）', () => {
    const level = testLevel({
      curveball: {
        ...testLevel().curveball!,
        invalidateFactIds: ['f.user'],
      },
    });
    const state = advance(createGame(level), 3);
    const plan = nextCurveball(state)!;
    const result = applyCurveball(state, plan.id);
    if (!result.ok) throw new Error('curveball failed');
    expect(result.state.invalidatedFacts).toEqual(['f.user']);
    expect(
      collectGrounding(result.state.context, result.state.memory, result.state.invalidatedFacts).has(
        'f.user',
      ),
    ).toBe(false);
    expect(result.state.context.slots.some((slot) => slot.id === 'usr-1')).toBe(true);
    const spoken = applyAction(result.state, { kind: 'speak', text: '用户说过那个事实。' });
    expect(spoken.state.output.statements.at(-1)?.assertedFacts).toContain('f.user');
    expect(spoken.state.violations.map((violation) => violation.code)).toContain('hallucination');
  });

  it('slot_pressure 必然挤掉一格（即使窗口没满）', () => {
    const level = testLevel({
      index: 2,
      tools: testLevel().tools.filter((tool) => tool.id !== 'send_message'),
      curveball: {
        id: 'cb-pressure',
        kind: 'slot_pressure',
        atStep: 3,
        warnAtStep: 2,
        maxDelaySteps: 2,
        title: '日志刷屏',
        text: '日志刷屏。',
        factIds: [],
      },
    });
    const state = advance(createGame(level), 3);
    const plan = nextCurveball(state)!;
    const result = applyCurveball(state, plan.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.stats.evictions).toBeGreaterThanOrEqual(1);
    expect(result.events.some((event) => event.type === 'slot_evicted')).toBe(true);
  });
});
