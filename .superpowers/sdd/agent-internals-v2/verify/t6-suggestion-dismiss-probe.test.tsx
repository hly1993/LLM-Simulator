import { describe, it, expect } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { level1 } from '../../src/levels/level1-qa';
import { useSuggestions } from '../../src/ui/hooks/useSuggestions';

describe('T6 审阅探针：建议 dismissed 的生命周期', () => {
  it('上一回合「忽略」过的建议 id，下一回合换了内容后不应继续被隐藏', async () => {
    const start = createGame(level1);
    const next = applyAction(start, { kind: 'speak', text: '我先看一下资料。' });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    const state2 = next.state;

    const view = renderHook(
      (props: { state: typeof start }) =>
        useSuggestions({ client: null, state: props.state, enabled: true, draft: '' }),
      { initialProps: { state: start } },
    );
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    const firstIds = view.result.current.suggestions.map((item) => item.id);
    console.log('PROBE_TURN1_IDS', JSON.stringify(firstIds));
    expect(firstIds.length).toBeGreaterThan(0);
    const dismissedId = firstIds[0] as string;
    view.result.current.dismiss(dismissedId);
    await waitFor(() =>
      expect(view.result.current.suggestions.map((item) => item.id)).not.toContain(dismissedId),
    );

    view.rerender({ state: state2 });
    await waitFor(() => expect(view.result.current.status).toBe('ready'));
    const secondIds = view.result.current.suggestions.map((item) => item.id);
    console.log('PROBE_TURN2_IDS', JSON.stringify(secondIds), 'dismissedId', dismissedId);
    expect(secondIds, '新回合应重新展示建议（而不是沿用上一回合的忽略集合）').toContain(dismissedId);
  });
});
