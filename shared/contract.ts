/**
 * 服务端 / 客户端共享的纯契约：类型、枚举、错误码与 golden JSON（不依赖 zod，客户端可安全引用）。
 * 服务端权威在 `shared/api.ts`（在契约之上附加 zod 请求/响应 schema）。
 */

export const LEVEL_IDS = [
  'level-1',
  'level-2',
  'level-3',
  'level-4',
  'level-5',
  'level-6',
  'sandbox',
] as const;
export type LevelId = (typeof LEVEL_IDS)[number];

export const USER_INTENTS = ['answer', 'confirm', 'nudge', 'complain', 'deliver', 'refuse'] as const;
export type UserIntent = (typeof USER_INTENTS)[number];

export const LLM_FALLBACK_CODES = [
  'no_key',
  'timeout',
  'rate_limited',
  'invalid_output',
  'upstream_error',
  'bad_request',
] as const;
export type LlmFallbackCode = (typeof LLM_FALLBACK_CODES)[number];

export const LLM_MODES = ['live', 'fallback'] as const;
export type LlmMode = (typeof LLM_MODES)[number];

export const SERVICE_NAME = 'agent-internals-llm';
export const SERVICE_VERSION = '2.0.0';

// ─── health（§12.3）──────────────────────────────────────────────────────────

export interface HealthResponse {
  ok: true;
  service: typeof SERVICE_NAME;
  version: typeof SERVICE_VERSION;
  llm: { enabled: boolean; mode: LlmMode; model: string; baseHost: string };
  limits: { maxInputChars: number; maxOutputTokens: number; rateLimitPerMin: number };
  capabilities: { simulateUser: boolean; suggestReply: boolean; debrief: boolean };
}

// ─── simulate-user（§12.4）──────────────────────────────────────────────────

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

// ─── suggest-reply（§12.5）──────────────────────────────────────────────────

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

// ─── 统一错误信封（§12.7 / §12.9）──────────────────────────────────────────

export const API_ERROR_CODES = [
  'bad_request',
  'not_found',
  'method_not_allowed',
  'payload_too_large',
  'internal_error',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorEnvelope {
  ok: false;
  code: ApiErrorCode;
  message: string;
}

export const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  bad_request: '请求格式不正确。',
  not_found: '没有这个接口。',
  method_not_allowed: '这个接口不支持该请求方法。',
  payload_too_large: '请求内容过大。',
  internal_error: '服务内部错误。',
};

// ─── golden JSON（规格 §12.3–§12.5 逐字复制；两侧契约测试共用）─────────────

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
        text: '会议决定了：灰度 5% 观察 30 分钟。',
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
