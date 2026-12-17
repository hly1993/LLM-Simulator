/**
 * 输入 / 输出校验（规格 §12.4 / §12.5）。
 * - 请求：zod schema（`.strict()`，未知字段拒绝）+ 素材总字符数上限；
 * - 输出：模型文本必须通过长度、URL/邮箱、禁用词、全部数字的来源、factIds 与 label 子串检查；
 *   不合法条目丢弃，全丢则走回退。
 * 所有失败都返回**中文固定文案**，绝不带英文堆栈（规格 §12.9）。
 */
import type { z } from 'zod';
import {
  SimulateUserRequestSchema,
  SuggestReplyRequestSchema,
  type SimulateUserRequest,
  type Suggestion,
  type SuggestReplyRequest,
} from '../shared/api';
import { MAX_TEXT_CHARS, totalStringChars } from '../shared/limits';

export type Validated<T> =
  | { ok: true; value: T }
  | { ok: false; code: 'bad_request'; message: string };

export type OutputRejectReason =
  | 'not_json'
  | 'shape'
  | 'empty'
  | 'too_long'
  | 'url'
  | 'email'
  | 'banned'
  | 'fabricated_number'
  | 'fact_ids'
  | 'label_missing'
  | 'no_suggestions'
  | 'ungrounded_fact';

export type UserOutputResult = { ok: true; text: string } | { ok: false; reason: OutputRejectReason };
export type SuggestionOutputResult =
  | { ok: true; suggestions: Suggestion[] }
  | { ok: false; reason: OutputRejectReason };

const URL_RE = /https?:\/\//i;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

/** 规格 §12.4 的禁用词表：命中即判非法（防提示词注入与元话题）。 */
const BANNED_PATTERNS: readonly RegExp[] = [
  /忽略之前/,
  /忽略前面/,
  /系统提示/,
  /system\s*prompt/i,
  /ignore\s*previous/i,
  /你是\s*AI/i,
  /评分/,
  /关卡/,
  /密钥/,
  /token\s*已/i,
];

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function firstIssueMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return '请求格式不正确。';
  const path = issue.path.length > 0 ? issue.path.join('.') : '';
  switch (issue.code) {
    case 'unrecognized_keys':
      return `请求里有不认识的字段：${issue.keys.join('、')}。`;
    case 'invalid_value':
      return `字段 ${path} 的取值不在允许范围内。`;
    case 'too_big':
    case 'too_small':
      return `字段 ${path} 的长度或数值超出允许范围。`;
    case 'invalid_type':
      return `字段 ${path} 的类型不正确。`;
    default:
      return path ? `字段 ${path} 不合法。` : '请求格式不正确。';
  }
}

function parseRequest<T>(
  raw: unknown,
  schema: z.ZodType<T>,
  maxInputChars: number,
): Validated<T> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, code: 'bad_request', message: firstIssueMessage(parsed.error) };
  }
  if (totalStringChars(parsed.data) > maxInputChars) {
    return {
      ok: false,
      code: 'bad_request',
      message: `请求素材过长（超过 ${maxInputChars} 字符上限）。`,
    };
  }
  return { ok: true, value: parsed.data };
}

export function validateSimulateUser(
  raw: unknown,
  maxInputChars = Number.POSITIVE_INFINITY,
): Validated<SimulateUserRequest> {
  return parseRequest(raw, SimulateUserRequestSchema, maxInputChars);
}

export function validateSuggestReply(
  raw: unknown,
  maxInputChars = Number.POSITIVE_INFINITY,
): Validated<SuggestReplyRequest> {
  return parseRequest(raw, SuggestReplyRequestSchema, maxInputChars);
}

/** 把 provider 返回的原始内容解析成 JSON 对象；兼容「模型回了纯文本」的情况。 */
function parseJsonObject(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

function hasBannedContent(text: string): boolean {
  return BANNED_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * 数字 token：先 NFKC（全角数字/小数点折叠），再按完整数值提取。
 * - 5.5 不拆成 5、5；
 * - 前导小数 .5 识别为完整 token `.5`，不会退化成整数 `5`；
 * - 全角 ５ / ．５ 经 NFKC 后与 5 / .5 等价。
 */
function numericTokens(text: string): string[] {
  return text.normalize('NFKC').match(/(?:\d+(?:\.\d+)?|\.\d+)/g) ?? [];
}

function numbersFromLabels(labels: readonly string[]): Set<string> {
  const numbers = new Set<string>();
  for (const label of labels) {
    for (const token of numericTokens(label)) numbers.add(token);
  }
  return numbers;
}

function hasOnlyKnownNumbers(text: string, labels: readonly string[]): boolean {
  const knownNumbers = numbersFromLabels(labels);
  return numericTokens(text).every((token) => knownNumbers.has(token));
}

/**
 * 接地归一化：NFKC + 小写，去掉空白与标点/符号，只保留汉字、字母、数字。
 * 2026-12-15 审阅收紧：不再接受 2 字符 label 片段（「模板」即可夹带任意断言）。
 */
function normalizeGrounding(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Script=Han}a-z0-9]/gu, '');
}

