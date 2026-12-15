/**
 * 4 个端点的业务装配（规格 §12.3–§12.7）。
 * 顺序固定：解析 body（http.ts）→ 输入校验 → 限流 →（有 key）provider → 输出校验 → 回退 → 200。
 * **只要走到这里就一定返回合法响应**；错误只通过 `ok:false + code` 表达。
 */
import {
  ERROR_MESSAGES,
  SERVICE_NAME,
  SERVICE_VERSION,
  type ApiErrorCode,
  type HealthResponse,
  type LlmFallbackCode,
} from '../shared/api';
import type { AppEnv } from './env';
import { fallbackSuggestions, fallbackUserTurn } from './fallback';
import { rateLimitBuckets, type RateLimitDecision, type RateLimiter } from './limits';
import type { Logger } from './log';
import type { Provider } from './provider';
import { buildSimulateUserPrompt, buildSuggestPrompt } from './prompts';
import {
  validateSimulateUser,
  validateSuggestionOutput,
  validateSuggestReply,
  validateUserOutput,
} from './validate';

export interface RouteContext {
  env: AppEnv;
  provider: Provider;
  logger: Logger;
  rateLimiter: RateLimiter;
}

export interface RouteResult {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

export function jsonResult(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): RouteResult {
  return { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers }, body };
}

export function errorResult(
  status: number,
  code: ApiErrorCode,
  message: string = ERROR_MESSAGES[code],
): RouteResult {
  return jsonResult(status, { ok: false, code, message });
}

/** health 只回主机名，永不回完整 base URL（可能含 key 的 query）。 */
export function baseHostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return '';
  }
}

export function buildHealth(ctx: RouteContext): HealthResponse {
  const enabled = ctx.provider.configured;
  const perMinute = Math.max(
    1,
    Math.round((ctx.env.rateLimitMax * 60_000) / Math.max(1, ctx.env.rateLimitWindowMs)),
  );
  return {
    ok: true,
    service: SERVICE_NAME,
    version: SERVICE_VERSION,
    llm: {
      enabled,
      mode: enabled ? 'live' : 'fallback',
      model: ctx.env.llmModel,
      baseHost: baseHostOf(ctx.env.llmBaseUrl),
    },
    limits: {
      maxInputChars: ctx.env.maxInputChars,
      maxOutputTokens: ctx.env.maxOutputTokens,
      rateLimitPerMin: perMinute,
    },
    capabilities: { simulateUser: true, suggestReply: true, debrief: false },
  };
}

export function handleHealth(ctx: RouteContext): RouteResult {
  return jsonResult(200, buildHealth(ctx));
}

function checkRateLimit(
  ctx: RouteContext,
  sessionId: string,
  remoteAddress?: string,
): { decision: RateLimitDecision; bucket: string } {
  const buckets = rateLimitBuckets(sessionId, remoteAddress);
  for (const bucket of buckets) {
    const decision = ctx.rateLimiter.check(bucket);
    if (!decision.ok) return { decision, bucket };
  }
  return { decision: { ok: true }, bucket: buckets[buckets.length - 1] ?? 'unknown' };
}

function providerCodeToFallbackCode(code: string): LlmFallbackCode {
  switch (code) {
    case 'no_key':
    case 'timeout':
    case 'upstream_error':
    case 'invalid_output':
      return code;
    default:
      return 'upstream_error';
  }
}

