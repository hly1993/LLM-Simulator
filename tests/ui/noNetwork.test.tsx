import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createLlmClient } from '../../src/llm/client';
import { renderGame } from './helpers';

describe('断网（fetch 全抛错）也能完整玩', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
  });

  it('建议回退到本地候选，用户台词回退到脚本，不出现错误弹窗', async () => {
    const throwing = (() => {
      throw new Error('network disabled in tests');
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', throwing);
    const client = createLlmClient({ fetchImpl: throwing, timeoutMs: 30, retries: 0 });
    renderGame({ llmAssist: true, client });

    const suggestions = await screen.findByTestId('suggestions');
    expect(suggestions.textContent).toContain('本地候选');
    await userEvent.type(screen.getByLabelText(/对用户说话/), '灰度比例是 5%。{Enter}');
    expect(await screen.findByTestId('chat-player', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(await screen.findByTestId('effect-user-reaction', {}, { timeout: 2000 })).toHaveTextContent(
      '脚本台词',
    );
    expect(screen.getAllByTestId('chat-user').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/网络错误|请求失败/)).toBeNull();
  });
});
