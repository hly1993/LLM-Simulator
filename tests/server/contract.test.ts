import {
  API_GOLDEN,
  LLM_FALLBACK_CODES,
  LEVEL_IDS,
  SimulateUserRequestSchema,
  SimulateUserResponseSchema,
  SuggestReplyRequestSchema,
  SuggestReplyResponseSchema,
  HealthResponseSchema,
  ApiErrorEnvelopeSchema,
} from '../../shared/api';
import { makeApp, postJson, sampleSimulateUserRequest, sampleSuggestReplyRequest } from './fixtures';

function sortedKeys(value: object): string[] {
  return Object.keys(value).sort();
}

describe('golden 契约：schema 能吃下规格 §12.3–§12.5 的示例 JSON', () => {
  it('health golden 通过 schema，字段名集合固定', () => {
    expect(HealthResponseSchema.safeParse(API_GOLDEN.health).success).toBe(true);
    expect(sortedKeys(API_GOLDEN.health)).toEqual([
      'capabilities',
      'limits',
      'llm',
      'ok',
      'service',
      'version',
    ]);
  });

  it('simulate-user 请求 / 成功 / 回退三份 golden 都通过 schema', () => {
    expect(SimulateUserRequestSchema.safeParse(API_GOLDEN.simulateUserRequest).success).toBe(true);
    expect(SimulateUserResponseSchema.safeParse(API_GOLDEN.simulateUserSuccess).success).toBe(true);
    expect(SimulateUserResponseSchema.safeParse(API_GOLDEN.simulateUserFallback).success).toBe(true);
    expect(sortedKeys(API_GOLDEN.simulateUserSuccess)).toEqual([
      'latencyMs',
      'model',
      'ok',
      'planId',
      'source',
      'text',
    ]);
    expect(sortedKeys(API_GOLDEN.simulateUserFallback)).toEqual([
      'code',
      'latencyMs',
      'ok',
      'planId',
      'source',
      'text',
    ]);
  });

  it('suggest-reply 请求 / 成功 / 回退三份 golden 都通过 schema', () => {
    expect(SuggestReplyRequestSchema.safeParse(API_GOLDEN.suggestReplyRequest).success).toBe(true);
    expect(SuggestReplyResponseSchema.safeParse(API_GOLDEN.suggestReplySuccess).success).toBe(true);
    expect(SuggestReplyResponseSchema.safeParse(API_GOLDEN.suggestReplyFallback).success).toBe(true);
    expect(sortedKeys(API_GOLDEN.suggestReplySuccess)).toEqual([
      'latencyMs',
      'model',
      'ok',
      'source',
      'suggestions',
    ]);
  });

  it('schema 的 .strict() 会拒绝多余字段', () => {
    expect(
      SimulateUserResponseSchema.safeParse({ ...API_GOLDEN.simulateUserSuccess, extra: 1 }).success,
    ).toBe(false);
    expect(
      SuggestReplyResponseSchema.safeParse({ ...API_GOLDEN.suggestReplySuccess, extra: 1 }).success,
    ).toBe(false);
    expect(
      SimulateUserResponseSchema.safeParse({ ...API_GOLDEN.simulateUserFallback, extra: 1 }).success,
    ).toBe(false);
    expect(
      SimulateUserRequestSchema.safeParse({ ...API_GOLDEN.simulateUserRequest, extra: 1 }).success,
    ).toBe(false);
    expect(
      SuggestReplyResponseSchema.safeParse({ ...API_GOLDEN.suggestReplyFallback, extra: 1 }).success,
    ).toBe(false);
  });
});

describe('golden 契约：实现返回的字段名/枚举与 golden 一致', () => {
  it('health 字段名集合与 golden 相同', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await app.fetch('/api/health');
    expect(sortedKeys(res.body as object)).toEqual(sortedKeys(API_GOLDEN.health));
    expect(sortedKeys((res.body as { llm: object }).llm)).toEqual(
      sortedKeys(API_GOLDEN.health.llm),
    );
    expect(sortedKeys((res.body as { limits: object }).limits)).toEqual(
      sortedKeys(API_GOLDEN.health.limits),
    );
    expect(sortedKeys((res.body as { capabilities: object }).capabilities)).toEqual(
      sortedKeys(API_GOLDEN.health.capabilities),
    );
  });

  it('无 key 的 simulate-user 回退字段集合 == golden 回退', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await postJson(app, '/api/simulate-user', sampleSimulateUserRequest());
    expect(sortedKeys(res.body as object)).toEqual(sortedKeys(API_GOLDEN.simulateUserFallback));
    expect((res.body as { source: string }).source).toBe('fallback');
  });

  it('成功响应字段集合 == golden 成功（不含 attempts 等内部字段）', async () => {
    const { app } = await makeApp({
      env: { llmKey: 'sk-test-123' },
      fetchSpecs: [{ kind: 'chat', content: JSON.stringify({ text: '好的，我这边还在等。' }) }],
    });
    const res = await postJson(app, '/api/simulate-user', sampleSimulateUserRequest());
    expect(sortedKeys(res.body as object)).toEqual(sortedKeys(API_GOLDEN.simulateUserSuccess));
    expect((res.body as { source: string }).source).toBe('llm');
  });

  it('suggest-reply 回退字段集合 == golden 回退', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await postJson(app, '/api/suggest-reply', sampleSuggestReplyRequest());
    expect(sortedKeys(res.body as object)).toEqual(sortedKeys(API_GOLDEN.suggestReplyFallback));
    expect((res.body as { source: string }).source).toBe('fallback');
  });

  it('fallback 枚举值集合与契约一致', () => {
    expect([...LLM_FALLBACK_CODES].sort()).toEqual(
      ['bad_request', 'invalid_output', 'no_key', 'rate_limited', 'timeout', 'upstream_error'].sort(),
    );
    expect(API_GOLDEN.simulateUserFallback.code).toBe('no_key');
    expect(API_GOLDEN.simulateUserFallback.source).toBe('fallback');
    expect(API_GOLDEN.simulateUserSuccess.source).toBe('llm');
    expect([...LEVEL_IDS]).toEqual([
      'level-1',
      'level-2',
      'level-3',
      'level-4',
      'level-5',
      'level-6',
      'sandbox',
    ]);
  });

  it('错误信封通过 schema，且 code 是固定集合', async () => {
    const { app } = await makeApp({ env: { llmKey: '' } });
    const res = await app.fetch('/api/nope');
    expect(ApiErrorEnvelopeSchema.safeParse(res.body).success).toBe(true);
    const body = res.body as { ok: boolean; code: string; message: string };
    expect(body.ok).toBe(false);
    expect(body.code).toBe('not_found');
    expect(body.message).toMatch(/[\u4e00-\u9fa5]/);
  });
});
