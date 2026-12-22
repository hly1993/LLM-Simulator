import { createProvider } from '../../server/provider';
import { DEFAULT_ENV, type AppEnv } from '../../server/env';
import { makeEnv, makeFakeFetch } from './fixtures';

const KEY = 'sk-test-unit-key';

function build(
  specs: Parameters<typeof makeFakeFetch>[0],
  envOverrides: Partial<AppEnv> = {},
  extra: {
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
    maxConcurrent?: number;
  } = {},
) {
  const fake = makeFakeFetch(specs);
  const env = makeEnv({ llmKey: KEY, ...envOverrides });
  const provider = createProvider({ fetchImpl: fake.fetchImpl, env, ...extra });
  return { fake, env, provider };
}

const chatReq = {
  system: '你是用户。',
  user: '<data>hi</data>',
  temperature: 0.8,
  maxTokens: 120,
  json: true,
};

describe('server/provider', () => {
  it('无 key：直接 no_key，且完全不调用 fetch', async () => {
    const fake = makeFakeFetch([]);
    const provider = createProvider({ fetchImpl: fake.fetchImpl, env: makeEnv({ llmKey: '' }) });
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'no_key', latencyMs: 0 });
    expect(fake.calls).toHaveLength(0);
  });

  it('成功：解析 choices[0].message.content，回模型名与耗时', async () => {
    let tick = 1000;
    const { fake, provider } = build([{ kind: 'chat', content: '{"text":"还没好吗？"}' }], {}, {
      now: () => {
        const value = tick;
        tick += 7;
        return value;
      },
    });
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({
      ok: true,
      text: '{"text":"还没好吗？"}',
      model: 'deepseek-chat',
      latencyMs: 7,
    });
    expect(fake.calls).toHaveLength(1);
    const call = fake.calls[0]!;
    expect(call.url).toBe(`${DEFAULT_ENV.llmBaseUrl.replace(/\/+$/, '')}/chat/completions`);
    expect(call.init.method).toBe('POST');
    const headers = call.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(String(call.init.body)) as Record<string, unknown>;
    expect(body.model).toBe('deepseek-chat');
    expect(body.temperature).toBe(0.8);
    expect(body.max_tokens).toBe(120);
    expect(body.stream).toBe(false);
    expect(body.response_format).toEqual({ type: 'json_object' });
    const messages = body.messages as Array<{ role: string; content: string }>;
    expect(messages.map((m) => m.role)).toEqual(['system', 'user']);
    expect(messages[0]!.content).toBe(chatReq.system);
    expect(messages[1]!.content).toBe(chatReq.user);
  });

  it('json=false 时不发 response_format', async () => {
    const { fake, provider } = build([{ kind: 'chat', content: 'ok' }]);
    await provider.chat({ ...chatReq, json: false });
    const body = JSON.parse(String(fake.calls[0]!.init.body)) as Record<string, unknown>;
    expect(body.response_format).toBeUndefined();
  });

  it('超时：上游连 abort 都不理也会按 LLM_TIMEOUT_MS 返回 timeout', async () => {
    const { provider, fake } = build([{ kind: 'hang' }], { timeoutMs: 25, maxRetries: 0 });
    const startedAt = Date.now();
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'timeout' });
    expect(Date.now() - startedAt).toBeLessThan(2000);
    expect(fake.calls).toHaveLength(1);
  });

  it('超时会重试 LLM_MAX_RETRIES 次，并在两次之间等待 250ms', async () => {
    const sleeps: number[] = [];
    const { provider, fake } = build(
      [{ kind: 'abort' }, { kind: 'abort' }],
      { timeoutMs: 20, maxRetries: 1 },
      {
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'timeout' });
    expect(fake.calls).toHaveLength(2);
    expect(sleeps).toEqual([250]);
  });

  it('5xx 重试一次后仍失败 → upstream_error', async () => {
    const { provider, fake } = build([
      { kind: 'status', status: 500 },
      { kind: 'status', status: 502 },
    ]);
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'upstream_error' });
    expect(fake.calls).toHaveLength(2);
  });

  it('4xx 不重试 → upstream_error', async () => {
    const { provider, fake } = build([{ kind: 'status', status: 401 }]);
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'upstream_error' });
    expect(fake.calls).toHaveLength(1);
  });

  it('上游返回非 JSON 信封：重试后 invalid_output', async () => {
    const { provider, fake } = build([{ kind: 'bad_json' }, { kind: 'bad_json' }]);
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'invalid_output' });
    expect(fake.calls).toHaveLength(2);
  });

  it('信封合法但 choices 为空：invalid_output 且不重试', async () => {
    const { provider, fake } = build([{ kind: 'empty_content' }]);
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'invalid_output' });
    expect(fake.calls).toHaveLength(1);
  });

  it('网络错误：upstream_error，不重试', async () => {
    const { provider, fake } = build([{ kind: 'network_error' }]);
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'upstream_error' });
    expect(fake.calls).toHaveLength(1);
  });

  it('base URL 末尾斜杠不会拼出双斜杠', async () => {
    const { provider, fake } = build([{ kind: 'chat', content: 'ok' }], {
      llmBaseUrl: 'https://example.invalid/v1/',
    });
    await provider.chat(chatReq);
    expect(fake.calls[0]!.url).toBe('https://example.invalid/v1/chat/completions');
  });

  it('任何结果的序列化里都不出现 key', async () => {
    const { provider } = build([{ kind: 'status', status: 500 }, { kind: 'status', status: 500 }]);
    const result = await provider.chat(chatReq);
    expect(JSON.stringify(result)).not.toContain(KEY);
    expect(JSON.stringify(result)).not.toContain('sk-');
  });

  it('外部 signal 中止：立即 abort 上游、不重试并返回 aborted', async () => {
    const { provider, fake } = build(
      [{ kind: 'hang' }, { kind: 'chat', content: 'ok' }],
      { timeoutMs: 5000, maxRetries: 1 },
    );
    const controller = new AbortController();
    const pending = provider.chat(chatReq, { signal: controller.signal });
    controller.abort();
    const result = await pending;
    expect(result).toMatchObject({ ok: false, code: 'aborted', attempts: 1 });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.init.signal?.aborted).toBe(true);
  });

  it('上游 headers 已到但 body 卡死 → 仍按 LLM_TIMEOUT_MS 超时', async () => {
    const fetchImpl = (async () =>
      new Response(new ReadableStream({ start() {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as unknown as typeof fetch;
    const provider = createProvider({
      fetchImpl,
      env: makeEnv({ llmKey: KEY, timeoutMs: 25, maxRetries: 0 }),
    });
    const startedAt = Date.now();
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'timeout' });
    expect(Date.now() - startedAt).toBeLessThan(2000);
  });

  it('上游响应体超过上限 → invalid_output 且不重试', async () => {
    const huge = JSON.stringify({
      model: 'x',
      choices: [{ message: { content: 'a'.repeat(600 * 1024) } }],
    });
    const fetchImpl = (async () =>
      new Response(huge, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as unknown as typeof fetch;
    const provider = createProvider({
      fetchImpl,
      env: makeEnv({ llmKey: KEY, maxRetries: 1 }),
    });
    const result = await provider.chat(chatReq);
    expect(result).toMatchObject({ ok: false, code: 'invalid_output', attempts: 1 });
  });

  it('重试等待期间外部 signal 中止 → 立即返回 aborted，不等 sleep 结束', async () => {
    const { provider, fake } = build(
      [{ kind: 'status', status: 500 }],
      { timeoutMs: 200, maxRetries: 1 },
      { sleep: () => new Promise<void>(() => undefined) },
    );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20);
    const startedAt = Date.now();
    const result = await provider.chat(chatReq, { signal: controller.signal });
    clearTimeout(timer);
    expect(result).toMatchObject({ ok: false, code: 'aborted', attempts: 1 });
    expect(Date.now() - startedAt).toBeLessThan(2000);
    expect(fake.calls).toHaveLength(1);
  });

  it('并发达到上限时直接回退 upstream_error，不调用付费上游', async () => {
    const { provider, fake } = build(
      [{ kind: 'hang' }, { kind: 'chat', content: 'ok' }],
      { timeoutMs: 5000, maxRetries: 0 },
      { maxConcurrent: 1 },
    );
    const controller = new AbortController();
    const first = provider.chat(chatReq, { signal: controller.signal });
    const second = await provider.chat(chatReq);
    expect(second).toMatchObject({ ok: false, code: 'upstream_error', attempts: 0 });
    expect(fake.calls).toHaveLength(1);
    controller.abort();
    expect(await first).toMatchObject({ ok: false, code: 'aborted' });
    const third = await provider.chat(chatReq);
    expect(third).toMatchObject({ ok: true, text: 'ok' });
    expect(fake.calls).toHaveLength(2);
  });
});
