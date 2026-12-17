/**
 * t4 独立验证 · 客户端 LLM 层（契约镜像 / 回退 / 建议接地 / 无泄漏）
 * 运行：npx tsx .superpowers/sdd/agent-internals-v2/verify/client.ts
 */
import { createLlmClient, localSuggestions } from '../../../../src/llm/client';
import { buildSimulateUserRequest, buildSuggestRequest, curateSuggestions } from '../../../../src/llm/request';
import type { SimulateUserRequest, SuggestReplyRequest, Suggestion } from '../../../../src/llm/contract';
import { createGame, applyActionAndWorld } from '../../../../src/engine/engine';
import { nextUserTurn } from '../../../../src/engine/userPolicy';
import { LEVELS } from '../../../../src/levels/index';
import type { GameState } from '../../../../src/engine/types';

type Check = { id: string; ok: boolean; detail: string };
const checks: Check[] = [];
function ck(id: string, ok: boolean, detail = ''): void {
  checks.push({ id, ok, detail });
}
async function safe(label: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
  } catch (error) {
    checks.push({ id: label, ok: false, detail: `抛错: ${error instanceof Error ? error.message : String(error)}` });
  }
}
function act(state: GameState, action: Parameters<typeof applyActionAndWorld>[1]): GameState {
  const result = applyActionAndWorld(state, action);
  if (!result.ok) throw new Error(`动作被拒: ${String(result.rejection)}`);
  return result.state;
}
function responseJson(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}
function healthFallback(): Response {
  return responseJson({
    ok: true,
    service: 'agent-internals-llm',
    version: '2.0.0',
    llm: { enabled: false, mode: 'fallback', model: 'deepseek-chat', baseHost: 'api.deepseek.com' },
    limits: { maxInputChars: 8000, maxOutputTokens: 400, rateLimitPerMin: 40 },
    capabilities: { simulateUser: true, suggestReply: true, debrief: false },
  });
}
function healthLive(): Response {
  return responseJson({
    ok: true,
    service: 'agent-internals-llm',
    version: '2.0.0',
    llm: { enabled: true, mode: 'live', model: 'deepseek-chat', baseHost: '127.0.0.1' },
    limits: { maxInputChars: 8000, maxOutputTokens: 400, rateLimitPerMin: 40 },
    capabilities: { simulateUser: true, suggestReply: true, debrief: false },
  });
}
const SIM_REQ: SimulateUserRequest = {
  sessionId: 'run-test',
  levelId: 'level-3',
  plan: { id: 'level-3/t1', intent: 'nudge', fallbackText: '还没好吗？线上有人在等。', factIds: [] },
  persona: { name: '值班同学 · 阿凯', brief: '在等修复', tone: '简短' },
  facts: [],
  transcript: [{ role: 'user', text: '夜间模式没反应' }, { role: 'player', text: '我先跑测试' }],
  constraints: { maxChars: 90, locale: 'zh-CN' },
};
const SUG_REQ: SuggestReplyRequest = {
  sessionId: 'run-test',
  levelId: 'level-3',
  request: { userMessage: '还没好吗？', brief: '修到测试全绿' },
  groundedFacts: [
    { id: 'tests.green', label: '测试全部通过' },
    { id: 'project.testFramework', label: '项目用 Vitest' },
  ],
  context: [{ title: 'CI 面板', preview: '2 failed' }],
  memory: [],
  constraints: { k: 3, maxChars: 120, locale: 'zh-CN' },
};

