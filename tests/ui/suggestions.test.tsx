import { act, renderHook, waitFor } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { undoLastAction } from '../../src/engine/undo';
import type { Suggestion } from '../../src/llm/contract';
import { level1 } from '../../src/levels/level1-qa';
import type { LlmClient } from '../../src/llm/client';
import { localSuggestions } from '../../src/llm/client';
import { useSuggestions } from '../../src/ui/hooks/useSuggestions';
import { fakeClient } from './helpers';

/** 离线本地候选只来自普通已接地事实；先检索两条正常事实（元事实会被排除）。 */
function localReadyState() {
  const initial = createGame(level1);
  const searched = applyAction(initial, {
    kind: 'tool',
    tool: 'search_docs',
    argsText: '{"query":"灰度"}',
  });
  if (!searched.ok) throw new Error('检索灰度应成功');
  const owner = applyAction(searched.state, {
    kind: 'tool',
    tool: 'search_docs',
    argsText: '{"query":"负责人"}',
  });
  if (!owner.ok) throw new Error('检索负责人应成功');
  return owner.state;
}

const state = localReadyState();

function hook(client: LlmClient | null, enabled = true) {
  return renderHook(() => useSuggestions({ client, state, enabled, draft: '' }));
}

describe('useSuggestions', () => {
  it('loading → 成功（真实 LLM 建议）', async () => {
    let resolve: (value: { suggestions: Suggestion[]; source: 'llm' }) => void = () => undefined;
    const client = fakeClient({
      suggestReply: () =>
        new Promise((done) => {
          resolve = done;
        }),
    });
    const view = hook(client);
    expect(view.result.current.status).toBe('loading');
    resolve({
      source: 'llm',
      suggestions: [
        { id: 's1', text: '我注意到「用户问了灰度比例」，先查资料再回答。', factIds: ['ask.ratio'] },
      ],
    });
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    expect(view.result.current.suggestions.map((item) => item.id)).toEqual(['s1']);
    expect(view.result.current.source).toBe('llm');
  });

  it('无依据建议被过滤，并退回本地候选', async () => {
    const client = fakeClient({
      suggestReply: async () => ({
        source: 'llm',
        suggestions: [{ id: 'bad', text: '我编的那个事实成立。', factIds: ['owner.other'] }],
      }),
    });
    const view = hook(client);
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    expect(view.result.current.suggestions.map((item) => item.id)).not.toContain('bad');
    expect(view.result.current.rejected.map((item) => item.id)).toContain('bad');
    expect(view.result.current.suggestions.length).toBeGreaterThan(0);
    expect(view.result.current.suggestions.some((item) => item.text === '灰度比例是 5%。')).toBe(
      true,
    );
    expect(view.result.current.suggestions.every((item) => !item.text.includes('我按「'))).toBe(
      true,
    );
    expect(view.result.current.source).toBe('script');
  });

  it('客户端抛错 → 本地确定性候选，不抛给 UI', async () => {
    const client = fakeClient({
      suggestReply: () => Promise.reject(new Error('network down')),
    });
    const view = hook(client);
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    expect(view.result.current.source).toBe('script');
    expect(view.result.current.suggestions.length).toBeGreaterThan(0);
  });

  it('含标签但同分句夹带未核验断言的建议被过滤并退回本地候选', async () => {
    const client = fakeClient({
      suggestReply: async () => ({
        source: 'llm',
        suggestions: [
          {
            id: 'mixed-same-clause',
            text: '用户问了灰度比例 负责人是张伟',
            factIds: ['ask.ratio'],
          },
        ],
      }),
    });
    const view = hook(client);
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    expect(view.result.current.suggestions.map((item) => item.id)).not.toContain(
      'mixed-same-clause',
    );
    expect(view.result.current.rejected.map((item) => item.id)).toContain('mixed-same-clause');
    expect(view.result.current.suggestions.length).toBeGreaterThan(0);
    expect(view.result.current.source).toBe('script');
  });

  it('enabled=false → 不发请求，直接用本地候选', async () => {
    const suggestReply = vi.fn();
    const client = fakeClient({ suggestReply });
    const view = hook(client, false);
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    expect(suggestReply).not.toHaveBeenCalled();
    expect(view.result.current.source).toBe('script');
  });

  it('client=null（无 LLM）→ 本地候选', async () => {
    const view = hook(null);
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    expect(view.result.current.suggestions.length).toBeGreaterThan(0);
  });

  it('新回合会清空 dismissed：同 id 的建议不会跨回合被永久隐藏', async () => {
    const initial = localReadyState();
    const view = renderHook(
      (props: { state: typeof initial }) =>
        useSuggestions({ client: null, state: props.state, enabled: true, draft: '' }),
      { initialProps: { state: initial } },
    );
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    const first = view.result.current.suggestions[0];
    expect(first).toBeDefined();
    if (!first) return;
    act(() => view.result.current.dismiss(first.id));
    expect(view.result.current.suggestions.map((item) => item.id)).not.toContain(first.id);

    const next = applyAction(initial, {
      kind: 'think',
      target: { topic: 'plan' },
    }).state;
    view.rerender({ state: next });
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    expect(view.result.current.suggestions.map((item) => item.id)).toContain(first.id);
  });

  it('离线模式“换一批”会轮换本地候选，不再返回同一批', async () => {
    const initial = localReadyState();
    const view = renderHook(() =>
      useSuggestions({ client: null, state: initial, enabled: true, draft: '' }),
    );
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    const first = view.result.current.suggestions.map((item) => item.text);
    expect(first.length).toBeGreaterThan(0);

    act(() => view.result.current.reload());
    await waitFor(() =>
      expect(view.result.current.suggestions.map((item) => item.text)).not.toEqual(first),
    );
  });

  it('客户端内部回退为 script 时“换一批”仍轮换本地候选', async () => {
    const initial = localReadyState();
    const client = fakeClient({
      suggestReply: async (request) => ({
        suggestions: localSuggestions(request),
        source: 'script',
      }),
    });
    const view = renderHook(() =>
      useSuggestions({ client, state: initial, enabled: true, draft: '' }),
    );
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    const first = view.result.current.suggestions.map((item) => item.text);

    act(() => view.result.current.reload());
    await waitFor(() =>
      expect(view.result.current.suggestions.map((item) => item.text)).not.toEqual(first),
    );
  });

  it('撤回改变上下文后建议会重新请求（requestKey 纳入 undo/上下文版本）', async () => {
    const start = createGame(level1);
    const searched = applyAction(start, {
      kind: 'tool',
      tool: 'search_docs',
      argsText: '{"query":"灰度"}',
    });
    expect(searched.ok).toBe(true);
    if (!searched.ok) return;
    const undone = undoLastAction(searched.state);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;

    let calls = 0;
    const client: LlmClient = {
      health: async () => ({ enabled: false, mode: 'fallback' }),
      simulateUser: async (request) => ({
        text: request.plan.fallbackText,
        source: 'script',
        code: 'no_key',
      }),
      suggestReply: async (request) => {
        calls += 1;
        return { suggestions: localSuggestions(request), source: 'script' };
      },
    };
    const view = renderHook(
      (props: { state: typeof start }) =>
        useSuggestions({ client, state: props.state, enabled: true, draft: '' }),
      { initialProps: { state: searched.state } },
    );
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    const callsAfterSearch = calls;
    expect(callsAfterSearch).toBeGreaterThan(0);

    view.rerender({ state: undone.state });
    await waitFor(() => expect(calls).toBeGreaterThan(callsAfterSearch));
  });

  it('聚焦槽位后建议会重新请求并带出聚焦后的正文', async () => {
    const start = createGame(level1);
    const slot = start.context.slots.find((item) => !item.system);
    if (!slot) throw new Error('level1 应存在可聚焦槽位');
    const focused = applyAction(start, { kind: 'focus', slotId: slot.id });
    expect(focused.ok).toBe(true);
    if (!focused.ok) return;

    const requests: Parameters<LlmClient['suggestReply']>[0][] = [];
    const client: LlmClient = {
      health: async () => ({ enabled: false, mode: 'fallback' }),
      simulateUser: async (request) => ({
        text: request.plan.fallbackText,
        source: 'script',
        code: 'no_key',
      }),
      suggestReply: async (request) => {
        requests.push(request);
        return { suggestions: localSuggestions(request), source: 'script' };
      },
    };
    const view = renderHook(
      (props: { state: typeof start }) =>
        useSuggestions({ client, state: props.state, enabled: true, draft: '' }),
      { initialProps: { state: start } },
    );
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    const before = requests.length;

    view.rerender({ state: focused.state });
    await waitFor(() => expect(requests.length).toBeGreaterThan(before));
    const latest = requests[requests.length - 1];
    expect(latest?.context.some((item) => item.focused && item.preview === slot.body.slice(0, 200))).toBe(
      true,
    );
  });
});
