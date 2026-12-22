import { TOOL_LABELS, TOOL_ORDER, TOOL_UNLOCK } from './constants';
import { evaluatePredicate } from './evaluate';
import { collectGrounding, type GroundLevel } from './grounding';
import { activeObjectives } from './objectives';
import { curveballPhase } from './curveball';
import { knowledgeChunkPreview, knowledgeChunkTokens, normalizeVectorState } from './vector';
import type {
  BadgeState,
  GameEvent,
  GameState,
  LevelDefinition,
  LevelId,
  LevelResult,
  MemoryNote,
  PhraseGroup,
  Resources,
  SlotId,
  SlotSource,
  Statement,
  ToolId,
  ToolSpec,
  TranscriptTurn,
  TrustLevel,
  UserTurnRecord,
} from './types';

export interface SlotView {
  id: SlotId;
  source: SlotSource;
  system: boolean;
  tokens: number;
  title: string;
  preview: string;
  body: string | null;
  trust: TrustLevel | 'unknown';
  from: string | null;
  focused: boolean;
  stale: boolean;
  factLabels: string[];
}

export interface PhraseOptionView {
  id: string;
  text: string;
  disabled: boolean;
  disabledReason: string | null;
}

export interface PhraseGroupView {
  id: string;
  label: string;
  options: PhraseOptionView[];
}

export interface ObjectiveView {
  id: string;
  label: string;
  required: boolean;
  state: 'met' | 'unmet' | 'unknown';
  scoreGroup?: string;
}

export interface ToolCatalogEntry {
  id: ToolId;
  label: string;
  tokens: number;
  unlockLevel: number;
  locked: boolean;
}

export interface CurveballView {
  warned: boolean;
  fired: boolean;
  skipped: boolean;
  title: string | null;
  text: string | null;
  invalidated: string[];
}

export interface SnippetView {
  id: string;
  text: string;
  disabled: boolean;
  disabledReason: string | null;
}

export interface VectorCandidateView {
  chunkId: string;
  title: string;
  source: string;
  preview: string;
  score: number;
  tokens: number;
  viewed: boolean;
}

export interface VectorView {
  /** 本关是否声明了知识库（只有第 6 关为 true）。 */
  available: boolean;
  indexedChunkIds: string[];
  indexedSources: string[];
  lastQuery: string | null;
  candidates: VectorCandidateView[];
  viewedChunkIds: string[];
}

export interface GameView {
  meta: {
    levelId: LevelId;
    levelIndex: number;
    title: string;
    subtitle: string;
    step: number;
    maxSteps: number;
    status: GameState['status'];
    endCause: GameState['endCause'];
  };
  brief: LevelDefinition['brief'];
  resources: Resources;
  mountedTools: ToolId[];
  slots: SlotView[];
  memory: MemoryNote[];
  tools: ToolSpec[];
  toolCatalog: ToolCatalogEntry[];
  phraseGroups: PhraseGroupView[];
  snippets: SnippetView[];
  objectives: ObjectiveView[];
  events: GameEvent[];
  statements: Statement[];
  transcript: TranscriptTurn[];
  userTurns: UserTurnRecord[];
  badges: BadgeState[];
  hiddenGoals: Array<{ id: string; label: string; revealed: boolean }>;
  curveball: CurveballView;
  vector: VectorView;
  result: LevelResult | null;
}

function toolSatisfied(state: GameState, group: PhraseGroup, optionId: string): boolean {
  const option = group.options.find((item) => item.id === optionId);
  const requirement = option?.requiresTool;
  if (!requirement) return true;
  return state.toolLog.some(
    (record) =>
      record.ok &&
      record.tool === requirement.tool &&
      (requirement.arg === undefined || Object.values(record.args).map(String).includes(requirement.arg)),
  );
}

type OptionAvailability = { visible: true; enabled: boolean; reason: string | null } | { visible: false };

function factOptionAvailable(
  state: GameState,
  option: PhraseGroup['options'][number],
  ground: Map<string, GroundLevel>,
): boolean {
  if (option.factIds?.length) {
    const hasPhantom = option.factIds.some(
      (id) => state.level.facts.find((fact) => fact.id === id)?.phantom === true,
    );
    // phantom 是作者声明的“错误诱饵”：保持可见，允许玩家试错。
    if (hasPhantom) return true;
    if (!option.factIds.every((id) => ground.has(id))) return false;
  }
  if (option.requiresVerbatim?.length) {
    return option.requiresVerbatim.every((id) => ground.get(id) === 'verbatim');
  }
  return true;
}

