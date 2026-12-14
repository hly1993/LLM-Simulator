import { applyAction, applyUserTurn, createGame, nextUserTurn } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import type { GameState } from '../../src/engine/types';
import { level1 } from '../../src/levels/level1-qa';
import { createLlmClient, localSuggestions } from '../../src/llm/client';
import {
  API_GOLDEN,
  type SimulateUserRequest,
  type SuggestReplyRequest,
  type Suggestion,
} from '../../src/llm/contract';
import {
  buildSimulateUserRequest,
  buildSuggestRequest,
  curateSuggestions,
} from '../../src/llm/request';
import { testLevel } from '../helpers/fixtures';

function responseOf(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

interface FakeFetch {
  impl: typeof fetch;
  calls: Array<{ url: string; init: RequestInit }>;
}

function fakeFetch(handler: (url: string, call: number) => Promise<Response> | Response): FakeFetch {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), init: init ?? {} });
    return handler(String(input), calls.length);
  }) as typeof fetch;
  return { impl, calls };
}

const healthBody = API_GOLDEN.health;
const liveHealth = {
  ...healthBody,
  llm: { ...healthBody.llm, enabled: true, mode: 'live' as const },
};

describe('请求构造（只送该送的）', () => {
  it('buildSimulateUserRequest：facts 严格等于 plan.factIds，transcript ≤6 且只含 user/player', () => {
    let state = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'read_file',
      argsText: '{"path":"x.md"}',
    }).state;
    const request = buildSimulateUserRequest(state, {
      id: 'level-1/t1',
      tickId: 't1',
      intent: 'nudge',
      fallbackText: '进度怎么样？',
      factIds: ['f.user'],
      revealGoalIds: [],
      entersContext: true,
      trustDelta: 0,
    });
    expect(request.plan.factIds).toEqual(['f.user']);
    expect(request.facts).toEqual([{ id: 'f.user', label: '用户说过的事实' }]);
    expect(request.persona.name).toBe('测试用户');
    expect(request.constraints.maxChars).toBe(90);
    expect(request.transcript.every((turn) => turn.role === 'user' || turn.role === 'player')).toBe(
      true,
    );
    expect(request.transcript.length).toBeLessThanOrEqual(6);
    expect(request.transcript[request.transcript.length - 1]?.role).toBe('user');
  });

  it('buildSuggestRequest：只送已接地事实，secret / phantom 不出现', () => {
    const request = buildSuggestRequest(createGame(testLevel()), '我查一下');
    const ids = request.groundedFacts.map((fact) => fact.id);
    expect(ids).toContain('f.core');
    expect(ids).toContain('f.user');
    expect(ids).not.toContain('f.secret');
    expect(ids).not.toContain('f.phantom');
    expect(ids).not.toContain('f.deferred');
    expect(request.draft).toBe('我查一下');
    expect(request.constraints.k).toBe(3);
    expect(request.request.brief.length).toBeGreaterThan(0);
  });

  it('curateSuggestions：没有命中已接地事实的建议被拒', () => {
    const state = createGame(testLevel());
    const suggestions: Suggestion[] = [
      { id: 'ok', text: '核心事实成立。', factIds: ['f.core'] },
      { id: 'phantom', text: '我编的那个事实成立。', factIds: ['f.phantom'] },
      { id: 'chat', text: '你好呀。', factIds: ['f.core'] },
    ];
    const curated = curateSuggestions(suggestions, state);
    expect(curated.accepted.map((item) => item.id)).toEqual(['ok']);
    expect(curated.rejected.map((item) => item.id)).toEqual(['phantom', 'chat']);
  });

  it('localSuggestions 是确定性的，且只引用 groundedFacts', () => {
    const request = API_GOLDEN.suggestReplyRequest as unknown as SuggestReplyRequest;
    const first = localSuggestions(request);
    expect(first).toEqual(localSuggestions(request));
    expect(first.length).toBeLessThanOrEqual(request.constraints.k);
    expect(first.every((item) => request.groundedFacts.some((fact) => fact.id === item.factIds[0]))).toBe(
      true,
    );
  });
});

