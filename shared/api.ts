/**
 * **本文件是服务端权威契约**（规格 §12.3–§12.6）。
 * 纯类型/枚举/golden 在 `shared/contract.ts`（不依赖 zod，客户端可直接引用）；
 * 本文件在其上提供 zod 请求/响应 schema。客户端所有校验在 `src/llm/contract.ts`，
 * 两侧共用同一份 golden JSON 与上限常量防漂移。
 */
import { z } from 'zod';
import {
  API_ERROR_CODES,
  LEVEL_IDS,
  LLM_FALLBACK_CODES,
  LLM_MODES,
  SERVICE_NAME,
  SERVICE_VERSION,
  USER_INTENTS,
  type ApiErrorEnvelope,
  type HealthResponse,
  type SimulateUserRequest,
  type SimulateUserResponse,
  type SuggestReplyRequest,
  type SuggestReplyResponse,
  type Suggestion,
} from './contract';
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

export * from './contract';

// ─── zod schema：请求 ────────────────────────────────────────────────────────

const LevelIdSchema = z.enum(LEVEL_IDS);
const UserIntentSchema = z.enum(USER_INTENTS);
const LlmFallbackCodeSchema = z.enum(LLM_FALLBACK_CODES);
const LlmModeSchema = z.enum(LLM_MODES);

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

// ─── zod schema：响应 ────────────────────────────────────────────────────────

const HealthSchema: z.ZodType<HealthResponse> = z
  .object({
    ok: z.literal(true),
    service: z.literal(SERVICE_NAME),
    version: z.literal(SERVICE_VERSION),
    llm: z
      .object({
        enabled: z.boolean(),
        mode: LlmModeSchema,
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

export const ApiErrorEnvelopeSchema: z.ZodType<ApiErrorEnvelope> = z
  .object({
    ok: z.literal(false),
    code: z.enum(API_ERROR_CODES),
    message: z.string().min(1),
  })
  .strict();
