/**
 * OpenAI 兼容 provider（规格 §12.7 / §12.10）。
 * - `fetchImpl` **必须注入**（测试绝不联网）；
 * - 单次调用用 `AbortController` 超时；只对 timeout / 5xx / 信封 JSON 解析失败重试；
 * - key 只在闭包里，不导出、不进日志、不进返回值。
 */
import type { AppEnv } from './env';
import { hasKey } from './env';
import { PROVIDER_RETRY_DELAY_MS } from '../shared/limits';

export type ProviderFailureCode =
  | 'no_key'
  | 'timeout'
  | 'aborted'
  | 'upstream_error'
  | 'invalid_output';

export interface ChatRequest {
  system: string;
  user: string;
  temperature: number;
  maxTokens: number;
  json: boolean;
}

export interface ChatSuccess {
  ok: true;
  text: string;
  model: string;
  latencyMs: number;
  attempts: number;
}

export interface ChatFailure {
  ok: false;
  code: ProviderFailureCode;
  latencyMs: number;
  attempts: number;
}

export type ChatResult = ChatSuccess | ChatFailure;

export interface Provider {
  /** 是否有可用 key（客户端 health 据此显示徽标）。 */
  readonly configured: boolean;
  chat(request: ChatRequest, options?: ChatOptions): Promise<ChatResult>;
}

export interface ChatOptions {
  /** 客户端断开/请求取消信号：中止上游调用且不再重试。 */
  signal?: AbortSignal;
}

export interface ProviderDeps {
  fetchImpl: typeof fetch;
  env: AppEnv;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** 并发上游调用上限（默认 8；超限直接回退，保护付费额度）。 */
  maxConcurrent?: number;
}

const DEFAULT_MAX_CONCURRENT = 8;
/** 上游响应体字节上限：正常 JSON 信封远小于此值，超出按 invalid_output 拒绝。 */
const MAX_UPSTREAM_BODY_BYTES = 512 * 1024;

class UpstreamTimeoutError extends Error {
  constructor() {
    super('upstream timeout');
    this.name = 'UpstreamTimeoutError';
  }
}

class ClientAbortError extends Error {
  constructor() {
    super('client aborted');
    this.name = 'ClientAbortError';
  }
}

interface AttemptOutcome {
  ok: boolean;
  text?: string;
  model?: string;
  code?: ProviderFailureCode;
  retryable: boolean;
}

function trimBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function extractContent(payload: unknown): { content: string; model: string } | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as { model?: unknown; choices?: unknown };
  if (!Array.isArray(root.choices) || root.choices.length === 0) return null;
  const first = root.choices[0] as { message?: { content?: unknown } } | undefined;
  const content = first?.message?.content;
  if (typeof content !== 'string' || content.trim() === '') return null;
  const model = typeof root.model === 'string' && root.model ? root.model : '';
  return { content, model };
}

