import {
  API_GOLDEN,
  LLM_FALLBACK_CODES,
  parseHealthResponse,
  parseSimulateUserResponse,
  parseSuggestReplyResponse,
} from '../../src/llm/contract';

describe('客户端契约镜像（golden JSON，规格 §16.5）', () => {
  it('health golden 可解析，且拒绝多余/缺失字段', () => {
    expect(parseHealthResponse(API_GOLDEN.health)).not.toBeNull();
    expect(parseHealthResponse({ ...API_GOLDEN.health, extra: 1 })).toBeNull();
    const missing = { ...API_GOLDEN.health } as Record<string, unknown>;
    delete missing.limits;
    expect(parseHealthResponse(missing)).toBeNull();
    expect(
      parseHealthResponse({
        ...API_GOLDEN.health,
        llm: { ...API_GOLDEN.health.llm, mode: 'offline' },
      }),
    ).toBeNull();
  });

  it('simulate-user 成功/回退 golden 可解析，多余字段被拒绝', () => {
    expect(parseSimulateUserResponse(API_GOLDEN.simulateUserSuccess)).not.toBeNull();
    expect(parseSimulateUserResponse(API_GOLDEN.simulateUserFallback)).not.toBeNull();
    expect(parseSimulateUserResponse({ ...API_GOLDEN.simulateUserSuccess, extra: 1 })).toBeNull();
    expect(
      parseSimulateUserResponse({ ...API_GOLDEN.simulateUserFallback, code: 'mystery' }),
    ).toBeNull();
  });

  it('suggest-reply 成功/回退 golden 可解析', () => {
    const success = parseSuggestReplyResponse(API_GOLDEN.suggestReplySuccess);
    expect(success?.ok).toBe(true);
    if (success?.ok) expect(success.suggestions).toHaveLength(2);
    const fallback = parseSuggestReplyResponse(API_GOLDEN.suggestReplyFallback);
    expect(fallback?.ok).toBe(false);
    expect(
      parseSuggestReplyResponse({
        ...API_GOLDEN.suggestReplySuccess,
        suggestions: [{ id: 's1', text: '缺少 factIds' }],
      }),
    ).toBeNull();
  });

  it('请求 golden 的字段名与规格一致（DTO 形状）', () => {
    expect(Object.keys(API_GOLDEN.simulateUserRequest).sort()).toEqual([
      'constraints',
      'facts',
      'levelId',
      'persona',
      'plan',
      'sessionId',
      'transcript',
    ]);
    expect(Object.keys(API_GOLDEN.suggestReplyRequest).sort()).toEqual([
      'constraints',
      'context',
      'draft',
      'groundedFacts',
      'levelId',
      'memory',
      'request',
      'sessionId',
    ]);
    expect(LLM_FALLBACK_CODES).toEqual([
      'no_key',
      'timeout',
      'rate_limited',
      'invalid_output',
      'upstream_error',
      'bad_request',
    ]);
  });
});
