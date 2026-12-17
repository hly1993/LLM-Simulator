/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { SERIES_META, SERIES_EPISODES } from '../../src/features/animation-series/episodes';
import { filterSeriesEpisodes } from '../../src/features/animation-series/search';
import { SERIES_EPISODE_IDS } from '../../src/features/animation-series/types';
import {
  GAME_ANIMATION_SEEN_KEY,
  clearAllAnimationSeen,
  hasSeenEpisode,
  hasSeenGameAnimation,
  markEpisodeSeen,
  seriesEpisodeSeenKey,
} from '../../src/storage/gameAnimationSeen';
import { emptyProgress, type BestScore, type Progress } from '../../src/storage/save';
import { LlmAnimationScreen } from '../../src/ui/screens/LlmAnimationScreen';
import { allUnlockedProgress, readSave, seedSave } from '../helpers/appHarness';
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

const STORY_LEVELS = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6'] as const;

function stars(n: 0 | 1 | 2 | 3): BestScore {
  return { total: n * 10, stars: n, steps: 1, tokens: 1, at: '2026-12-16T00:00:00.000Z' };
}

function progressWithCleared(count: number): Progress {
  const best: Progress['best'] = {};
  for (const levelId of STORY_LEVELS.slice(0, count)) {
    best[levelId] = stars(1);
  }
  return { ...emptyProgress(), best };
}

function renderScreen(progress?: Progress): { onBack: ReturnType<typeof vi.fn> } {
  const onBack = vi.fn();
  render(<LlmAnimationScreen onBack={onBack} progress={progress} />);
  return { onBack };
}

function openApp(): void {
  fireEvent.click(screen.getByTestId('series-app-entry'));
}

function openEditor(): void {
  fireEvent.click(screen.getByTestId('llm-anim-edit-toggle'));
}

function rootEl(): HTMLElement {
  return screen.getByTestId('llm-anim');
}

function runFrame(ts: number): void {
  const cbs = Array.from(frameQueue.values());
  frameQueue.clear();
  act(() => {
    cbs.forEach((cb) => cb(ts));
  });
}

/**
 * 概念短片 45–60s：首帧只建基准，之后每帧最多推进 0.1s。
 * 按帧队列循环推进直到末幕终点（队列清空）；上限 700 帧覆盖最长 60s（600 帧）。
 */
function driveConceptToEnd(): void {
  runFrame(0);
  let ts = 0;
  for (let i = 0; i < 700; i += 1) {
    if (frameQueue.size === 0) break;
    ts += 100;
    runFrame(ts);
  }
}

function seenKeyValues(): Array<string | null> {
  return [GAME_ANIMATION_SEEN_KEY, ...SERIES_EPISODE_IDS.map(seriesEpisodeSeenKey)].map((key) =>
    window.localStorage.getItem(key),
  );
}

function expectNoSeenKeys(): void {
  expect(seenKeyValues()).toEqual([null, null, null, null, null, null, null, null]);
}

