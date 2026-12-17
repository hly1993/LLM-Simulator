/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SERIES_EPISODES, SERIES_META } from '../../src/features/animation-series/episodes';
import { filterSeriesEpisodes } from '../../src/features/animation-series/search';
import type { EpisodeViewId } from '../../src/features/animation-series/types';
import {
  clearAllAnimationSeen,
  hasSeenEpisode,
  seriesEpisodeSeenKey,
} from '../../src/storage/gameAnimationSeen';
import { GameAnimationModal } from '../../src/ui/components/GameAnimationModal';
import { installCanvasMock, type CanvasMockHandle } from '../helpers/canvasMock';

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

function runFrame(ts: number): void {
  const cbs = Array.from(frameQueue.values());
  frameQueue.clear();
  act(() => {
    cbs.forEach((cb) => cb(ts));
  });
}

function renderModal(
  overrides: {
    unlockedCount?: number;
    initialEpisodeId?: EpisodeViewId;
    reduced?: boolean;
    onClose?: (viewedEpisodeId: EpisodeViewId) => void;
  } = {},
): { onClose: ReturnType<typeof vi.fn> } {
  const onClose = vi.fn((_viewedEpisodeId: EpisodeViewId) => undefined);
  render(
    <GameAnimationModal
      unlockedCount={overrides.unlockedCount ?? 1}
      initialEpisodeId={overrides.initialEpisodeId ?? 'attention'}
      reduced={overrides.reduced ?? false}
      onClose={overrides.onClose ?? onClose}
    />,
  );
  return { onClose };
}

function expectNoEpisodeKeys(): void {
  for (const ep of SERIES_EPISODES) {
    expect(hasSeenEpisode(ep.id)).toBe(false);
  }
  for (const ep of SERIES_EPISODES) {
    expect(window.localStorage.getItem(seriesEpisodeSeenKey(ep.id))).toBeNull();
  }
}

