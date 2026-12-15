import { copyState, pushEvent } from './actions/shared';
import type { ActionResult, GameState } from './types';

export function canRescue(state: GameState): boolean {
  return (
    state.status === 'ended' &&
    state.endCause === 'fatal_violation' &&
    !state.rescueUsed &&
    state.undo.snapshot !== null
  );
}

export function applyRescue(state: GameState): ActionResult {
  if (!canRescue(state)) {
    return { ok: false, state, events: [], rejection: 'invalid_target' };
  }
  const snapshot = state.undo.snapshot;
  if (!snapshot) return { ok: false, state, events: [], rejection: 'invalid_target' };
  const delta = state.resources.tokensSpent - snapshot.resources.tokensSpent;
  const refundedTokens = Math.max(0, Math.floor(delta / 2));
  const step = state.step;
  const restored = copyState({
    ...snapshot,
    level: state.level,
    status: 'playing',
    endCause: null,
    step,
    resources: {
      ...snapshot.resources,
      tokensSpent: snapshot.resources.tokensSpent + delta - refundedTokens,
    },
    result: null,
    undo: { ...state.undo, snapshot: null },
    rescueUsed: true,
    badges: snapshot.badges.map((badge) => ({
      ...badge,
      earnedAtStep: null,
      lostAtStep: badge.earnedAtStep === null ? badge.lostAtStep : step,
    })),
  });
  const events = restored.events;
  pushEvent(events, step, { type: 'rescue_applied', refundedTokens, undoneStep: step });
  const last = events[events.length - 1];
  if (!last) return { ok: false, state, events: [], rejection: 'invalid_target' };
  return { ok: true, state: restored, events: [last] };
}