describe('LlmAnimationScreen：系列主页默认状态', () => {
  it('展示唯一 h1、7 集目录、进度、搜索默认态与第 1 集自动播放；加载不写已看键', () => {
    clearAllAnimationSeen();
    renderScreen();

    expect(screen.getByTestId('llm-animation-screen')).toBeInTheDocument();
    expect(screen.getByTestId('llm-animation-screen')).toHaveClass('llm-anim-series');
    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(SERIES_META.title);
    expect(screen.getByText(SERIES_META.kicker)).toBeInTheDocument();
    expect(screen.getByText(SERIES_META.subtitle)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /返回标题/ })).toBeInTheDocument();
    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 1 / 7 · 已看 0 / 7');

    for (const ep of SERIES_EPISODES) {
      const button = screen.getByTestId(`series-episode-${ep.id}`);
      expect(button).toHaveTextContent(String(ep.order).padStart(2, '0'));
      expect(button).toHaveTextContent(ep.short);
      expect(button).toHaveTextContent(`${ep.duration} 秒`);
      if (ep.order === 1) {
        expect(button).toBeEnabled();
        expect(button).toHaveAttribute('data-state', 'unseen');
        expect(button).toHaveAttribute('aria-current', 'true');
        expect(button).toHaveTextContent('未看');
      } else {
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute('data-state', 'locked');
        expect(button).not.toHaveAttribute('aria-current');
        expect(button).toHaveTextContent('锁定');
        expect(button).toHaveTextContent(`通关第 ${ep.order - 1} 关解锁`);
      }
    }

    const search = screen.getByLabelText('搜索剧集');
    expect(search).toHaveAttribute('type', 'search');
    expect(search).toHaveValue('');
    expect(screen.getByTestId('series-search-status')).toHaveTextContent('共 7 集');
    expect(screen.queryByTestId('series-search-clear')).toBeNull();
    expect(screen.queryByTestId('series-search-empty')).toBeNull();

    // 应用篇独立入口：不计入 7 集进度、默认未选中、不参与解锁。
    expect(screen.getByText('应用篇 · 不计入 7 集进度')).toBeInTheDocument();
    const appEntry = screen.getByTestId('series-app-entry');
    expect(appEntry).toHaveTextContent('应用篇 · 多模态读图');
    expect(appEntry).toHaveTextContent('多模态大模型如何读懂一张图 · 7 幕 · 108 秒');
    expect(appEntry).toHaveTextContent('未看');
    expect(appEntry).toHaveAttribute('data-state', 'unseen');
    expect(appEntry).toBeEnabled();
    expect(appEntry).not.toHaveAttribute('aria-current');

    // 选中第 1 集：详情 h2、场景标题 h3、概念播放器自动播放。
    const h2s = screen.getAllByRole('heading', { level: 2 });
    expect(h2s).toHaveLength(1);
    expect(h2s[0]).toHaveTextContent(SERIES_EPISODES[0].title);
    const detailMeta = screen.getByTestId('series-detail-meta');
    expect(detailMeta).toHaveTextContent(`${SERIES_EPISODES[0].duration} 秒`);
    expect(detailMeta).toHaveTextContent(`${SERIES_EPISODES[0].scenes.length} 幕`);
    const sceneTitle = screen.getByTestId('concept-anim-scene-title');
    expect(sceneTitle.tagName).toBe('H3');
    expect(rootEl()).toHaveAttribute('data-anim-kind', 'concept');
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(screen.getByTestId('concept-anim-scene-counter')).toHaveTextContent('01 / 06');
    expect(screen.getAllByRole('button', { name: /^跳到第 / })).toHaveLength(
      SERIES_EPISODES[0].scenes.length,
    );
    expect(frameQueue.size).toBe(1);
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(screen.queryByTestId('llm-anim-edit-toggle')).toBeNull();
    expect(screen.queryByTestId('llm-anim-preset-lighthouse')).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();

    // 默认选中不写已看。
    expectNoSeenKeys();
    expect(hasSeenEpisode('attention')).toBe(false);
  });

  it('点击锁定剧集无效：不改变选中/播放器/已看', () => {
    clearAllAnimationSeen();
    renderScreen();
    const locked = screen.getByTestId('series-episode-self-attention');
    expect(locked).toBeDisabled();
    fireEvent.click(locked);
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(locked).toHaveAttribute('data-state', 'locked');
    expect(screen.getByTestId('series-episode-attention')).toHaveAttribute('aria-current', 'true');
    expect(hasSeenEpisode('self-attention')).toBe(false);
    expectNoSeenKeys();
  });

  it('按 progress 星级解锁；已看计数不含应用篇；默认选中下一集已解锁未看', () => {
    clearAllAnimationSeen();
    markEpisodeSeen('attention');
    renderScreen(progressWithCleared(1)); // 通关 1 关 → 解锁 2 集

    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 2 / 7 · 已看 1 / 7');
    expect(screen.getByTestId('series-episode-attention')).toHaveAttribute('data-state', 'seen');
    expect(screen.getByTestId('series-episode-attention')).toHaveTextContent('已看');
    const second = screen.getByTestId('series-episode-self-attention');
    expect(second).toBeEnabled();
    expect(second).toHaveAttribute('data-state', 'unseen');
    expect(second).toHaveAttribute('aria-current', 'true');
    const third = screen.getByTestId('series-episode-transformer');
    expect(third).toBeDisabled();
    expect(third).toHaveTextContent('通关第 2 关解锁');
    expect(rootEl()).toHaveAttribute('data-episode-id', 'self-attention');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(SERIES_EPISODES[1].title);
    expect(screen.getByTestId('series-app-entry')).toHaveAttribute('data-state', 'unseen');
  });

  it('全部解锁且全部已看时默认回退第 1 集，进度 7 / 7', () => {
    // setup 默认 7 集已看 + 应用篇旧键已看。
    renderScreen(progressWithCleared(6));
    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 7 / 7 · 已看 7 / 7');
    for (const ep of SERIES_EPISODES) {
      const button = screen.getByTestId(`series-episode-${ep.id}`);
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute('data-state', 'seen');
    }
    expect(screen.getByTestId('series-episode-attention')).toHaveAttribute('aria-current', 'true');
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(screen.getByTestId('series-app-entry')).toHaveAttribute('data-state', 'seen');
  });

  it('progress 变化导致当前选中概念集锁定则回退第 1 集，不写已看', () => {
    clearAllAnimationSeen();
    const { rerender } = render(<LlmAnimationScreen onBack={vi.fn()} progress={progressWithCleared(2)} />);
    fireEvent.click(screen.getByTestId('series-episode-transformer'));
    expect(rootEl()).toHaveAttribute('data-episode-id', 'transformer');
    expect(hasSeenEpisode('transformer')).toBe(true);

    rerender(<LlmAnimationScreen onBack={vi.fn()} progress={progressWithCleared(0)} />);
    expect(screen.getByTestId('series-episode-attention')).toHaveAttribute('aria-current', 'true');
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(hasSeenEpisode('attention')).toBe(false);
  });
});