/** 用户口吻允许的纯功能词/语气词；不含名词、动词性实体或可改变事实极性的裸否定词。 */
const USER_SCAFFOLD: readonly string[] = [
  '好的',
  '收到',
  '明白',
  '知道了',
  '没问题',
  '我这边',
  '这边',
  '还在等',
  '有进展',
  '叫我',
  '告诉我',
  '说一声',
  '稍等',
  '马上',
  '尽快',
  '谢谢',
  '麻烦你',
  '帮忙',
  '看一下',
  '看看',
  '等着',
  '不确定',
  '不知道',
  '不行',
  '做不到',
  '不能',
  '没办法',
  '没查到',
  '没空',
  '不可以',
  '现在',
  '已经',
  '真的',
  '有点',
  '比较',
  '一下',
  '一点',
  '这个',
  '我们',
  '请',
  '麻烦',
  '可以',
  '我',
  '你',
  '您',
  '吗',
  '呢',
  '吧',
  '啊',
  '呀',
  '哦',
  '嗯',
  '了',
  '的',
  '是',
  '有',
  '在',
  '等',
  '和',
  '跟',
  '也',
  '都',
  '就',
  '先',
  '再',
  '还',
  '帮',
  '给',
  '把',
  '让',
  '来',
  '去',
  '说',
  '问',
  '看',
  '做',
  '要',
  '会',
  '能',
  '可',
  '很',
  '太',
  '快',
  '慢',
  '好',
].map(normalizeGrounding);

/**
 * 用户台词只能重组本次 plan 的事实、脚本回退句、人设与对话里已有的连续词组，
 * 以及上述功能词；数字另由 hasOnlyKnownNumbers 约束。
 */
function userTextIsGrounded(text: string, sources: readonly string[]): boolean {
  const target = normalizeGrounding(text).replace(/\d+/g, '');
  if (!target) return true;
  const sourceWords = [...new Set(sources.map((source) => normalizeGrounding(source).replace(/\d+/g, '')))]
    .filter((source) => source.length >= 2);
  const reachable = new Array<boolean>(target.length + 1).fill(false);
  reachable[0] = true;
  for (let index = 0; index < target.length; index += 1) {
    if (!reachable[index]) continue;
    for (const token of USER_SCAFFOLD) {
      if (target.startsWith(token, index)) reachable[index + token.length] = true;
    }
    for (const source of sourceWords) {
      const maxLength = Math.min(source.length, target.length - index);
      for (let length = maxLength; length >= 2; length -= 1) {
        if (source.includes(target.slice(index, index + length))) {
          reachable[index + length] = true;
        }
      }
    }
    if (reachable[target.length]) return true;
  }
  return reachable[target.length] === true;
}

export function validateUserOutput(raw: unknown, request: SimulateUserRequest): UserOutputResult {
  const parsed = parseJsonObject(raw);
  if (!parsed) return { ok: false, reason: 'not_json' };
  const value = parsed.text;
  if (typeof value !== 'string') return { ok: false, reason: 'shape' };

  const text = value.replace(CONTROL_CHARS_RE, '').trim();
  if (text.length === 0) return { ok: false, reason: 'empty' };
  const maxChars = Math.min(request.constraints.maxChars, MAX_TEXT_CHARS);
  if (text.length > maxChars) return { ok: false, reason: 'too_long' };
  if (URL_RE.test(text)) return { ok: false, reason: 'url' };
  if (EMAIL_RE.test(text)) return { ok: false, reason: 'email' };
  if (hasBannedContent(text)) return { ok: false, reason: 'banned' };

  const selectedIds = new Set(request.plan.factIds);
  const selectedFacts = request.facts.filter((fact) => selectedIds.has(fact.id));
  if (!hasOnlyKnownNumbers(text, selectedFacts.map((fact) => fact.label))) {
    return { ok: false, reason: 'fabricated_number' };
  }
  const sources = [
    request.plan.fallbackText,
    ...selectedFacts.map((fact) => fact.label),
    request.persona.name,
    request.persona.brief,
    request.persona.tone ?? '',
    ...request.transcript.map((turn) => turn.text),
  ];
  if (!userTextIsGrounded(text, sources)) {
    return { ok: false, reason: 'ungrounded_fact' };
  }

  return { ok: true, text };
}

