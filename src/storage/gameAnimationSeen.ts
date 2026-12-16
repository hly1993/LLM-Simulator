import { SERIES_EPISODE_IDS, type SeriesEpisodeId } from '../features/animation-series/types';

/**
 * 动画「已看」标记：独立 localStorage 键，不进入存档 schema，
 * 不影响 v1/v2 迁移与局内状态。
 *
 * - 旧键 GAME_ANIMATION_SEEN_KEY 保留为「应用篇 · 多模态读图」已看标记；
 * - 7 个基础概念短片按集记录在 `llm-agent-sim/animation-series-seen/{id}`；
 * - 两组键互不覆盖、互不混淆，所有访问都 try/catch 安全降级。
 */
export const GAME_ANIMATION_SEEN_KEY = 'llm-agent-sim/game-animation-seen';
export const SERIES_SEEN_PREFIX = 'llm-agent-sim/animation-series-seen/';

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 隐私模式/存储被禁：删除失败静默忽略。
  }
}

export function hasSeenGameAnimation(): boolean {
  try {
    return window.localStorage.getItem(GAME_ANIMATION_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markGameAnimationSeen(): void {
  try {
    window.localStorage.setItem(GAME_ANIMATION_SEEN_KEY, '1');
  } catch {
    // 隐私模式：无法持久化时仍不影响游戏本体。
  }
}

export function clearGameAnimationSeen(): void {
  safeRemove(GAME_ANIMATION_SEEN_KEY);
}

export function seriesEpisodeSeenKey(id: SeriesEpisodeId): string {
  return `${SERIES_SEEN_PREFIX}${id}`;
}

export function hasSeenEpisode(id: SeriesEpisodeId): boolean {
  try {
    return window.localStorage.getItem(seriesEpisodeSeenKey(id)) === '1';
  } catch {
    return false;
  }
}

export function markEpisodeSeen(id: SeriesEpisodeId): void {
  try {
    window.localStorage.setItem(seriesEpisodeSeenKey(id), '1');
  } catch {
    // 隐私模式：无法持久化时仍可继续观看。
  }
}

export function clearEpisodeSeen(id: SeriesEpisodeId): void {
  safeRemove(seriesEpisodeSeenKey(id));
}

/** 清除旧键（应用篇）与全部 7 个按集键，供重置存档/测试使用。 */
export function clearAllAnimationSeen(): void {
  safeRemove(GAME_ANIMATION_SEEN_KEY);
  for (const id of SERIES_EPISODE_IDS) {
    safeRemove(seriesEpisodeSeenKey(id));
  }
}
