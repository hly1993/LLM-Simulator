import { afterEach, vi } from 'vitest';
import { createApp } from '../../server/http';
import type { AppEnv } from '../../server/env';
import {
  SimulateUserResponseSchema,
  SuggestReplyResponseSchema,
  HealthResponseSchema,
} from '../../shared/api';
import { postJson, sampleSimulateUserRequest, sampleSuggestReplyRequest } from './fixtures';

/**
 * 不联网硬保证（规格 §12.10 / §16.4）：
 * 把全局 fetch 换成「一调用就抛错」的桩，所有端点仍必须返回合法回退且不抛错。
 */
describe('全局 fetch 不可用时的离线保证', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function offlineApp(envOverrides: Partial<AppEnv> = {}) {
    vi.stubGlobal('fetch', () => {
      throw new Error('network disabled in tests');
    });
    return createApp({
      env: { llmKey: 'sk-test-offline', logLevel: 'silent', ...envOverrides },
      rootDir: process.cwd(),
    });
  }

  it('health 不依赖网络，仍返回 200 契约形状', async () => {
    const app = offlineApp();
    const res = await app.fetch('/api/health');
    expect(res.status).toBe(200);
    expect(HealthResponseSchema.safeParse(res.body).success).toBe(true);
  });

  it('simulate-user：网络抛错 → 200 + upstream_error 回退，文本是脚本台词', async () => {
    const app = offlineApp();
    const request = sampleSimulateUserRequest();
    const res = await postJson(app, '/api/simulate-user', request);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: false,
      source: 'fallback',
      code: 'upstream_error',
      planId: request.plan.id,
      text: request.plan.fallbackText,
    });
    expect(SimulateUserResponseSchema.safeParse(res.body).success).toBe(true);
  });

  it('suggest-reply：网络抛错 → 200 + 回退建议，仍满足接地要求', async () => {
    const app = offlineApp();
    const request = sampleSuggestReplyRequest();
    const res = await postJson(app, '/api/suggest-reply', request);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: false, source: 'fallback', code: 'upstream_error' });
    expect(SuggestReplyResponseSchema.safeParse(res.body).success).toBe(true);
    const allowed = new Set(request.groundedFacts.map((fact) => fact.id));
    for (const suggestion of (res.body as { suggestions: Array<{ factIds: string[] }> }).suggestions) {
      expect(suggestion.factIds.every((id) => allowed.has(id))).toBe(true);
    }
  });

  it('无 key 时连网络桩都不会被调用（直接回退）', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (...args: unknown[]) => {
      calls.push(JSON.stringify(args));
      throw new Error('network disabled in tests');
    });
    const app = createApp({ env: { llmKey: '', logLevel: 'silent' } });
    await postJson(app, '/api/simulate-user', sampleSimulateUserRequest());
    await postJson(app, '/api/suggest-reply', sampleSuggestReplyRequest());
    expect(calls).toHaveLength(0);
  });

  it('请求不合法时也不会尝试联网', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (...args: unknown[]) => {
      calls.push(JSON.stringify(args));
      throw new Error('network disabled in tests');
    });
    const app = createApp({ env: { llmKey: 'sk-test-offline', logLevel: 'silent' } });
    const res = await postJson(app, '/api/simulate-user', { sessionId: 'run-1' });
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('debrief 未启用：离线也不抛错，返回 501', async () => {
    const app = offlineApp();
    const res = await postJson(app, '/api/debrief', {
      sessionId: 'run-1',
      levelId: 'level-1',
      passed: false,
      metrics: [],
    });
    expect(res.status).toBe(501);
    expect(res.body).toMatchObject({ ok: false, code: 'not_implemented' });
  });
});
