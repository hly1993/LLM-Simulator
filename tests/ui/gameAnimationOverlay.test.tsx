import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import {
  GAME_ANIMATION_SEEN_KEY,
  clearAllAnimationSeen,
  hasSeenEpisode,
  hasSeenGameAnimation,
  markEpisodeSeen,
  seriesEpisodeSeenKey,
} from '../../src/storage/gameAnimationSeen';
import { SERIES_EPISODE_IDS } from '../../src/features/animation-series/types';
import type { BestScore } from '../../src/storage/save';
import {
  allUnlockedProgress,
  readSave,
  seedSave,
  startCurrentPrep,
} from '../helpers/appHarness';
import { installCanvasMock, type CanvasMockHandle } from '../helpers/canvasMock';
import { renderGame } from './helpers';

let canvasMock: CanvasMockHandle;
type Frame = (ts: number) => void;
let frameQueue: Map<number, Frame>;
let nextFrameId: number;

beforeEach(() => {
  canvasMock = installCanvasMock();
  frameQueue = new Map();
  nextFrameId = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: Frame): number => {
    const id = nextFrameId;
    nextFrameId += 1;
    frameQueue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    frameQueue.delete(id);
  });
});

afterEach(() => {
  cleanup();
  canvasMock.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stars(n: 0 | 1 | 2 | 3): BestScore {
  return { total: n * 10, stars: n, steps: 1, tokens: 1, at: '2026-12-16T00:00:00.000Z' };
}

function seenKeyValues(): Array<string | null> {
  return [GAME_ANIMATION_SEEN_KEY, ...SERIES_EPISODE_IDS.map(seriesEpisodeSeenKey)].map((key) =>
    window.localStorage.getItem(key),
  );
}

function expectNoAnimationSeen(): void {
  expect(seenKeyValues()).toEqual([null, null, null, null, null, null, null, null]);
  expect(hasSeenGameAnimation()).toBe(false);
  for (const id of SERIES_EPISODE_IDS) expect(hasSeenEpisode(id)).toBe(false);
}

describe('入场不自动弹动画；手动入口保留', () => {
  it('首次进入直接显示概念卡；点「开始」才记录概念已看', () => {
    clearAllAnimationSeen();
    const { props } = renderGame({ forcedConcept: true, autoStart: false });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(props.onConceptSeen).toHaveBeenCalledTimes(1);
    expectNoAnimationSeen();
  });

  it('手动打开浮层后未播完就关闭：不写已看、不触发 onAnimationSeen，可再次打开', async () => {
    clearAllAnimationSeen();
    const { props } = renderGame({ seriesUnlockedCount: 2 });
    const manualButton = screen.getByTestId('open-game-animation');
    fireEvent.click(manualButton);
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(props.onAnimationSeen).not.toHaveBeenCalled();
    expectNoAnimationSeen();

    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
  });

  it('quickMode 下手动打开仍可用，但关闭不写已看', async () => {
    clearAllAnimationSeen();
    const { props } = renderGame({ quickMode: true });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(props.onAnimationSeen).not.toHaveBeenCalled();
    expectNoAnimationSeen();
  });

  it('浮层打开时游戏快捷键停用，关闭后恢复', async () => {
    renderGame();
    const selectedCard = (): string =>
      document.querySelector('.deck__card--selected')?.textContent ?? '';
    expect(selectedCard()).toContain('说话');
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: '1' });
    fireEvent.keyDown(document.body, { key: 's' });
    expect(selectedCard()).toContain('说话');
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    fireEvent.click(screen.getByTestId('game-animation-close'));
    fireEvent.keyDown(document.body, { key: '1' });
    expect(selectedCard()).toContain('聚焦观察');
  });

  it('reduceMotion 下手动浮层初始静帧，点播放后才退出', async () => {
    clearAllAnimationSeen();
    renderGame({ reduceMotion: true });
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    const root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-reduced', 'true');
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' }));
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(root).toHaveAttribute('data-playing', 'true');
  });
});

describe('App：推荐剧集与解锁传递（只手动打开）', () => {
  it('通关 L1 后手动入口推荐第 2 集；锁定剧集禁用；关闭不写已看，存档不变', async () => {
    clearAllAnimationSeen();
    markEpisodeSeen('attention');
    seedSave({ progress: allUnlockedProgress({ best: { 'level-1': stars(1) } }) });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '进入运行时' }));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'self-attention');
    expect(screen.getByTestId('game-animation-episode-attention')).toBeEnabled();
    expect(screen.getByTestId('game-animation-episode-self-attention')).toBeEnabled();
    expect(screen.getByTestId('game-animation-episode-transformer')).toBeDisabled();
    const saveBefore = JSON.stringify(readSave());
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(hasSeenEpisode('self-attention')).toBe(false);
    expect(JSON.stringify(readSave())).toBe(saveBefore);
  });

  it('今日挑战中手动打开浮层不打断输入草稿，也不改写存档', async () => {
    clearAllAnimationSeen();
    seedSave({ progress: allUnlockedProgress() });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    startCurrentPrep('all');
    const saveBefore = JSON.stringify(readSave());
    const input = screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '每日草稿' } });
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect((screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement).value).toBe('每日草稿');
    expect(screen.getByTestId('workbench-topbar')).toBeInTheDocument();
    expect(JSON.stringify(readSave())).toBe(saveBefore);
  });

  it('重置存档清除旧键与全部按集键；重置后入场不自动弹浮层', async () => {
    window.localStorage.setItem(GAME_ANIMATION_SEEN_KEY, '1');
    seedSave({ progress: allUnlockedProgress() });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '重置存档' }));
    fireEvent.click(screen.getByRole('button', { name: '确认重置' }));
    expect(hasSeenGameAnimation()).toBe(false);
    for (const id of SERIES_EPISODE_IDS) {
      expect(hasSeenEpisode(id)).toBe(false);
      expect(window.localStorage.getItem(seriesEpisodeSeenKey(id))).toBeNull();
    }
    expect(window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '进入运行时' }));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(readSave().progress.best).toEqual({});
    expect(readSave().progress.unlocked).toEqual(['level-1']);
  });
});
