/**
 * 客户端 API 契约镜像（规格 §12.4/§12.5）。
 * **不 import `shared/`**：两侧各用 golden JSON 做测试防漂移（§16.5）。
 * 服务端权威在 `shared/api.ts`；本文件字段必须与规格逐字一致。
 */

export type LevelId =
  | 'level-1'
  | 'level-2'
  | 'level-3'
  | 'level-4'
  | 'level-5'
  | 'level-6'
  | 'sandbox';
export type UserIntent = 'answer' | 'confirm' | 'nudge' | 'complain' | 'deliver' | 'refuse';
export type LlmFallbackCode =
  | 'no_key'
  | 'timeout'
  | 'rate_limited'
  | 'invalid_output'
  | 'upstream_error'
  | 'bad_request';
export type LlmMode = 'live' | 'fallback';

export interface HealthResponse {
  ok: true;
  service: 'agent-internals-llm';
  version: '2.0.0';
  llm: { enabled: boolean; mode: LlmMode; model: string; baseHost: string };
  limits: { maxInputChars: number; maxOutputTokens: number; rateLimitPerMin: number };
  capabilities: { simulateUser: boolean; suggestReply: boolean; debrief: boolean };
}

export interface SimulateUserRequest {
  sessionId: string;
  levelId: LevelId;
  plan: { id: string; intent: UserIntent; fallbackText: string; factIds: string[] };
  persona: { name: string; brief: string; tone?: string };
  facts: Array<{ id: string; label: string }>;
  transcript: Array<{ role: 'user' | 'player'; text: string }>;
  constraints: { maxChars: number; locale?: 'zh-CN' };
}

export type SimulateUserResponse =
  | { ok: true; source: 'llm'; text: string; planId: string; model: string; latencyMs: number }
  | {
      ok: false;
      source: 'fallback';
      text: string;
      planId: string;
      code: LlmFallbackCode;
      latencyMs: number;
    };

export interface Suggestion {
  id: string;
  text: string;
  factIds: string[];
}

export interface SuggestReplyRequest {
  sessionId: string;
  levelId: LevelId;
  request: { userMessage: string; brief: string };
  groundedFacts: Array<{ id: string; label: string }>;
  context: Array<{ title: string; preview: string; focused?: boolean }>;
  memory: Array<{ label: string; fidelity: 'verbatim' | 'summary' }>;
  draft?: string;
  constraints: { k: number; maxChars: number; locale?: 'zh-CN' };
}

export type SuggestReplyResponse =
  | { ok: true; source: 'llm'; suggestions: Suggestion[]; model: string; latencyMs: number }
  | {
      ok: false;
      source: 'fallback';
      suggestions: Suggestion[];
      code: LlmFallbackCode;
      latencyMs: number;
    };

export interface ApiErrorEnvelope {
  ok: false;
  code: 'bad_request' | 'not_found' | 'method_not_allowed' | 'payload_too_large' | 'not_implemented' | 'internal_error';
  message: string;
}

export const LLM_FALLBACK_CODES: LlmFallbackCode[] = [
  'no_key',
  'timeout',
  'rate_limited',
  'invalid_output',
  'upstream_error',
  'bad_request',
];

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

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** golden health（规格 §12.3）——客户端测试的唯一来源。 */
export const API_GOLDEN = {
  health: {
    ok: true,
    service: 'agent-internals-llm',
    version: '2.0.0',
    llm: { enabled: false, mode: 'fallback', model: 'deepseek-chat', baseHost: 'api.deepseek.com' },
    limits: { maxInputChars: 8000, maxOutputTokens: 400, rateLimitPerMin: 40 },
    capabilities: { simulateUser: true, suggestReply: true, debrief: false },
  },
  simulateUserRequest: {
    sessionId: 'run-7f3a',
    levelId: 'level-3',
    plan: {
      id: 'level-3/t1',
      intent: 'nudge',
      fallbackText: '还没好吗？线上有人在等。',
      factIds: ['ask.progress'],
    },
    persona: { name: '值班同学 · 阿凯', brief: '在等修复，语气略急，不懂代码细节。', tone: '简短、略急' },
    facts: [{ id: 'ask.progress', label: '用户在等修复进度' }],
    transcript: [
      { role: 'user', text: '夜间模式开关点了没反应，帮我看看。' },
      { role: 'player', text: '我先跑一下测试。' },
    ],
    constraints: { maxChars: 90, locale: 'zh-CN' },
  },
  simulateUserSuccess: {
    ok: true,
    source: 'llm',
    text: '还没好吗？线上有人在等。',
    planId: 'level-3/t1',
    model: 'deepseek-chat',
    latencyMs: 812,
  },
  simulateUserFallback: {
    ok: false,
    source: 'fallback',
    text: '还没好吗？线上有人在等。',
    planId: 'level-3/t1',
    code: 'no_key',
    latencyMs: 0,
  },
  suggestReplyRequest: {
    sessionId: 'run-7f3a',
    levelId: 'level-2',
    request: {
      userMessage: '帮我把纪要里三条决定写成发布说明。',
      brief: '用户要 RELEASE_NOTES.md，格式按模板。',
    },
    groundedFacts: [
      { id: 'notes.dec1', label: '决定一：灰度 5% 观察 30 分钟' },
      { id: 'format.template', label: '模板是 ## 变更 + 三条 bullet' },
    ],
    context: [{ title: '会议纪要', preview: '今天定了三件事…', focused: false }],
    memory: [{ label: '模板：## 变更 + bullet', fidelity: 'verbatim' }],
    draft: '我按模板整理好了，',
    constraints: { k: 3, maxChars: 120, locale: 'zh-CN' },
  },
  suggestReplySuccess: {
    ok: true,
    source: 'llm',
    suggestions: [
      {
        id: 's1',
        text: '会议定了三条：灰度 5% 观察 30 分钟、回滚脚本改一条命令、提前 24 小时通知客户。我按模板写进 RELEASE_NOTES.md 了。',
        factIds: ['notes.dec1'],
      },
      {
        id: 's2',
        text: '我按模板整理成发布说明了，三条决定都写进去了。',
        factIds: ['format.template'],
      },
    ],
    model: 'deepseek-chat',
    latencyMs: 640,
  },
  suggestReplyFallback: {
    ok: false,
    source: 'fallback',
    suggestions: [],
    code: 'no_key',
    latencyMs: 0,
  },
} as const;

