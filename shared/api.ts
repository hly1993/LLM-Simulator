/**
 * **本文件是服务端权威契约**（规格 §12.3–§12.6）。
 * 客户端镜像在 `src/llm/contract.ts`（客户端所有，不 import 本文件）：两侧都用规格里的
 * golden JSON 做测试防漂移（规格 §16.5）。改动任何字段名/枚举都必须同步规格与客户端镜像。
 */
import { z } from 'zod';
import {
  MAX_GROUNDED_FACTS,
  MAX_MEMORY_ITEMS,
  MAX_CONTEXT_ITEMS,
  MAX_PLAN_FACT_IDS,
  MAX_SIMULATE_FACTS,
  MAX_SUGGESTIONS,
  MAX_TEXT_CHARS,
  MAX_TRANSCRIPT_TURNS,
} from './limits';

// ─── 枚举 ────────────────────────────────────────────────────────────────────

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

// ─── debrief（§12.6，可选端点；本实现返回 501，capabilities.debrief=false）──

export interface DebriefRequest {
  sessionId: string;
  levelId: LevelId;
  passed: boolean;
  metrics: Array<{ id: string; label: string; value: string | number; grade: string }>;
}

export type DebriefResponse =
  | { ok: true; source: 'llm'; summary: string; model: string; latencyMs: number }
  | {
      ok: false;
      source: 'fallback';
      summary: string;
      code: LlmFallbackCode;
      latencyMs: number;
    };

// ─── 统一错误信封（§12.7 / §12.9）──────────────────────────────────────────

