/**
 * 服务端测试公共夹具：
 * - `makeEnv`：完整 `AppEnv` + 覆盖项；
 * - `makeFakeFetch`：按队列返回成功 / 5xx / 坏 JSON / 超时 / 网络错误，并记录调用；
 * - `sampleXxxRequest`：规格 §12.4/§12.5 的 golden 请求的独立副本；
 * - `makeApp`：动态 import 创建应用（避免未实现阶段测试文件加载失败）。
 * **所有测试只使用注入的 fake fetch，绝不发起真实网络请求。**
 */
import { DEFAULT_ENV, type AppEnv } from '../../server/env';
import {
  API_GOLDEN,
  type SimulateUserRequest,
  type SuggestReplyRequest,
} from '../../shared/api';
import type { App } from '../../server/http';

export function makeEnv(overrides: Partial<AppEnv> = {}): AppEnv {
  return { ...DEFAULT_ENV, ...overrides };
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function sampleSimulateUserRequest(
  overrides: Partial<SimulateUserRequest> = {},
): SimulateUserRequest {
  return { ...clone(API_GOLDEN.simulateUserRequest), ...overrides } as SimulateUserRequest;
}

export function sampleSuggestReplyRequest(
  overrides: Partial<SuggestReplyRequest> = {},
): SuggestReplyRequest {
  return { ...clone(API_GOLDEN.suggestReplyRequest), ...overrides } as SuggestReplyRequest;
}

export function chatEnvelope(content: string, model = 'deepseek-chat'): string {
  return JSON.stringify({
    id: 'chatcmpl-test',
    model,
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });
}

export type FakeSpec =
  | { kind: 'chat'; content: string; model?: string }
  | { kind: 'status'; status: number; body?: string }
  | { kind: 'bad_json' }
  | { kind: 'network_error'; message?: string }
  | { kind: 'hang' }
  | { kind: 'abort' }
  | { kind: 'empty_content' };

export interface FakeFetch {
  fetchImpl: typeof fetch;
  calls: Array<{ url: string; init: RequestInit }>;
}

function abortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

export function makeFakeFetch(specs: FakeSpec[]): FakeFetch {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const queue = [...specs];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const spec = queue.shift();
    if (!spec) throw new Error('fakeFetch: 队列已空，出现了未预期的请求');
    switch (spec.kind) {
      case 'chat':
        return new Response(chatEnvelope(spec.content, spec.model), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      case 'status':
        return new Response(spec.body ?? '{}', {
          status: spec.status,
          headers: { 'content-type': 'application/json' },
        });
      case 'bad_json':
        return new Response('这不是 JSON', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      case 'network_error':
        throw new Error(spec.message ?? 'fetch failed');
      case 'empty_content':
        return new Response(JSON.stringify({ choices: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      case 'hang':
        return new Promise<Response>(() => {
          /* 永不 resolve，也不理 signal —— 模拟卡死的上游 */
        });
      case 'abort':
        return new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) {
            reject(new Error('fakeFetch: abort 用例需要 signal'));
            return;
          }
          if (signal.aborted) {
            reject(abortError());
            return;
          }
          signal.addEventListener('abort', () => reject(abortError()), { once: true });
        });
    }
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

/** 创建内存应用（不起端口），所有依赖可注入。 */
export async function makeApp(
  options: {
    env?: Partial<AppEnv>;
    fetchImpl?: typeof fetch;
    fetchSpecs?: FakeSpec[];
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    rootDir?: string;
    logSink?: (level: 'error' | 'warn' | 'info' | 'debug', line: string) => void;
  } = {},
): Promise<{ app: App; env: AppEnv; fake: FakeFetch }> {
  const { createApp } = await import('../../server/http');
  const fake = makeFakeFetch(options.fetchSpecs ?? []);
  const env = makeEnv({ logLevel: 'silent', ...options.env });
  const app = createApp({
    env,
    fetchImpl: options.fetchImpl ?? fake.fetchImpl,
    ...(options.now ? { now: options.now } : {}),
    ...(options.sleep ? { sleep: options.sleep } : {}),
    ...(options.rootDir ? { rootDir: options.rootDir } : {}),
    ...(options.logSink ? { logSink: options.logSink } : {}),
  });
  return { app, env, fake };
}

export async function postJson(
  app: App,
  path: string,
  body: unknown,
): Promise<{ status: number; body: unknown; headers: Record<string, string> }> {
  const res = await app.fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, body: res.body, headers: res.headers };
}
