import { createRateLimiter, bucketKey } from '../../server/limits';
import { makeApp, postJson, sampleSimulateUserRequest, sampleSuggestReplyRequest } from './fixtures';

describe('server/limits 滑动窗口', () => {
  it('窗口内超过 max → 拒绝并给出 Retry-After 秒数；窗口过后恢复', () => {
    let now = 0;
    const limiter = createRateLimiter({ windowMs: 1000, max: 2, now: () => now });
    expect(limiter.check('a')).toEqual({ ok: true });
    now = 10;
    expect(limiter.check('a')).toEqual({ ok: true });
    now = 20;
    const denied = limiter.check('a');
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.retryAfterSec).toBeGreaterThanOrEqual(1);
      expect(denied.retryAfterSec).toBeLessThanOrEqual(1);
    }
    now = 1001;
    expect(limiter.check('a')).toEqual({ ok: true });
  });

  it('不同桶互不影响；reset 清空', () => {
    let now = 0;
    const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => now });
    expect(limiter.check('a').ok).toBe(true);
    expect(limiter.check('b').ok).toBe(true);
    expect(limiter.check('a').ok).toBe(false);
    limiter.reset();
    expect(limiter.check('a').ok).toBe(true);
  });

  it('bucketKey：有 sessionId 用 sessionId，否则回退 IP，最后是 unknown', () => {
    expect(bucketKey('run-1', '10.0.0.1')).toBe('run-1');
    expect(bucketKey(undefined, '10.0.0.1')).toBe('10.0.0.1');
    expect(bucketKey('', '10.0.0.2')).toBe('10.0.0.2');
    expect(bucketKey(undefined, undefined)).toBe('unknown');
  });
});

describe('限流在端点上：超限返回 200 + 回退 + Retry-After', () => {
  it('simulate-user：第 max+1 次返回 rate_limited，不同 sessionId 独立', async () => {
    const { app, fake } = await makeApp({
      env: { llmKey: '', rateLimitMax: 2, rateLimitWindowMs: 60_000 },
    });
    const request = sampleSimulateUserRequest();
    const first = await postJson(app, '/api/simulate-user', request);
    const second = await postJson(app, '/api/simulate-user', request);
    const third = await postJson(app, '/api/simulate-user', request);
    expect(first.status).toBe(200);
    expect(third.status).toBe(200);
    expect(third.body).toMatchObject({
      ok: false,
      source: 'fallback',
      code: 'rate_limited',
      text: request.plan.fallbackText,
    });
    expect(second.body).toMatchObject({ code: 'no_key' });
    expect(Number(third.headers['Retry-After'] ?? third.headers['retry-after'])).toBeGreaterThanOrEqual(1);

    const otherSession = await postJson(
      app,
      '/api/simulate-user',
      sampleSimulateUserRequest({ sessionId: 'run-other' }),
    );
    expect(otherSession.body).toMatchObject({ code: 'no_key' });
    expect(fake.calls).toHaveLength(0);
  });

  it('suggest-reply：超限返回 rate_limited + 合法回退建议', async () => {
    const { app } = await makeApp({
      env: { llmKey: '', rateLimitMax: 1, rateLimitWindowMs: 60_000 },
    });
    const request = sampleSuggestReplyRequest();
    await postJson(app, '/api/suggest-reply', request);
    const limited = await postJson(app, '/api/suggest-reply', request);
    expect(limited.status).toBe(200);
    expect(limited.body).toMatchObject({ ok: false, source: 'fallback', code: 'rate_limited' });
    const body = limited.body as { suggestions: Array<{ text: string; factIds: string[] }> };
    expect(body.suggestions.length).toBeGreaterThanOrEqual(1);
    expect(Number(limited.headers['Retry-After'] ?? limited.headers['retry-after'])).toBeGreaterThanOrEqual(1);
  });

  it('限流窗口过后恢复（可配置窗口）', async () => {
    const { app } = await makeApp({
      env: { llmKey: '', rateLimitMax: 1, rateLimitWindowMs: 25 },
    });
    const request = sampleSimulateUserRequest();
    await postJson(app, '/api/simulate-user', request);
    const limited = await postJson(app, '/api/simulate-user', request);
    expect(limited.body).toMatchObject({ code: 'rate_limited' });
    await new Promise((resolve) => setTimeout(resolve, 40));
    const recovered = await postJson(app, '/api/simulate-user', request);
    expect(recovered.body).toMatchObject({ code: 'no_key' });
  });

  it('health 不受业务限流影响（永远 200）', async () => {
    const { app } = await makeApp({
      env: { llmKey: '', rateLimitMax: 1, rateLimitWindowMs: 60_000 },
    });
    await postJson(app, '/api/simulate-user', sampleSimulateUserRequest());
    await postJson(app, '/api/simulate-user', sampleSimulateUserRequest());
    const health = await app.fetch('/api/health');
    expect(health.status).toBe(200);
  });
});