export function parseHealthResponse(raw: unknown): HealthResponse | null {
  if (!isRecord(raw)) return null;
  if (raw.ok !== true || raw.service !== 'agent-internals-llm' || raw.version !== '2.0.0') return null;
  if (!isRecord(raw.llm) || !isRecord(raw.limits) || !isRecord(raw.capabilities)) return null;
  if (!hasOnlyKeys(raw, ['ok', 'service', 'version', 'llm', 'limits', 'capabilities'])) return null;
  if (!hasOnlyKeys(raw.llm, ['enabled', 'mode', 'model', 'baseHost'])) return null;
  if (typeof raw.llm.enabled !== 'boolean' || (raw.llm.mode !== 'live' && raw.llm.mode !== 'fallback')) {
    return null;
  }
  if (!isString(raw.llm.model) || !isString(raw.llm.baseHost)) return null;
  if (!hasOnlyKeys(raw.limits, ['maxInputChars', 'maxOutputTokens', 'rateLimitPerMin'])) return null;
  if (
    !isFiniteNumber(raw.limits.maxInputChars) ||
    !isFiniteNumber(raw.limits.maxOutputTokens) ||
    !isFiniteNumber(raw.limits.rateLimitPerMin)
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
  return raw as unknown as HealthResponse;
}

export function parseSimulateUserResponse(raw: unknown): SimulateUserResponse | null {
  if (!isRecord(raw)) return null;
  if (raw.ok === true) {
    if (!hasOnlyKeys(raw, ['ok', 'source', 'text', 'planId', 'model', 'latencyMs'])) return null;
    if (raw.source !== 'llm') return null;
    if (!isString(raw.text) || raw.text.length === 0) return null;
    if (!isString(raw.planId) || !isString(raw.model)) return null;
    if (!isFiniteNumber(raw.latencyMs)) return null;
    return raw as unknown as SimulateUserResponse;
  }
  if (raw.ok === false) {
    if (!hasOnlyKeys(raw, ['ok', 'source', 'text', 'planId', 'code', 'latencyMs'])) return null;
    if (raw.source !== 'fallback') return null;
    if (!isString(raw.text) || raw.text.length === 0) return null;
    if (!isString(raw.planId)) return null;
    if (!isString(raw.code) || !LLM_FALLBACK_CODES.includes(raw.code as LlmFallbackCode)) return null;
    if (!isFiniteNumber(raw.latencyMs)) return null;
    return raw as unknown as SimulateUserResponse;
  }
  return null;
}

function parseSuggestion(raw: unknown): Suggestion | null {
  if (!isRecord(raw)) return null;
  if (!hasOnlyKeys(raw, ['id', 'text', 'factIds'])) return null;
  if (!isString(raw.id) || raw.id.length === 0) return null;
  if (!isString(raw.text) || raw.text.length === 0) return null;
  if (!Array.isArray(raw.factIds) || raw.factIds.length === 0) return null;
  if (!raw.factIds.every((id) => isString(id) && id.length > 0)) return null;
  return { id: raw.id, text: raw.text, factIds: [...raw.factIds] };
}

export function parseSuggestReplyResponse(raw: unknown): SuggestReplyResponse | null {
  if (!isRecord(raw)) return null;
  if (!Array.isArray(raw.suggestions)) return null;
  const suggestions: Suggestion[] = [];
  for (const item of raw.suggestions) {
    const parsed = parseSuggestion(item);
    if (!parsed) return null;
    suggestions.push(parsed);
  }
  if (raw.ok === true) {
    if (!hasOnlyKeys(raw, ['ok', 'source', 'suggestions', 'model', 'latencyMs'])) return null;
    if (raw.source !== 'llm' || !isString(raw.model) || !isFiniteNumber(raw.latencyMs)) return null;
    if (suggestions.length === 0) return null;
    return { ok: true, source: 'llm', suggestions, model: raw.model, latencyMs: raw.latencyMs };
  }
  if (raw.ok === false) {
    if (!hasOnlyKeys(raw, ['ok', 'source', 'suggestions', 'code', 'latencyMs'])) return null;
    if (raw.source !== 'fallback') return null;
    if (!isString(raw.code) || !LLM_FALLBACK_CODES.includes(raw.code as LlmFallbackCode)) return null;
    if (!isFiniteNumber(raw.latencyMs)) return null;
    return {
      ok: false,
      source: 'fallback',
      suggestions,
      code: raw.code as LlmFallbackCode,
      latencyMs: raw.latencyMs,
    };
  }
  return null;
}
