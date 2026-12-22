import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  makeApp,
  makeEnv,
  postJson,
  sampleSimulateUserRequest,
  sampleSuggestReplyRequest,
} from './fixtures';
import { API_ERROR_CODES } from '../../shared/api';
import { startupMode } from '../../server/http';

function tempRoot(withDist: boolean): string {
  const root = mkdtempSync(path.join(tmpdir(), 'agent-internals-http-'));
  if (withDist) {
    mkdirSync(path.join(root, 'dist', 'assets'), { recursive: true });
    writeFileSync(path.join(root, 'dist', 'index.html'), '<!doctype html><title>ok</title>', 'utf8');
    writeFileSync(path.join(root, 'dist', 'assets', 'app.js'), 'console.log("asset")', 'utf8');
    mkdirSync(path.join(root, 'dist', 'intro'), { recursive: true });
    writeFileSync(path.join(root, 'dist', 'intro', 'first-person.mp4'), Buffer.from([0, 1, 2, 3, 255]));
    writeFileSync(path.join(root, 'secret.txt'), 'TOP-SECRET', 'utf8');
  }
  return root;
}

describe('server/http 路由与错误信封', () => {
  it('启动日志 mode 与 hasKey/health 一致（占位符 key → fallback）', async () => {
    expect(startupMode(makeEnv({ llmKey: '<your-key>' }))).toBe('fallback');
    expect(startupMode(makeEnv({ llmKey: 'sk-xxx-placeholder' }))).toBe('fallback');
    expect(startupMode(makeEnv({ llmKey: 'sk-test-123' }))).toBe('live');
    const { app } = await makeApp({ env: { llmKey: '<your-key>' } });
    const health = await app.fetch('/api/health');
    const body = health.body as { llm: { mode: string; enabled: boolean } };
    expect(body.llm.mode).toBe('fallback');
    expect(body.llm.enabled).toBe(false);
  });

  it('GET /api/health 返回契约形状 + JSON content-type', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await app.fetch('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(Object.keys(res.body as object).sort()).toEqual([
      'capabilities',
      'limits',
      'llm',
      'ok',
      'service',
      'version',
    ]);
    const body = res.body as { llm: { mode: string; enabled: boolean } };
    expect(body.llm.mode).toBe('fallback');
    expect(body.llm.enabled).toBe(false);
  });

  it('未知 /api 路由 → 404 信封；/api 前缀之外按静态资源处理', async () => {
    const { app } = await makeApp({ env: { llmKey: '' }, rootDir: tempRoot(false) });
    const res = await app.fetch('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ ok: false, code: 'not_found' });
    expect(API_ERROR_CODES).toContain((res.body as { code: string }).code);
    const root = await app.fetch('/');
    expect(root.status).toBe(404);
  });

  it('方法不匹配 → 405；不带 Allow 的未知方法也一样', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const healthPost = await app.fetch('/api/health', { method: 'POST' });
    expect(healthPost.status).toBe(405);
    expect(healthPost.body).toMatchObject({ ok: false, code: 'method_not_allowed' });
    const simulateGet = await app.fetch('/api/simulate-user');
    expect(simulateGet.status).toBe(405);
    const suggestGet = await app.fetch('/api/suggest-reply', { method: 'GET' });
    expect(suggestGet.status).toBe(405);
  });

  it('JSON 解析失败 → 400 bad_request（中文文案、无堆栈）', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    for (const path of ['/api/simulate-user', '/api/suggest-reply']) {
      const res = await postJson(app, path, '{ not json');
      expect(res.status).toBe(400);
      const body = res.body as { ok: boolean; code: string; message: string };
      expect(body).toMatchObject({ ok: false, code: 'bad_request' });
      expect(body.message).toMatch(/[\u4e00-\u9fa5]/);
      expect(body.message).not.toMatch(/SyntaxError|at JSON|stack/i);
    }
  });

  it('请求体 > 32KB → 413 payload_too_large（先于 schema 校验）', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const request = sampleSimulateUserRequest();
    const withPadding = JSON.stringify({ ...request, padding: 'x'.repeat(40_000) });
    const res = await postJson(app, '/api/simulate-user', withPadding);
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ ok: false, code: 'payload_too_large' });
  });

  it('字段超长 / 缺字段 → 400 bad_request', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const request = sampleSimulateUserRequest();
    const tooLong = await postJson(app, '/api/simulate-user', {
      ...request,
      plan: { ...request.plan, fallbackText: '字'.repeat(500) },
    });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body).toMatchObject({ ok: false, code: 'bad_request' });

    const missing = await postJson(app, '/api/suggest-reply', { sessionId: 'run-1' });
    expect(missing.status).toBe(400);
    expect(missing.body).toMatchObject({ ok: false, code: 'bad_request' });
  });

  it('/api/debrief 未实现 → 404 not_found，且 capabilities.debrief=false', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await postJson(app, '/api/debrief', {
      sessionId: 'run-1',
      levelId: 'level-1',
      passed: true,
      metrics: [],
    });
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ ok: false, code: 'not_found' });
    const health = await app.fetch('/api/health');
    expect((health.body as { capabilities: { debrief: boolean } }).capabilities.debrief).toBe(false);
  });
});

