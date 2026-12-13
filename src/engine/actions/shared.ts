import { REJECTION_TEXT } from '../constants';
import type {
  ActionKind,
  ContextSlot,
  GameEvent,
  GameState,
  RejectionCode,
  Statement,
  ToolSpec,
} from '../types';

export type ActionOutcome =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; code: RejectionCode; events: GameEvent[] };

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * 深拷贝状态里所有会被动作修改的部分。
 * 用手写拷贝而不是 structuredClone：保持与 jsdom/序列化无关，且能穿过 Object.freeze。
 */
export function copyState(state: GameState): GameState {
  return {
    ...state,
    resources: { ...state.resources },
    context: {
      capacity: state.context.capacity,
      nextSlotSeq: state.context.nextSlotSeq,
      slots: state.context.slots.map((slot) => ({
        ...slot,
        factIds: [...slot.factIds],
        deferredFactIds: [...slot.deferredFactIds],
      })),
    },
    memory: {
      capacity: state.memory.capacity,
      nextNoteSeq: state.memory.nextNoteSeq,
      notes: state.memory.notes.map((note) => ({ ...note, factIds: [...note.factIds] })),
    },
    world: {
      flags: [...state.world.flags],
      testsGreen: state.world.testsGreen,
      appliedPatches: [...state.world.appliedPatches],
      sentMessages: state.world.sentMessages.map((m) => ({ ...m })),
      filesRead: [...state.world.filesRead],
    },
    toolLog: state.toolLog.map((record) => ({ ...record, args: { ...record.args } })),
    output: {
      statements: state.output.statements.map((statement) => ({
        ...statement,
        assertedFacts: [...statement.assertedFacts],
        ungroundedFacts: [...statement.ungroundedFacts],
        verbatimViolations: [...statement.verbatimViolations],
        ...(statement.verbatimAtQuote
          ? { verbatimAtQuote: [...statement.verbatimAtQuote] }
          : {}),
      })),
    },
    violations: state.violations.map((violation) => ({ ...violation })),
    events: [...state.events],
    result: state.result,
  };
}

/** Omit 在联合类型上要逐分支分配，否则只剩公共字段。 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type EventDraft = DistributiveOmit<GameEvent, 'id' | 'step'>;

/** 追加一条带确定性 id 的事件（id = evt-<step>-<本动作内序号>）。 */
export function pushEvent(events: GameEvent[], step: number, draft: EventDraft): void {
  events.push({ ...draft, id: `evt-${step}-${events.length}`, step } as GameEvent);
}

/** 统一拒绝：不扣资源、不推进步数，只产出一条 action_rejected 事件。 */
export function reject(
  action: ActionKind,
  code: RejectionCode,
  step: number,
  detail?: string,
): ActionOutcome {
  const events: GameEvent[] = [];
  pushEvent(events, step, {
    type: 'action_rejected',
    action,
    code,
    detail: detail ?? REJECTION_TEXT[code] ?? '动作被拒绝。',
  });
  return { ok: false, code, events };
}

/** 所有动作共用的前置检查：已结束 / 步数 / token / 注意力。 */
export function checkCommon(
  state: GameState,
  tokenCost: number,
  attentionCost = 0,
): RejectionCode | null {
  if (state.status === 'ended') return 'level_ended';
  if (state.step >= state.level.resources.maxSteps) return 'steps_exhausted';
  if (state.resources.tokensSpent + tokenCost > state.resources.tokenBudget) {
    return 'insufficient_tokens';
  }
  if (attentionCost > 0 && state.resources.attention < attentionCost) {
    return 'insufficient_attention';
  }
  return null;
}

type ResourceField = 'confidence' | 'trust' | 'risk' | 'attention' | 'tokens';

/** 调整资源并产出 resource_changed 事件（confidence/trust/risk 夹在 0..100）。 */
export function adjustResource(
  state: GameState,
  events: GameEvent[],
  step: number,
  field: ResourceField,
  delta: number,
  reason: string,
): void {
  if (delta === 0) return;
  if (field === 'confidence') {
    state.resources.confidence = clamp(state.resources.confidence + delta, 0, 100);
  } else if (field === 'trust') {
    state.resources.trust = clamp(state.resources.trust + delta, 0, 100);
  } else if (field === 'risk') {
    state.resources.risk = clamp(state.resources.risk + delta, 0, 100);
  } else if (field === 'attention') {
    state.resources.attention = clamp(state.resources.attention + delta, 0, state.resources.attentionMax);
  } else {
    state.resources.tokensSpent = Math.max(0, state.resources.tokensSpent + delta);
  }
  pushEvent(events, step, { type: 'resource_changed', field, delta, reason });
}

export function slotFactIds(slot: ContextSlot): string[] {
  const ids = [...slot.factIds];
  if (slot.focused) {
    for (const id of slot.deferredFactIds) if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function buildStatement(
  step: number,
  text: string,
  assertedFacts: string[],
  ungroundedFacts: string[],
  verbatimViolations: string[],
  verbatimAtQuote: string[] = [],
  target: Statement['target'] = 'user',
): Statement {
  return {
    id: `stmt-${step}`,
    step,
    text,
    assertedFacts,
    ungroundedFacts,
    verbatimViolations,
    verbatimAtQuote,
    target,
  };
}

/** 参数校验：choice 必须命中候选，text 必填项不能为空。 */
export function validateToolArgs(
  tool: ToolSpec,
  args: Record<string, string>,
): string | null {
  for (const param of tool.params) {
    const value = args[param.name];
    if (value === undefined || value === '') {
      if (param.required !== false) return `参数 ${param.label} 不能为空`;
      continue;
    }
    if (param.kind === 'choice') {
      const choices = param.choices ?? [];
      if (!choices.some((choice) => choice.value === value)) {
        return `参数 ${param.label} 不在候选里`;
      }
    }
  }
  return null;
}
