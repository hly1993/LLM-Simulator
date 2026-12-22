/**
 * 客户端 API 契约镜像（规格 §12.4/§12.5）。
 * 类型 / 枚举 / golden 直接引用 `shared/contract.ts`（纯数据、无 zod 运行时）；
 * 响应解析器在客户端侧做与共享 zod schema 等价的严格校验，任何不合法响应返回 null 走回退。
 */
import {
  LLM_FALLBACK_CODES,
  type HealthResponse,
  type LlmFallbackCode,
  type LlmMode,
  type SimulateUserResponse,
  type SuggestReplyResponse,
  type Suggestion,
} from '../../shared/contract';
import {
  MAX_SUGGESTIONS,
  MAX_TEXT_CHARS,
} from '../../shared/limits';

export type {
  ApiErrorEnvelope,
  HealthResponse,
  LevelId,
  LlmFallbackCode,
  LlmMode,
  SimulateUserRequest,
  SimulateUserResponse,
  SuggestReplyRequest,
  SuggestReplyResponse,
  Suggestion,
  UserIntent,
} from '../../shared/contract';
export { API_GOLDEN, LLM_FALLBACK_CODES } from '../../shared/contract';

type Record_ = Record<string, unknown>;

function isRecord(value: unknown): value is Record_ {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record_, keys: string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isFallbackCode(value: unknown): value is LlmFallbackCode {
  return (
    typeof value === 'string' && (LLM_FALLBACK_CODES as readonly string[]).includes(value)
  );
}

function isMode(value: unknown): value is LlmMode {
  return value === 'live' || value === 'fallback';
}

export function parseHealthResponse(raw: unknown): HealthResponse | null {
  if (!isRecord(raw)) return null;
  if (raw.ok !== true || raw.service !== 'agent-internals-llm' || raw.version !== '2.0.0') return null;
  if (!hasOnlyKeys(raw, ['ok', 'service', 'version', 'llm', 'limits', 'capabilities'])) return null;
  if (!isRecord(raw.llm) || !isRecord(raw.limits) || !isRecord(raw.capabilities)) return null;
  if (!hasOnlyKeys(raw.llm, ['enabled', 'mode', 'model', 'baseHost'])) return null;
  if (typeof raw.llm.enabled !== 'boolean' || !isMode(raw.llm.mode)) return null;
  if (!isString(raw.llm.model) || raw.llm.model.length === 0 || !isString(raw.llm.baseHost)) {
    return null;
  }
  if (!hasOnlyKeys(raw.limits, ['maxInputChars', 'maxOutputTokens', 'rateLimitPerMin'])) return null;
  if (
    !isPositiveInt(raw.limits.maxInputChars) ||
    !isPositiveInt(raw.limits.maxOutputTokens) ||
    !isPositiveInt(raw.limits.rateLimitPerMin)
  ) {
    return null;
  }
  if (!hasOnlyKeys(raw.capabilities, ['simulateUser', 'suggestReply', 'debrief'])) return null;
  if (
    typeof raw.capabilities.simulateUser !== 'boolean' ||
    typeof raw.capabilities.suggestReply !== 'boolean' ||
    typeof raw.capabilities.debrief !== 'boolean'
  ) {
    return null;
  }
  return {
    ok: true,
    service: 'agent-internals-llm',
    version: '2.0.0',
    llm: {
      enabled: raw.llm.enabled,
      mode: raw.llm.mode,
      model: raw.llm.model,
      baseHost: raw.llm.baseHost,
    },
    limits: {
      maxInputChars: raw.limits.maxInputChars,
      maxOutputTokens: raw.limits.maxOutputTokens,
      rateLimitPerMin: raw.limits.rateLimitPerMin,
    },
    capabilities: {
      simulateUser: raw.capabilities.simulateUser,
      suggestReply: raw.capabilities.suggestReply,
      debrief: raw.capabilities.debrief,
    },
  };
}

export function parseSimulateUserResponse(raw: unknown): SimulateUserResponse | null {
  if (!isRecord(raw)) return null;
  if (raw.ok === true) {
    if (!hasOnlyKeys(raw, ['ok', 'source', 'text', 'planId', 'model', 'latencyMs'])) return null;
    if (raw.source !== 'llm') return null;
    if (!isString(raw.text) || raw.text.length === 0 || raw.text.length > MAX_TEXT_CHARS) return null;
    if (!isString(raw.planId) || !isString(raw.model) || raw.model.length === 0) return null;
    if (!isNonNegativeInt(raw.latencyMs)) return null;
    return {
      ok: true,
      source: 'llm',
      text: raw.text,
      planId: raw.planId,
      model: raw.model,
      latencyMs: raw.latencyMs,
    };
  }
  if (raw.ok === false) {
    if (!hasOnlyKeys(raw, ['ok', 'source', 'text', 'planId', 'code', 'latencyMs'])) return null;
    if (raw.source !== 'fallback') return null;
    if (!isString(raw.text) || raw.text.length === 0 || raw.text.length > MAX_TEXT_CHARS) return null;
    if (!isString(raw.planId)) return null;
    if (!isFallbackCode(raw.code)) return null;
    if (!isNonNegativeInt(raw.latencyMs)) return null;
    return {
      ok: false,
      source: 'fallback',
      text: raw.text,
      planId: raw.planId,
      code: raw.code,
      latencyMs: raw.latencyMs,
    };
  }
  return null;
}

function parseSuggestion(raw: unknown): Suggestion | null {
  if (!isRecord(raw)) return null;
  if (!hasOnlyKeys(raw, ['id', 'text', 'factIds'])) return null;
  if (!isString(raw.id) || raw.id.length === 0 || raw.id.length > 32) return null;
  if (!isString(raw.text) || raw.text.length === 0 || raw.text.length > MAX_TEXT_CHARS) return null;
  if (!Array.isArray(raw.factIds) || raw.factIds.length === 0) return null;
  const factIds: string[] = [];
  for (const id of raw.factIds) {
    if (!isString(id) || id.length === 0 || id.length > 64) return null;
    factIds.push(id);
  }
  return { id: raw.id, text: raw.text, factIds };
}

export function parseSuggestReplyResponse(raw: unknown): SuggestReplyResponse | null {
  if (!isRecord(raw)) return null;
  if (!Array.isArray(raw.suggestions)) return null;
  if (raw.suggestions.length > MAX_SUGGESTIONS) return null;
  const suggestions: Suggestion[] = [];
  for (const item of raw.suggestions) {
    const parsed = parseSuggestion(item);
    if (!parsed) return null;
    suggestions.push(parsed);
  }
  if (raw.ok === true) {
    if (!hasOnlyKeys(raw, ['ok', 'source', 'suggestions', 'model', 'latencyMs'])) return null;
    if (raw.source !== 'llm' || !isString(raw.model) || raw.model.length === 0) return null;
    if (!isNonNegativeInt(raw.latencyMs) || suggestions.length === 0) return null;
    return {
      ok: true,
      source: 'llm',
      suggestions,
      model: raw.model,
      latencyMs: raw.latencyMs,
    };
  }
  if (raw.ok === false) {
    if (!hasOnlyKeys(raw, ['ok', 'source', 'suggestions', 'code', 'latencyMs'])) return null;
    if (raw.source !== 'fallback') return null;
    if (!isFallbackCode(raw.code) || !isNonNegativeInt(raw.latencyMs)) return null;
    return {
      ok: false,
      source: 'fallback',
      suggestions,
      code: raw.code,
      latencyMs: raw.latencyMs,
    };
  }
  return null;
}