describe('server/http 静态托管', () => {
  it('dist 存在时 / 返回 index.html，资源返回对应 content-type', async () => {
    const { app } = await makeApp({ env: { llmKey: '' }, rootDir: tempRoot(true) });
    const index = await app.fetch('/');
    expect(index.status).toBe(200);
    expect(index.headers['content-type']).toContain('text/html');
    expect(String(index.body)).toContain('<title>ok</title>');
    const asset = await app.fetch('/assets/app.js');
    expect(asset.status).toBe(200);
    expect(asset.headers['content-type']).toContain('javascript');
  });

  it('mp4 静态资源按 bytes 返回，content-type 为 video/mp4（不能按 UTF-8 转码）', async () => {
    const { app } = await makeApp({ env: { llmKey: '' }, rootDir: tempRoot(true) });
    const res = await app.fetch('/intro/first-person.mp4');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('video/mp4');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect([...(res.body as Buffer)]).toEqual([0, 1, 2, 3, 255]);
  });

  it('路径穿越 / 不存在文件 → 404，绝不读到 dist 之外', async () => {
    const { app } = await makeApp({ env: { llmKey: '' }, rootDir: tempRoot(true) });
    const traversal = await app.fetch('/%2e%2e%2fsecret.txt');
    expect(traversal.status).toBe(404);
    expect(String(traversal.body)).not.toContain('TOP-SECRET');
    const missing = await app.fetch('/nope.html');
    expect(missing.status).toBe(404);
    const postStatic = await postJson(app, '/not-api', {});
    expect(postStatic.status).toBe(404);
  });

  it('静态路径同样不暴露 /api 前缀（/api/health 是 JSON）', async () => {
    const { app } = await makeApp({ env: { llmKey: '' }, rootDir: tempRoot(true) });
    const health = await app.fetch('/api/health');
    expect(health.headers['content-type']).toContain('application/json');
  });

  it('静态资源支持 Range（206/416）、HEAD 不返回正文，并带缓存与安全头', async () => {
    const { app } = await makeApp({ env: { llmKey: '' }, rootDir: tempRoot(true) });
    const ranged = await app.fetch('/intro/first-person.mp4', { headers: { Range: 'bytes=1-3' } });
    expect(ranged.status).toBe(206);
    expect(ranged.headers['content-range']).toBe('bytes 1-3/5');
    expect(ranged.headers['content-length']).toBe('3');
    expect(ranged.headers['accept-ranges']).toBe('bytes');
    expect([...(ranged.body as Buffer)]).toEqual([1, 2, 3]);

    const suffix = await app.fetch('/intro/first-person.mp4', { headers: { Range: 'bytes=-2' } });
    expect(suffix.status).toBe(206);
    expect([...(suffix.body as Buffer)]).toEqual([3, 255]);

    const invalid = await app.fetch('/intro/first-person.mp4', { headers: { Range: 'bytes=9-10' } });
    expect(invalid.status).toBe(416);
    expect(invalid.headers['content-range']).toBe('bytes */5');

    const head = await app.fetch('/intro/first-person.mp4', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers['content-length']).toBe('5');
    expect(head.headers['x-content-type-options']).toBe('nosniff');
    expect(head.body).toBe('');

    const asset = await app.fetch('/assets/app.js');
    expect(asset.headers['cache-control']).toContain('immutable');
    const html = await app.fetch('/');
    expect(html.headers['cache-control']).toBe('no-cache');
  });
});

