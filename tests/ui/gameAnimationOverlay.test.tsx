import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { applyAction, createGame } from '../../src/engine/engine';
import { level1 } from '../../src/levels/level1-qa';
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
import { allUnlockedProgress, readSave, seedSave, startCurrentPrep } from '../helpers/appHarness';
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

function clearAnimationSeen(): void {
  clearAllAnimationSeen();
}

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
  for (const id of SERIES_EPISODE_IDS) {
    expect(hasSeenEpisode(id)).toBe(false);
  }
}

function settledState() {
  let state = createGame(level1);
  state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
  state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' }).state;
  state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' }).state;
  state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' }).state;
  state = applyAction(state, { kind: 'submit' }).state;
  return state;
}

describe('GameScreen：按通关进度自动推荐下一集已解锁未看的系列浮层', () => {
  it('首次自动展示第 1 集注意力短片且不与概念卡叠加；打开不写已看；关闭写当前集已看并显示概念卡；再次挂载不自动弹', async () => {
    clearAnimationSeen();
    const { props, renderResult } = renderGame({ forcedConcept: true });
    const dialog = await screen.findByTestId('game-animation-modal');
    expect(dialog).toHaveAttribute('open');
    expect(screen.queryByTestId('concept-card')).toBeNull();
    const root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-anim-kind', 'concept');
    expect(root).toHaveAttribute('data-episode-id', 'attention');
    expect(root).toHaveAttribute('data-playing', 'true');
    // 仅显示不写标记：旧键与 7 个按集键都为空。
    expectNoAnimationSeen();

    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(hasSeenGameAnimation()).toBe(false);
    expect(seenKeyValues()).toEqual([
      null,
      '1',
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(props.onConceptSeen).toHaveBeenCalled();

    renderResult.unmount();
    renderGame({ forcedConcept: true });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
  });

  it('已看时直接显示概念卡，不弹动画浮层', () => {
    renderGame({ forcedConcept: true });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
  });

  it('第 1 集已看且第 2 集锁定时不再自动弹；通关后传入解锁数 2 才推荐第 2 集', () => {
    clearAnimationSeen();
    markEpisodeSeen('attention');
    renderGame({ forcedConcept: true });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    expect(hasSeenEpisode('self-attention')).toBe(false);
  });

  it('解锁数 2 且第 1 集已看时自动展示第 2 集；关闭写第 2 集已看；两集都看过不再弹', async () => {
    clearAnimationSeen();
    markEpisodeSeen('attention');
    const { renderResult } = renderGame({ forcedConcept: true, seriesUnlockedCount: 2 });
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'self-attention');
    expect(hasSeenEpisode('self-attention')).toBe(false);
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(hasSeenEpisode('self-attention')).toBe(true);
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(hasSeenGameAnimation()).toBe(false);
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();

    renderResult.unmount();
    renderGame({ forcedConcept: true, seriesUnlockedCount: 2 });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
  });

  it('自动浮层打开期间切换剧集，关闭只写最终展示的剧集', async () => {
    clearAnimationSeen();
    renderGame({ seriesUnlockedCount: 3 });
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    fireEvent.click(screen.getByTestId('game-animation-episode-self-attention'));
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'self-attention');
    expectNoAnimationSeen();
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(hasSeenEpisode('attention')).toBe(false);
    expect(hasSeenEpisode('self-attention')).toBe(true);
    expect(hasSeenEpisode('transformer')).toBe(false);
    expect(hasSeenGameAnimation()).toBe(false);
  });

  it('seriesUnlockedCount 归一化：0 视为 1；超过 7 视为 7', async () => {
    clearAnimationSeen();
    markEpisodeSeen('attention');
    const first = renderGame({ seriesUnlockedCount: 0 });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    first.renderResult.unmount();

    clearAnimationSeen();
    markEpisodeSeen('attention');
    markEpisodeSeen('self-attention');
    markEpisodeSeen('transformer');
    const second = renderGame({ seriesUnlockedCount: 99 });
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'tokens-embeddings');
    second.renderResult.unmount();
  });

  it('Esc 关闭自动浮层同样写当前集已看并继续到待展示概念卡', async () => {
    clearAnimationSeen();
    markEpisodeSeen('attention');
    renderGame({ forcedConcept: true, seriesUnlockedCount: 2 });
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'self-attention');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(hasSeenEpisode('self-attention')).toBe(true);
    expect(hasSeenGameAnimation()).toBe(false);
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
  });

  it('旧键只映射应用篇：只写旧键时仍自动推荐第 1 集；关闭写按集键且旧键保留', async () => {
    clearAnimationSeen();
    window.localStorage.setItem(GAME_ANIMATION_SEEN_KEY, '1');
    renderGame();
    const dialog = await screen.findByTestId('game-animation-modal');
    expect(dialog).toHaveAttribute('open');
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    for (const id of SERIES_EPISODE_IDS) {
      expect(hasSeenEpisode(id)).toBe(false);
    }
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(hasSeenGameAnimation()).toBe(true);
    expect(hasSeenEpisode('attention')).toBe(true);
    for (const id of SERIES_EPISODE_IDS) {
      if (id !== 'attention') expect(hasSeenEpisode(id)).toBe(false);
    }
  });

  it('恢复已结算存档时不自动弹浮层、不写任何已看键，直接显示结算层', () => {
    clearAnimationSeen();
    renderGame({ initialState: settledState() });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(screen.getByRole('dialog', { name: /交付/ })).toBeInTheDocument();
    expectNoAnimationSeen();
  });

  it('quickMode 跳过自动浮层且不写任何已看键；关闭 quickMode 后首次进入才自动推荐', async () => {
    clearAnimationSeen();
    const { renderResult } = renderGame({ quickMode: true });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expectNoAnimationSeen();
    renderResult.unmount();

    renderGame({ quickMode: false });
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    expectNoAnimationSeen();
  });

  it('quickMode 下手动打开并关闭写当前集已看；之后关闭 quickMode 不再自动弹', async () => {
    clearAnimationSeen();
    const { renderResult } = renderGame({ quickMode: true });
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(hasSeenEpisode('attention')).toBe(false);
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(hasSeenGameAnimation()).toBe(false);
    renderResult.unmount();

    renderGame({ quickMode: false });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
  });
});