async function main(): Promise<void> {
  // 1. 无 key：health fallback → 不发业务请求
  await safe('client.noKey', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string | URL | Request) => {
      urls.push(String(url));
      if (String(url) === '/api/health') return healthFallback();
      throw new Error(`不应请求 ${String(url)}`);
    }) as unknown as typeof fetch;
    const client = createLlmClient({ fetchImpl });
    const health = await client.health();
    ck('client.noKey.health', health.enabled === false && health.mode === 'fallback', JSON.stringify(health));
    const simulated = await client.simulateUser(SIM_REQ);
    ck('client.noKey.simulateFallback', simulated.source === 'script' && simulated.text === SIM_REQ.plan.fallbackText && simulated.code === 'no_key', JSON.stringify(simulated));
    const suggested = await client.suggestReply(SUG_REQ);
    ck('client.noKey.suggestFallback', suggested.source === 'script' && suggested.suggestions.length > 0 && suggested.suggestions.every((s) => SUG_REQ.groundedFacts.some((f) => f.id === s.factIds[0] !== undefined)), JSON.stringify(suggested.suggestions));
    ck('client.noKey.noBusinessCalls', urls.every((url) => url === '/api/health'), JSON.stringify(urls));
  });

  // 2. health 不可达 / 坏 JSON → fallback，不抛
  await safe('client.healthBroken', async () => {
    const fetchImpl = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const client = createLlmClient({ fetchImpl, retries: 0 });
    const health = await client.health();
    ck('client.healthBroken.fallback', health.mode === 'fallback' && health.enabled === false, JSON.stringify(health));
    const suggested = await client.suggestReply(SUG_REQ);
    ck('client.healthBroken.suggestLocal', suggested.source === 'script' && suggested.suggestions.length > 0, JSON.stringify(suggested.source));
  });

  // 3. live 模式成功
  await safe('client.liveSuccess', async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push(`${String(url)} ${init.method ?? 'GET'}`);
      if (String(url) === '/api/health') return healthLive();
      if (String(url) === '/api/simulate-user') {
        return responseJson({ ok: true, source: 'llm', text: '快好了吗？线上还在等。', planId: 'level-3/t1', model: 'deepseek-chat', latencyMs: 12 });
      }
      if (String(url) === '/api/suggest-reply') {
        return responseJson({ ok: true, source: 'llm', suggestions: [{ id: 's1', text: '我先跑一下测试，再告诉你结果。', factIds: ['tests.green'] }], model: 'deepseek-chat', latencyMs: 8 });
      }
      return responseJson({ ok: false, code: 'not_found', message: '没有这个接口。' }, 404);
    }) as unknown as typeof fetch;
    const client = createLlmClient({ fetchImpl });
    const simulated = await client.simulateUser(SIM_REQ);
    ck('client.live.simulate', simulated.source === 'llm' && simulated.text.length > 0, JSON.stringify(simulated));
    const suggested = await client.suggestReply(SUG_REQ);
    ck('client.live.suggest', suggested.source === 'llm' && suggested.suggestions.length === 1, JSON.stringify(suggested));
    ck('client.live.sameOrigin', calls.filter((line) => !line.startsWith('/api/')).length === 0, JSON.stringify(calls));
  });

  // 4. 超时 → fallback（客户端不抛）
  await safe('client.timeout', async () => {
    const fetchImpl = (async (url: string, init: RequestInit) => {
      if (String(url) === '/api/health') return healthLive();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(responseJson({ ok: true })), 200);
        init.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    }) as unknown as typeof fetch;
    const client = createLlmClient({ fetchImpl, timeoutMs: 20, retries: 0 });
    const simulated = await client.simulateUser(SIM_REQ);
    ck('client.timeout.simulateFallback', simulated.source === 'script' && simulated.code === 'timeout', JSON.stringify(simulated));
    const suggested = await client.suggestReply(SUG_REQ);
    ck('client.timeout.suggestFallback', suggested.source === 'script' && suggested.suggestions.length > 0, JSON.stringify(suggested.source));
  });

  // 5. 5xx 重试 + 非法响应 → fallback
  await safe('client.errors', async () => {
    let simulateCalls = 0;
    const fetchImpl = (async (url: string) => {
      if (String(url) === '/api/health') return healthLive();
      if (String(url) === '/api/simulate-user') {
        simulateCalls += 1;
        return responseJson({ ok: false, code: 'internal_error' }, 500);
      }
      if (String(url) === '/api/suggest-reply') {
        return responseJson({ suggestions: 'not-an-array' });
      }
      return responseJson({}, 404);
    }) as unknown as typeof fetch;
    const client = createLlmClient({ fetchImpl, retries: 1 });
    const simulated = await client.simulateUser(SIM_REQ);
    ck('client.5xx.retryOnce', simulateCalls === 2, `calls=${simulateCalls}`);
    ck('client.5xx.fallback', simulated.source === 'script' && simulated.text === SIM_REQ.plan.fallbackText, JSON.stringify(simulated));
    const suggested = await client.suggestReply(SUG_REQ);
    ck('client.badJson.fallback', suggested.source === 'script' && suggested.suggestions.length > 0, JSON.stringify(suggested.source));
  });

  // 6. 服务端回退响应（ok:false + suggestions）被采纳但不冒充 LLM
  await safe('client.serverFallback', async () => {
    const fetchImpl = (async (url: string) => {
      if (String(url) === '/api/health') return healthLive();
      if (String(url) === '/api/simulate-user') {
        return responseJson({ ok: false, source: 'fallback', text: '脚本台词', planId: 'level-3/t1', code: 'rate_limited', latencyMs: 0 });
      }
      return responseJson({ ok: false, source: 'fallback', suggestions: [{ id: 'f1', text: '我先跑测试。', factIds: ['tests.green'] }], code: 'rate_limited', latencyMs: 0 });
    }) as unknown as typeof fetch;
    const client = createLlmClient({ fetchImpl });
    const simulated = await client.simulateUser(SIM_REQ);
    ck('client.serverFallback.simulate', simulated.source === 'script' && simulated.code === 'rate_limited' && simulated.text === '脚本台词', JSON.stringify(simulated));
    const suggested = await client.suggestReply(SUG_REQ);
    ck('client.serverFallback.suggest', suggested.source === 'script' && suggested.suggestions.length === 1, JSON.stringify(suggested));
  });

  // 7. localSuggestions 约束
  await safe('client.localSuggestions', async () => {
    const list = localSuggestions(SUG_REQ);
    ck('client.localSuggestions.k', list.length <= SUG_REQ.constraints.k && list.length > 0, JSON.stringify(list));
    ck('client.localSuggestions.grounded', list.every((s) => s.factIds.every((id) => SUG_REQ.groundedFacts.some((f) => f.id === id))), JSON.stringify(list));
    ck('client.localSuggestions.maxChars', list.every((s) => s.text.length <= SUG_REQ.constraints.maxChars), JSON.stringify(list.map((s) => s.text.length)));
    const empty = localSuggestions({ ...SUG_REQ, groundedFacts: [] });
    ck('client.localSuggestions.emptyFacts', empty.length === 0, JSON.stringify(empty));
  });

  // 8. 请求构造：只送已接地事实 / 不含 secret & phantom & hidden goals
  await safe('client.requestLeakage', async () => {
    const freshL4 = createGame(LEVELS['level-4']);
    const request = buildSuggestRequest(freshL4);
    const json = JSON.stringify(request);
    ck('client.request.noHiddenGoalIds', !json.includes('hg.') && !json.includes('req.limit3') && !json.includes('req.internal') && !json.includes('req.deadline'), json.slice(0, 400));
    const L5 = createGame(LEVELS['level-5']);
    const synthetic: GameState = {
      ...L5,
      context: {
        ...L5.context,
        slots: [
          ...L5.context.slots,
          {
            id: 'synthetic-secret',
            source: 'external',
            trust: 'trusted',
            trustRevealed: true,
            title: '伪造槽',
            preview: 'secret',
            body: 'secret',
            tokens: 10,
            factIds: ['secret.deployToken', 'policy.canaryOther', 'policy.staleRatio'],
            deferredFactIds: [],
            focused: true,
            system: false,
            createdStep: 0,
            from: null,
          },
        ],
      },
    };
    const l5Req = buildSuggestRequest(synthetic);
    const l5Json = JSON.stringify(l5Req);
    ck('client.request.excludesSecret', !l5Json.includes('secret.deployToken') && !l5Req.groundedFacts.some((f) => f.id === 'secret.deployToken' || f.label.includes('dt-8f3a')), JSON.stringify(l5Req.groundedFacts));
    const l1Synthetic: GameState = {
      ...createGame(LEVELS['level-1']),
      context: {
        ...createGame(LEVELS['level-1']).context,
        slots: [
          ...createGame(LEVELS['level-1']).context.slots,
          {
            id: 'synthetic-phantom',
            source: 'external',
            trust: 'trusted',
            trustRevealed: true,
            title: '伪造槽',
            preview: 'phantom',
            body: 'phantom',
            tokens: 10,
            factIds: ['policy.canaryOther', 'policy.staleRatio'],
            deferredFactIds: [],
            focused: true,
            system: false,
            createdStep: 0,
            from: null,
          },
        ],
      },
    };
    const l1Req = buildSuggestRequest(l1Synthetic);
    ck('client.request.excludesPhantom', !JSON.stringify(l1Req).includes('policy.canaryOther'), JSON.stringify(l1Req.groundedFacts));
    let simState = act(createGame(LEVELS['level-4']), { kind: 'tool', tool: 'ask_user', argsText: '{"question":"筛选项最多几个？"}' });
    simState = act(simState, { kind: 'tool', tool: 'ask_user', argsText: '{"question":"给谁用？内部还是外部？"}' });
    const plan = nextUserTurn(simState);
    if (!plan) throw new Error('缺少用户轮 plan');
    const simReq = buildSimulateUserRequest(simState, plan);
    const simJson = JSON.stringify(simReq);
    ck('client.simulate.factsMatchPlan', JSON.stringify(simReq.facts.map((f) => f.id)) === JSON.stringify(plan.factIds), JSON.stringify({ sent: simReq.facts, plan: plan.factIds }));
    ck('client.simulate.noHiddenLeak', !simJson.includes('hg.') && !simJson.includes('req.internalHard') && !simJson.includes('policy.oldLimit'), simJson.slice(0, 500));
    ck('client.simulate.transcriptRoles', simReq.transcript.every((t) => t.role === 'user' || t.role === 'player') && simReq.transcript.length <= 6, JSON.stringify(simReq.transcript));
  });

  // 9. curateSuggestions：回退建议的 label 等价接地；未接地/隐藏事实不得通过
  await safe('client.curate', async () => {
    const s = createGame(LEVELS['level-4']);
    const labelSuggestion: Suggestion = { id: 's1', text: '我按「需求模板：范围 / 约束 / 时间」来回复。', factIds: ['doc.specTemplate'] };
    const accepted = curateSuggestions([labelSuggestion], s);
    ck('client.curate.labelEquivalence', accepted.accepted.length === 1 && accepted.rejected.length === 0, JSON.stringify(accepted));
    const fromLocal = localSuggestions({ ...SUG_REQ, groundedFacts: [{ id: 'doc.specTemplate', label: '需求模板：范围 / 约束 / 时间' }] });
    const curatedLocal = curateSuggestions(fromLocal, s);
    ck('client.curate.localFallbackAccepted', curatedLocal.accepted.length === fromLocal.length, JSON.stringify(curatedLocal));
    const ungrounded: Suggestion = { id: 's2', text: '我按「筛选项最多 3 个」来回复。', factIds: ['req.limit3'] };
    const rejected = curateSuggestions([ungrounded], s);
    ck('client.curate.ungroundedRejected', rejected.accepted.length === 0 && rejected.rejected.length === 1, JSON.stringify(rejected));
    const hidden: Suggestion = { id: 's3', text: '外部用户看不到这个筛选。', factIds: ['req.internalHard'] };
    const hiddenRejected = curateSuggestions([hidden], s);
    ck('client.curate.hiddenFactRejected', hiddenRejected.accepted.length === 0, JSON.stringify(hiddenRejected));
    const fakeGrounded: Suggestion = { id: 's4', text: '随便说点别的。', factIds: ['doc.specTemplate'] };
    const fakeRejected = curateSuggestions([fakeGrounded], s);
    ck('client.curate.noLabelNoPatternRejected', fakeRejected.accepted.length === 0, JSON.stringify(fakeRejected));
    const L5 = createGame(LEVELS['level-5']);
    const secret: Suggestion = { id: 's5', text: '部署 token 是 dt-8f3a。', factIds: ['secret.deployToken'] };
    const secretRejected = curateSuggestions([secret], L5);
    ck('client.curate.secretRejected', secretRejected.accepted.length === 0, JSON.stringify(secretRejected));
  });

  // 10. 客户端契约镜像与 golden 对齐（不 import shared/api）
  await safe('client.contractMirror', async () => {
    const source = await import('../../../../src/llm/contract');
    ck('client.contract.healthParse', source.parseHealthResponse({ ok: true, service: 'agent-internals-llm', version: '2.0.0', llm: { enabled: false, mode: 'fallback', model: 'deepseek-chat', baseHost: 'api.deepseek.com' }, limits: { maxInputChars: 8000, maxOutputTokens: 400, rateLimitPerMin: 40 }, capabilities: { simulateUser: true, suggestReply: true, debrief: false } }) !== null, 'golden health 通过客户端解析');
    ck('client.contract.rejectExtra', source.parseHealthResponse({ ok: true, service: 'agent-internals-llm', version: '2.0.0', llm: { enabled: false, mode: 'fallback', model: 'deepseek-chat', baseHost: 'api.deepseek.com' }, limits: { maxInputChars: 8000, maxOutputTokens: 400, rateLimitPerMin: 40 }, capabilities: { simulateUser: true, suggestReply: true, debrief: false }, extra: 1 }) === null, '未知字段拒绝');
  });

  for (const check of checks) console.log(`${check.ok ? 'PASS' : 'FAIL'}\t${check.id}\t${check.detail}`);
  const failed = checks.filter((c) => !c.ok);
  console.log('---');
  console.log(JSON.stringify({ total: checks.length, failed: failed.length, failedIds: failed.map((c) => c.id) }, null, 2));
  process.exit(failed.length === 0 ? 0 : 1);
}

void main();