export function createProvider(deps: ProviderDeps): Provider {
  const { fetchImpl, env } = deps;
  const now = deps.now ?? (() => Date.now());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const key = env.llmKey.trim();
  const configured = hasKey(env);
  const endpoint = `${trimBaseUrl(env.llmBaseUrl)}/chat/completions`;
  const timeoutMs = Math.max(1, env.timeoutMs);
  const attemptsTotal = 1 + Math.max(0, env.maxRetries);
  const maxConcurrent = Math.max(1, Math.floor(deps.maxConcurrent ?? DEFAULT_MAX_CONCURRENT));
  let inFlight = 0;

  async function attempt(
    request: ChatRequest,
    externalSignal?: AbortSignal,
  ): Promise<AttemptOutcome> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abortListener: (() => void) | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new UpstreamTimeoutError());
      }, timeoutMs);
      timer.unref?.();
    });
    const abortPromise = new Promise<never>((_resolve, reject) => {
      if (!externalSignal) return;
      if (externalSignal.aborted) {
        controller.abort();
        reject(new ClientAbortError());
        return;
      }
      abortListener = () => {
        controller.abort();
        reject(new ClientAbortError());
      };
      externalSignal.addEventListener('abort', abortListener, { once: true });
    });

    const body: Record<string, unknown> = {
      model: env.llmModel,
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user },
      ],
      temperature: request.temperature,
      max_tokens: request.maxTokens,
      stream: false,
    };
    if (request.json) body.response_format = { type: 'json_object' };

    // 把「fetch + 读完 body」整体放进同一超时/中止竞态：headers 先到但 body 卡死也会超时。
    const work = (async (): Promise<AttemptOutcome> => {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        // 4xx 是配置/鉴权问题，重试没有意义；5xx 才重试。
        return { ok: false, code: 'upstream_error', retryable: response.status >= 500 };
      }

      const raw = await response.text();
      if (Buffer.byteLength(raw, 'utf8') > MAX_UPSTREAM_BODY_BYTES) {
        return { ok: false, code: 'invalid_output', retryable: false };
      }
      let payload: unknown;
      try {
        payload = JSON.parse(raw);
      } catch {
        return { ok: false, code: 'invalid_output', retryable: true };
      }

      const extracted = extractContent(payload);
      if (!extracted) {
        // 信封结构不对（没有 choices / content 不是字符串）：重试也不会更好。
        return { ok: false, code: 'invalid_output', retryable: false };
      }
      return {
        ok: true,
        text: extracted.content,
        model: extracted.model || env.llmModel,
        retryable: false,
      };
    })();
    // 竞态由超时/中止先结算时，work 的后续拒绝不能变成 unhandledRejection。
    work.catch(() => undefined);

    try {
      return await Promise.race([work, timeoutPromise, abortPromise]);
    } catch (error) {
      if (error instanceof ClientAbortError || externalSignal?.aborted) {
        return { ok: false, code: 'aborted', retryable: false };
      }
      if (error instanceof UpstreamTimeoutError) {
        return { ok: false, code: 'timeout', retryable: true };
      }
      const name = error instanceof Error ? error.name : '';
      if (name === 'AbortError') {
        return { ok: false, code: 'timeout', retryable: true };
      }
      return { ok: false, code: 'upstream_error', retryable: false };
    } finally {
      if (timer) clearTimeout(timer);
      if (externalSignal && abortListener) {
        externalSignal.removeEventListener('abort', abortListener);
      }
    }
  }

  /** 重试等待；外部 signal 中止时立即返回 false，不再等满 sleep。 */
  async function sleepUnlessAborted(ms: number, signal?: AbortSignal): Promise<boolean> {
    if (!signal) {
      await sleep(ms);
      return true;
    }
    if (signal.aborted) return false;
    let onAbort: (() => void) | undefined;
    const aborted = new Promise<'aborted'>((resolve) => {
      onAbort = () => resolve('aborted');
      signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      await Promise.race([sleep(ms), aborted]);
      return !signal.aborted;
    } finally {
      if (onAbort) signal.removeEventListener('abort', onAbort);
    }
  }

  return {
    configured,
    async chat(request: ChatRequest, options?: ChatOptions): Promise<ChatResult> {
      const signal = options?.signal;
      if (!configured) {
        return { ok: false, code: 'no_key', latencyMs: 0, attempts: 0 };
      }
      if (signal?.aborted) {
        return { ok: false, code: 'aborted', latencyMs: 0, attempts: 0 };
      }
      if (inFlight >= maxConcurrent) {
        return { ok: false, code: 'upstream_error', latencyMs: 0, attempts: 0 };
      }
      inFlight += 1;
      const startedAt = now();
      let attempts = 0;
      let last: AttemptOutcome = { ok: false, code: 'upstream_error', retryable: false };

      try {
        for (let attemptIndex = 0; attemptIndex < attemptsTotal; attemptIndex += 1) {
          if (signal?.aborted) {
            return { ok: false, code: 'aborted', latencyMs: Math.max(0, now() - startedAt), attempts };
          }
          attempts += 1;
          last = await attempt(request, signal);
          const latencyMs = Math.max(0, now() - startedAt);
          if (last.ok) {
            return {
              ok: true,
              text: last.text ?? '',
              model: last.model ?? env.llmModel,
              latencyMs,
              attempts,
            };
          }
          if (!last.retryable || attemptIndex === attemptsTotal - 1 || signal?.aborted) {
            return {
              ok: false,
              code: last.code ?? 'upstream_error',
              latencyMs,
              attempts,
            };
          }
          if (!(await sleepUnlessAborted(PROVIDER_RETRY_DELAY_MS, signal))) {
            return { ok: false, code: 'aborted', latencyMs: Math.max(0, now() - startedAt), attempts };
          }
        }

        return {
          ok: false,
          code: last.code ?? 'upstream_error',
          latencyMs: Math.max(0, now() - startedAt),
          attempts,
        };
      } finally {
        inFlight -= 1;
      }
    },
  };
}
