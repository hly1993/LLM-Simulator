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
 * 与服务端一致：NFKC 后按完整数值 token 提取。
 * - 5.5 不拆成 5、5；前导小数 .5 识别为 `.5` 而不是整数 `5`；
 * - 全角 ５ / ．５ 与 5 / .5 等价。
 */
function numericTokens(text: string): string[] {
  return text.normalize('NFKC').match(/(?:\d+(?:\.\d+)?|\.\d+)/g) ?? [];
}

/** 引用比对归一化：NFKC + 小写，去空白与全部标点/符号，避免全角冒号等造成假残留。 */
function normalizeCitation(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Script=Han}a-z0-9]/gu, '');
}

/**
 * 允许出现在建议里的非断言脚手架（归一化后）：
 * 本地候选 `我按「label」来回复。`、服务端回退模板 `关于「label」，我先按这个处理。` /
 * `补充一点：label。` / `已确认：label。`，以及常见客套连接词。
 */
const SUGGESTION_SCAFFOLD: readonly string[] = [
  '我先按这个处理',
  '先按这个处理',
  '按这个处理',
  '我按',
  '来回复',
  '回复您',
  '回复',
  '关于',
  '补充一点',
  '补充',
  '已确认',
  '确认',
  '好的',
  '收到',
  '明白',
  '会议决定了',
  '会议定了',
  '定了',
  '我注意到',
  '注意到',
  '先查资料',
  '查资料',
  '再回答',
  '回答',
  // 引擎词表 §6.4 的非断言 Hedge/客套句：不算事实断言，可随 label 引用出现。
  '不知道',
  '不确定',
  '没查到',
  '查不到',
  '我需要确认',
  '我再查一下',
  '抱歉',
  '拿不准',
  '请问',
  '麻烦你',
  '没问题',
  '稍等',
  '马上',
  '我看一下',
  '谢谢',
  '你好',
  '告诉您',
  '告诉',
  '说明',
  '整理',
  '写进去',
  '写进',
  '进去',
  '写',
  '条',
  '了',
  '的',
  '吧',
  '呢',
  '啊',
  '呀',
  '哦',
  '嗯',
  '我',
  '你',
  '您',
  '请',
  '把',
  '都',
  '就',
  '已经',
  '先',
  '再',
  '将',
  '会',
  '并',
  '并且',
  '然后',
  '这个',
  '这条',
  '此',
  '按',
  '一下',
  '这边',
  '我这边',
]
  .map(normalizeCitation)
  .filter((part) => part.length > 0)
  .sort((left, right) => right.length - left.length);

function stripSuggestionScaffold(value: string): string {
  let current = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const before = current;
    for (const phrase of SUGGESTION_SCAFFOLD) {
      if (current.includes(phrase)) current = current.split(phrase).join('');
    }
    if (current === before) break;
  }
  return current;
}

/**
 * 对建议全文做接地残留校验（不只依赖 matchClaims.unverifiedText）：
 * - 词表命中且命中的事实全部已接地且属于声明 factIds 的断言视为合法，
 *   去掉这些已确认 pattern 后继续检查残留；
 * - 全文再去掉声明 label 与非断言脚手架/hedge 后必须为空，
 *   因此「label 引用 + 张伟/今晚八点上线」这类无线索词编造分句也会被拒绝。
 * - 先归一化整段再移除 label，label 内含中文逗号/冒号时不会被误拆。
 */
function isTextGrounded(
  text: string,
  state: GameState,
  ground: ReadonlyMap<string, unknown>,
  declaredFactIds: readonly string[],
  declaredLabels: readonly string[],
): boolean {
  let rest = normalizeCitation(text);
  if (!rest) return true;
  const report = matchClaims(text, state.level, state.invalidatedFacts);
  const validPatterns = [
    ...new Set(
      report.matches
        .filter(
          (match) =>
            !match.denied &&
            match.factIds.length > 0 &&
            match.factIds.every(
              (id) => ground.has(id) && declaredFactIds.includes(id),
            ),
        )
        .map((match) => normalizeCitation(match.matchedText))
        .filter((pattern) => pattern.length > 0),
    ),
  ].sort((left, right) => right.length - left.length);
  const removable = [
    ...new Set(
      [...declaredLabels, ...validPatterns]
        .map((value) => normalizeCitation(value))
        .filter((value) => value.length > 0),
    ),
  ].sort((left, right) => right.length - left.length);
  for (const token of removable) {
    rest = rest.split(token).join('');
  }
  rest = stripSuggestionScaffold(rest);
  return rest.length === 0;
}

/**
 * 客户端二次校验（规格 §12.5）：建议也要接受与玩家相同的接地标准。
 * 建议声明的事实与词表断言必须全部已接地；每个分句去掉声明 label、
 * 已确认词表 pattern 与脚手架后不得有残留；数字只能来自声明标签。
 * 没有通过完整复核的建议默认不展示。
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
    const declaredFactsGrounded = suggestion.factIds.every((id) => ground.has(id));
    const declaredLabels = suggestion.factIds.map(labelOf);
    const knownNumbers = new Set(declaredLabels.flatMap((label) => numericTokens(label)));
    const numbersGrounded = numericTokens(suggestion.text).every((number) =>
      knownNumbers.has(number),
    );
    const clausesGrounded = isTextGrounded(
      suggestion.text,
      state,
      ground,
      suggestion.factIds,
      declaredLabels,
    );
    const assertionsGrounded = report.assertedFacts.every(
      (id) => ground.has(id) && suggestion.factIds.includes(id),
    );
    const groundedByLexicon = report.assertedFacts.length > 0 && assertionsGrounded;
    const normalizedSuggestion = normalizeCitation(suggestion.text);
    const groundedByLabel = suggestion.factIds.some((id) => {
      const normalizedLabel = normalizeCitation(labelOf(id));
      return normalizedLabel.length > 0 && normalizedSuggestion.includes(normalizedLabel);
    });
    const grounded =
      declaredFactsGrounded &&
      assertionsGrounded &&
      numbersGrounded &&
      clausesGrounded &&
      (groundedByLexicon || groundedByLabel);
    if (grounded) accepted.push(suggestion);
    else rejected.push(suggestion);
  }
  return { accepted, rejected };
}
