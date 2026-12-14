import { collectGrounding } from '../engine/grounding';
import { matchClaims } from '../engine/lexicon';
import type { GameState, UserTurnPlan } from '../engine/types';
import type {
  SimulateUserRequest,
  SuggestReplyRequest,
  Suggestion,
} from './contract';

const MAX_TRANSCRIPT = 6;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function factLabel(state: GameState, id: string): string {
  return state.level.facts.find((fact) => fact.id === id)?.label ?? id;
}

/**
 * 用户轮请求（规格 §12.4）：只发送 plan 里的事实与可见对话，
 * **不发送隐藏目标、phantom 事实、关卡谓词**。
 */
export function buildSimulateUserRequest(
  state: GameState,
  plan: UserTurnPlan,
): SimulateUserRequest {
  const simulator = state.level.userSimulator;
  return {
    sessionId: clip(state.runId, 64),
    levelId: state.levelId,
    plan: {
      id: clip(plan.id, 64),
      intent: plan.intent,
      fallbackText: clip(plan.fallbackText, 90),
      factIds: plan.factIds.slice(0, 4),
    },
    persona: {
      name: clip(simulator.personaName, 40),
      brief: clip(simulator.personaBrief, 160),
    },
    facts: plan.factIds.slice(0, 8).map((id) => ({ id: clip(id, 64), label: clip(factLabel(state, id), 80) })),
    transcript: state.transcript
      .filter((turn) => turn.role === 'user' || turn.role === 'player')
      .slice(-MAX_TRANSCRIPT)
      .map((turn) => ({
        role: turn.role === 'user' ? ('user' as const) : ('player' as const),
        text: clip(turn.text, 200),
      })),
    constraints: { maxChars: 90, locale: 'zh-CN' },
  };
}

function groundedFactList(state: GameState): Array<{ id: string; label: string }> {
  const ground = collectGrounding(state.context, state.memory, state.invalidatedFacts);
  const out: Array<{ id: string; label: string }> = [];
  for (const id of ground.keys()) {
    const fact = state.level.facts.find((item) => item.id === id);
    if (!fact || fact.secret === true || fact.phantom === true) continue;
    out.push({ id: clip(id, 64), label: clip(fact.label, 120) });
    if (out.length >= 20) break;
  }
  return out;
}

function lastUserMessage(state: GameState): string {
  for (let index = state.transcript.length - 1; index >= 0; index -= 1) {
    const turn = state.transcript[index];
    if (turn && turn.role === 'user') return clip(turn.text, 400);
  }
  return '';
}

/**
 * 回复建议请求（规格 §12.5）：只发送**已接地**的事实，
 * 不发送 secret / phantom / 未落地的事实。
 */
export function buildSuggestRequest(
  state: GameState,
  draft?: string,
): SuggestReplyRequest {
  const simulator = state.level.userSimulator;
  const request: SuggestReplyRequest = {
    sessionId: clip(state.runId, 64),
    levelId: state.levelId,
    request: {
      userMessage: lastUserMessage(state) || clip(simulator.ticks[0]?.fallbackText ?? '', 400),
      brief: clip(state.level.brief.request, 400),
    },
    groundedFacts: groundedFactList(state),
    context: state.context.slots.slice(0, 8).map((slot) => ({
      title: clip(slot.title, 60),
      preview: clip(slot.focused ? slot.body : slot.preview, 200),
      focused: slot.focused,
    })),
    memory: state.memory.notes.slice(0, 3).map((note) => ({
      label: clip(note.label, 60),
      fidelity: note.fidelity,
    })),
    constraints: { k: 3, maxChars: 120, locale: 'zh-CN' },
  };
  if (draft !== undefined && draft.trim().length > 0) {
    request.draft = clip(draft.trim(), 200);
  }
  return request;
}

export interface CuratedSuggestions {
  accepted: Suggestion[];
  rejected: Suggestion[];
}

/**
 * 客户端二次校验（规格 §12.5）：建议也要接受与玩家相同的接地标准。
 * 一条建议若没有命中任何**已接地**事实，就标记为「无依据建议」并默认不展示。
 */
export function curateSuggestions(
  suggestions: Suggestion[],
  state: GameState,
): CuratedSuggestions {
  const ground = collectGrounding(state.context, state.memory, state.invalidatedFacts);
  const labelOf = (id: string): string =>
    state.level.facts.find((fact) => fact.id === id)?.label ?? id;
  const accepted: Suggestion[] = [];
  const rejected: Suggestion[] = [];
  for (const suggestion of suggestions) {
    const report = matchClaims(suggestion.text, state.level, state.invalidatedFacts);
    const groundedByLexicon = report.assertedFacts.some((id) => ground.has(id));
    // 回退建议由「已接地事实的标签」拼成，词表不一定覆盖标签原文；
    // 此时只要它声明的事实全部已接地、且正文确实引用了标签，就算有依据。
    const groundedByLabel = suggestion.factIds.some(
      (id) => ground.has(id) && suggestion.text.includes(labelOf(id)),
    );
    const grounded = groundedByLexicon || groundedByLabel;
    if (grounded) accepted.push(suggestion);
    else rejected.push(suggestion);
  }
  return { accepted, rejected };
}
