import { API_GOLDEN, HealthResponseSchema } from '../../shared/api';
import { makeApp } from './fixtures';

describe('GET /api/health 契约（规格 §12.3）', () => {
  it('无 key：enabled=false / mode=fallback，其余字段与 golden 一致', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await app.fetch('/api/health');
    expect(res.status).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(HealthResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      ok: true,
      service: 'agent-internals-llm',
      version: '2.0.0',
      llm: { enabled: false, mode: 'fallback', model: 'deepseek-chat' },
      capabilities: { simulateUser: true, suggestReply: true, debrief: false },
    });
    expect(Object.keys(body).sort()).toEqual(Object.keys(API_GOLDEN.health).sort());
  });

  it('有 key：enabled=true / mode=live，且响应体不含 key 与完整 base URL', async () => {
    const key = 'sk-test-health-key';
    const { app } = await makeApp({
      env: { llmKey: key, llmBaseUrl: `https://api.example.invalid/v1?token=${key}` },
    });
    const res = await app.fetch('/api/health');
    const body = res.body as {
      llm: { enabled: boolean; mode: string; baseHost: string };
      limits: { maxInputChars: number; maxOutputTokens: number; rateLimitPerMin: number };
    };
    expect(body.llm.enabled).toBe(true);
    expect(body.llm.mode).toBe('live');
    expect(body.llm.baseHost).toBe('api.example.invalid');
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain(key);
    expect(serialized).not.toContain('/v1');
    expect(serialized).not.toContain('token=');
    expect(HealthResponseSchema.safeParse(body).success).toBe(true);
  });

  it('base URL 非法时 baseHost 为空字符串（不抛错、不回显原文）', async () => {
    const { app } = await makeApp({ env: { llmKey: '', llmBaseUrl: '不是 URL' } });
    const res = await app.fetch('/api/health');
    expect((res.body as { llm: { baseHost: string } }).llm.baseHost).toBe('');
    expect(JSON.stringify(res.body)).not.toContain('不是 URL');
  });

  it('limits 反映 env 配置；rateLimitPerMin 按窗口归一化', async () => {
    const { app } = await makeApp({
      env: {
        llmKey: '',
        maxInputChars: 4321,
        maxOutputTokens: 321,
        rateLimitMax: 5,
        rateLimitWindowMs: 2000,
      },
    });
    const res = await app.fetch('/api/health');
    const body = res.body as {
      limits: { maxInputChars: number; maxOutputTokens: number; rateLimitPerMin: number };
    };
    expect(body.limits.maxInputChars).toBe(4321);
    expect(body.limits.maxOutputTokens).toBe(321);
    expect(body.limits.rateLimitPerMin).toBe(150);
    expect(HealthResponseSchema.safeParse(res.body).success).toBe(true);
  });

  it('health 永远 200：即使上游完全不可用也不受影响', async () => {
    const { app, fake } = await makeApp({ env: { llmKey: 'sk-test-health-key' } });
    const res = await app.fetch('/api/health');
    expect(res.status).toBe(200);
    expect(fake.calls).toHaveLength(0);
  });
});