describe('LlmAnimationScreen：选择、已看与 onEnd', () => {
  it('默认选中播放到终点时写当前集已看并刷新进度；点击已解锁集切换并从 t=0 播放并写已看', () => {
    clearAllAnimationSeen();
    renderScreen(progressWithCleared(2)); // 解锁 3 集：attention / self-attention / transformer
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(hasSeenEpisode('attention')).toBe(false);

    driveConceptToEnd();
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 3 / 7 · 已看 1 / 7');
    expect(screen.getByTestId('series-episode-attention')).toHaveAttribute('data-state', 'seen');
    expect(screen.getByTestId('series-episode-attention')).toHaveTextContent('已看');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'attention-formula');
    expect(rootEl()).toHaveAttribute('data-playing', 'false');

    fireEvent.click(screen.getByTestId('series-episode-self-attention'));
    expect(rootEl()).toHaveAttribute('data-episode-id', 'self-attention');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'full-connect');
    expect(screen.getByTestId('series-episode-self-attention')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('series-episode-self-attention')).toHaveAttribute('data-state', 'seen');
    expect(screen.getByTestId('series-episode-attention')).not.toHaveAttribute('aria-current');
    expect(hasSeenEpisode('self-attention')).toBe(true);
    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 3 / 7 · 已看 2 / 7');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(SERIES_EPISODES[1].title);
    expect(frameQueue.size).toBe(1);

    // 再播放到终点：不会误写其它集。
    driveConceptToEnd();
    expect(hasSeenEpisode('transformer')).toBe(false);
    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 3 / 7 · 已看 2 / 7');
  });
});

describe('LlmAnimationScreen：搜索', () => {
  it('过滤 7 集目录；锁定命中仍禁用并显示解锁条件；状态/空态/清除；不改变选中/播放/已看', () => {
    clearAllAnimationSeen();
    renderScreen();
    runFrame(0);
    runFrame(100);
    const beforeT = rootEl().getAttribute('data-t');
    expect(beforeT).toBe('0.10');

    const input = screen.getByLabelText('搜索剧集') as HTMLInputElement;
    expect(input).toHaveAttribute('placeholder', '搜索概念：注意力 / Transformer / KV Cache');
    fireEvent.change(input, { target: { value: 'KV Cache' } });

    const expectedIds = filterSeriesEpisodes('KV Cache').map((ep) => ep.id);
    expect(expectedIds).toContain('kv-cache-generation');
    for (const ep of SERIES_EPISODES) {
      if (expectedIds.includes(ep.id)) {
        expect(screen.getByTestId(`series-episode-${ep.id}`)).toBeInTheDocument();
      } else {
        expect(screen.queryByTestId(`series-episode-${ep.id}`)).toBeNull();
      }
    }
    expect(screen.getByTestId('series-search-status')).toHaveTextContent(
      `找到 ${expectedIds.length} 集`,
    );
    const kv = screen.getByTestId('series-episode-kv-cache-generation');
    expect(kv).toBeDisabled();
    expect(kv).toHaveAttribute('data-state', 'locked');
    expect(kv).toHaveTextContent('通关第 6 关解锁');
    expect(screen.getByTestId('series-search-clear')).toHaveAttribute('aria-label', '清除搜索');
    expect(screen.getByTestId('series-app-entry')).toBeInTheDocument();

    // 当前选中被搜索过滤掉，详情与播放器保持原状；搜索不写已看。
    expect(screen.queryByTestId('series-episode-attention')).toBeNull();
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(rootEl()).toHaveAttribute('data-t', beforeT ?? '');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(SERIES_EPISODES[0].title);
    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 1 / 7 · 已看 0 / 7');
    expectNoSeenKeys();

    // 无命中：状态文本 + 空态提示。
    fireEvent.change(input, { target: { value: '不存在' } });
    expect(screen.getByTestId('series-search-status')).toHaveTextContent(
      '没有匹配「不存在」的剧集',
    );
    expect(screen.getByTestId('series-search-empty')).toHaveTextContent(
      '没有匹配「不存在」的剧集，试试「注意力」「位置」「KV Cache」。',
    );
    for (const ep of SERIES_EPISODES) {
      expect(screen.queryByTestId(`series-episode-${ep.id}`)).toBeNull();
    }
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');

    // 清除：恢复 7 集、状态与焦点在输入框。
    fireEvent.click(screen.getByTestId('series-search-clear'));
    const clearedInput = screen.getByLabelText('搜索剧集') as HTMLInputElement;
    expect(clearedInput.value).toBe('');
    expect(clearedInput).toHaveFocus();
    expect(screen.getByTestId('series-search-status')).toHaveTextContent('共 7 集');
    expect(screen.queryByTestId('series-search-empty')).toBeNull();
    expect(screen.queryByTestId('series-search-clear')).toBeNull();
    expect(screen.getAllByTestId(/^series-episode-/)).toHaveLength(7);
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(rootEl()).toHaveAttribute('data-t', beforeT ?? '');
  });

  it('搜索框聚焦时按 Space/方向键/R 不控制播放器', () => {
    clearAllAnimationSeen();
    renderScreen();
    runFrame(0);
    runFrame(100);
    const input = screen.getByLabelText('搜索剧集');
    input.focus();
    fireEvent.keyDown(input, { key: ' ', code: 'Space' });
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.keyDown(input, { key: 'r' });
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokens-qkv');
    expect(rootEl()).toHaveAttribute('data-t', '0.10');
  });
});