function normalizeLatency(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export async function handleSimulateUser(
  ctx: RouteContext,
  raw: unknown,
  remoteAddress?: string,
  signal?: AbortSignal,
): Promise<RouteResult> {
  const validated = validateSimulateUser(raw, ctx.env.maxInputChars);
  if (!validated.ok) return errorResult(400, 'bad_request', validated.message);
  const request = validated.value;
  const { decision, bucket } = checkRateLimit(ctx, request.sessionId, remoteAddress);
  if (!decision.ok) {
    ctx.logger('warn', 'simulate_user.rate_limited', {
      code: 'rate_limited',
      sessionPrefix: bucket,
    });
    return jsonResult(200, fallbackUserTurn(request, 'rate_limited', 0), {
      'Retry-After': String(decision.retryAfterSec),
    });
  }

  if (!ctx.provider.configured) {
    const fallback = fallbackUserTurn(request, 'no_key', 0);
    ctx.logger('debug', 'simulate_user.fallback', { code: 'no_key', chars: fallback.text.length });
    return jsonResult(200, fallback);
  }

  const prompt = buildSimulateUserPrompt(request);
  const result = await ctx.provider.chat({
    system: prompt.system,
    user: prompt.user,
    temperature: ctx.env.temperatureUser,
    maxTokens: ctx.env.maxOutputTokens,
    json: true,
  }, signal ? { signal } : undefined);
  const latencyMs = normalizeLatency(result.latencyMs);

  if (!result.ok) {
    const code = providerCodeToFallbackCode(result.code);
    ctx.logger('warn', 'simulate_user.provider_error', { code, latencyMs });
    return jsonResult(200, fallbackUserTurn(request, code, latencyMs));
  }

  const output = validateUserOutput(result.text, request);
  if (!output.ok) {
    ctx.logger('warn', 'simulate_user.invalid_output', {
      code: 'invalid_output',
      model: result.model,
      latencyMs,
      chars: result.text.length,
    });
    return jsonResult(200, fallbackUserTurn(request, 'invalid_output', latencyMs));
  }

  ctx.logger('info', 'simulate_user.llm', {
    code: 'ok',
    model: result.model,
    latencyMs,
    chars: output.text.length,
  });
  return jsonResult(200, {
    ok: true,
    source: 'llm',
    text: output.text,
    planId: request.plan.id,
    model: result.model,
    latencyMs,
  });
}

export async function handleSuggestReply(
  ctx: RouteContext,
  raw: unknown,
  remoteAddress?: string,
  signal?: AbortSignal,
): Promise<RouteResult> {
  const validated = validateSuggestReply(raw, ctx.env.maxInputChars);
  if (!validated.ok) return errorResult(400, 'bad_request', validated.message);
  const request = validated.value;
  const { decision, bucket } = checkRateLimit(ctx, request.sessionId, remoteAddress);
  if (!decision.ok) {
    ctx.logger('warn', 'suggest_reply.rate_limited', {
      code: 'rate_limited',
      sessionPrefix: bucket,
    });
    return jsonResult(200, fallbackSuggestions(request, 'rate_limited', 0), {
      'Retry-After': String(decision.retryAfterSec),
    });
  }

  if (!ctx.provider.configured) {
    const fallback = fallbackSuggestions(request, 'no_key', 0);
    ctx.logger('debug', 'suggest_reply.fallback', {
      code: 'no_key',
      chars: fallback.suggestions.length,
    });
    return jsonResult(200, fallback);
  }

  const prompt = buildSuggestPrompt(request);
  const result = await ctx.provider.chat({
    system: prompt.system,
    user: prompt.user,
    temperature: ctx.env.temperatureSuggest,
    maxTokens: ctx.env.maxOutputTokens,
    json: true,
  }, signal ? { signal } : undefined);
  const latencyMs = normalizeLatency(result.latencyMs);

  if (!result.ok) {
    const code = providerCodeToFallbackCode(result.code);
    ctx.logger('warn', 'suggest_reply.provider_error', { code, latencyMs });
    return jsonResult(200, fallbackSuggestions(request, code, latencyMs));
  }

  const output = validateSuggestionOutput(result.text, request);
  if (!output.ok) {
    ctx.logger('warn', 'suggest_reply.invalid_output', {
      code: 'invalid_output',
      model: result.model,
      latencyMs,
      chars: result.text.length,
    });
    return jsonResult(200, fallbackSuggestions(request, 'invalid_output', latencyMs));
  }

  ctx.logger('info', 'suggest_reply.llm', {
    code: 'ok',
    model: result.model,
    latencyMs,
    chars: output.suggestions.length,
  });
  return jsonResult(200, {
    ok: true,
    source: 'llm',
    suggestions: output.suggestions,
    model: result.model,
    latencyMs,
  });
}

/** debrief 本轮不实现（规格 §12.6 可选端点）：501 + capabilities.debrief=false。 */
export function handleDebrief(): RouteResult {
  return errorResult(501, 'not_implemented');
}