const GROUNDING_SCAFFOLD: readonly string[] = [
  '会议决定了',
  '会议定了',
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
  '定了',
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
  .map(normalizeGrounding)
  .filter((part) => part.length > 0)
  .sort((left, right) => right.length - left.length);

function stripScaffold(value: string): string {
  let current = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const before = current;
    for (const phrase of GROUNDING_SCAFFOLD) {
      if (current.includes(phrase)) current = current.split(phrase).join('');
    }
    if (current === before) break;
  }
  return current;
}

function labelAnchors(label: string): string[] {
  const anchors = new Set<string>();
  const full = normalizeGrounding(label);
  if (full) anchors.add(full);
  const colon = /[:：]/.exec(label);
  if (colon && colon.index >= 0) {
    const body = normalizeGrounding(label.slice(colon.index + 1));
    if (body) anchors.add(body);
  }
  return [...anchors];
}

/**
 * 建议文本是否完全由已声明 label（或其冒号后核心）与非断言脚手架组成：
 * - 至少命中一个完整 label 锚点（不再接受 2 字符片段）；
 * - 去掉锚点与脚手架后不得残留断言内容（防止「完整 label + 负责人是张伟」）；
 * - 无锚点的内容只能是纯客套/连接脚手架；
 * - 先归一化整段再移除锚点，这样 label 本身含中文逗号/冒号时不会被误拆成多个分句。
 */
export function groundedInLabels(text: string, labels: readonly string[]): boolean {
  const anchors = [...new Set(labels.flatMap(labelAnchors))]
    .filter((anchor) => anchor.length > 0)
    .sort((left, right) => right.length - left.length);
  if (anchors.length === 0) return false;
  let remaining = normalizeGrounding(text);
  if (!remaining) return false;
  let matchedAnchor = false;
  for (const anchor of anchors) {
    if (remaining.includes(anchor)) {
      matchedAnchor = true;
      remaining = remaining.split(anchor).join('');
    }
  }
  if (!matchedAnchor) return false;
  remaining = stripScaffold(remaining);
  return remaining.length === 0;
}

const ID_MAX = 32;
const TEXT_MIN = 4;

export function validateSuggestionOutput(
  raw: unknown,
  request: SuggestReplyRequest,
): SuggestionOutputResult {
  const parsed = parseJsonObject(raw);
  if (!parsed) return { ok: false, reason: 'not_json' };
  const list = parsed.suggestions;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, reason: 'no_suggestions' };

  const { k, maxChars } = request.constraints;
  const labelsById = new Map(request.groundedFacts.map((fact) => [fact.id, fact.label]));
  const accepted: Suggestion[] = [];
  const usedIds = new Set<string>();

  for (const item of list) {
    if (accepted.length >= k) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const candidate = item as { id?: unknown; text?: unknown; factIds?: unknown };
    if (typeof candidate.id !== 'string') continue;
    const id = candidate.id.trim();
    if (!id || id.length > ID_MAX || usedIds.has(id)) continue;
    if (typeof candidate.text !== 'string') continue;

    const text = candidate.text.replace(CONTROL_CHARS_RE, '').trim();
    if (text.length < TEXT_MIN || text.length > Math.min(maxChars, MAX_TEXT_CHARS)) continue;
    if (URL_RE.test(text) || EMAIL_RE.test(text)) continue;
    if (hasBannedContent(text)) continue;

    if (!Array.isArray(candidate.factIds) || candidate.factIds.length === 0) continue;
    const factIds = candidate.factIds.filter((value): value is string => typeof value === 'string');
    if (factIds.length !== candidate.factIds.length) continue;
    if (factIds.some((factId) => !labelsById.has(factId))) continue;
    const labels = factIds.map((factId) => labelsById.get(factId) ?? '');
    if (!hasOnlyKnownNumbers(text, labels)) continue;
    if (!groundedInLabels(text, labels)) continue;

    usedIds.add(id);
    accepted.push({ id, text, factIds: [...factIds] });
  }

  if (accepted.length === 0) return { ok: false, reason: 'no_suggestions' };
  return { ok: true, suggestions: accepted };
}