describe('LlmAnimationScreen：应用篇（既有功能兼容）', () => {
  it('点击应用篇入口写旧键、切换 h2/h3、不显示概念播放器、不计入 7 集进度；切回概念集关闭编辑器并丢弃草稿', () => {
    clearAllAnimationSeen();
    renderScreen(); // 仅第 1 集解锁
    openApp();

    expect(hasSeenGameAnimation()).toBe(true);
    expect(screen.getByTestId('series-app-entry')).toHaveAttribute('data-state', 'seen');
    expect(screen.getByTestId('series-app-entry')).toHaveAttribute('aria-current', 'true');
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      '应用篇：多模态大模型如何读懂一张图',
    );
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('01 · 双模态输入');
    expect(rootEl()).not.toHaveAttribute('data-anim-kind');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(screen.getByTestId('llm-anim-preset-lighthouse')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('llm-anim-preset-cat')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('llm-anim-edit-toggle')).toHaveTextContent('编辑文案与图片');
    expect(frameQueue.size).toBe(1);
    // 已看计数不含应用篇；概念集仍只有第 1 集可点。
    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 1 / 7 · 已看 0 / 7');
    expect(screen.getByTestId('series-episode-self-attention')).toBeDisabled();

    openEditor();
    fireEvent.change(screen.getByLabelText(/用户提问/), { target: { value: '临时草稿' } });
    fireEvent.click(screen.getByTestId('series-episode-attention'));
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(rootEl()).toHaveAttribute('data-anim-kind', 'concept');
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(hasSeenEpisode('attention')).toBe(true);
    expect(screen.getByTestId('series-progress')).toHaveTextContent('已解锁 1 / 7 · 已看 1 / 7');
    expect(screen.getByTestId('series-app-entry')).toHaveAttribute('data-state', 'seen');
    expect(screen.getByTestId('series-app-entry')).not.toHaveAttribute('aria-current');

    // 切回应用篇：未应用草稿已丢弃，编辑器恢复为当前已应用内容。
    openApp();
    openEditor();
    expect((screen.getByLabelText(/用户提问/) as HTMLInputElement).value).toBe(
      '这张图里有什么？光从哪里来？',
    );
  });

  it('应用篇：预设切换更新全部数据并从头播放；切回灯塔恢复', () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    fireEvent.click(screen.getByRole('button', { name: '橘猫窗台' }));
    expect(screen.getByTestId('llm-anim-preset-cat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('llm-anim-preset-lighthouse')).toHaveAttribute('aria-pressed', 'false');
    const summary = screen.getByTestId('llm-anim-summary');
    expect(summary).toHaveTextContent('窗台上的橘猫');
    expect(summary).toHaveTextContent('窗台上有什么？它在看什么？');
    expect(summary).toHaveTextContent('第 1 幕 双模态输入');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(screen.getByTestId('llm-anim-apply-status')).toHaveTextContent('橘猫窗台');
    expect(frameQueue.size).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: '月夜灯塔' }));
    expect(screen.getByTestId('llm-anim-preset-lighthouse')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('月夜灯塔');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('这张图里有什么？光从哪里来？');
  });

  it('编辑器打开时切预设会同步草稿并收起编辑器', () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    expect(screen.getByTestId('llm-anim-editor')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '橘猫窗台' }));
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    openEditor();
    const prompt = screen.getByLabelText(/用户提问/) as HTMLInputElement;
    const answer = screen.getByLabelText(/模型回答/) as HTMLInputElement;
    expect(prompt.value).toBe('窗台上有什么？它在看什么？');
    expect(answer.value).toBe('一只橘猫趴在窗台，望着窗外的满月。');
    expect(screen.getByTestId('llm-anim-image-name')).toHaveTextContent('窗台上的橘猫');
    expect(screen.getByTestId('llm-anim-preset-cat')).toHaveAttribute('aria-pressed', 'true');
  });

  it('打开编辑器显示字段、默认值、计数与焦点；空/超长/含空白校验给出中文错误并禁用应用', () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    const prompt = screen.getByLabelText(/用户提问/) as HTMLInputElement;
    const answer = screen.getByLabelText(/模型回答/) as HTMLInputElement;
    const apply = screen.getByTestId('llm-anim-apply') as HTMLButtonElement;
    expect(prompt.value).toBe('这张图里有什么？光从哪里来？');
    expect(answer.value).toBe('灯塔立在礁石上，塔顶的光扫过夜海。');
    expect(prompt).toHaveFocus();
    expect(document.activeElement).toBe(prompt);
    expect(screen.getByTestId('llm-anim-edit-toggle')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('llm-anim-prompt-counter')).toHaveTextContent('14/14 字');
    expect(screen.getByTestId('llm-anim-answer-counter')).toHaveTextContent('17/24 字');
    expect(screen.getByTestId('llm-anim-answer-counter')).toHaveTextContent('12/12 token');
    expect(apply).toBeEnabled();

    fireEvent.change(prompt, { target: { value: '' } });
    expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('提问不能为空');
    expect(apply).toBeDisabled();
    expect(prompt).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(prompt, { target: { value: '一二三四五六七八九十一二三四五' } });
    expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('最多 14 个字符');
    expect(screen.getByTestId('llm-anim-prompt-counter')).toHaveTextContent('15/14 字');
    expect(apply).toBeDisabled();

    fireEvent.change(prompt, { target: { value: '图 里' } });
    expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('空白字符');
    fireEvent.change(prompt, { target: { value: '请描述图片的主要内容' } });
    expect(screen.queryByTestId('llm-anim-editor-errors')).toBeNull();
    expect(apply).toBeEnabled();

    fireEvent.change(answer, { target: { value: '天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏闰余成岁' } });
    expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('回答过长');
    expect(apply).toBeDisabled();
    // 24 字但词典合并占用合并名额，补充合并后仍为 13 token → token 上限错误
    fireEvent.change(answer, { target: { value: '天地玄黄宇宙洪荒日月盈橘猫辰宿列张寒来暑往秋收冬' } });
    expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('最多 12 个 token');
    expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('当前 13 个');
    expect(apply).toBeDisabled();
    fireEvent.change(answer, { target: { value: '一只橘猫趴在窗台上。' } });
    expect(apply).toBeEnabled();
    expect(screen.getByTestId('llm-anim-answer-counter')).toHaveTextContent('10/24 字');
    expect(screen.getByTestId('llm-anim-answer-counter')).toHaveTextContent('7/12 token');
  });

  it('生成并播放：关闭编辑器、重挂载组件并从头播放；新数据进入摘要/字幕/解码摘要', () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    fireEvent.change(screen.getByLabelText(/用户提问/), { target: { value: '请描述图片的主要内容' } });
    fireEvent.change(screen.getByLabelText(/模型回答/), { target: { value: '一只橘猫趴在窗台上。' } });
    fireEvent.click(screen.getByTestId('llm-anim-apply'));
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(screen.getByTestId('llm-anim-apply-status')).toHaveTextContent('已应用自定义演示');
    expect(screen.getByTestId('llm-anim-apply-status')).toHaveTextContent('正在从头播放');
    const summary = screen.getByTestId('llm-anim-summary');
    expect(summary).toHaveTextContent('请描述图片的主要内容');
    expect(summary).toHaveTextContent('第 1 幕 双模态输入');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    expect(rootEl()).toHaveAttribute('data-t', '0.00');
    expect(screen.getByTestId('llm-anim-preset-lighthouse')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('llm-anim-preset-cat')).toHaveAttribute('aria-pressed', 'false');
    expect(frameQueue.size).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: '跳到第 6 幕：自回归解码' }));
    expect(rootEl()).toHaveAttribute('data-scene-id', 'decode');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('共 7 步');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('KV 由 150 格增至 192 格');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('一只、橘猫、趴、在、窗台、上、。');
  });

  it('取消不应用草稿；再次打开编辑器恢复为当前已应用内容', () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    fireEvent.change(screen.getByLabelText(/用户提问/), { target: { value: '不该应用的改动' } });
    fireEvent.click(screen.getByTestId('llm-anim-cancel'));
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(screen.getByTestId('llm-anim-edit-toggle')).toHaveFocus();
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('这张图里有什么？光从哪里来？');
    openEditor();
    expect((screen.getByLabelText(/用户提问/) as HTMLInputElement).value).toBe('这张图里有什么？光从哪里来？');
    expect(screen.getByLabelText(/用户提问/)).toHaveFocus();
  });

  it('编辑输入框聚焦时按方向键/空格/R 不触发应用篇动画快捷键；关闭编辑器后恢复', () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    const prompt = screen.getByLabelText(/用户提问/);
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    fireEvent.keyDown(prompt, { key: 'ArrowRight' });
    fireEvent.keyDown(prompt, { key: ' ' });
    fireEvent.keyDown(prompt, { key: 'r' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
    fireEvent.click(screen.getByTestId('llm-anim-cancel'));
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(rootEl()).toHaveAttribute('data-scene-id', 'tokenize');
  });

  it('草稿恢复预设文本后匹配默认预设（保留手写内容与 2 张问答卡语义）', () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    fireEvent.change(screen.getByLabelText(/用户提问/), { target: { value: '临时改动' } });
    fireEvent.change(screen.getByLabelText(/用户提问/), { target: { value: '这张图里有什么？光从哪里来？' } });
    fireEvent.click(screen.getByTestId('llm-anim-apply'));
    // 恢复为预设后应用：应用状态仍是 lighthouse 预设
    expect(screen.getByTestId('llm-anim-preset-lighthouse')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('月夜灯塔');
  });

  it('应用篇播放到终点（onEnd）写回旧键；概念集键不被写入', () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    expect(hasSeenGameAnimation()).toBe(true);
    window.localStorage.removeItem(GAME_ANIMATION_SEEN_KEY);
    expect(hasSeenGameAnimation()).toBe(false);
    runFrame(0);
    let ts = 0;
    for (let i = 0; i < 1120; i += 1) {
      ts += 100;
      runFrame(ts);
    }
    expect(hasSeenGameAnimation()).toBe(true);
    for (const ep of SERIES_EPISODES) {
      expect(hasSeenEpisode(ep.id)).toBe(false);
    }
  });
});

