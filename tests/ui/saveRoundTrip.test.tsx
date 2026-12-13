import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../../src/App';
import { SAVE_KEY, SAVE_REJECTED_KEY } from '../../src/storage/keys';

describe('存档往返（App 级）', () => {
  it('进入关卡后写存档；刷新后可点「继续上次」回到同一状态', () => {
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /进入运行时/ }));
    fireEvent.click(screen.getByTestId('slot-mem-1'));
    expect(screen.getByText(/步骤 1\/8/)).toBeInTheDocument();
    expect(window.localStorage.getItem(SAVE_KEY)).toContain('"run"');
    unmount();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /继续上次/ }));
    expect(screen.getByText(/步骤 1\/8/)).toBeInTheDocument();
  });

  it('坏存档不导致崩溃，并能继续新开局', () => {
    window.localStorage.setItem(SAVE_KEY, '{{{ broken');
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AGENT INTERNALS');
    expect(window.localStorage.getItem(SAVE_REJECTED_KEY)).toBe('{{{ broken');
    fireEvent.click(screen.getByRole('button', { name: /进入运行时/ }));
    expect(screen.getByText(/步骤 0\/8/)).toBeInTheDocument();
  });

  it('结构不完整但合法 JSON 的存档 → 安全提示、不崩溃、可继续新开局', () => {
    window.localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({
        version: 1,
        savedAt: '2026-12-14T00:00:00.000Z',
        progress: { unlocked: ['level-1'], best: {}, sandbox: { best: 0, runs: 0 }, seenIntro: false },
        prefs: { sound: false, reduceMotion: false },
        run: {
          runId: 'x',
          levelId: 'level-1',
          levelVersion: 1,
          savedAt: '2026-12-14T00:00:00.000Z',
          state: { schemaVersion: 1 },
        },
      }),
    );
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AGENT INTERNALS');
    expect(screen.getByText(/存档结构无法识别/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /继续上次/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /进入运行时/ }));
    expect(screen.getByText(/步骤 0\/8/)).toBeInTheDocument();
  });

  it('重置存档回到全锁定状态', () => {
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /进入运行时/ }));
    fireEvent.click(screen.getByTestId('slot-mem-1'));
    unmount();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /重置存档/ }));
    expect(screen.getByRole('button', { name: /继续上次/ })).toBeDisabled();
  });
});
