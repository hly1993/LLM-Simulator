import type {
  LlmFallbackCode,
  SimulateUserRequest,
  SimulateUserResponse,
  SuggestReplyRequest,
  SuggestReplyResponse,
  Suggestion,
} from './contract';
import {
  parseHealthResponse,
  parseSimulateUserResponse,
  parseSuggestReplyResponse,
} from './contract';

/**
 * 同源 API 基址：根部署是 `/api`，子路径部署（Vite base=/agent-internals/）是
 * `/agent-internals/api`。Nginx 在反代时剥掉 `/agent-internals` 前缀。
 */
const API_BASE = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api`;

export interface LlmClientOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
  retries?: number;
  enabled?: boolean;
}

export interface LlmHealth {
  enabled: boolean;
  mode: 'live' | 'fallback';
}

export interface SimulatedUserResult {
  text: string;
  source: 'llm' | 'script';
  code?: LlmFallbackCode;
}

export interface SuggestedReplies {
  suggestions: Suggestion[];
  source: 'llm' | 'script';
}

export interface LlmClient {
  health(): Promise<LlmHealth>;
  simulateUser(req: SimulateUserRequest): Promise<SimulatedUserResult>;
  suggestReply(req: SuggestReplyRequest): Promise<SuggestedReplies>;
}

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_RETRIES = 1;
const HEALTH_TIMEOUT_MS = 3000;

interface JsonAttempt {
  status: number;
  body: unknown;
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * 确定性本地建议（无 key / 服务不可达 / 超时 时的回退）：
 * 只从**已接地事实**生成，永远合法、永远不联网。
 */
export function localSuggestions(req: SuggestReplyRequest): Suggestion[] {
  const maxChars = Math.max(20, Math.min(200, req.constraints.maxChars));
  const suggestions: Suggestion[] = [];
  for (const fact of req.groundedFacts) {
    if (suggestions.length >= req.constraints.k) break;
    const sentence = `我按「${fact.label}」来回复。`;
    if (sentence.length <= maxChars) {
      suggestions.push({
        id: `local-${suggestions.length + 1}`,
        text: sentence,
        factIds: [fact.id],
      });
    } else {
      suggestions.push({
        id: `local-${suggestions.length + 1}`,
        text: clip(fact.label, Math.max(4, maxChars - 1)),
        factIds: [fact.id],
      });
    }
  }
  return suggestions;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

/**
 * 客户端 LLM 封装（规格 §12.5/§8.6）：
 * - 绝不持有 key；只打同源 `/api/*`；
 * - 任何失败（超时/网络/坏 JSON/5xx）都静默回退到脚本台词或本地建议，**不抛给 UI**；
 * - 无 key（health.mode='fallback'）时**不发请求**。
 */
export function createLlmClient(options: LlmClientOptions = {}): LlmClient {
  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  const baseUrl = options.baseUrl ?? '';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const enabled = options.enabled !== false;
  let healthCache: Promise<LlmHealth> | null = null;

  async function attempt(
    path: string,
    init: RequestInit,
    timeout: number,
    fetchFn: typeof fetch,
  ): Promise<JsonAttempt | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetchFn(`${baseUrl}${path}`, { ...init, signal: controller.signal });
      if (!response.ok) return { status: response.status, body: null };
      let body: unknown = null;
      try {
        body = (await response.json()) as unknown;
      } catch {
        return { status: response.status, body: null };
      }
      return { status: response.status, body };
    } catch (error) {
      void error;
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function postJson(path: string, payload: unknown): Promise<JsonAttempt | null> {
    if (!fetchImpl) return null;
    const init: RequestInit = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    };
    for (let tryIndex = 0; tryIndex <= retries; tryIndex += 1) {
      const result = await attempt(path, init, timeoutMs, fetchImpl);
      if (result && result.status < 500) return result;
      if (tryIndex === retries) return result;
    }
    return null;
  }

  async function health(): Promise<LlmHealth> {
    if (!enabled || !fetchImpl) return { enabled: false, mode: 'fallback' };
    if (!healthCache) {
      healthCache = (async (): Promise<LlmHealth> => {
        const result = await attempt(
          `${API_BASE}/health`,
          { method: 'GET' },
          HEALTH_TIMEOUT_MS,
          fetchImpl,
        );
        if (!result || result.status !== 200) return { enabled: false, mode: 'fallback' };
        const parsed = parseHealthResponse(result.body);
        if (!parsed) return { enabled: false, mode: 'fallback' };
        return {
          enabled: parsed.llm.enabled && parsed.llm.mode === 'live',
          mode: parsed.llm.mode,
        };
      })();
    }
    return healthCache;
  }

  async function simulateUser(req: SimulateUserRequest): Promise<SimulatedUserResult> {
    const fallback = clip(req.plan.fallbackText, 400);
    const status = await health();
    if (!status.enabled) return { text: fallback, source: 'script', code: 'no_key' };
    const result = await postJson(`${API_BASE}/simulate-user`, req);
    if (!result) return { text: fallback, source: 'script', code: 'timeout' };
    const parsed = parseSimulateUserResponse(result.body);
    if (!parsed) return { text: fallback, source: 'script', code: 'invalid_output' };
    if (parsed.ok) return { text: parsed.text, source: 'llm' };
    return { text: parsed.text.length > 0 ? parsed.text : fallback, source: 'script', code: parsed.code };
  }

  async function suggestReply(req: SuggestReplyRequest): Promise<SuggestedReplies> {
    const status = await health();
    if (!status.enabled) return { suggestions: localSuggestions(req), source: 'script' };
    const result = await postJson(`${API_BASE}/suggest-reply`, req);
    if (!result) return { suggestions: localSuggestions(req), source: 'script' };
    const parsed = parseSuggestReplyResponse(result.body);
    if (!parsed) return { suggestions: localSuggestions(req), source: 'script' };
    if (parsed.ok) return { suggestions: parsed.suggestions, source: 'llm' };
    if (parsed.suggestions.length > 0) {
      return { suggestions: parsed.suggestions, source: 'script' };
    }
    return { suggestions: localSuggestions(req), source: 'script' };
  }

  return { health, simulateUser, suggestReply };
}

export function isLlmAbort(error: unknown): boolean {
  return isAbortError(error);
}

export type { SimulateUserResponse, SuggestReplyResponse };
