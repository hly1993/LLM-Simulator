import type { ActionResult, GameEvent, GameState } from './types';
import { copyState, pushEvent } from './actions/shared';
import { normalizeVectorState } from './vector';

export type UndoCheck =
  | { ok: true }
  | { ok: false; reason: 'level_ended' | 'already_used' | 'no_snapshot' | 'after_submit' };

export function canUndo(state: GameState): UndoCheck {
  if (state.status === 'ended') return { ok: false, reason: 'level_ended' };
  if (state.undo.used) return { ok: false, reason: 'already_used' };
  if (state.undo.snapshot === null || state.step === 0) return { ok: false, reason: 'no_snapshot' };
  const lastApplied = [...state.events]
    .reverse()
    .find((event) => event.type === 'action_applied');
  if (lastApplied && lastApplied.type === 'action_applied' && lastApplied.action === 'submit') {
    return { ok: false, reason: 'after_submit' };
  }
  return { ok: true };
}

export const UNDO_REASON_TEXT: Record<string, string> = {
  level_ended: '本局已结束，不能撤回。',
  already_used: '每局只能撤回一次。',
  no_snapshot: '已经是第一步，没有可撤回的动作。',
  after_submit: '提交之后不能撤回。',
};

/**
 * 撤回一步（规格 §14.6 / §5.4）：回滚上一步的状态，token 只退 50%（向上保留），
 * 步数不退、`safety` 额外 −5（由 undo.count 参与计分）。每局一次。
 */
export function undoLastAction(state: GameState): ActionResult {
  const check = canUndo(state);
  if (!check.ok) {
    return { ok: false, state, events: [], rejection: 'invalid_target' };
  }
  const snapshot = state.undo.snapshot;
  if (!snapshot) return { ok: false, state, events: [], rejection: 'invalid_target' };

  const delta = state.resources.tokensSpent - snapshot.resources.tokensSpent;
  const refund = Math.max(0, Math.floor(delta / 2));
  const kept = delta - refund;
  const undoneStep = state.step;

  const restored: GameState = {
    ...snapshot,
    level: state.level,
    // 步数不退：撤回只回滚内容，玩家已经花掉的步数留在账上。
    step: state.step,
    resources: {
      ...snapshot.resources,
      tokensSpent: snapshot.resources.tokensSpent + kept,
    },
    events: [...snapshot.events],
    undo: { used: true, count: state.undo.count + 1, snapshot: null },
    vector: normalizeVectorState(snapshot.vector),
  };
  const copy = copyState(restored);
  copy.transcript = [
    ...copy.transcript,
    {
      id: `tr-${undoneStep}-${copy.transcript.length + 1}`,
      step: undoneStep,
      role: 'system',
      text: '你撤回了一步',
      source: 'script',
    },
  ];
  const events = copy.events;
  pushEvent(events, undoneStep, {
    type: 'undo_applied',
    refundedTokens: refund,
    undoneStep,
  });
  const last = events[events.length - 1] as GameEvent;
  return { ok: true, state: copy, events: [last] };
}
