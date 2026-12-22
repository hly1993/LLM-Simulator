import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../../src/App';
import { SAVE_KEY, SAVE_REJECTED_KEY, SAVE_V1_BACKUP_KEY } from '../../src/storage/keys';
import { closeConceptIfOpen, startMissionWithTools } from '../helpers/appHarness';

async function enterLevel(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
  closeConceptIfOpen();
  startMissionWithTools('all');
  await screen.findByText('本地候选（离线）');
}

describe('存档往返（App 级，v3）', () => {
  it('进入关卡后写存档；刷新后可点「继续上次」回到同一状态', async () => {
    const { unmount } = render(<App />);
    await enterLevel();
    fireEvent.click(screen.getByTestId('slot-mem-1'));
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');
    const raw = window.localStorage.getItem(SAVE_KEY) ?? '';
    expect(raw).toContain('"version":3');
    expect(raw).toContain('"run"');
    unmount();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /继续上次/ }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'playing');
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');
    await screen.findByText('本地候选（离线）');
  });

  it('坏存档不导致崩溃，并能继续新开局', async () => {
    window.localStorage.setItem(SAVE_KEY, '{{{ broken');
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AGENT INTERNALS');
    expect(window.localStorage.getItem(SAVE_REJECTED_KEY)).toBe('{{{ broken');
    await enterLevel();
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');
  });

  it('v1 存档 → 首页迁移提示 + 旧档备份 + 进度重置', async () => {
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
    await enterLevel();
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');
    // v1→v3：默认档案 {500, null}。
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY) ?? '{}').profile).toEqual({
      tokenWallet: 500,
      lastSatisfaction: null,
    });
  });

  it('重置存档需确认：取消完整保留进度，确认后清除存档回到初始状态', async () => {
    const { unmount } = render(<App />);
    await enterLevel();
    fireEvent.click(screen.getByTestId('slot-mem-1'));
    unmount();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /重置存档/ }));
    expect(screen.getByRole('dialog', { name: '重置存档？' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(window.localStorage.getItem(SAVE_KEY)).not.toBeNull();
    expect(screen.getByRole('button', { name: /继续上次/ })).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /重置存档/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认重置' }));
    expect(screen.getByRole('button', { name: /继续上次/ })).toBeDisabled();
    expect(screen.queryByTestId('intro-sequence')).toBeNull();
    expect(screen.getByText(/存档已重置/)).toBeInTheDocument();
  });
});
