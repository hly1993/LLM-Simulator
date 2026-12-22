import { CONFIDENCE, COST } from '../constants';
import { focusTrustDelta } from '../persona';
import { focusSlot } from '../slots';
import type { Action, GameEvent, GameState } from '../types';
import {
  adjustResource,
  checkCommon,
  copyState,
  pushEvent,
  reject,
  type ActionOutcome,
} from './shared';

/**
 * 聚焦观察：花 1 点注意力、8 token、**0 步**（检查不占模型调用次数），
 * 揭示该槽全文、来源、信任档位，
 * 并让其 deferredFacts 接地。首次揭示 deferred 时额外 +2 把握度。
 */
export function handleFocus(
  state: GameState,
  action: Extract<Action, { kind: 'focus' }>,
): ActionOutcome {
  const refusal = checkCommon(state, COST.focus.tokens, COST.focus.attention);
  if (refusal) return reject('focus', refusal, state.step);

  const target = state.context.slots.find((slot) => slot.id === action.slotId);
  if (!target) {
    return reject('focus', 'invalid_target', state.step, `槽位 ${action.slotId} 不在上下文里。`);
  }
  if (target.focused) {
    return reject(
      'focus',
      'invalid_target',
      state.step,
      `「${target.title}」已经聚焦过了，不需要重复观察。`,
    );
  }

  const step = state.step;
  const next = copyState(state);
  const events: GameEvent[] = [];
  next.resources.tokensSpent += COST.focus.tokens;
  next.stats = {
    ...next.stats,
    focusCount: next.stats.focusCount + 1,
    focusedSlotIds: [...(state.stats.focusedSlotIds ?? []), action.slotId],
    firstFocusStep: next.stats.firstFocusStep ?? step,
  };
  adjustResource(next, events, step, 'attention', -COST.focus.attention, '聚焦观察');

  const focused = focusSlot(next.context, action.slotId);
  next.context = focused.context;
  const personaDelta = focusTrustDelta(next.level);
  if (personaDelta !== 0) {
    adjustResource(next, events, step, 'trust', personaDelta, '核对来源获得信任');
  }

  const revealsDeferred = !target.focused && target.deferredFactIds.length > 0;
  const gain = CONFIDENCE.focus + (revealsDeferred ? CONFIDENCE.focusRevealBonus : 0);
  adjustResource(next, events, step, 'confidence', gain, revealsDeferred ? '看清了记忆细节' : '观察');

  pushEvent(events, step, {
    type: 'slot_focused',
    slotId: focused.slot.id,
    trust: focused.slot.trust,
  });
  pushEvent(events, step, {
    type: 'action_applied',
    action: 'focus',
    summary: `聚焦「${focused.slot.title}」`,
  });

  return { ok: true, state: next, events };
}