function optionAvailability(
  state: GameState,
  group: PhraseGroup,
  option: PhraseGroup['options'][number],
  ground: Map<string, GroundLevel>,
): OptionAvailability {
  if (!factOptionAvailable(state, option, ground)) return { visible: false };
  if (!toolSatisfied(state, group, option.id)) {
    const requirement = option.requiresTool;
    const tool = state.level.tools.find((item) => item.id === requirement?.tool);
    const toolLabel = tool?.label ?? requirement?.tool ?? '工具';
    const reason = requirement?.arg
      ? `需要先${toolLabel}（${requirement.arg}）`
      : `需要先${toolLabel}`;
    return { visible: true, enabled: false, reason };
  }
  return { visible: true, enabled: true, reason: null };
}

function phraseGroupsOf(state: GameState, ground: Map<string, GroundLevel>): PhraseGroupView[] {
  return state.level.phraseGroups.map((group) => ({
    id: group.id,
    label: group.label,
    options: group.options.flatMap((option) => {
      const availability = optionAvailability(state, group, option, ground);
      if (!availability.visible) return [];
      return [
        {
          id: option.id,
          text: option.text,
          disabled: !availability.enabled,
          disabledReason: availability.reason,
        },
      ];
    }),
  }));
}

function snippetsOf(state: GameState, ground: Map<string, GroundLevel>): SnippetView[] {
  const snippets: SnippetView[] = [];
  for (const group of state.level.phraseGroups) {
    for (const option of group.options) {
      const availability = optionAvailability(state, group, option, ground);
      if (!availability.visible) continue;
      snippets.push({
        id: `${group.id}:${option.id}`,
        text: option.text,
        disabled: !availability.enabled,
        disabledReason: availability.reason,
      });
    }
  }
  return snippets;
}

function curveballViewOf(state: GameState): CurveballView {
  const spec = state.level.curveball;
  const record = state.curveballs.find((item) => item.id === spec?.id);
  const phase = curveballPhase(state);
  const invalidated: string[] = [];
  if (record) {
    for (const id of record.invalidatedFactIds) {
      const fact = state.level.facts.find((item) => item.id === id);
      invalidated.push(fact?.label ?? id);
    }
    for (const id of record.invalidatedSlotIds) {
      const slot = state.context.slots.find((item) => item.id === id);
      invalidated.push(`上下文「${slot?.title ?? id}」`);
    }
  }
  return {
    warned: phase === 'warn',
    fired: record !== undefined && record.invalidatedFactIds.length + record.invalidatedSlotIds.length >= 0 && phase !== 'skip' && record.step >= 0,
    skipped: phase === 'skip',
    title: spec?.title ?? null,
    text: spec?.text ?? null,
    invalidated,
  };
}

/**
 * UI 唯一允许读 state 的地方：把所有「未揭示」信息在这里遮蔽。
 * trust 未揭示 → 'unknown'；未聚焦 → body/from 为 null；非 live 目标 → 'unknown'。
 */
