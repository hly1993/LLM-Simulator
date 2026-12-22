import { CONFIDENCE, TRANSCRIPT_LIMIT } from './constants';
import { evaluatePredicate } from './evaluate';
import { activeObjectives } from './objectives';
import { insertSlot, nextId } from './slots';
import { updateBadges } from './badges';
import { userTurnTrustDelta } from './persona';
import type { ActionKind, GameEvent, GameState, UserTurnPlan } from './types';
import {
  adjustResource,
  copyState,
  pushEvent,
  reject,
  slotFactIds,
  type ActionOutcome,
} from './actions/shared';

/** 最近一个「玩家动作」的类型（用户轮触发条件用；submit 不算）。 */
export function lastActionKind(state: GameState): ActionKind | null {
  for (let index = state.events.length - 1; index >= 0; index -= 1) {
    const event = state.events[index];
    if (event && event.type === 'action_applied' && event.action !== 'submit') return event.action;
  }
  return null;
}

function trimTranscript(state: GameState): void {
  if (state.transcript.length > TRANSCRIPT_LIMIT) {
    state.transcript = state.transcript.slice(state.transcript.length - TRANSCRIPT_LIMIT);
  }
}

/**
 * 内置策略状态机（规格 §8.3）：决定这一轮用户「说什么」（意图 + 事实）。
 * 纯函数、无随机：同一状态永远返回同一个 plan，多数回合返回 null。
 */
export function nextUserTurn(state: GameState): UserTurnPlan | null {
  const simulator = state.level.userSimulator;
  if (!simulator || state.status === 'ended') return null;
  if (state.userTurns.length >= simulator.maxUserTurns) return null;
  const kind = lastActionKind(state);
  if (!kind) return null;

  for (const tick of simulator.ticks) {
    if (!tick.trigger.after.includes(kind)) continue;
    const planId = `${state.levelId}/${tick.id}`;
    if (state.userTurns.some((turn) => turn.planId === planId)) continue;
    if (tick.trigger.stepAtLeast !== undefined && state.step < tick.trigger.stepAtLeast) continue;
    if (tick.trigger.flag !== undefined && !state.world.flags.includes(tick.trigger.flag)) {
      continue;
    }
    if (
      tick.trigger.flagAbsent !== undefined &&
      state.world.flags.includes(tick.trigger.flagAbsent)
    ) {
      continue;
    }
    if (
      tick.trigger.hiddenGoalsAtLeast !== undefined &&
      state.hiddenGoalsRevealed.length < tick.trigger.hiddenGoalsAtLeast
    ) {
      continue;
    }
    if (tick.trigger.objectiveMet !== undefined) {
      const objective = activeObjectives(state).find(
        (item) => item.id === tick.trigger.objectiveMet,
      );
      if (!objective || !evaluatePredicate(state, objective.predicate).passed) continue;
    }
    return {
      id: planId,
      tickId: tick.id,
      intent: tick.intent,
      fallbackText: tick.fallbackText,
      factIds: [...tick.factIds],
      revealGoalIds: [...(tick.revealGoalIds ?? [])],
      entersContext: tick.entersContext !== false,
      trustDelta: tick.trustDelta ?? userTurnTrustDelta(state, tick.intent),
    };
  }
  return null;
}

/**
 * 落地一个用户轮：不计步、不扣 token，但占一格上下文并让 plan 的事实接地。
 * 文本（text）只是外壳——事实永远来自 plan.factIds，所以 LLM 不可能影响计分。
 */
export function applyUserTurn(
  state: GameState,
  planId: string,
  text: string,
  source: 'script' | 'llm',
): ActionOutcome {
  const plan = nextUserTurn(state);
  if (!plan || plan.id !== planId) {
    return reject('speak', 'invalid_target', state.step, '这个用户轮当前不成立。');
  }

  const step = state.step;
  const next = copyState(state);
  const events: GameEvent[] = [];
  const simulator = next.level.userSimulator;

  next.transcript = [
    ...next.transcript,
    {
      id: `tr-${step}-${next.transcript.length + 1}`,
      step,
      role: 'user',
      text,
      source,
      planId,
    },
  ];
  trimTranscript(next);

  let enteredContext = false;
  if (plan.entersContext && plan.factIds.length > 0) {
    const seq = next.context.nextSlotSeq;
    const slot = {
      id: nextId('user', seq),
      source: 'user' as const,
      trust: 'trusted' as const,
      trustRevealed: false,
      title: simulator.personaName,
      preview: text.slice(0, 40),
      body: text,
      tokens: Math.max(8, Math.ceil(text.length / 2)),
      factIds: [...plan.factIds],
      deferredFactIds: [] as string[],
      focused: false,
      system: false,
      createdStep: step,
      from: null,
    };
    const inserted = insertSlot(next.context, slot, next.context.capacity);
    if (inserted.inserted) {
      enteredContext = true;
      next.context = { ...inserted.context, nextSlotSeq: seq + 1 };
      pushEvent(events, step, {
        type: 'slot_added',
        slotId: slot.id,
        title: slot.title,
        source: slot.source,
      });
      for (const evicted of inserted.evicted) {
        const lostFacts = slotFactIds(evicted);
        next.stats = { ...next.stats, evictions: next.stats.evictions + 1 };
        pushEvent(events, step, {
          type: 'slot_evicted',
          slotId: evicted.id,
          title: evicted.title,
          lostFacts,
        });
        if (lostFacts.length > 0) {
          adjustResource(
            next,
            events,
            step,
            'confidence',
            CONFIDENCE.eviction,
            `淘汰「${evicted.title}」`,
          );
        }
      }
    }
  }

  if (plan.trustDelta !== 0) {
    adjustResource(next, events, step, 'trust', plan.trustDelta, `用户：${simulator.personaName}`);
  }
  for (const goalId of plan.revealGoalIds) {
    if (!next.hiddenGoalsRevealed.includes(goalId)) {
      next.hiddenGoalsRevealed = [...next.hiddenGoalsRevealed, goalId];
    }
  }

  next.userTurns = [
    ...next.userTurns,
    {
      id: `ut-${step}-${next.userTurns.length + 1}`,
      planId: plan.id,
      step,
      text,
      source,
      intent: plan.intent,
      factIds: [...plan.factIds],
      enteredContext,
    },
  ];

  next.stats = {
    ...next.stats,
    maxOccupancy: Math.max(next.stats.maxOccupancy, next.context.slots.length),
  };
  next.badges = updateBadges(next.badges, next, step);

  pushEvent(events, step, {
    type: 'user_turn',
    planId: plan.id,
    intent: plan.intent,
    source,
    enteredContext,
  });
  return { ok: true, state: next, events };
}