describe('GameScreen：侧栏手动入口与浮层交互', () => {
  it('手动入口打开同一系列浮层；可切应用篇与预设并从 t=0 播放；关闭写当前展示集；草稿保留；无编辑/上传；焦点归还；可重开', async () => {
    // setup 默认 7 集已看 + 旧键已看：不会自动弹；移除旧键以验证应用篇关闭写回旧键。
    window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY);
    const { props } = renderGame();
    const input = screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '草稿保留' } });

    const manualButton = screen.getByTestId('open-game-animation');
    manualButton.focus();
    fireEvent.click(manualButton);
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    // 全已看时初始回退第 1 集。
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();

    fireEvent.click(screen.getByTestId('game-animation-app'));
    expect(screen.getByTestId('game-animation-preset-lighthouse')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByTestId('game-animation-preset-cat'));
    expect(screen.getByTestId('game-animation-preset-cat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('窗台上的橘猫');
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-t', '0.00');
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-playing', 'true');

    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    expect(hasSeenGameAnimation()).toBe(true);
    // 应用篇关闭不写按集键（setup 默认已看，保持不变）。
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(props.onExit).not.toHaveBeenCalled();
    expect(props.onResult).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement).value).toBe('草稿保留');
    expect(screen.getByTestId('workbench-topbar')).toBeInTheDocument();
    expect(manualButton).toHaveFocus();

    // 可重开，初始再次回退第 1 集。
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
  });

  it('手动入口初始为推荐集；按推荐关闭写按集键；概念集关闭不写旧键', async () => {
    clearAnimationSeen();
    markEpisodeSeen('attention');
    renderGame({ seriesUnlockedCount: 2, quickMode: true });
    expect(screen.queryByTestId('game-animation-modal')).toBeNull();
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'self-attention');
    expect(hasSeenEpisode('self-attention')).toBe(false);
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(hasSeenEpisode('self-attention')).toBe(true);
    expect(hasSeenGameAnimation()).toBe(false);
  });

  it('浮层打开时游戏快捷键 1/s/? 被禁用；关闭后恢复', async () => {
    renderGame();
    const selectedCard = (): string => document.querySelector('.deck__card--selected')?.textContent ?? '';
    expect(selectedCard()).toContain('说话');
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: '1' });
    fireEvent.keyDown(document.body, { key: 's' });
    fireEvent.keyDown(document.body, { key: '?' });
    expect(selectedCard()).toContain('说话');
    expect(screen.queryByTestId('submit-hint')).toBeNull();
    expect(screen.queryByTestId('shortcut-help')).toBeNull();

    fireEvent.click(screen.getByTestId('game-animation-close'));
    fireEvent.keyDown(document.body, { key: '1' });
    expect(selectedCard()).toContain('聚焦观察');
    fireEvent.keyDown(document.body, { key: '?' });
    expect(screen.getByTestId('shortcut-help')).toBeInTheDocument();
  });

  it('reduceMotion 生效时浮层内概念播放器初始静帧并显示「播放动效」，点击后可播放', async () => {
    clearAnimationSeen();
    renderGame({ reduceMotion: true });
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    const root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-anim-kind', 'concept');
    expect(root).toHaveAttribute('data-reduced', 'true');
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    const play = screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' });
    expect(play).toBeEnabled();
    fireEvent.click(play);
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(root).toHaveAttribute('data-playing', 'true');
  });
});

