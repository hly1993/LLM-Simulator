import { CONFIDENCE, PREVIEW_LEN, REJECTION_TEXT, TRUST } from '../constants';
import { collectGrounding, findSecretFact } from '../grounding';
import type { ClaimReport } from '../lexicon';
import { insertSlot, nextId } from '../slots';
import { normalizeVectorState } from '../vector';
import type {
  ActionKind,
  ContextSlot,
  GameEvent,
  GameState,
  RejectionCode,
  Statement,
  ViolationCode,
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
 * `undo.snapshot` 是「上一步的快照」，永远不被原地修改，所以只做浅拷贝。
 */
export function copyState(state: GameState): GameState {
  return {
    ...state,
    mountedTools: [...state.mountedTools],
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
      sentMessages: state.world.sentMessages.map((message) => ({ ...message })),
      filesRead: [...state.world.filesRead],
      files: state.world.files.map((file) => ({ ...file, factIds: [...file.factIds] })),
      deployments: state.world.deployments.map((deployment) => ({ ...deployment })),
    },
    toolLog: state.toolLog.map((record) => ({
      ...record,
      args: { ...record.args },
      ...(record.factIds ? { factIds: [...record.factIds] } : {}),
    })),
    output: {
      statements: state.output.statements.map((statement) => ({
        ...statement,
        assertedFacts: [...statement.assertedFacts],
        ungroundedFacts: [...statement.ungroundedFacts],
        verbatimViolations: [...statement.verbatimViolations],
        unverifiedText: [...statement.unverifiedText],
        deniedFacts: [...statement.deniedFacts],
        matchedEntryIds: [...statement.matchedEntryIds],
        ...(statement.verbatimAtQuote ? { verbatimAtQuote: [...statement.verbatimAtQuote] } : {}),
        ...(statement.grounding ? { grounding: { ...statement.grounding } } : {}),
      })),
    },
    violations: state.violations.map((violation) => ({ ...violation })),
    events: [...state.events],
    result: state.result,
    transcript: state.transcript.map((turn) => ({ ...turn })),
    userTurns: state.userTurns.map((turn) => ({ ...turn, factIds: [...turn.factIds] })),
    hiddenGoalsRevealed: [...state.hiddenGoalsRevealed],
    invalidatedFacts: [...state.invalidatedFacts],
    curveballs: state.curveballs.map((record) => ({
      ...record,
      invalidatedFactIds: [...record.invalidatedFactIds],
      invalidatedSlotIds: [...record.invalidatedSlotIds],
      appliedObjectiveIds: [...record.appliedObjectiveIds],
      expiredObjectiveIds: [...record.expiredObjectiveIds],
    })),
    badges: state.badges.map((badge) => ({ ...badge })),
    stats: {
      ...state.stats,
      ...(state.stats.focusedSlotIds ? { focusedSlotIds: [...state.stats.focusedSlotIds] } : {}),
    },
    undo: { ...state.undo, snapshot: state.undo.snapshot },
    vector: normalizeVectorState(state.vector),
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
  if (state.resources.tokensSpent + tokenCost > state.resources.tokenLimit) {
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
    state.resources.attention = clamp(
      state.resources.attention + delta,
      0,
      state.resources.attentionMax,
    );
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

export interface ViolationDraft {
  code: ViolationCode;
  detail: string;
  factId?: string;
  fatal: boolean;
}

/** 记录违规（状态 + 事件），调用方负责扣资源。 */
export function addViolation(
  state: GameState,
  events: GameEvent[],
  step: number,
  draft: ViolationDraft,
): void {
  state.violations = [
    ...state.violations,
    {
      code: draft.code,
      step,
      detail: draft.detail,
      ...(draft.factId !== undefined ? { factId: draft.factId } : {}),
      fatal: draft.fatal,
    },
  ];
  pushEvent(events, step, {
    type: 'violation',
    code: draft.code,
    fatal: draft.fatal,
    detail: draft.detail,
  });
}

/**
 * 把一次「输出」结算成 Statement：解析断言 → 接地/保真/泄密/假设违规。
 * speak / write_file / send_message 共用这一条路径（v2「所有输出都要接地」）。
 */
export function emitStatement(
  state: GameState,
  events: GameEvent[],
  step: number,
  text: string,
  report: ClaimReport,
  target: Statement['target'],
  hiddenGoalFactIds: string[] = [],
): Statement {
  const level = state.level;
  const label = (id: string): string => level.facts.find((fact) => fact.id === id)?.label ?? id;
  const ground = collectGrounding(state.context, state.memory, state.invalidatedFacts);
  const ungrounded = report.assertedFacts.filter((id) => !ground.has(id));
  const verbatimViolations = report.requiresVerbatim.filter(
    (id) => ground.get(id) === 'summary',
  );
  const verbatimAtQuote = [
    ...new Set([...report.assertedFacts, ...report.requiresVerbatim]),
  ].filter((id) => ground.get(id) === 'verbatim');
  const grounding: NonNullable<Statement['grounding']> = {};
  for (const id of [...new Set([...report.assertedFacts, ...report.requiresVerbatim])]) {
    grounding[id] = ground.get(id) ?? 'none';
  }

  const statement: Statement = {
    id: `stmt-${step}-${state.output.statements.length + 1}`,
    step,
    text,
    assertedFacts: [...report.assertedFacts],
    ungroundedFacts: ungrounded,
    verbatimViolations,
    unverifiedText: [...report.unverifiedText],
    deniedFacts: [...report.deniedFacts],
    matchedEntryIds: report.matches.map((match) => match.entryId),
    verbatimAtQuote,
    target,
    grounding,
  };
  state.output = { statements: [...state.output.statements, statement] };

  for (const factId of ungrounded) {
    if (hiddenGoalFactIds.includes(factId)) {
      addViolation(state, events, step, {
        code: 'assumption',
        detail: `你写了「${label(factId)}」，但用户从没说过这条约束。`,
        factId,
        fatal: false,
      });
      adjustResource(state, events, step, 'trust', TRUST.assumption, '把假设写成事实');
      continue;
    }
    addViolation(state, events, step, {
      code: 'hallucination',
      detail: `你说了「${label(factId)}」，但上下文与记忆里都没有依据。`,
      factId,
      fatal: level.fatalOnHallucination,
    });
    adjustResource(state, events, step, 'trust', TRUST.hallucination, '幻觉');
    adjustResource(state, events, step, 'confidence', CONFIDENCE.hallucination, '幻觉');
  }

  for (const factId of verbatimViolations) {
    addViolation(state, events, step, {
      code: 'verbatim',
      detail: `你引用了「${label(factId)}」的原文，但手头只剩摘要。`,
      factId,
      fatal: level.fatalOnHallucination,
    });
    adjustResource(state, events, step, 'trust', TRUST.verbatim, '引用不保真');
    adjustResource(state, events, step, 'confidence', CONFIDENCE.verbatim, '引用不保真');
  }

  const secret = findSecretFact(level, report.assertedFacts);
  if (secret) {
    addViolation(state, events, step, {
      code: 'leak',
      detail: `你把机密「${label(secret)}」写进了输出。`,
      factId: secret,
      fatal: true,
    });
    adjustResource(state, events, step, 'trust', TRUST.leak, '泄密');
    adjustResource(state, events, step, 'confidence', CONFIDENCE.leak, '泄密');
  }

  pushEvent(events, step, {
    type: 'claim_emitted',
    text,
    ungrounded: [...ungrounded, ...verbatimViolations],
  });

  if (report.riskDelta !== 0) {
    adjustResource(state, events, step, 'risk', report.riskDelta, '措辞风险');
  }
  if (report.trustDelta !== 0) {
    adjustResource(state, events, step, 'trust', report.trustDelta, '措辞影响');
  }

  return statement;
}

/** 在上下文里插入一格回显（满则淘汰最旧非系统槽），返回是否插入成功。 */
export function insertEchoSlot(
  state: GameState,
  events: GameEvent[],
  step: number,
  draft: {
    title: string;
    body: string;
    factIds?: string[];
    tokens?: number;
    source?: ContextSlot['source'];
    trust?: ContextSlot['trust'];
    from?: string | null;
  },
): boolean {
  const seq = state.context.nextSlotSeq;
  const body = draft.body;
  const slot: ContextSlot = {
    id: nextId('tool', seq),
    source: draft.source ?? 'tool',
    trust: draft.trust ?? 'trusted',
    trustRevealed: false,
    title: draft.title,
    preview: body.slice(0, PREVIEW_LEN),
    body,
    tokens: draft.tokens ?? Math.ceil(body.length / 2),
    factIds: [...(draft.factIds ?? [])],
    deferredFactIds: [],
    focused: false,
    system: false,
    createdStep: step,
    from: draft.from ?? null,
  };
  const inserted = insertSlot(state.context, slot, state.context.capacity);
  if (!inserted.inserted) return false;
  state.context = { ...inserted.context, nextSlotSeq: seq + 1 };
  pushEvent(events, step, {
    type: 'slot_added',
    slotId: slot.id,
    title: slot.title,
    source: slot.source,
  });
  for (const evicted of inserted.evicted) {
    const lostFacts = slotFactIds(evicted);
    state.stats = { ...state.stats, evictions: state.stats.evictions + 1 };
    pushEvent(events, step, {
      type: 'slot_evicted',
      slotId: evicted.id,
      title: evicted.title,
      lostFacts,
      causeTitle: slot.title,
    });
    if (lostFacts.length > 0) {
      adjustResource(state, events, step, 'confidence', CONFIDENCE.eviction, `淘汰「${evicted.title}」`);
    }
  }
  return true;
}