describe('server/http 真实 node:http 服务（listen 127.0.0.1:0）', () => {
  it('起服务后 health 与 simulate-user 可用（无 key 直接回退）', async () => {
    const { createHttpServer } = await import('../../server/http');
    const { server } = createHttpServer({
      env: { llmKey: '', host: '127.0.0.1' },
      rootDir: tempRoot(false),
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const health = await fetch(`${base}/api/health`);
      expect(health.status).toBe(200);
      const healthBody = (await health.json()) as { service: string; llm: { mode: string } };
      expect(healthBody.service).toBe('agent-internals-llm');
      expect(healthBody.llm.mode).toBe('fallback');

      const request = sampleSimulateUserRequest();
      const simulated = await fetch(`${base}/api/simulate-user`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
      });
      expect(simulated.status).toBe(200);
      const simulatedBody = (await simulated.json()) as {
        source: string;
        code: string;
        text: string;
      };
      expect(simulatedBody).toMatchObject({
        ok: false,
        source: 'fallback',
        code: 'no_key',
        text: request.plan.fallbackText,
      });

      const suggested = await fetch(`${base}/api/suggest-reply`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(sampleSuggestReplyRequest()),
      });
      expect(suggested.status).toBe(200);
      const suggestedBody = (await suggested.json()) as { suggestions: unknown[] };
      expect(suggestedBody.suggestions.length).toBeGreaterThanOrEqual(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});


describe('server/http 真实 node:http 预检前置与防慢请求', () => {
  it('跨站 Origin / 非 JSON / 超大 Content-Length 在未发送 body 时即被拒绝；设置请求超时', async () => {
    const { createHttpServer } = await import('../../server/http');
    const { server } = createHttpServer({ env: makeEnv({ llmKey: '', logLevel: 'silent' }) });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const { port } = server.address() as AddressInfo;
    expect(server.requestTimeout).toBeLessThanOrEqual(60_000);
    expect(server.headersTimeout).toBeLessThanOrEqual(30_000);
    const sendHeadersOnly = (headers: Record<string, string>): Promise<number> =>
      new Promise((resolve, reject) => {
        const req = httpRequest(
          `http://127.0.0.1:${port}/api/simulate-user`,
          { method: 'POST', headers: { 'content-length': '1000', ...headers } },
          (res) => {
            const status = res.statusCode ?? 0;
            res.resume();
            res.on('end', () => {
              req.destroy();
              resolve(status);
            });
          },
        );
        req.on('error', (error) => {
          if ((error as NodeJS.ErrnoException).code !== 'ECONNRESET') reject(error);
        });
        req.flushHeaders();
      });
    try {
      await expect(
        sendHeadersOnly({ 'content-type': 'application/json', origin: 'https://evil.example' }),
      ).resolves.toBe(403);
      await expect(sendHeadersOnly({ 'content-type': 'text/plain' })).resolves.toBe(415);
      await expect(
        sendHeadersOnly({ 'content-type': 'application/json', 'content-length': '40000' }),
      ).resolves.toBe(413);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 8000);
});

describe('server/http 浏览器请求边界', () => {
  it('拒绝跨站 Origin，即使 JSON 请求体合法', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await app.fetch('/api/simulate-user', {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        host: '127.0.0.1:8787',
        'content-type': 'application/json',
      },
      body: JSON.stringify(sampleSimulateUserRequest()),
    });
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ ok: false, code: 'bad_request' });
  });

  it('拒绝跨站 Sec-Fetch-Site，并要求 application/json', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const body = JSON.stringify(sampleSimulateUserRequest());
    const crossSite = await app.fetch('/api/simulate-user', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
      body,
    });
    expect(crossSite.status).toBe(403);
    const plain = await app.fetch('/api/simulate-user', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body,
    });
    expect(plain.status).toBe(415);
  });

  it('同源浏览器请求与无请求头的 CLI 调用仍可用', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const body = JSON.stringify(sampleSimulateUserRequest());
    const sameOrigin = await app.fetch('/api/simulate-user', {
      method: 'POST',
      headers: {
        origin: 'http://127.0.0.1:8787',
        host: '127.0.0.1:8787',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json; charset=utf-8',
      },
      body,
    });
    expect(sameOrigin.status).toBe(200);
    const cli = await app.fetch('/api/simulate-user', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    expect(cli.status).toBe(200);
  });
});