describe('App：进度传递、非持久化模式状态保持与重置存档清除标记', () => {
  it('今日挑战中自动浮层展示推荐集；打开/关闭浮层后仍在同一局，输入草稿保留，存档不被浮层改写', async () => {
    clearAnimationSeen();
    seedSave({ progress: allUnlockedProgress() });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '今日挑战' }));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(screen.getByTestId('workbench-topbar')).toBeInTheDocument();
    startCurrentPrep('all');

    const saveBefore = JSON.stringify(readSave());
    const input = screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '每日草稿' } });
    fireEvent.click(screen.getByTestId('open-game-animation'));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(screen.getByTestId('workbench-topbar')).toBeInTheDocument();
    expect((screen.getByLabelText(/对用户说话/) as HTMLTextAreaElement).value).toBe('每日草稿');
    expect(JSON.stringify(readSave())).toBe(saveBefore);
    expect(JSON.stringify(readSave())).not.toContain('animation-series-seen');
  });

  it('App 把 save.progress 推导的解锁数传给 GameScreen：通关 level-1 后自动推荐第 2 集', async () => {
    clearAnimationSeen();
    markEpisodeSeen('attention');
    seedSave({ progress: allUnlockedProgress({ best: { 'level-1': stars(1) } }) });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '进入运行时' }));
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'self-attention');
    expect(screen.getByTestId('game-animation-episode-attention')).toBeEnabled();
    expect(screen.getByTestId('game-animation-episode-self-attention')).toBeEnabled();
    expect(screen.getByTestId('game-animation-episode-transformer')).toBeDisabled();
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(hasSeenEpisode('self-attention')).toBe(true);
  });

  it('标题页重置存档清除旧键与全部 7 个按集键；重置后进入关卡再次自动弹出第 1 集', async () => {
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
    expect(await screen.findByTestId('game-animation-modal')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-anim-kind', 'concept');
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'attention');
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-playing', 'true');
    // 准备阶段不写存档；关闭浮层与概念卡后概念已看写入新的 v3 存档。
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    expect(readSave().progress.best).toEqual({});
    expect(readSave().progress.unlocked).toEqual(['level-1']);
  });

  it('reduced 浮层 opt-in 不写回存档偏好', async () => {
    clearAnimationSeen();
    seedSave({ progress: allUnlockedProgress(), prefs: { reduceMotion: true } });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '进入运行时' }));
    expect(await screen.findByTestId('llm-anim')).toHaveAttribute('data-anim-kind', 'concept');
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-reduced', 'true');
    expect(frameQueue.size).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' }));
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-reduced', 'false');
    expect(readSave().prefs.reduceMotion).toBe(true);
  });
});