export const API_ERROR_CODES = [
  'bad_request',
  'not_found',
  'method_not_allowed',
  'payload_too_large',
  'not_implemented',
  'internal_error',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorEnvelope {
  ok: false;
  code: ApiErrorCode;
  message: string;
}

// ─── zod schema：请求 ────────────────────────────────────────────────────────

const LevelIdSchema = z.enum(LEVEL_IDS);
const UserIntentSchema = z.enum(USER_INTENTS);
const LlmFallbackCodeSchema = z.enum(LLM_FALLBACK_CODES);

const PlanSchema = z
  .object({
    id: z.string().max(64),
    intent: UserIntentSchema,
    fallbackText: z.string().min(1).max(90),
    factIds: z.array(z.string().max(64)).max(MAX_PLAN_FACT_IDS),
  })
  .strict();

const PersonaSchema = z
  .object({
    name: z.string().max(40),
    brief: z.string().max(160),
    tone: z.string().max(40).optional(),
  })
  .strict();

const FactSchema = z.object({ id: z.string().max(64), label: z.string().max(80) }).strict();

export const SimulateUserRequestSchema: z.ZodType<SimulateUserRequest> = z
  .object({
    sessionId: z.string().min(1).max(64),
    levelId: LevelIdSchema,
    plan: PlanSchema,
    persona: PersonaSchema,
    facts: z.array(FactSchema).max(MAX_SIMULATE_FACTS),
    transcript: z
      .array(
        z
          .object({
            role: z.enum(['user', 'player']),
            text: z.string().max(MAX_TEXT_CHARS),
          })
          .strict(),
      )
      .max(MAX_TRANSCRIPT_TURNS),
    constraints: z
      .object({
        maxChars: z.number().int().min(10).max(MAX_TEXT_CHARS),
        locale: z.literal('zh-CN').optional(),
      })
      .strict(),
  })
  .strict();

const GroundedFactSchema = z.object({ id: z.string().max(64), label: z.string().max(120) }).strict();

export const SuggestReplyRequestSchema: z.ZodType<SuggestReplyRequest> = z
  .object({
    sessionId: z.string().min(1).max(64),
    levelId: LevelIdSchema,
    request: z
      .object({
        userMessage: z.string().max(400),
        brief: z.string().max(400),
      })
      .strict(),
    groundedFacts: z.array(GroundedFactSchema).max(MAX_GROUNDED_FACTS),
    context: z
      .array(
        z
          .object({
            title: z.string().max(60),
            preview: z.string().max(MAX_TEXT_CHARS),
            focused: z.boolean().optional(),
          })
          .strict(),
      )
      .max(MAX_CONTEXT_ITEMS),
    memory: z
      .array(
        z
          .object({
            label: z.string().max(60),
            fidelity: z.enum(['verbatim', 'summary']),
          })
          .strict(),
      )
      .max(MAX_MEMORY_ITEMS),
    draft: z.string().max(MAX_TEXT_CHARS).optional(),
    constraints: z
      .object({
        k: z.number().int().min(1).max(MAX_SUGGESTIONS),
        maxChars: z.number().int().min(20).max(MAX_TEXT_CHARS),
        locale: z.literal('zh-CN').optional(),
      })
      .strict(),
  })
  .strict();

export const DebriefRequestSchema = z
  .object({
    sessionId: z.string().min(1).max(64),
    levelId: LevelIdSchema,
    passed: z.boolean(),
    metrics: z
      .array(
        z
          .object({
            id: z.string().max(40),
            label: z.string().max(60),
            value: z.union([z.string().max(40), z.number()]),
            grade: z.string().max(20),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();

// ─── zod schema：响应 ────────────────────────────────────────────────────────

const HealthSchema: z.ZodType<HealthResponse> = z
  .object({
    ok: z.literal(true),
    service: z.literal(SERVICE_NAME),
    version: z.literal(SERVICE_VERSION),
    llm: z
      .object({
        enabled: z.boolean(),
        mode: z.enum(LLM_MODES),
        model: z.string().min(1),
        baseHost: z.string(),
      })
      .strict(),
    limits: z
      .object({
        maxInputChars: z.number().int().positive(),
        maxOutputTokens: z.number().int().positive(),
        rateLimitPerMin: z.number().int().positive(),
      })
      .strict(),
    capabilities: z
      .object({ simulateUser: z.boolean(), suggestReply: z.boolean(), debrief: z.boolean() })
      .strict(),
  })
  .strict();

export const HealthResponseSchema: z.ZodType<HealthResponse> = HealthSchema;

const SuggestionSchema: z.ZodType<Suggestion> = z
  .object({
    id: z.string().min(1).max(32),
    text: z.string().min(1).max(MAX_TEXT_CHARS),
    factIds: z.array(z.string().min(1).max(64)).min(1),
  })
  .strict();

export const SuggestionOutputSchema = SuggestionSchema;

export const SimulateUserResponseSchema: z.ZodType<SimulateUserResponse> = z.union([
  z
    .object({
      ok: z.literal(true),
      source: z.literal('llm'),
      text: z.string().min(1).max(MAX_TEXT_CHARS),
      planId: z.string(),
      model: z.string().min(1),
      latencyMs: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      source: z.literal('fallback'),
      text: z.string().min(1).max(MAX_TEXT_CHARS),
      planId: z.string(),
      code: LlmFallbackCodeSchema,
      latencyMs: z.number().int().min(0),
    })
    .strict(),
]);

export const SuggestReplyResponseSchema: z.ZodType<SuggestReplyResponse> = z.union([
  z
    .object({
      ok: z.literal(true),
      source: z.literal('llm'),
      suggestions: z.array(SuggestionSchema).min(1).max(MAX_SUGGESTIONS),
      model: z.string().min(1),
      latencyMs: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      source: z.literal('fallback'),
      suggestions: z.array(SuggestionSchema).max(MAX_SUGGESTIONS),
      code: LlmFallbackCodeSchema,
      latencyMs: z.number().int().min(0),
    })
    .strict(),
]);

export const DebriefResponseSchema: z.ZodType<DebriefResponse> = z.union([
  z
    .object({
      ok: z.literal(true),
      source: z.literal('llm'),
      summary: z.string().min(1).max(120),
      model: z.string().min(1),
      latencyMs: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      source: z.literal('fallback'),
      summary: z.string().min(1).max(120),
      code: LlmFallbackCodeSchema,
      latencyMs: z.number().int().min(0),
    })
    .strict(),
]);

export const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  bad_request: '请求格式不正确。',
  not_found: '没有这个接口。',
  method_not_allowed: '这个接口不支持该请求方法。',
  payload_too_large: '请求内容过大。',
  not_implemented: '这个功能还没有启用。',
  internal_error: '服务内部错误。',
};

export const ApiErrorEnvelopeSchema: z.ZodType<ApiErrorEnvelope> = z
  .object({
    ok: z.literal(false),
    code: z.enum(API_ERROR_CODES),
    message: z.string().min(1),
  })
  .strict();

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
