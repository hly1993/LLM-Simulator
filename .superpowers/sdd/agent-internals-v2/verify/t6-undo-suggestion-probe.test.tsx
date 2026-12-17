import { describe, it, expect } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { undoLastAction } from '../../src/engine/undo';
import { level1 } from '../../src/levels/level1-qa';
import { localSuggestions, type LlmClient } from '../../src/llm/client';
import { useSuggestions } from '../../src/ui/hooks/useSuggestions';

describe('T6 审阅探针：撤回后建议是否刷新', () => {
  it('撤回改变上下文后，建议应重新请求（避免引用已回滚的依据）', async () => {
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
    console.log('PROBE_STEPS', JSON.stringify({ searchedStep: searched.state.step, undoedStep: undone.state.step, userTurns: undone.state.userTurns.length }));

    let calls = 0;
    const client: LlmClient = {
      health: async () => ({ enabled: false, mode: 'fallback' }),
      simulateUser: async (request) => ({ text: request.plan.fallbackText, source: 'script', code: 'no_key' }),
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
    console.log('PROBE_CALLS_AFTER_SEARCH', callsAfterSearch);

    view.rerender({ state: undone.state });
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    console.log('PROBE_CALLS_AFTER_UNDO', calls);
    expect(calls, '撤回后应刷新建议（requestKey 需包含上下文/撤回版本）').toBeGreaterThan(callsAfterSearch);
  });
});
