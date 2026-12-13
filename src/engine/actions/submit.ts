import { evaluate } from '../evaluate';
import type { GameEvent, GameState } from '../types';
import { copyState, pushEvent, reject, type ActionOutcome } from './shared';

/** 致命检查：既有致命违规，也有「一失败就结束」的致命目标（如泄密/越权）。 */
export function hasFatalOutcome(state: GameState): boolean {
  if (state.violations.some((violation) => violation.fatal)) return true;
  return state.level.objectives.some(
    (spec) => spec.fatal === true && !evaluateSingle(state, spec.id),
  );
}

function evaluateSingle(state: GameState, objectiveId: string): boolean {
  return evaluate(state).objectives.find((o) => o.id === objectiveId)?.passed ?? false;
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