describe('server/http 客户端断开与上游取消', () => {
  function hangingFetch(onSignal: (signal: AbortSignal | undefined) => void): typeof fetch {
    return (async (_input: string | URL | Request, init?: RequestInit) => {
      onSignal(init?.signal ?? undefined);
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) {
          reject(new Error('missing abort signal'));
          return;
        }
        if (signal.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        signal.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        );
      });
    }) as typeof fetch;
  }

  it('请求级 AbortSignal 中止时取消上游且不重试，返回回退', async () => {
    let upstreamCalls = 0;
    let upstreamSignal: AbortSignal | undefined;
    const fetchImpl = hangingFetch((signal) => {
      upstreamCalls += 1;
      upstreamSignal = signal;
    });
    const { app } = await makeApp({
      env: { llmKey: 'sk-test-123', timeoutMs: 200, maxRetries: 1 },
      fetchImpl,
    });
    const controller = new AbortController();
    const pending = app.fetch('/api/simulate-user', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sampleSimulateUserRequest()),
      signal: controller.signal,
    });
    controller.abort();
    const res = await pending;
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: false, source: 'fallback', code: 'upstream_error' });
    expect(upstreamCalls).toBe(1);
    expect(upstreamSignal?.aborted).toBe(true);
  });

  it('真实 HTTP 客户端断开后服务端 abort 上游请求', async () => {
    let upstreamSignal: AbortSignal | undefined;
    const fetchImpl = hangingFetch((signal) => {
      upstreamSignal = signal;
    });
    const { createHttpServer } = await import('../../server/http');
    const { server } = createHttpServer({
      env: makeEnv({
        llmKey: 'sk-test-123',
        timeoutMs: 2000,
        maxRetries: 1,
        logLevel: 'silent',
      }),
      fetchImpl,
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const { port } = server.address() as AddressInfo;
    const controller = new AbortController();
    try {
      const request = fetch(`http://127.0.0.1:${port}/api/simulate-user`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(sampleSimulateUserRequest()),
        signal: controller.signal,
      }).catch(() => undefined);
      const waitFor = async (check: () => boolean): Promise<void> => {
        for (let index = 0; index < 100; index += 1) {
          if (check()) return;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      };
      await waitFor(() => upstreamSignal !== undefined);
      expect(upstreamSignal).toBeDefined();
      controller.abort();
      await request;
      await waitFor(() => upstreamSignal?.aborted === true);
      expect(upstreamSignal?.aborted).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
