import { evaluatePredicate } from './evaluate';
import type {
  GameEvent,
  GameState,
  LevelDefinition,
  LevelId,
  LevelResult,
  MemoryNote,
  PhraseGroup,
  Resources,
  SlotSource,
  SlotId,
  Statement,
  ToolSpec,
  TrustLevel,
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
}

export interface GameView {
  meta: {
    levelId: LevelId;
    title: string;
    subtitle: string;
    step: number;
    maxSteps: number;
    status: GameState['status'];
    endCause: GameState['endCause'];
  };
  brief: LevelDefinition['brief'];
  resources: Resources;
  slots: SlotView[];
  memory: MemoryNote[];
  tools: ToolSpec[];
  phraseGroups: PhraseGroupView[];
  objectives: ObjectiveView[];
  events: GameEvent[];
  statements: Statement[];
  result: LevelResult | null;
}

function toolSatisfied(state: GameState, group: PhraseGroup, optionId: string): boolean {
  const option = group.options.find((o) => o.id === optionId);
  const requirement = option?.requiresTool;
  if (!requirement) return true;
  return state.toolLog.some(
    (record) =>
      record.ok &&
      record.tool === requirement.tool &&
      (requirement.arg === undefined || Object.values(record.args).includes(requirement.arg)),
  );
}

function phraseGroupsOf(state: GameState): PhraseGroupView[] {
  return state.level.phraseGroups.map((group) => ({
    id: group.id,
    label: group.label,
    options: group.options.map((option) => {
      if (toolSatisfied(state, group, option.id)) {
        return { id: option.id, text: option.text, disabled: false, disabledReason: null };
      }
      const requirement = option.requiresTool;
      const tool = state.level.tools.find((t) => t.id === requirement?.tool);
      const toolLabel = tool?.label ?? requirement?.tool ?? '工具';
      const reason = requirement?.arg
        ? `需要先${toolLabel}（${requirement.arg}）`
        : `需要先${toolLabel}`;
      return { id: option.id, text: option.text, disabled: true, disabledReason: reason };
    }),
  }));
}

/**
 * UI 唯一允许读 state 的地方：把所有「未揭示」信息在这里遮蔽。
 * trust 未揭示 → 'unknown'；未聚焦 → body/from 为 null；非 live 目标 → 'unknown'。
 */
export function deriveView(state: GameState): GameView {
  const factLabel = (id: string): string =>
    state.level.facts.find((fact) => fact.id === id)?.label ?? id;

  return {
    meta: {
      levelId: state.levelId,
      title: state.level.title,
      subtitle: state.level.subtitle,
      step: state.step,
      maxSteps: state.level.resources.maxSteps,
      status: state.status,
      endCause: state.endCause,
    },
    brief: state.level.brief,
    resources: { ...state.resources },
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
        factLabels: labels.map(factLabel),
      };
    }),
    memory: state.memory.notes.map((note) => ({ ...note, factIds: [...note.factIds] })),
    tools: state.level.tools.map((tool) => ({ ...tool })),
    phraseGroups: phraseGroupsOf(state),
    objectives: state.level.objectives.map((spec) => {
      if (spec.live !== true) {
        return {
          id: spec.id,
          label: spec.label,
          required: spec.required,
          state: 'unknown' as const,
        };
      }
      const outcome = evaluatePredicate(state, spec.predicate);
      return {
        id: spec.id,
        label: spec.label,
        required: spec.required,
        state: outcome.passed ? ('met' as const) : ('unmet' as const),
      };
    }),
    events: state.events.slice(-200),
    statements: state.output.statements.map((statement) => ({
      ...statement,
      assertedFacts: [...statement.assertedFacts],
      ungroundedFacts: [...statement.ungroundedFacts],
      verbatimViolations: [...statement.verbatimViolations],
      ...(statement.verbatimAtQuote ? { verbatimAtQuote: [...statement.verbatimAtQuote] } : {}),
    })),
    result: state.result,
  };
}
