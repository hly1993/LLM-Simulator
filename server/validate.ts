/**
 * 输入 / 输出校验（规格 §12.4 / §12.5）。
 * - 请求：zod schema（`.strict()`，未知字段拒绝）+ 素材总字符数上限；
 * - 输出：模型文本必须通过长度、URL/邮箱、禁用词、数字来源、factIds 与 label 子串检查；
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
  | 'no_suggestions';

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
    case 'invalid_enum_value':
    case 'invalid_literal':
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

/** 事实标签里出现过的 2 位以上数字集合（防止编造「灰度 30%」）。 */
function numbersFromLabels(labels: readonly string[]): Set<string> {
  const numbers = new Set<string>();
  for (const label of labels) {
    for (const match of label.match(/\d{2,}/g) ?? []) numbers.add(match);
  }
  return numbers;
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

  const knownNumbers = numbersFromLabels(request.facts.map((fact) => fact.label));
  for (const match of text.match(/\d{2,}/g) ?? []) {
    if (!knownNumbers.has(match)) return { ok: false, reason: 'fabricated_number' };
  }

  return { ok: true, text };
}

/** 文本是否包含某标签里长度 ≥2 的子串（规格 §12.5 第 3 条）。 */
export function sharesLabelFragment(text: string, label: string): boolean {
  const normalize = (value: string): string => value.replace(/\s+/g, '').toLowerCase();
  const haystack = normalize(text);
  const needle = normalize(label);
  if (!needle || !haystack) return false;
  if (haystack.includes(needle)) return true;
  for (let index = 0; index + 2 <= needle.length; index += 1) {
    if (haystack.includes(needle.slice(index, index + 2))) return true;
  }
  return false;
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

    const grounded = factIds.some((factId) => sharesLabelFragment(text, labelsById.get(factId) ?? ''));
    if (!grounded) continue;

    usedIds.add(id);
    accepted.push({ id, text, factIds: [...factIds] });
  }

  if (accepted.length === 0) return { ok: false, reason: 'no_suggestions' };
  return { ok: true, suggestions: accepted };
}
