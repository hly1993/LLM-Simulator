/**
 * HTTP 层（规格 §12.1）：`node:http` + 手写路由，不引入 web 框架。
 * - `createApp()` 返回可直接断言的 `app.fetch(path, init)`（不发端口，测试友好）；
 * - `createHttpServer()` 额外返回真实 `node:http` server（index.ts / 集成测试用）；
 * - 统一错误信封 `{ ok:false, code, message }`，静态托管 `dist/`（存在时）。
 */
import { open, readFile, stat } from 'node:fs/promises';
import {
  createServer as createNodeServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import path from 'node:path';
import { MAX_BODY_BYTES } from '../shared/limits';
import {
  headerValue,
  isTrustedProxy,
  resolveClientIp,
  resolveRequestProtocol,
} from './clientIp';
import { hasKey, resolveEnv, type AppEnv } from './env';
import { createLogger, type Logger } from './log';
import { createProvider, type Provider } from './provider';
import { createRateLimiter, type RateLimiter } from './limits';
import {
  errorResult,
  handleHealth,
  handleSimulateUser,
  handleSuggestReply,
  type RouteContext,
  type RouteResult,
} from './routes';

export interface AppRequestInit {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: string;
  remoteAddress?: string;
  /** 可选请求级中止（真实 HTTP 客户端断开时由 http 层触发）。 */
  signal?: AbortSignal;
}

export interface AppResponse {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

export interface AppOptions {
  env?: Partial<AppEnv>;
  fetchImpl?: typeof fetch;
  /** 显式注入 provider（测试用）；`null`/缺省时按 env + fetchImpl 自建。 */
  provider?: Provider | null;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** 静态资源根目录（默认 process.cwd()，从 `<root>/dist` 托管）。 */
  rootDir?: string;
  /** 日志注入（测试可收集行，验证不含 key）。 */
  logSink?: (level: 'error' | 'warn' | 'info' | 'debug', line: string) => void;
}

export interface App {
  readonly env: AppEnv;
  fetch(input: string, init?: AppRequestInit): Promise<AppResponse>;
  handle(req: IncomingMessage, res: ServerResponse): Promise<void>;
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function contentTypeOf(filePath: string): string {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function textResult(status: number, body: string): RouteResult {
  return { status, headers: { 'content-type': 'text/plain; charset=utf-8' }, body };
}

function methodNotAllowed(allowed: string[]): RouteResult {
  return {
    ...errorResult(405, 'method_not_allowed'),
    headers: {
      'content-type': 'application/json; charset=utf-8',
      Allow: allowed.join(', '),
    },
  };
}

function isPostPath(pathname: string): boolean {
  return pathname === '/api/simulate-user' || pathname === '/api/suggest-reply';
}

function parseRangeHeader(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const startText = match[1] ?? '';
  const endText = match[2] ?? '';
  if (startText === '' && endText === '') return null;
  if (size <= 0) return null;
  if (startText === '') {
    const suffix = Number.parseInt(endText, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number.parseInt(startText, 10);
  if (!Number.isFinite(start) || start < 0 || start >= size) return null;
  let end = endText === '' ? size - 1 : Number.parseInt(endText, 10);
  if (!Number.isFinite(end) || end < start) return null;
  end = Math.min(end, size - 1);
  return { start, end };
}

/** POST 端点前置校验（方法 → 同源 → Content-Type）：必须与 route() 共享同一口径。 */
function postPrecheck(
  pathname: string,
  method: string,
  headers: Record<string, string | string[] | undefined> | undefined,
  remoteAddress: string | undefined,
  env: AppEnv,
): RouteResult | null {
  if (!isPostPath(pathname)) return null;
  if (method !== 'POST') return methodNotAllowed(['POST']);
  const trustedProxy = isTrustedProxy(remoteAddress, env.trustedProxies);
  const originError = browserRequestError({ headers }, trustedProxy);
  if (originError) return originError;
  const contentType = (headerValue(headers, 'content-type').split(';', 1)[0] ?? '')
    .trim()
    .toLowerCase();
  if (contentType !== 'application/json') {
    return errorResult(415, 'bad_request', 'Content-Type 必须是 application/json。');
  }
  return null;
}

/** 慢请求防护：请求体读取总时长上限（超过即 408 并断开连接）。 */
const BODY_READ_TIMEOUT_MS = 10_000;

function requestHeader(init: AppRequestInit, name: string): string {
  for (const [key, value] of Object.entries(init.headers ?? {})) {
    if (key.toLowerCase() !== name) continue;
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
  }
  return '';
}

function browserRequestError(init: AppRequestInit, trustedProxy: boolean): RouteResult | null {
  const fetchSite = requestHeader(init, 'sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin') {
    return errorResult(403, 'bad_request', '只允许同源请求。');
  }
  const origin = headerValue(init.headers, 'origin');
  if (!origin) return null;
  const host = headerValue(init.headers, 'host');
  if (!host) return errorResult(403, 'bad_request', '只允许同源请求。');
  const protocol = resolveRequestProtocol(init.headers, trustedProxy);
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.protocol !== `${protocol}:`) {
      return errorResult(403, 'bad_request', '只允许同源请求。');
    }
    const parsedHost = new URL(`${protocol}://${host}`);
    if (
      parsedHost.hostname.toLowerCase() !== parsedOrigin.hostname.toLowerCase() ||
      parsedHost.port !== parsedOrigin.port
    ) {
      return errorResult(403, 'bad_request', '只允许同源请求。');
    }
  } catch {
    return errorResult(403, 'bad_request', '只允许同源请求。');
  }
  return null;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** 启动日志与 health/provider 共用同一套 key 判定（占位符视为 fallback）。 */
export function startupMode(env: Pick<AppEnv, 'llmKey'>): 'live' | 'fallback' {
  return hasKey(env) ? 'live' : 'fallback';
}

export function createApp(options: AppOptions = {}): App {
  const env = resolveEnv(options.env);
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const defaultFetch: typeof globalThis.fetch = (input, init) => globalThis.fetch(input, init);
  const fetchImpl = options.fetchImpl ?? defaultFetch;
  const provider =
    options.provider ??
    createProvider({
      fetchImpl,
      env,
      ...(options.now ? { now: options.now } : {}),
      ...(options.sleep ? { sleep: options.sleep } : {}),
    });
  const logger: Logger = createLogger(
    options.logSink ? { level: env.logLevel, sink: options.logSink } : { level: env.logLevel },
  );
  const rateLimiter: RateLimiter = createRateLimiter({
    windowMs: env.rateLimitWindowMs,
    max: env.rateLimitMax,
    ...(options.now ? { now: options.now } : {}),
  });
  const ctx: RouteContext = { env, provider, logger, rateLimiter };

  async function serveStatic(
    pathname: string,
    method: string,
    rangeHeader: string,
  ): Promise<AppResponse> {
    const distDir = path.resolve(rootDir, 'dist');
    const cleanPath = pathname === '/' ? '/index.html' : pathname;
    const resolved = path.resolve(distDir, `.${cleanPath}`);
    if (resolved !== distDir && !resolved.startsWith(distDir + path.sep)) {
      return errorResult(404, 'not_found');
    }
    let info;
    try {
      info = await stat(resolved);
    } catch {
      return textResult(404, 'Not Found');
    }
    if (!info.isFile()) return textResult(404, 'Not Found');
    const size = info.size;
    const headers: Record<string, string> = {
      'content-type': contentTypeOf(resolved),
      'x-content-type-options': 'nosniff',
      'accept-ranges': 'bytes',
    };
    if (cleanPath.startsWith('/assets/')) {
      headers['cache-control'] = 'public, max-age=31536000, immutable';
    } else if (cleanPath === '/index.html') {
      headers['cache-control'] = 'no-cache';
    } else {
      headers['cache-control'] = 'public, max-age=3600';
    }
    const isHead = method === 'HEAD';

    if (rangeHeader) {
      const range = parseRangeHeader(rangeHeader, size);
      if (!range) {
        return {
          status: 416,
          headers: {
            ...headers,
            'content-range': `bytes */${size}`,
            'content-type': 'text/plain; charset=utf-8',
          },
          body: 'Range Not Satisfiable',
        };
      }
      const length = range.end - range.start + 1;
      const rangeHeaders = {
        ...headers,
        'content-length': String(length),
        'content-range': `bytes ${range.start}-${range.end}/${size}`,
      };
      if (isHead) return { status: 206, headers: rangeHeaders, body: '' };
      const handle = await open(resolved, 'r');
      try {
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buffer, 0, length, range.start);
        return { status: 206, headers: rangeHeaders, body: buffer.subarray(0, bytesRead) };
      } finally {
        await handle.close();
      }
    }

    if (isHead) {
      return { status: 200, headers: { ...headers, 'content-length': String(size) }, body: '' };
    }
    try {
      const data = await readFile(resolved);
      return {
        status: 200,
        headers: { ...headers, 'content-length': String(data.byteLength) },
        // 静态资源可能是 mp4 等二进制：必须按字节返回，不能按 UTF-8 字符串转码。
        body: data,
      };
    } catch {
      return textResult(404, 'Not Found');
    }
  }

  async function route(
    pathname: string,
    method: string,
    init: AppRequestInit,
    signal?: AbortSignal,
  ): Promise<RouteResult | AppResponse> {
    if (pathname === '/api/health') {
      if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed(['GET']);
      return handleHealth(ctx);
    }

    if (isPostPath(pathname)) {
      const precheck = postPrecheck(pathname, method, init.headers, init.remoteAddress, env);
      if (precheck) return precheck;

      const bodyText = init.body ?? '';
      if (Buffer.byteLength(bodyText, 'utf8') > MAX_BODY_BYTES) {
        return errorResult(413, 'payload_too_large');
      }
      let raw: unknown;
      try {
        raw = JSON.parse(bodyText);
      } catch {
        return errorResult(400, 'bad_request');
      }
      const clientIp = resolveClientIp(init.remoteAddress, init.headers, env.trustedProxies);
      if (pathname === '/api/simulate-user') {
        return handleSimulateUser(ctx, raw, clientIp, signal);
      }
      if (pathname === '/api/suggest-reply') {
        return handleSuggestReply(ctx, raw, clientIp, signal);
      }
      return errorResult(404, 'not_found');
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return errorResult(404, 'not_found');
    }
    if (method !== 'GET' && method !== 'HEAD') return textResult(404, 'Not Found');
    return serveStatic(pathname, method, requestHeader(init, 'range'));
  }

  async function fetchApp(input: string, init: AppRequestInit = {}): Promise<AppResponse> {
    const method = (init.method ?? 'GET').toUpperCase();
    let pathname: string;
    try {
      const parsed = new URL(input || '/', 'http://local.invalid');
      pathname = decodeURIComponent(parsed.pathname);
    } catch {
      return errorResult(400, 'bad_request');
    }
    try {
      const result = await route(pathname, method, init, init.signal);
      return { status: result.status, headers: result.headers, body: result.body };
    } catch {
      // 内部异常只回固定信封；不打印堆栈/key/prompt，服务进程继续监听。
      logger('error', 'http.internal_error', { code: 'internal_error' });
      return errorResult(500, 'internal_error');
    }
  }

  async function writeResponse(
    res: ServerResponse,
    result: { status: number; headers: Record<string, string>; body: unknown },
    method: string,
  ): Promise<void> {
    res.statusCode = result.status;
    for (const [key, value] of Object.entries(result.headers)) res.setHeader(key, value);
    if (method === 'HEAD') {
      res.end();
      return;
    }
    if (Buffer.isBuffer(result.body)) {
      res.end(result.body);
      return;
    }
    if (typeof result.body === 'string') {
      res.end(result.body);
      return;
    }
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(result.body));
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase();
    const url = req.url ?? '/';
    const remoteAddress = req.socket.remoteAddress ?? undefined;
    const abortController = new AbortController();
    const onClientClose = (): void => {
      if (!res.writableEnded) abortController.abort();
    };
    req.on('aborted', onClientClose);
    res.on('close', onClientClose);

    try {
      let pathname: string;
      try {
        const parsed = new URL(url, 'http://local.invalid');
        pathname = decodeURIComponent(parsed.pathname);
      } catch {
        await writeResponse(res, errorResult(400, 'bad_request'), method);
        return;
      }

      // 预检（方法/同源/Content-Type/Content-Length）先于读取 body，坏请求不占住连接。
      const precheck = postPrecheck(pathname, method, req.headers, remoteAddress, env);
      if (precheck) {
        req.resume();
        await writeResponse(res, precheck, method);
        return;
      }
      if (isPostPath(pathname)) {
        const declaredLength = Number(requestHeader({ headers: req.headers }, 'content-length'));
        if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
          req.resume();
          await writeResponse(res, errorResult(413, 'payload_too_large'), method);
          return;
        }
      }

      const chunks: Buffer[] = [];
      let size = 0;
      let tooLarge = false;
      let bodyTimedOut = false;
      let bodyTimer: ReturnType<typeof setTimeout> | undefined;
      const readOutcome = await new Promise<'ended' | 'closed'>((resolve) => {
        let settled = false;
        function finish(outcome: 'ended' | 'closed'): void {
          if (settled) return;
          settled = true;
          if (bodyTimer) clearTimeout(bodyTimer);
          req.off('data', onData);
          req.off('end', onEnd);
          req.off('aborted', onAborted);
          req.off('error', onError);
          resolve(outcome);
        }
        function onData(chunk: Buffer): void {
          if (tooLarge) return;
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            tooLarge = true;
            chunks.length = 0;
            return;
          }
          chunks.push(chunk);
        }
        function onEnd(): void {
          finish('ended');
        }
        function onAborted(): void {
          finish('closed');
        }
        function onError(): void {
          finish('closed');
        }
        bodyTimer = setTimeout(() => {
          bodyTimedOut = true;
          finish('closed');
        }, BODY_READ_TIMEOUT_MS);
        bodyTimer.unref?.();
        req.on('data', onData);
        req.on('end', onEnd);
        req.on('aborted', onAborted);
        req.on('error', onError);
      });

      if (bodyTimedOut) {
        if (!res.writableEnded) {
          await writeResponse(res, errorResult(408, 'bad_request', '请求体读取超时。'), method);
        }
        req.destroy();
        return;
      }
      if (readOutcome === 'closed' || res.writableEnded || res.destroyed) return;

      const result = tooLarge
        ? errorResult(413, 'payload_too_large')
        : await fetchApp(url, {
            method,
            headers: req.headers,
            remoteAddress,
            signal: abortController.signal,
            body: SAFE_METHODS.has(method) ? undefined : Buffer.concat(chunks).toString('utf8'),
          });

      if (res.writableEnded || res.destroyed) return;
      await writeResponse(res, result, method);
    } finally {
      req.off('aborted', onClientClose);
      res.off('close', onClientClose);
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      await handleRequest(req, res);
    } catch {
      logger('error', 'http.internal_error', { code: 'internal_error' });
      if (res.headersSent) {
        res.end();
        return;
      }
      const fallback = errorResult(500, 'internal_error');
      res.statusCode = fallback.status;
      for (const [key, value] of Object.entries(fallback.headers)) res.setHeader(key, value);
      res.end(JSON.stringify(fallback.body));
    }
  }

  return { env, fetch: fetchApp, handle };
}

export function createHttpServer(options: AppOptions = {}): { app: App; server: Server } {
  const app = createApp(options);
  const server = createNodeServer((req, res) => {
    void app.handle(req, res);
  });
  // 防慢请求：限制「收完请求头 + 请求体」的总时长（不影响已受理请求等待上游 LLM 的时长）。
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  return { app, server };
}
