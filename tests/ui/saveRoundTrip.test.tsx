import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../../src/App';
import { SAVE_KEY, SAVE_REJECTED_KEY, SAVE_V1_BACKUP_KEY } from '../../src/storage/keys';

function enterLevel(): void {
  fireEvent.click(screen.getByRole('button', { name: /进入运行时/ }));
  const start = screen.queryByRole('button', { name: '开始' });
  if (start) fireEvent.click(start);
}

describe('存档往返（App 级，v2）', () => {
  it('进入关卡后写存档；刷新后可点「继续上次」回到同一状态', () => {
    const { unmount } = render(<App />);
    enterLevel();
    fireEvent.click(screen.getByTestId('slot-mem-1'));
    expect(screen.getByText(/步骤 0\/8/)).toBeInTheDocument();
    expect(window.localStorage.getItem(SAVE_KEY)).toContain('"run"');
    unmount();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /继续上次/ }));
    expect(screen.getByText(/步骤 0\/8/)).toBeInTheDocument();
  });

  it('坏存档不导致崩溃，并能继续新开局', () => {
    window.localStorage.setItem(SAVE_KEY, '{{{ broken');
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AGENT INTERNALS');
    expect(window.localStorage.getItem(SAVE_REJECTED_KEY)).toBe('{{{ broken');
    enterLevel();
    expect(screen.getByText(/步骤 0\/8/)).toBeInTheDocument();
  });

  it('v1 存档 → 首页迁移提示 + 旧档备份 + 进度重置', () => {
    const rawV1 = JSON.stringify({
      version: 1,
      savedAt: '2026-12-14T00:00:00.000Z',
      progress: {
        unlocked: ['level-1', 'level-2'],
        best: {},
        sandbox: { best: 9, runs: 1 },
        seenIntro: false,
      },
      prefs: { sound: false, reduceMotion: false },
      run: null,
    });
    window.localStorage.setItem(SAVE_KEY, rawV1);
    render(<App />);
    expect(screen.getByText(/2.0 关卡已重做/)).toBeInTheDocument();
    expect(window.localStorage.getItem(SAVE_V1_BACKUP_KEY)).toBe(rawV1);
    expect(screen.getByRole('button', { name: /继续上次/ })).toBeDisabled();
    enterLevel();
    expect(screen.getByText(/步骤 0\/8/)).toBeInTheDocument();
  });

  it('重置存档回到全锁定状态', () => {
    const { unmount } = render(<App />);
    enterLevel();
    fireEvent.click(screen.getByTestId('slot-mem-1'));
    unmount();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /重置存档/ }));
    expect(screen.getByRole('button', { name: /继续上次/ })).toBeDisabled();
  });
});