describe('LlmAnimationScreen：本地图片上传（应用篇）', () => {
  it('非法类型/超过 5MB 给出中文错误且禁用应用；合法图片读取后显示名称/预览，应用后进入场景摘要', async () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    const apply = screen.getByTestId('llm-anim-apply') as HTMLButtonElement;
    const fileInput = screen.getByTestId('llm-anim-image-input') as HTMLInputElement;

    const txt = new File(['hello'], 'note.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [txt] } });
    expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('只支持图片文件');
    expect(apply).toBeDisabled();
    expect(fileInput.value).toBe('');

    const big = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [big] } });
    expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('5MB');
    expect(apply).toBeDisabled();

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const imgFile = new File([pngBytes], 'demo-image.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [imgFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('llm-anim-image-name')).toHaveTextContent('demo-image');
    });
    expect(screen.queryByTestId('llm-anim-editor-errors')).toBeNull();
    expect(apply).toBeEnabled();
    expect(screen.getByTestId('llm-anim-image-preview').querySelector('img')).not.toBeNull();
    expect(screen.getByTestId('llm-anim-image-preview').querySelector('img')?.getAttribute('src')).toMatch(
      /^data:image\/png;base64,/,
    );

    fireEvent.click(apply);
    expect(screen.queryByTestId('llm-anim-editor')).toBeNull();
    expect(screen.getByTestId('llm-anim-apply-status')).toHaveTextContent('已应用自定义演示');
    expect(screen.getByTestId('llm-anim-summary')).toHaveTextContent('demo-image');
    expect(rootEl()).toHaveAttribute('data-scene-id', 'input');
    expect(rootEl()).toHaveAttribute('data-playing', 'true');
  });

  it('恢复当前演示图片：上传后点击恢复回到当前已应用场景的图片', async () => {
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    fireEvent.click(screen.getByRole('button', { name: '橘猫窗台' }));
    openEditor();
    expect(screen.getByTestId('llm-anim-image-name')).toHaveTextContent('窗台上的橘猫');
    const fileInput = screen.getByTestId('llm-anim-image-input') as HTMLInputElement;
    const imgFile = new File([new Uint8Array([137, 80, 78, 71])], 'draft-only.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [imgFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('llm-anim-image-name')).toHaveTextContent('draft-only');
    });
    fireEvent.click(screen.getByTestId('llm-anim-reset-image'));
    expect(screen.getByTestId('llm-anim-image-name')).toHaveTextContent('窗台上的橘猫');
    expect(screen.getByTestId('llm-anim-image-preview').querySelector('img')).not.toBeNull();
  });

  it('FileReader 读取失败给出中文错误并禁用应用', async () => {
    class FailingFileReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL(): void {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('FileReader', FailingFileReader as unknown as typeof FileReader);
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    const fileInput = screen.getByTestId('llm-anim-image-input') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File([new Uint8Array([1, 2, 3])], 'broken.png', { type: 'image/png' })] },
    });
    await waitFor(() => {
      expect(screen.getByTestId('llm-anim-editor-errors')).toHaveTextContent('图片读取失败');
    });
    expect(screen.getByTestId('llm-anim-apply')).toBeDisabled();
  });

  it('过期 FileReader 结果被丢弃：恢复图片后旧读取不覆盖草稿，新读取生效', () => {
    class ControlledFileReader {
      static instances: ControlledFileReader[] = [];
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL(): void {
        ControlledFileReader.instances.push(this);
      }
    }
    vi.stubGlobal('FileReader', ControlledFileReader as unknown as typeof FileReader);
    clearAllAnimationSeen();
    renderScreen();
    openApp();
    openEditor();
    const fileInput = screen.getByTestId('llm-anim-image-input') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(['a'], 'first.png', { type: 'image/png' })] },
    });
    expect(ControlledFileReader.instances).toHaveLength(1);
    fireEvent.click(screen.getByTestId('llm-anim-reset-image'));
    expect(screen.getByTestId('llm-anim-image-name')).toHaveTextContent('月夜灯塔');
    const staleReader = ControlledFileReader.instances[0];
    act(() => {
      if (!staleReader) return;
      staleReader.result = 'data:image/png;base64,AAAA';
      staleReader.onload?.();
    });
    expect(screen.getByTestId('llm-anim-image-name')).toHaveTextContent('月夜灯塔');

    fireEvent.change(fileInput, {
      target: { files: [new File(['b'], 'second.png', { type: 'image/png' })] },
    });
    expect(ControlledFileReader.instances).toHaveLength(2);
    const freshReader = ControlledFileReader.instances[1];
    act(() => {
      if (!freshReader) return;
      freshReader.result = 'data:image/png;base64,BBBB';
      freshReader.onload?.();
    });
    expect(screen.getByTestId('llm-anim-image-name')).toHaveTextContent('second');
    expect(screen.queryByTestId('llm-anim-editor-errors')).toBeNull();
  });
});

