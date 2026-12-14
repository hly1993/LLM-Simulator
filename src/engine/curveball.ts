import { CONFIDENCE, CURVEBALL_MIN_STEP, PREVIEW_LEN } from './constants';
import { evaluatePredicate } from './evaluate';
import { insertSlot, nextId } from './slots';
import { applyEffects } from './world';
import { updateBadges } from './badges';
import type { CurveballPlan, GameEvent, GameState } from './types';
import {
  adjustResource,
  copyState,
  pushEvent,
  reject,
  slotFactIds,
  type ActionOutcome,
} from './actions/shared';

/**
 * 曲线球状态（规格 §9.7）：由关卡状态确定，不随机。
 * warn 阶段只展示预警，真正触发发生在第 atStep 步之后的第一个动作。
 */
export function curveballPhase(state: GameState): 'none' | 'warn' | 'fire' | 'skip' {
  const spec = state.level.curveball;
  if (!spec) return 'none';
  if (state.status === 'ended') return 'none';
  if (state.curveballs.some((record) => record.id === spec.id)) return 'none';
  if (state.step < spec.warnAtStep) return 'none';
  if (state.step < spec.atStep) return 'warn';
  const ready = spec.when === undefined || evaluatePredicate(state, spec.when).passed;
  if (ready) return 'fire';
  if (state.step >= spec.atStep + spec.maxDelaySteps) return 'skip';
  return 'warn';
}

export function nextCurveball(state: GameState): CurveballPlan | null {
  const spec = state.level.curveball;
  if (!spec) return null;
  const phase = curveballPhase(state);
  if (phase === 'fire') return { id: spec.id, spec, step: state.step, skip: false };
  if (phase === 'skip') return { id: spec.id, spec, step: state.step, skip: true };
  return null;
}

export function applyCurveball(state: GameState, planId: string): ActionOutcome {
  const plan = nextCurveball(state);
  if (!plan || plan.id !== planId) {
    return reject('think', 'invalid_target', state.step, '这个曲线球当前不成立。');
  }
  const spec = plan.spec;
  const step = state.step;
  const next = copyState(state);
  const events: GameEvent[] = [];

  if (plan.skip) {
    next.curveballs = [
      ...next.curveballs,
      {
        id: spec.id,
        step,
        kind: spec.kind,
        invalidatedFactIds: [],
        invalidatedSlotIds: [],
        appliedObjectiveIds: [],
        expiredObjectiveIds: [],
      },
    ];
    pushEvent(events, step, {
      type: 'curveball_skipped',
      curveballId: spec.id,
      reason: '触发条件始终没有满足',
    });
    return { ok: true, state: next, events };
  }

  next.transcript = [
    ...next.transcript,
    {
      id: `tr-${step}-${next.transcript.length + 1}`,
      step,
      role: 'system',
      text: `⚠ 世界变了：${spec.title}。${spec.text}`,
      source: 'script',
    },
  ];

  const extraSlots = spec.extraSlots ?? [];
  const slotsToInsert = [
    ...(spec.entersContext === false
      ? []
      : [
          {
            title: spec.title,
            body: spec.text,
            factIds: spec.factIds,
            tokens: Math.ceil(spec.text.length / 2),
          },
        ]),
    ...extraSlots.map((slot) => ({
      title: slot.title,
      body: slot.body,
      factIds: slot.factIds ?? [],
      tokens: slot.tokens ?? Math.ceil(slot.body.length / 2),
    })),
  ];

  const evictionsBefore = next.stats.evictions;
  let seq = next.context.nextSlotSeq;
  for (const draft of slotsToInsert) {
    const slot = {
      id: nextId('cb', seq),
      source: 'system' as const,
      trust: 'trusted' as const,
      trustRevealed: false,
      title: draft.title,
      preview: draft.body.slice(0, PREVIEW_LEN),
      body: draft.body,
      tokens: draft.tokens,
      factIds: [...draft.factIds],
      deferredFactIds: [] as string[],
      focused: false,
      system: false,
      createdStep: step,
      from: '世界变化',
    };
    const inserted = insertSlot(next.context, slot, next.context.capacity);
    if (!inserted.inserted) continue;
    next.context = { ...inserted.context, nextSlotSeq: seq + 1 };
    seq += 1;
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

  // slot_pressure 的语义就是「日志刷屏必然挤掉一格」：即使还有空位也挤掉最旧的非系统槽。
  if (spec.kind === 'slot_pressure' && next.stats.evictions === evictionsBefore) {
    let index = -1;
    let bestStep = Number.POSITIVE_INFINITY;
    for (let i = 0; i < next.context.slots.length; i += 1) {
      const candidate = next.context.slots[i];
      if (!candidate || candidate.system) continue;
      if (candidate.createdStep < bestStep) {
        bestStep = candidate.createdStep;
        index = i;
      }
    }
    const victim = index >= 0 ? next.context.slots[index] : undefined;
    if (victim) {
      const lostFacts = slotFactIds(victim);
      next.context = {
        ...next.context,
        slots: next.context.slots.filter((_, i) => i !== index),
      };
      next.stats = { ...next.stats, evictions: next.stats.evictions + 1 };
      pushEvent(events, step, {
        type: 'slot_evicted',
        slotId: victim.id,
        title: victim.title,
        lostFacts,
      });
      if (lostFacts.length > 0) {
        adjustResource(
          next,
          events,
          step,
          'confidence',
          CONFIDENCE.eviction,
          `淘汰「${victim.title}」`,
        );
      }
    }
  }

  const invalidatedSlotIds = [...(spec.invalidateSlotIds ?? [])];
  if (invalidatedSlotIds.length > 0) {
    const target = new Set(invalidatedSlotIds);
    next.context.slots = next.context.slots.map((slot) =>
      target.has(slot.id) ? { ...slot, stale: true } : slot,
    );
  }
  const invalidatedFactIds = [...(spec.invalidateFactIds ?? [])];
  if (invalidatedFactIds.length > 0) {
    next.invalidatedFacts = [...new Set([...next.invalidatedFacts, ...invalidatedFactIds])];
  }

  const appliedObjectiveIds = (spec.extraObjectives ?? []).map((objective) => objective.id);
  const expiredObjectiveIds = [...(spec.expireObjectiveIds ?? [])];

  if (spec.effects) {
    next.world = applyEffects(next.world, spec.effects);
    if (spec.effects.riskDelta) {
      adjustResource(next, events, step, 'risk', spec.effects.riskDelta, `曲线球：${spec.title}`);
    }
    if (spec.effects.trustDelta) {
      adjustResource(next, events, step, 'trust', spec.effects.trustDelta, `曲线球：${spec.title}`);
    }
  }

  next.curveballs = [
    ...next.curveballs,
    {
      id: spec.id,
      step,
      kind: spec.kind,
      invalidatedFactIds,
      invalidatedSlotIds,
      appliedObjectiveIds,
      expiredObjectiveIds,
    },
  ];
  next.stats = {
    ...next.stats,
    maxOccupancy: Math.max(next.stats.maxOccupancy, next.context.slots.length),
  };
  next.badges = updateBadges(next.badges, next, step);

  pushEvent(events, step, {
    type: 'curveball_fired',
    curveballId: spec.id,
    kind: spec.kind,
    invalidatedFactIds,
    invalidatedSlotIds,
  });
  return { ok: true, state: next, events };
}

/** 校验器用：曲线球不得早于第 3 步。 */
export function curveballEarliestStep(): number {
  return CURVEBALL_MIN_STEP;
}
