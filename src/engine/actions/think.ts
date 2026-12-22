import { CONFIDENCE, COST, DEFAULT_THINK_NOTE } from '../constants';
import type { Action, ContextSlot, GameEvent, GameState, ThinkRule } from '../types';
import {
  adjustResource,
  checkCommon,
  copyState,
  pushEvent,
  reject,
  type ActionOutcome,
} from './shared';

/** 按「slotId > topic」优先匹配思考表；requiresFlag 不满足的规则跳过。 */
export function selectThinkRule(
  state: GameState,
  target: Extract<Action, { kind: 'think' }>['target'],
): ThinkRule | null {
  const usable = state.level.thinkTable.filter(
    (rule) => !rule.when.requiresFlag || state.world.flags.includes(rule.when.requiresFlag),
  );
  const slotId = 'slotId' in target ? target.slotId : null;
  if (slotId !== null) {
    return usable.find((rule) => rule.when.slotId === slotId) ?? null;
  }
  const topic = 'topic' in target ? target.topic : null;
  return usable.find((rule) => rule.when.topic === topic) ?? null;
}

/**
 * 思考：花 25 token、1 步，换 +把握度（默认 10），并可按 thinkTable
 * 揭示信任档位 / 让某些槽的 deferredFacts 接地。思考本身不产生事实。
 */
export function handleThink(
  state: GameState,
  action: Extract<Action, { kind: 'think' }>,
): ActionOutcome {
  const refusal = checkCommon(state, COST.think.tokens);
  if (refusal) return reject('think', refusal, state.step);

  const targetSlotId = 'slotId' in action.target ? action.target.slotId : null;
  if (targetSlotId !== null) {
    const exists = state.context.slots.some((slot) => slot.id === targetSlotId);
    if (!exists) {
      return reject('think', 'invalid_target', state.step, `槽位 ${targetSlotId} 不在上下文里。`);
    }
  }

  const step = state.step + 1;
  const next = copyState(state);
  const events: GameEvent[] = [];
  next.step = step;
  next.resources.tokensSpent += COST.think.tokens;

  const rule = selectThinkRule(state, action.target);
  const isRiskTopic = 'topic' in action.target && action.target.topic === 'risk';
  const note = rule?.note ?? DEFAULT_THINK_NOTE;
  adjustResource(next, events, step, 'confidence', rule?.confidence ?? CONFIDENCE.think, '思考');
  const riskDelta =
    rule?.riskDelta !== undefined ? rule.riskDelta : isRiskTopic ? -5 : 0;
  if (riskDelta !== 0) adjustResource(next, events, step, 'risk', riskDelta, '想清楚了风险');

  const revealTrustIds =
    rule?.revealTrustOn ??
    (isRiskTopic ? next.context.slots.filter((slot) => !slot.system).map((slot) => slot.id) : []);
  if (revealTrustIds.length > 0) {
    const revealed = new Set(revealTrustIds);
    next.context.slots = next.context.slots.map((slot: ContextSlot) =>
      revealed.has(slot.id) ? { ...slot, trustRevealed: true } : slot,
    );
  }
  if (rule?.revealDeferredOn && rule.revealDeferredOn.length > 0) {
    const revealed = new Set(rule.revealDeferredOn);
    next.context.slots = next.context.slots.map((slot: ContextSlot) =>
      revealed.has(slot.id) ? { ...slot, focused: true, trustRevealed: true } : slot,
    );
  }

  pushEvent(events, step, { type: 'action_applied', action: 'think', summary: note });

  return { ok: true, state: next, events };
}