describe('LlmAnimationScreen+App：入口、进度与存档', () => {
  it('从标题页进入推理动画并返回；唯一 h1；展示系列主页；不修改存档', async () => {
    seedSave({ progress: allUnlockedProgress() });
    const before = JSON.stringify(readSave());
    render(<App />);
    expect(screen.getByTestId('title-screen')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('open-llm-animation'));
    expect(await screen.findByTestId('llm-animation-screen')).toBeInTheDocument();
    expect(screen.queryByTestId('title-screen')).toBeNull();
    expect(screen.queryByTestId('level-select')).toBeNull();
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(SERIES_META.title);
    expect(screen.getByTestId('llm-anim')).toBeInTheDocument();
    expect(screen.getByTestId('llm-anim')).toHaveAttribute('data-anim-kind', 'concept');
    expect(JSON.stringify(readSave())).toBe(before);

    fireEvent.click(screen.getByTestId('llm-anim-back'));
    expect(screen.getByTestId('title-screen')).toBeInTheDocument();
    expect(screen.queryByTestId('llm-animation-screen')).toBeNull();
    expect(JSON.stringify(readSave())).toBe(before);
  });

  it('从关卡选择进入后返回关卡选择；标题页/关卡选择入口文案为推理动画', async () => {
    seedSave({ progress: allUnlockedProgress() });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '选择关卡' }));
    expect(screen.getByTestId('level-select')).toBeInTheDocument();
    const entry = screen.getByTestId('open-llm-animation');
    expect(entry).toHaveTextContent('推理动画');
    fireEvent.click(entry);
    expect(await screen.findByTestId('llm-animation-screen')).toBeInTheDocument();
    expect(screen.queryByTestId('level-select')).toBeNull();
    fireEvent.click(screen.getByTestId('llm-anim-back'));
    expect(screen.getByTestId('level-select')).toBeInTheDocument();
    expect(screen.getByTestId('open-llm-animation')).toBeInTheDocument();
  });

  it('App 把 save.progress 传给系列页：解锁数量/默认推荐来自存档且不写存档', async () => {
    clearAllAnimationSeen();
    seedSave({ progress: allUnlockedProgress({ best: { 'level-1': stars(1) } }) });
    const before = JSON.stringify(readSave());
    render(<App />);
    fireEvent.click(screen.getByTestId('open-llm-animation'));
    expect(await screen.findByTestId('series-progress')).toHaveTextContent('已解锁 2 / 7 · 已看 0 / 7');
    expect(screen.getByTestId('series-episode-self-attention')).toBeEnabled();
    expect(screen.getByTestId('series-episode-transformer')).toBeDisabled();
    expect(screen.getByTestId('series-episode-transformer')).toHaveTextContent('通关第 2 关解锁');
    // 默认推荐：第 1 集未看 → attention。
    expect(rootEl()).toHaveAttribute('data-episode-id', 'attention');
    expect(JSON.stringify(readSave())).toBe(before);
    // 打开系列页本身不写已看。
    expectNoSeenKeys();

    fireEvent.click(screen.getByTestId('series-episode-self-attention'));
    expect(hasSeenEpisode('self-attention')).toBe(true);
    expect(JSON.stringify(readSave())).toBe(before);
    fireEvent.click(screen.getByTestId('llm-anim-back'));
    expect(screen.getByTestId('title-screen')).toBeInTheDocument();
    expect(JSON.stringify(readSave())).toBe(before);
  });

  it('App 把系统/存档减弱动态偏好传给系列页概念播放器；opt-in 不写回存档', async () => {
    clearAllAnimationSeen();
    seedSave({ progress: allUnlockedProgress(), prefs: { reduceMotion: true } });
    const before = JSON.stringify(readSave());
    render(<App />);
    fireEvent.click(screen.getByTestId('open-llm-animation'));
    const root = await screen.findByTestId('llm-anim');
    expect(root).toHaveAttribute('data-anim-kind', 'concept');
    expect(root).toHaveAttribute('data-reduced', 'true');
    expect(root).toHaveAttribute('data-playing', 'false');
    expect(frameQueue.size).toBe(0);
    const play = screen.getByRole('button', { name: '播放动效（覆盖减弱动态偏好）' });
    expect(play).toBeEnabled();
    fireEvent.click(play);
    expect(root).toHaveAttribute('data-reduced', 'false');
    expect(root).toHaveAttribute('data-playing', 'true');
    expect(readSave().prefs.reduceMotion).toBe(true);
    expect(JSON.stringify(readSave())).toBe(before);
  });
});

