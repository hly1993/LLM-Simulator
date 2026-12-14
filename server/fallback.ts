/**
 * 确定性回退（规格 §8.6 / §12.4 / §12.5）。
 * **无 key / 超时 / 非法输出 / 限流时必须仍给出合法可用的文本**，客户端不需要区分错误分支。
 * 回退只用请求里已经提供的数据，绝不发网络请求、绝不引入随机性。
 */
import {
  MAX_SUGGESTIONS,
  MAX_TEXT_CHARS,
  clampText,
} from '../shared/limits';
import type {
  LlmFallbackCode,
  SimulateUserRequest,
  SimulateUserResponse,
  SuggestReplyRequest,
  SuggestReplyResponse,
  Suggestion,
} from '../shared/api';

const EMPTY_FALLBACK_TEXT = '（暂时没有更多信息）';

function normalizeLatency(latencyMs: number): number {
  return Number.isFinite(latencyMs) && latencyMs > 0 ? Math.floor(latencyMs) : 0;
}

/** 用户回合回退：优先逐字使用关卡给的脚本台词（规格 §8.6 五种情形同一句话）。 */
export function fallbackUserTurn(
  request: SimulateUserRequest,
  code: LlmFallbackCode = 'no_key',
  latencyMs = 0,
): SimulateUserResponse {
  const maxChars = Math.min(request.constraints.maxChars, MAX_TEXT_CHARS);
  const text =
    clampText(request.plan.fallbackText, maxChars) || clampText(EMPTY_FALLBACK_TEXT, maxChars);
  return {
    ok: false,
    source: 'fallback',
    text: text || EMPTY_FALLBACK_TEXT.slice(0, Math.max(1, maxChars)),
    planId: request.plan.id,
    code,
    latencyMs: normalizeLatency(latencyMs),
  };
}

function buildSuggestionText(label: string, maxChars: number, index: number): string {
  const templates = [
    (value: string) => `关于「${value}」，我先按这个处理。`,
    (value: string) => `补充一点：${value}。`,
    (value: string) => `已确认：${value}。`,
  ];
  const template = templates[index % templates.length]!;
  const limit = Math.min(maxChars, MAX_TEXT_CHARS);
  const text = clampText(template(clampText(label, Math.max(2, limit - 12))), limit);
  if (text.length >= 4) return text;
  // 兜底：标签本身（至少保证含有 label 子串）
  return clampText(label, limit);
}

/** 建议回退：从 groundedFacts 生成 1..k 条，每条都满足输出校验的接地要求。 */
export function fallbackSuggestions(
  request: SuggestReplyRequest,
  code: LlmFallbackCode = 'no_key',
  latencyMs = 0,
): SuggestReplyResponse {
  const k = Math.min(request.constraints.k, MAX_SUGGESTIONS);
  const maxChars = Math.min(request.constraints.maxChars, MAX_TEXT_CHARS);
  const suggestions: Suggestion[] = [];

  for (const fact of request.groundedFacts) {
    if (suggestions.length >= k) break;
    const text = buildSuggestionText(fact.label, maxChars, suggestions.length);
    if (text.length < 4) continue;
    suggestions.push({ id: `s${suggestions.length + 1}`, text, factIds: [fact.id] });
  }

  return {
    ok: false,
    source: 'fallback',
    suggestions,
    code,
    latencyMs: normalizeLatency(latencyMs),
  };
}