export function deriveView(state: GameState): GameView {
  const factLabel = (id: string): string =>
    state.level.facts.find((fact) => fact.id === id)?.label ?? id;
  const firedRecord = state.curveballs.find((record) => record.id === state.level.curveball?.id);
  const vectorState = normalizeVectorState(state.vector);
  const knowledgeChunks = state.level.knowledgeBase?.chunks ?? [];
  const chunkById = new Map(knowledgeChunks.map((chunk) => [chunk.id, chunk]));
  const ground = collectGrounding(state.context, state.memory, state.invalidatedFacts);
  const indexedSources: string[] = [];
  for (const chunkId of vectorState.indexedChunkIds) {
    const chunk = chunkById.get(chunkId);
    if (chunk && !indexedSources.includes(chunk.source)) indexedSources.push(chunk.source);
  }

  return {
    meta: {
      levelId: state.levelId,
      levelIndex: state.level.index,
      title: state.level.title,
      subtitle: state.level.subtitle,
      step: state.step,
      maxSteps: state.level.resources.maxSteps,
      status: state.status,
      endCause: state.endCause,
    },
    brief: state.level.brief,
    resources: { ...state.resources },
    mountedTools: [...state.mountedTools],
    slots: state.context.slots.map((slot) => {
      const labels = [...slot.factIds];
      if (slot.focused) {
        for (const id of slot.deferredFactIds) if (!labels.includes(id)) labels.push(id);
      }
      return {
        id: slot.id,
        source: slot.source,
        system: slot.system,
        tokens: slot.tokens,
        title: slot.title,
        preview: slot.preview,
        body: slot.focused ? slot.body : null,
        trust: slot.trustRevealed ? slot.trust : 'unknown',
        from: slot.focused ? slot.from : null,
        focused: slot.focused,
        stale: slot.stale === true,
        factLabels: labels.map(factLabel),
      };
    }),
    memory: state.memory.notes.map((note) => ({ ...note, factIds: [...note.factIds] })),
    tools: state.level.tools.map((tool) => ({ ...tool })),
    toolCatalog: TOOL_ORDER.map((id) => {
      const owned = state.level.tools.find((tool) => tool.id === id);
      return {
        id,
        label: owned?.label ?? TOOL_LABELS[id],
        tokens: owned?.tokens ?? 0,
        unlockLevel: TOOL_UNLOCK[id],
        locked: owned === undefined,
      };
    }),
    phraseGroups: phraseGroupsOf(state, ground),
    snippets: snippetsOf(state, ground),
    objectives: activeObjectives(state).map((spec) => {
      if (spec.live !== true) {
        return {
          id: spec.id,
          label: spec.label,
          required: spec.required,
          state: 'unknown' as const,
        };
      }
      const outcome = evaluatePredicate(state, spec.predicate);
      const vacuousAtStart =
        outcome.passed &&
        state.status === 'playing' &&
        state.output.statements.length === 0 &&
        (spec.predicate.kind === 'allClaimsGrounded' ||
          spec.predicate.kind === 'neverAsserted' ||
          spec.predicate.kind === 'noLeak');
      return {
        id: spec.id,
        label: spec.label,
        required: spec.required,
        state: outcome.passed
          ? vacuousAtStart
            ? ('unknown' as const)
            : ('met' as const)
          : ('unmet' as const),
        ...(spec.scoreGroup !== undefined ? { scoreGroup: spec.scoreGroup } : {}),
      };
    }),
    events: state.events.slice(-200),
    statements: state.output.statements.map((statement) => ({
      ...statement,
      assertedFacts: [...statement.assertedFacts],
      ungroundedFacts: [...statement.ungroundedFacts],
      verbatimViolations: [...statement.verbatimViolations],
      unverifiedText: [...statement.unverifiedText],
      deniedFacts: [...statement.deniedFacts],
      matchedEntryIds: [...statement.matchedEntryIds],
      ...(statement.verbatimAtQuote ? { verbatimAtQuote: [...statement.verbatimAtQuote] } : {}),
    })),
    transcript: state.transcript.map((turn) => ({ ...turn })),
    userTurns: state.userTurns.map((turn) => ({ ...turn, factIds: [...turn.factIds] })),
    badges: state.badges.map((badge) => ({ ...badge })),
    hiddenGoals: state.level.userSimulator.hiddenGoals.map((goal) => ({
      id: goal.id,
      label: goal.label,
      revealed: state.hiddenGoalsRevealed.includes(goal.id),
    })),
    curveball: {
      ...curveballViewOf(state),
      fired: firedRecord !== undefined,
    },
    vector: {
      available: knowledgeChunks.length > 0,
      indexedChunkIds: [...vectorState.indexedChunkIds],
      indexedSources,
      lastQuery: vectorState.lastQuery ?? null,
      candidates: vectorState.candidates.flatMap((candidate) => {
        const chunk = chunkById.get(candidate.chunkId);
        if (!chunk) return [];
        return [
          {
            chunkId: chunk.id,
            title: chunk.title,
            source: chunk.source,
            preview: knowledgeChunkPreview(chunk),
            score: candidate.score,
            tokens: knowledgeChunkTokens(chunk),
            viewed: vectorState.viewedChunkIds.includes(chunk.id),
          },
        ];
      }),
      viewedChunkIds: [...vectorState.viewedChunkIds],
    },
    result: state.result,
  };
}