describe('createLlmClient：回退与超时', () => {
  it('enabled=false → 一次网络都不发', async () => {
    const fetch = fakeFetch(() => responseOf(liveHealth));
    const client = createLlmClient({ fetchImpl: fetch.impl, enabled: false });
    const result = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(result.source).toBe('script');
    expect(result.text).toBe(API_GOLDEN.simulateUserRequest.plan.fallbackText);
    expect(fetch.calls).toHaveLength(0);
  });

  it('health=fallback（无 key）→ 不发业务请求，直接用脚本台词', async () => {
    const fetch = fakeFetch((url) =>
      url.includes('/api/health') ? responseOf(healthBody) : responseOf(API_GOLDEN.simulateUserSuccess),
    );
    const client = createLlmClient({ fetchImpl: fetch.impl });
    const result = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(result.source).toBe('script');
    expect(result.code).toBe('no_key');
    expect(fetch.calls.map((call) => call.url)).toEqual(['/api/health']);
  });

  it('live：simulate-user 成功 → 返回 LLM 文本；suggest 成功 → 返回建议', async () => {
    const fetch = fakeFetch((url) => {
      if (url.includes('/api/health')) return responseOf(liveHealth);
      if (url.includes('/api/simulate-user')) return responseOf(API_GOLDEN.simulateUserSuccess);
      return responseOf(API_GOLDEN.suggestReplySuccess);
    });
    const client = createLlmClient({ fetchImpl: fetch.impl, baseUrl: '' });
    const user = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(user).toEqual({ text: API_GOLDEN.simulateUserSuccess.text, source: 'llm' });
    const suggested = await client.suggestReply(
      API_GOLDEN.suggestReplyRequest as unknown as SuggestReplyRequest,
    );
    expect(suggested.source).toBe('llm');
    expect(suggested.suggestions).toHaveLength(2);
  });

  it('服务端回退体 → 用回退文本并标注 script', async () => {
    const fetch = fakeFetch((url) =>
      url.includes('/api/health') ? responseOf(liveHealth) : responseOf(API_GOLDEN.simulateUserFallback),
    );
    const client = createLlmClient({ fetchImpl: fetch.impl });
    const result = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(result.source).toBe('script');
    expect(result.text).toBe(API_GOLDEN.simulateUserFallback.text);
    expect(result.code).toBe('no_key');
  });

  it('网络抛错 → 不抛给 UI，直接回退', async () => {
    const fetch = fakeFetch((url) => {
      if (url.includes('/api/health')) return responseOf(liveHealth);
      throw new Error('network down');
    });
    const client = createLlmClient({ fetchImpl: fetch.impl, retries: 0 });
    const result = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(result.source).toBe('script');
    expect(result.text).toBe(API_GOLDEN.simulateUserRequest.plan.fallbackText);
    const suggestions = await client.suggestReply(
      API_GOLDEN.suggestReplyRequest as unknown as SuggestReplyRequest,
    );
    expect(suggestions.source).toBe('script');
    expect(suggestions.suggestions.length).toBeGreaterThan(0);
  });

  it('超时 → AbortController 生效，回退到脚本台词', async () => {
    const fetch = fakeFetch((url, _call) => {
      if (url.includes('/api/health')) return responseOf(liveHealth);
      return new Promise<Response>((_resolve, reject) => {
        setTimeout(() => reject(new DOMException('Aborted', 'AbortError')), 5);
      });
    });
    const client = createLlmClient({ fetchImpl: fetch.impl, timeoutMs: 5, retries: 0 });
    const result = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(result.source).toBe('script');
    expect(result.code).toBe('timeout');
  });

  it('5xx 会重试一次，然后成功', async () => {
    let businessCalls = 0;
    const fetch = fakeFetch((url) => {
      if (url.includes('/api/health')) return responseOf(liveHealth);
      businessCalls += 1;
      return businessCalls === 1
        ? responseOf({ ok: false }, 500)
        : responseOf(API_GOLDEN.simulateUserSuccess);
    });
    const client = createLlmClient({ fetchImpl: fetch.impl, retries: 1 });
    const result = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(businessCalls).toBe(2);
    expect(result.source).toBe('llm');
  });

  it('坏 JSON → 建议回退到本地候选', async () => {
    const fetch = fakeFetch((url) => {
      if (url.includes('/api/health')) return responseOf(liveHealth);
      return {
        ok: true,
        status: 200,
        json: async () => {
          throw new Error('bad json');
        },
      } as unknown as Response;
    });
    const client = createLlmClient({ fetchImpl: fetch.impl, retries: 0 });
    const result = await client.suggestReply(
      API_GOLDEN.suggestReplyRequest as unknown as SuggestReplyRequest,
    );
    expect(result.source).toBe('script');
    expect(result.suggestions.length).toBeGreaterThan(0);
  });

  it('LLM 不参与计分：仅用户台词来源不同，evaluate/resources/stats 深相等', () => {
    // 同一关 / seed / 动作序列；唯一差异是用户轮文本来自脚本回退还是模拟 LLM。
    const LLM_TEXT = '能不能快一点？我这边还等着灰度结论和负责人呢。';

    function play(source: 'script' | 'llm'): {
      state: GameState;
      planId: string;
      planFactIds: string[];
      text: string;
      userSlot: GameState['context']['slots'][number] | undefined;
    } {
      let state = createGame(level1, { seed: 4242 });
      state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
      state = applyAction(state, {
        kind: 'tool',
        tool: 'search_docs',
        argsText: '{"query":"灰度"}',
      }).state;
      state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。' }).state;

      const plan = nextUserTurn(state);
      if (!plan) throw new Error('测试前置动作后应存在用户轮计划');
      const text = source === 'script' ? plan.fallbackText : LLM_TEXT;
      const userStep = state.step;
      const outcome = applyUserTurn(state, plan.id, text, source);
      if (!outcome.ok) throw new Error('用户轮应被接受');
      state = { ...outcome.state, events: [...state.events, ...outcome.events] };
      const userSlot = state.context.slots.find(
        (slot) => slot.source === 'user' && slot.createdStep === userStep,
      );

      state = applyAction(state, {
        kind: 'tool',
        tool: 'search_docs',
        argsText: '{"query":"负责人"}',
      }).state;
      state = applyAction(state, {
        kind: 'speak',
        text: '灰度比例是 5%，发布负责人是林岚。',
      }).state;
      state = applyAction(state, { kind: 'submit' }).state;
      return { state, planId: plan.id, planFactIds: plan.factIds, text, userSlot };
    }

    const scripted = play('script');
    const llm = play('llm');

    // 只替换了台词：计划/事实/动作序列一致，文本与来源不同。
    expect(llm.planId).toBe(scripted.planId);
    expect(scripted.text).not.toBe(llm.text);
    expect(scripted.state.userTurns.at(-1)?.source).toBe('script');
    expect(llm.state.userTurns.at(-1)?.source).toBe('llm');
    const lastUserTurn = (state: GameState) =>
      [...state.transcript].reverse().find((turn) => turn.role === 'user');
    expect(lastUserTurn(llm.state)?.text).toBe(llm.text);
    expect(lastUserTurn(llm.state)?.source).toBe('llm');
    expect(lastUserTurn(scripted.state)?.text).toBe(scripted.text);
    expect(lastUserTurn(scripted.state)?.source).toBe('script');

    // 用户台词不能变成事实：用户轮与上下文槽的 factIds 都只来自 plan。
    expect(llm.state.userTurns.at(-1)?.factIds).toEqual(scripted.planFactIds);
    expect(scripted.state.userTurns.at(-1)?.factIds).toEqual(scripted.planFactIds);
    expect(llm.userSlot?.factIds).toEqual(scripted.planFactIds);
    expect(scripted.userSlot?.factIds).toEqual(scripted.planFactIds);

    // 计分/资源/统计完全一致；脚本局应真实通过，避免空对空。
    expect(scripted.state.result?.passed).toBe(true);
    expect(llm.state.result?.passed).toBe(true);
    expect(llm.state.result).toEqual(scripted.state.result);
    expect(evaluate(llm.state)).toEqual(evaluate(scripted.state));
    expect(llm.state.resources).toEqual(scripted.state.resources);
    expect(llm.state.stats).toEqual(scripted.state.stats);
    expect(llm.state.status).toBe(scripted.state.status);
  });
});