describe('样式与静态约束（新模块）', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/styles/llm-animation.css'), 'utf8');
  const tokensCss = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

  it('新 CSS 不含目标浏览器不支持的特性，且样式限定在 .llm-anim* 作用域', () => {
    expect(css).not.toMatch(/\bcolor-mix\s*\(/);
    expect(css).not.toMatch(/:has\s*\(/);
    expect(css).not.toMatch(/@container\b/);
    expect(css).not.toMatch(/\boklch\s*\(/);
    expect(css).not.toMatch(/\blight-dark\s*\(/);
    expect(css).not.toMatch(/(^|\n)\s*\.topbar\b/);
    expect(css).not.toMatch(/(^|\n)\s*\.btn\b/);
    expect(css).not.toMatch(/(^|\n)\s*button\b/);
    expect(css).toContain('.llm-anim__stage-frame');
    expect(css).toContain('.llm-anim-series__');
    expect(css).toContain('.llm-anim-game__episodes');
    expect(tokensCss).toContain('--c-image-token: #7ce38b;');
  });

  it('系列/浮层样式选择器全部以 .llm-anim 开头', () => {
    const blocks = css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('}')
      .map((chunk) => {
        const selector = (chunk.split('{')[0] ?? '').trim();
        // 跳过 at-rule 头部（如含逗号的 @media 条件），不把条件片段当作选择器。
        return selector.startsWith('@') ? '' : selector;
      });
    const selectors = blocks
      .flatMap((chunk) => chunk.split(','))
      .map((selector) => selector.trim())
      .filter((selector) => selector.length > 0 && !selector.startsWith('@') && !selector.startsWith('from') && !selector.startsWith('to') && !/^\d+%$/.test(selector));
    for (const selector of selectors) {
      expect(selector.startsWith('.llm-anim'), `选择器应以 .llm-anim 开头：${selector}`).toBe(true);
    }
  });

  it('F-01 首屏布局规则：系列主页紧凑布局与基于视口高度的播放器尺寸（1600×1000 一屏，1024×768 可滚动）', () => {
    // 系列主页主容器紧凑化（更小 padding/gap）。
    expect(css).toMatch(/\.llm-anim-series\s*\{[^}]*padding:\s*8px 24px 10px/s);
    expect(css).toMatch(/\.llm-anim-series\s*\{[^}]*gap:\s*6px/s);
    // 播放器宽度基于 100vh 约束高度（16:9），不再被无高度约束的规则覆盖。
    expect(css).toMatch(
      /\.llm-anim-series__player\s*\{[^}]*width:\s*min\(100%,\s*1600px,\s*calc\(\(100vh - 410px\) \* 16 \/ 9\)\)/s,
    );
    // 1024×768（或矮视口）允许纵向滚动：恢复全宽播放器。
    expect(css).toMatch(/@media \(max-width: 1199px\), \(max-height: 899px\)\s*\{[^}]*\.llm-anim-series__player\s*\{[^}]*width:\s*min\(100%,\s*1600px\)/s);
    // 系列页与浮层内播放器 chrome 紧凑：字幕条/分幕 tab/控制条高度均受约束。
    expect(css).toMatch(
      /\.llm-anim-series \.llm-anim__caption-bar,\s*\.llm-anim-game-modal \.llm-anim__caption-bar\s*\{[^}]*min-height:\s*46px/s,
    );
    expect(css).toMatch(
      /\.llm-anim-series \.llm-anim__scene-tab,\s*\.llm-anim-game-modal \.llm-anim__scene-tab\s*\{[^}]*height:\s*26px/s,
    );
    expect(css).toMatch(
      /\.llm-anim-series \.llm-anim__controls button,\s*\.llm-anim-game-modal \.llm-anim__controls button\s*\{[^}]*height:\s*28px/s,
    );
    // 目录/应用篇/详情区紧凑，使目录与播放器同屏。
    expect(css).toMatch(/\.llm-anim-series__detail-info\s*\{[^}]*flex-direction:\s*row/s);
    expect(css).toMatch(/\.llm-anim-series__episode\s*\{[^}]*grid-template-areas:\s*'num short meta status'\s*'hint hint hint hint'/s);
  });

  it('渲染器/场景/控制器不含随机或墙钟 API；模块文件存在', () => {
    for (const file of ['scenario.ts', 'controller.ts', 'renderer.ts']) {
      const source = readFileSync(resolve(process.cwd(), 'src/features/llm-animation', file), 'utf8');
      expect(source).not.toMatch(/Math\.random/);
      expect(source).not.toMatch(/Date\.now/);
      expect(source).not.toMatch(/new Date\(/);
    }
  });
});
