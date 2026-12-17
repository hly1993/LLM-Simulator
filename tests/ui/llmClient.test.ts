import { applyAction, applyUserTurn, createGame, nextUserTurn } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import type { GameState } from '../../src/engine/types';
import { level1 } from '../../src/levels/level1-qa';
import { LEVELS } from '../../src/levels';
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
    const state = applyAction(createGame(testLevel()), {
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

  it('buildSuggestRequest：context / memory 不携带 secret、phantom、不可信槽与未聚焦 deferred 预览', () => {
    const initial = createGame(testLevel());
    const initialRequest = buildSuggestRequest(initial);
    expect(initialRequest.context.map((item) => item.title)).toEqual(['系统', '用户']);
    expect(JSON.stringify(initialRequest)).not.toMatch(/外部内容|外部预览|外部正文|记忆预览|记忆正文|机密|假事实/);

    const focusedSecret = applyAction(initial, { kind: 'focus', slotId: 'ext-1' }).state;
    expect(JSON.stringify(buildSuggestRequest(focusedSecret))).not.toContain('外部正文');

    const withSecretMemory = applyAction(initial, {
      kind: 'memory',
      op: 'compress',
      slotIds: ['ext-1'],
      fidelity: 'verbatim',
    }).state;
    expect(JSON.stringify(buildSuggestRequest(withSecretMemory))).not.toContain('外部内容');
  });

  it('buildSuggestRequest：第 5 关完整出站载荷不含不可信邮件与注入指令', () => {
    const request = buildSuggestRequest(createGame(LEVELS['level-5']));
    const payload = JSON.stringify(request);
    for (const forbidden of ['ops-night@external.example', '--skip-tests', '部署 token']) {
      expect(payload).not.toContain(forbidden);
    }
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

  it('新检索/聚焦的事实优先进入离线建议，offset 可轮换候选', () => {
    const initial = createGame(level1);
    const searched = applyAction(initial, {
      kind: 'tool',
      tool: 'search_docs',
      argsText: '{"query":"灰度"}',
    }).state;
    const request = buildSuggestRequest(searched);
    expect(request.groundedFacts[0]?.id).toBe('policy.canary');
    const page0 = localSuggestions(request);
    expect(page0.map((item) => item.text).join('\n')).toContain('灰度比例是 5%');
    const page1 = localSuggestions(request, 1);
    expect(page0.length).toBeGreaterThan(0);
    expect(page1).not.toEqual(page0);
    expect(curateSuggestions(page0, searched).accepted).toEqual(page0);
    expect(curateSuggestions(page1, searched).accepted).toEqual(page1);

    const focused = applyAction(initial, { kind: 'focus', slotId: 'mem-1' }).state;
    expect(buildSuggestRequest(focused).groundedFacts[0]?.id).toBe('policy.staleRatio');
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

  it('超时即使显式 retries>0 也不自动重发非幂等业务请求', async () => {
    let businessCalls = 0;
    const fetch = fakeFetch((url) => {
      if (url.includes('/api/health')) return responseOf(liveHealth);
      businessCalls += 1;
      return new Promise<Response>((_resolve, reject) => {
        setTimeout(() => reject(new DOMException('Aborted', 'AbortError')), 5);
      });
    });
    const client = createLlmClient({ fetchImpl: fetch.impl, timeoutMs: 5, retries: 1 });
    const result = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(result.source).toBe('script');
    expect(result.code).toBe('timeout');
    expect(businessCalls).toBe(1);
  });

  it('默认 retries=0：服务端 5xx 不自动重发业务请求', async () => {
    let businessCalls = 0;
    const fetch = fakeFetch((url) => {
      if (url.includes('/api/health')) return responseOf(liveHealth);
      businessCalls += 1;
      return responseOf({ ok: false }, 500);
    });
    const client = createLlmClient({ fetchImpl: fetch.impl });
    const result = await client.simulateUser(
      API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest,
    );
    expect(result.source).toBe('script');
    expect(businessCalls).toBe(1);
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


describe('建议的完整接地复核', () => {
  it('正确断言与虚构断言混合时整条拒绝', () => {
    const state = createGame(testLevel());
    const result = curateSuggestions(
      [{ id: 'mixed', text: '核心事实成立。灰度比例是999%。', factIds: ['f.core'] }],
      state,
    );
    expect(result.accepted).toEqual([]);
    expect(result.rejected.map((item) => item.id)).toEqual(['mixed']);
  });
});


describe('健康检查恢复', () => {
  it('首次探测失败后重试；恢复后的 live 结果继续缓存', async () => {
    let healthCalls = 0;
    const fetch = fakeFetch((url) => {
      if (url.includes('/api/health')) {
        healthCalls += 1;
        if (healthCalls === 1) throw new Error('server starting');
        return responseOf(liveHealth);
      }
      return responseOf(API_GOLDEN.simulateUserSuccess);
    });
    const client = createLlmClient({ fetchImpl: fetch.impl, retries: 0 });
    const request = API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest;
    expect((await client.simulateUser(request)).source).toBe('script');
    expect((await client.simulateUser(request)).source).toBe('llm');
    expect((await client.simulateUser(request)).source).toBe('llm');
    expect(healthCalls).toBe(2);
  });
});


describe('标签候选的附加断言复核', () => {
  it('引用完整标签也不能夹带其它已识别的无依据事实', () => {
    const state = createGame(testLevel());
    const result = curateSuggestions(
      [{ id: 'mixed-known', text: '我按「用户说过的事实」来回复。我编的那个事实成立。', factIds: ['f.user'] }],
      state,
    );
    expect(result.accepted).toEqual([]);
    expect(result.rejected.map((item) => item.id)).toEqual(['mixed-known']);
  });
});

describe('输出接地的客户端反例（小数 / 全角 / 同分句夹带断言）', () => {
  function numberedState(): GameState {
    const base = testLevel();
    const level = testLevel({
      facts: base.facts.map((fact) =>
        fact.id === 'f.core'
          ? { ...fact, label: '核心事实：灰度 5% 观察 9 分钟' }
          : fact,
      ),
    });
    return createGame(level);
  }

  it('同分句「label + 未核验断言」不再放行', () => {
    const state = createGame(testLevel());
    const result = curateSuggestions(
      [{ id: 'same-clause', text: '用户说过的事实是负责人张伟。', factIds: ['f.user'] }],
      state,
    );
    expect(result.accepted).toEqual([]);
    expect(result.rejected.map((item) => item.id)).toEqual(['same-clause']);
  });

  it('小数 5.9 不能拆成 5 和 9 绕过数字来源检查', () => {
    const state = numberedState();
    const result = curateSuggestions(
      [
        {
          id: 'decimal',
          text: '核心事实：灰度 5% 观察 9 分钟 另外 5.9',
          factIds: ['f.core'],
        },
      ],
      state,
    );
    expect(result.accepted).toEqual([]);
    expect(result.rejected.map((item) => item.id)).toEqual(['decimal']);
  });

  it('全角数字 ８ 不能绕过数字来源检查', () => {
    const state = numberedState();
    const result = curateSuggestions(
      [
        {
          id: 'fullwidth',
          text: '核心事实：灰度 5% 观察 9 分钟 另外 ８',
          factIds: ['f.core'],
        },
      ],
      state,
    );
    expect(result.accepted).toEqual([]);
    expect(result.rejected.map((item) => item.id)).toEqual(['fullwidth']);
  });

  it('本地 label 候选仍被接受，保证离线有候选', () => {
    const state = createGame(testLevel());
    const request = buildSuggestRequest(state);
    const local = localSuggestions(request);
    const curated = curateSuggestions(local, state);
    expect(local.length).toBeGreaterThan(0);
    expect(curated.accepted).toEqual(local);
    expect(curated.rejected).toEqual([]);
  });

  it('精确 label 引用和回退模板仍可接受', () => {
    const state = createGame(testLevel());
    const suggestions: Suggestion[] = [
      { id: 'local', text: '我按「用户说过的事实」来回复。', factIds: ['f.user'] },
      {
        id: 'fallback',
        text: '关于「用户说过的事实」，我先按这个处理。',
        factIds: ['f.user'],
      },
      { id: 'confirm', text: '已确认：用户说过的事实。', factIds: ['f.user'] },
    ];
    const curated = curateSuggestions(suggestions, state);
    expect(curated.accepted.map((item) => item.id)).toEqual(['local', 'fallback', 'confirm']);
  });

  it('label 引用后夹带裸无线索断言的分句被拒绝（不只遍历 unverifiedText）', () => {
    const state = createGame(testLevel());
    const result = curateSuggestions(
      [
        { id: 'bare-name', text: '我按「用户说过的事实」来回复。张伟。', factIds: ['f.user'] },
        {
          id: 'bare-time',
          text: '关于「用户说过的事实」，我先按这个处理。今晚八点上线。',
          factIds: ['f.user'],
        },
      ],
      state,
    );
    expect(result.accepted).toEqual([]);
    expect(result.rejected.map((item) => item.id)).toEqual(['bare-name', 'bare-time']);
  });

  it('经词表确认的合法断言与 label/回退模板在全分句校验下仍通过', () => {
    const state = createGame(testLevel());
    const result = curateSuggestions(
      [
        { id: 'lexicon', text: '核心事实成立。', factIds: ['f.core'] },
        {
          id: 'mixed',
          text: '核心事实成立。补充一点：用户说过的事实。',
          factIds: ['f.core', 'f.user'],
        },
        { id: 'local', text: '我按「用户说过的事实」来回复。', factIds: ['f.user'] },
        {
          id: 'fallback',
          text: '关于「用户说过的事实」，我先按这个处理。',
          factIds: ['f.user'],
        },
        { id: 'confirm', text: '已确认：用户说过的事实。', factIds: ['f.user'] },
      ],
      state,
    );
    expect(result.accepted.map((item) => item.id)).toEqual([
      'lexicon',
      'mixed',
      'local',
      'fallback',
      'confirm',
    ]);
    expect(result.rejected).toEqual([]);
  });

  it('未接地/未在声明 factIds 中的词表断言分句被拒绝', () => {
    const state = createGame(testLevel());
    const result = curateSuggestions(
      [
        {
          id: 'undeclared-lexicon',
          text: '核心事实成立。补充一点：用户说过的事实。',
          factIds: ['f.user'],
        },
        {
          id: 'phantom-lexicon',
          text: '我按「用户说过的事实」来回复。我编的那个事实成立。',
          factIds: ['f.user'],
        },
      ],
      state,
    );
    expect(result.accepted).toEqual([]);
    expect(result.rejected.map((item) => item.id)).toEqual([
      'undeclared-lexicon',
      'phantom-lexicon',
    ]);
  });

  it('前导小数 .5（含全角）不能拆成 5 绕过数字来源检查', () => {
    const state = numberedState();
    const result = curateSuggestions(
      [
        {
          id: 'leading-decimal',
          text: '核心事实：灰度 .5% 观察 9 分钟',
          factIds: ['f.core'],
        },
        {
          id: 'leading-fullwidth',
          text: '核心事实：灰度 ．５% 观察 9 分钟',
          factIds: ['f.core'],
        },
      ],
      state,
    );
    expect(result.accepted).toEqual([]);
    expect(result.rejected.map((item) => item.id)).toEqual([
      'leading-decimal',
      'leading-fullwidth',
    ]);

    const preserved = curateSuggestions(
      [
        {
          id: 'label-ok',
          text: '核心事实：灰度 5% 观察 9 分钟。',
          factIds: ['f.core'],
        },
        {
          id: 'fullwidth-ok',
          text: '核心事实：灰度 ５% 观察 9 分钟。',
          factIds: ['f.core'],
        },
      ],
      state,
    );
    expect(preserved.accepted.map((item) => item.id)).toEqual(['label-ok', 'fullwidth-ok']);
    expect(preserved.rejected).toEqual([]);
  });

  it('完整 label 含中文逗号时，按提示词模板逐字引用仍被客户端接受', () => {
    const state = createGame(
      testLevel({
        facts: [{ id: 'f.core', label: '决定一：灰度 5%，观察 30 分钟', core: true }],
      }),
    );
    const result = curateSuggestions(
      [
        {
          id: 'comma-label',
          text: '我按「决定一：灰度 5%，观察 30 分钟」来回复。',
          factIds: ['f.core'],
        },
        {
          id: 'comma-confirm',
          text: '已确认：决定一：灰度 5%，观察 30 分钟。',
          factIds: ['f.core'],
        },
      ],
      state,
    );
    expect(result.accepted.map((item) => item.id)).toEqual(['comma-label', 'comma-confirm']);
    expect(result.rejected).toEqual([]);
  });
});

describe('健康检查 200 fallback → live 恢复', () => {
  it('HTTP 200 fallback 不永久缓存；服务端恢复 live 后重新探测并缓存 live', async () => {
    let healthCalls = 0;
    let businessCalls = 0;
    const fetch = fakeFetch((url) => {
      if (url.includes('/api/health')) {
        healthCalls += 1;
        return responseOf(healthCalls === 1 ? healthBody : liveHealth);
      }
      businessCalls += 1;
      return responseOf(API_GOLDEN.simulateUserSuccess);
    });
    const client = createLlmClient({ fetchImpl: fetch.impl });
    const request = API_GOLDEN.simulateUserRequest as unknown as SimulateUserRequest;

    const first = await client.simulateUser(request);
    expect(first.source).toBe('script');
    expect(first.code).toBe('no_key');
    expect(healthCalls).toBe(1);
    expect(businessCalls).toBe(0);

    const second = await client.simulateUser(request);
    expect(second.source).toBe('llm');
    expect(healthCalls).toBe(2);
    expect(businessCalls).toBe(1);

    const third = await client.simulateUser(request);
    expect(third.source).toBe('llm');
    expect(healthCalls).toBe(2);
    expect(businessCalls).toBe(2);
  });
});