describe('GameAnimationModal：系列浮层默认状态', () => {
  it('展示系列标题、当前集、第 1 集概念播放器与 7 集 chips（锁定禁用+解锁条件）、应用篇入口；无编辑/上传', () => {
    clearAllAnimationSeen();
    const { onClose } = renderModal();
    const dialog = screen.getByTestId('game-animation-modal');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('open');
    expect(screen.getByRole('dialog', { name: new RegExp(SERIES_META.title) })).toBe(dialog);
    expect(screen.getByText('OPTIONAL BRIEFING · 推理动画')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(SERIES_META.title);
    const current = screen.getByTestId('game-animation-current');
    expect(current).toHaveTextContent(`第 1 / 7 集 · ${SERIES_EPISODES[0].title}`);

    const root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-anim-kind', 'concept');
    expect(root).toHaveAttribute('data-episode-id', 'attention');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(root).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(screen.getByTestId('concept-anim-scene-counter')).toHaveTextContent('01 / 06');
    expect(screen.getAllByRole('button', { name: /^跳到第 / })).toHaveLength(
      SERIES_EPISODES[0].scenes.length,
    );
    expect(screen.getByTestId('concept-anim-scene-title').tagName).toBe('H3');
    expect(frameQueue.size).toBe(1);

    // 打开后焦点落在动画播放/暂停按钮，Space 不会误触关闭。
    const play = screen.getByRole('button', { name: '暂停播放（空格）' });
    expect(play).toHaveFocus();
    fireEvent.keyDown(play, { code: 'Space', key: ' ' });
    expect(onClose).not.toHaveBeenCalled();
    expect(root).toHaveAttribute('data-playing', 'true');

    for (const ep of SERIES_EPISODES) {
      const chip = screen.getByTestId(`game-animation-episode-${ep.id}`);
      expect(chip).toHaveTextContent(String(ep.order).padStart(2, '0'));
      expect(chip).toHaveTextContent(ep.short);
      if (ep.order === 1) {
        expect(chip).toBeEnabled();
        expect(chip).toHaveAttribute('data-state', 'unseen');
        expect(chip).toHaveAttribute('aria-current', 'true');
      } else {
        expect(chip).toBeDisabled();
        expect(chip).toHaveAttribute('data-state', 'locked');
        expect(chip).not.toHaveAttribute('aria-current');
        expect(chip).toHaveTextContent(`通关第 ${ep.order - 1} 关解锁`);
      }
    }
    const appChip = screen.getByTestId('game-animation-app');
    expect(appChip).toBeEnabled();
    expect(appChip).toHaveTextContent('应用篇 · 多模态读图');
    expect(appChip).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('game-animation-close')).toHaveTextContent('关闭并继续');
    expect(screen.getByTestId('game-animation-close')).toBeEnabled();
    expect(screen.getByLabelText('搜索剧集')).toHaveAttribute('type', 'search');
    expect(screen.getByTestId('game-animation-search-status')).toHaveTextContent('共 7 集');
    expect(screen.queryByTestId('game-animation-search-clear')).toBeNull();
    expect(screen.queryByTestId('game-animation-search-empty')).toBeNull();

    // 概念集固定内容：无编辑/上传/预设。
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(screen.queryByTestId('llm-anim-edit-toggle')).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByTestId('game-animation-preset-lighthouse')).toBeNull();
    expect(screen.queryByTestId('game-animation-preset-cat')).toBeNull();

    // 浮层只展示不写已看。
    expectNoEpisodeKeys();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('点击已解锁集切换播放器从 t=0 重挂载、aria-current 更新、焦点回播放按钮并写；点击锁定集无效', () => {
    clearAllAnimationSeen();
    const { onClose } = renderModal({ unlockedCount: 3 });
    // unlockedCount=3：attention(1)/self-attention(2)/transformer(3) 解锁，tokens-embeddings(4) 起锁定。
    const selfChip = screen.getByTestId('game-animation-episode-self-attention');
    expect(selfChip).toBeEnabled();
    fireEvent.click(selfChip);

    const root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-episode-id', 'self-attention');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(root).toHaveAttribute('data-scene-id', 'full-connect');
    expect(selfChip).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('game-animation-episode-attention')).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('game-animation-current')).toHaveTextContent(
      `第 2 / 7 集 · ${SERIES_EPISODES[1].title}`,
    );
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveFocus();
    expect(frameQueue.size).toBe(1);

    const locked = screen.getByTestId('game-animation-episode-tokens-embeddings');
    expect(locked).toBeDisabled();
    expect(locked).toHaveAttribute('data-state', 'locked');
    expect(locked).toHaveTextContent('通关第 3 关解锁');
    fireEvent.click(locked);
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-episode-id', 'self-attention');
    expect(screen.getByTestId('game-animation-current')).toHaveTextContent('第 2 / 7 集');
    // 浮层内切换/关闭都不直接写存储（由 GameScreen 处理）。
    expectNoEpisodeKeys();

    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith('self-attention');
  });

  it('切换后 Esc 也返回当前选中集 id', () => {
    clearAllAnimationSeen();
    const { onClose } = renderModal({ unlockedCount: 2 });
    fireEvent.click(screen.getByTestId('game-animation-episode-self-attention'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledWith('self-attention');
  });

  it('initialEpisodeId=multimodal 时直接展示应用篇并兼容初始为应用篇', () => {
    clearAllAnimationSeen();
    const { onClose } = renderModal({ initialEpisodeId: 'multimodal', unlockedCount: 1 });
    expect(screen.getByTestId('game-animation-app')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('game-animation-current')).toHaveTextContent(
      '应用篇 · 多模态大模型如何读懂一张图',
    );
    expect(screen.getByTestId('llm-anim')).not.toHaveAttribute('data-anim-kind');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('月夜灯塔');
    expect(screen.getByTestId('game-animation-preset-lighthouse')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(onClose).toHaveBeenCalledWith('multimodal');
  });
});

describe('GameAnimationModal：搜索', () => {
  it('过滤概念 chips；锁定命中仍禁用带解锁条件；状态/空态/清除；不改变当前播放与已看', () => {
    clearAllAnimationSeen();
    renderModal({ unlockedCount: 1 });
    runFrame(0);
    runFrame(100);
    const root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-t', '0.10');

    const input = screen.getByLabelText('搜索剧集') as HTMLInputElement;
    expect(input).toHaveAttribute('placeholder', '搜索概念：注意力 / Transformer / KV Cache');
    fireEvent.change(input, { target: { value: 'KV Cache' } });

    const expectedIds = filterSeriesEpisodes('KV Cache').map((ep) => ep.id);
    expect(expectedIds).toContain('kv-cache-generation');
    for (const ep of SERIES_EPISODES) {
      if (expectedIds.includes(ep.id)) {
        expect(screen.getByTestId(`game-animation-episode-${ep.id}`)).toBeInTheDocument();
      } else {
        expect(screen.queryByTestId(`game-animation-episode-${ep.id}`)).toBeNull();
      }
    }
    expect(screen.getByTestId('game-animation-search-status')).toHaveTextContent(
      `找到 ${expectedIds.length} 集`,
    );
    const kv = screen.getByTestId('game-animation-episode-kv-cache-generation');
    expect(kv).toBeDisabled();
    expect(kv).toHaveAttribute('data-state', 'locked');
    expect(kv).toHaveTextContent('通关第 6 关解锁');
    expect(screen.getByTestId('game-animation-search-clear')).toBeInTheDocument();
    // 应用篇 chip 不受搜索过滤。
    expect(screen.getByTestId('game-animation-app')).toBeInTheDocument();

    // 当前展示即使被过滤也保持原状；搜索不写已看。
    expect(screen.queryByTestId('game-animation-episode-attention')).toBeNull();
    expect(root).toHaveAttribute('data-episode-id', 'attention');
    expect(root).toHaveAttribute('data-t', '0.10');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(screen.getByTestId('game-animation-current')).toHaveTextContent('第 1 / 7 集');
    expectNoEpisodeKeys();

    fireEvent.change(input, { target: { value: '不存在' } });
    expect(screen.getByTestId('game-animation-search-status')).toHaveTextContent(
      '没有匹配「不存在」的剧集',
    );
    expect(screen.getByTestId('game-animation-search-empty')).toHaveTextContent(
      '没有匹配「不存在」的剧集，试试「注意力」「位置」「KV Cache」。',
    );
    for (const ep of SERIES_EPISODES) {
      expect(screen.queryByTestId(`game-animation-episode-${ep.id}`)).toBeNull();
    }
    expect(screen.getByTestId('game-animation-app')).toBeInTheDocument();
    expect(root).toHaveAttribute('data-episode-id', 'attention');

    fireEvent.click(screen.getByTestId('game-animation-search-clear'));
    const cleared = screen.getByLabelText('搜索剧集') as HTMLInputElement;
    expect(cleared.value).toBe('');
    expect(screen.getByTestId('game-animation-search-status')).toHaveTextContent('共 7 集');
    expect(screen.queryByTestId('game-animation-search-empty')).toBeNull();
    expect(screen.queryByTestId('game-animation-search-clear')).toBeNull();
    expect(screen.getAllByTestId(/^game-animation-episode-/)).toHaveLength(7);
  });

  it('搜索框聚焦时按 Space/ArrowRight/R 不控制播放器', () => {
    clearAllAnimationSeen();
    const { onClose } = renderModal({ unlockedCount: 1 });
    runFrame(0);
    runFrame(100);
    const root = screen.getByTestId('llm-anim');
    const input = screen.getByLabelText('搜索剧集');
    input.focus();
    fireEvent.keyDown(input, { key: ' ', code: 'Space' });
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.keyDown(input, { key: 'r' });
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(root).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(root).toHaveAttribute('data-t', '0.10');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('GameAnimationModal：应用篇与预设', () => {
  it('点击应用篇 chip 展示旧多模态播放器与预设、切预设从头播放、无编辑/上传、关闭返回 multimodal', () => {
    clearAllAnimationSeen();
    const { onClose } = renderModal({ unlockedCount: 1 });
    fireEvent.click(screen.getByTestId('game-animation-app'));

    const appChip = screen.getByTestId('game-animation-app');
    expect(appChip).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('game-animation-episode-attention')).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByTestId('game-animation-current')).toHaveTextContent(
      '应用篇 · 多模态大模型如何读懂一张图',
    );
    let root = screen.getByTestId('llm-anim');
    expect(root).not.toHaveAttribute('data-anim-kind');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('月夜灯塔');
    expect(screen.getByTestId('game-animation-preset-lighthouse')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('game-animation-preset-cat')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('01 · 双模态输入');
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveFocus();
    expect(frameQueue.size).toBe(1);

    runFrame(0);
    runFrame(100);
    expect(root).toHaveAttribute('data-t', '0.10');

    fireEvent.click(screen.getByTestId('game-animation-preset-cat'));
    expect(screen.getByTestId('game-animation-preset-cat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('game-animation-preset-lighthouse')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('窗台上的橘猫');
    root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveFocus();
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();

    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(onClose).toHaveBeenCalledWith('multimodal');
  });

  it('切回概念集隐藏预设并从 t=0 播放概念集；再切回应用篇保留所选预设并从 t=0 播放', () => {
    clearAllAnimationSeen();
    renderModal({ unlockedCount: 2 });
    fireEvent.click(screen.getByTestId('game-animation-app'));
    fireEvent.click(screen.getByTestId('game-animation-preset-cat'));

    fireEvent.click(screen.getByTestId('game-animation-episode-attention'));
    expect(screen.queryByTestId('game-animation-preset-lighthouse')).toBeNull();
    expect(screen.queryByTestId('game-animation-preset-cat')).toBeNull();
    let root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-anim-kind', 'concept');
    expect(root).toHaveAttribute('data-episode-id', 'attention');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(root).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(screen.getByTestId('game-animation-app')).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveFocus();

    fireEvent.click(screen.getByTestId('game-animation-app'));
    expect(screen.getByTestId('game-animation-app')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('game-animation-preset-cat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('game-animation-preset-lighthouse')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    root = screen.getByTestId('llm-anim');
    expect(root).not.toHaveAttribute('data-anim-kind');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('窗台上的橘猫');
    expect(root).toHaveAttribute('data-t', '0.00');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveFocus();
  });
});

describe('GameAnimationModal：reduced 与键盘', () => {
  it('reduced=true 初始概念播放器静帧、无 rAF、显示「播放动效」；点击 opt-in 播放；关闭返回当前 id', () => {
    clearAllAnimationSeen();
    const { onClose } = renderModal({ reduced: true });
    const root = screen.getByTestId('llm-anim');
    expect(root).toHaveAttribute('data-anim-kind', 'concept');
    expect(root).toHaveAttribute('data-reduced', 'true');
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(root).toHaveAttribute('data-t', '10.00');
    expect(frameQueue.size).toBe(0);
    const play = screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' });
    expect(play).toBeEnabled();
    expect(play).toHaveTextContent('播放动效');
    expect(play).toHaveFocus();

    fireEvent.click(play);
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(frameQueue.size).toBe(1);

    fireEvent.click(screen.getByTestId('game-animation-close'));
    expect(onClose).toHaveBeenCalledWith('attention');
  });

  it('浮层内动画可用键盘播放/暂停与切幕（焦点在播放器/body 时）；Esc 由 dialog 处理', () => {
    clearAllAnimationSeen();
    const { onClose } = renderModal();
    const root = screen.getByTestId('llm-anim');

    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' });
    expect(root).toHaveAttribute('data-playing', 'false');

    const play = screen.getByRole('button', { name: '开始播放（空格）' });
    fireEvent.keyDown(play, { key: 'ArrowRight' });
    expect(root).toHaveAttribute('data-scene-id', 'qk-scores');

    fireEvent.keyDown(play, { key: 'r' });
    expect(root).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(root).toHaveAttribute('data-playing', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledWith('attention');
  });
});

describe('GameAnimationModal：F-02 初始可见性布局结构', () => {
  it('顶部容器包含标题/当前集/关闭/搜索/chips/应用篇，播放器在其外：可 sticky 保持初始可见', () => {
    clearAllAnimationSeen();
    renderModal();
    const top = document.querySelector('.llm-anim-game__top');
    expect(top).not.toBeNull();
    expect(top).toContainElement(screen.getByRole('heading', { level: 2 }));
    expect(top).toContainElement(screen.getByTestId('game-animation-current'));
    expect(top).toContainElement(screen.getByTestId('game-animation-close'));
    expect(top).toContainElement(screen.getByLabelText('搜索剧集'));
    for (const ep of SERIES_EPISODES) {
      expect(top).toContainElement(screen.getByTestId(`game-animation-episode-${ep.id}`));
    }
    expect(top).toContainElement(screen.getByTestId('game-animation-app'));
    expect(top).not.toContainElement(screen.getByTestId('llm-anim'));
    // 焦点仍在播放按钮，不改变行为。
    expect(screen.getByRole('button', { name: '暂停播放（空格）' })).toHaveFocus();
  });

  it('CSS：浮层顶部 sticky、播放器按视口高度约束、允许内部滚动兜底', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/llm-animation.css'), 'utf8');
    expect(css).toMatch(/\.llm-anim-game__top\s*\{[^}]*position:\s*sticky/s);
    expect(css).toMatch(/\.llm-anim-game__top\s*\{[^}]*top:\s*0/s);
    expect(css).toMatch(/\.llm-anim-game__top\s*\{[^}]*background:\s*var\(--c-panel\)/s);
    expect(css).toMatch(
      /\.llm-anim-game__player\s*\{[^}]*width:\s*min\(100%,\s*1120px,\s*calc\(\(92vh - 410px\) \* 16 \/ 9\)\)/s,
    );
    expect(css).toMatch(/\.llm-anim-game-modal\s*\{[^}]*max-height:\s*92vh/s);
    expect(css).toMatch(/\.llm-anim-game-modal\s*\{[^}]*overflow-y:\s*auto/s);
  });
});
