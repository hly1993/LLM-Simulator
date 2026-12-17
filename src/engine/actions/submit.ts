import { evaluate } from '../evaluate';
import type { GameEvent, GameState } from '../types';
import { copyState, pushEvent, reject, type ActionOutcome } from './shared';

/** 致命检查：与最终评测共用同一套活动目标与致命违规口径。 */
export function hasFatalOutcome(state: GameState): boolean {
  return evaluate(state).fatal;
}

/**
 * 提交：不耗步、不耗 token，从 playing 直接进 ended 并结算。
 * 幂等：已结束时返回 level_ended 拒绝。
 */
export function handleSubmit(state: GameState): ActionOutcome {
  if (state.status === 'ended') return reject('submit', 'level_ended', state.step);

  const next = copyState(state);
  const events: GameEvent[] = [];
  const step = state.step;

  const provisional = evaluate(next);
  next.status = 'ended';
  next.endCause = provisional.fatal ? 'fatal_violation' : 'submitted';
  const result = evaluate(next);
  next.result = result;

  pushEvent(events, step, { type: 'action_applied', action: 'submit', summary: '提交交付物' });
  pushEvent(events, step, {
    type: 'level_ended',
    passed: result.passed,
    stars: result.stars,
  });

  return { ok: true, state: next, events };
}
