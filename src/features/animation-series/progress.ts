import { LEVEL_ORDER } from '../../levels';
import type { Progress } from '../../storage/save';
import { hasSeenEpisode } from '../../storage/gameAnimationSeen';
import { SERIES_EPISODE_IDS, type SeriesEpisode, type SeriesEpisodeId } from './types';

/** 已通关的剧情关数量（只统计 LEVEL_ORDER 中 best.stars >= 1 的关卡，0–6）。 */
export function clearedStoryLevelCount(progress: Progress): number {
  let count = 0;
  for (const levelId of LEVEL_ORDER) {
    const best = progress.best[levelId];
    if ((best?.stars ?? 0) >= 1) count += 1;
  }
  return count;
}

/**
 * 已解锁剧集数量：第 1 集始终解锁；按顺序看完一集才解锁下一集（1–7）。
 * 与主线通关数解耦，让推理动画成为自定节奏的“知识收藏”，不再被最后一关卡住第 7 集。
 */
export function unlockedEpisodeCount(
  _progress: Progress,
  hasSeen: (id: SeriesEpisodeId) => boolean = hasSeenEpisode,
): number {
  let count = 1;
  for (const id of SERIES_EPISODE_IDS) {
    if (!hasSeen(id)) break;
    count += 1;
  }
  return Math.min(SERIES_EPISODE_IDS.length, count);
}

/** 剧集是否已解锁：按已解锁数量与 order 判定，不读取 progress.unlocked。 */
export function isEpisodeUnlocked(
  episode: Pick<SeriesEpisode, 'order'>,
  progress: Progress,
  hasSeen?: (id: SeriesEpisodeId) => boolean,
): boolean {
  return episode.order <= unlockedEpisodeCount(progress, hasSeen);
}

/** 锁定剧集的解锁条件文案；第 1 集返回 null。 */
export function unlockHint(episode: Pick<SeriesEpisode, 'order'>): string | null {
  if (episode.order <= 1) return null;
  return `看完第 ${episode.order - 1} 集解锁`;
}

/**
 * 返回下一个「已解锁且未看」的剧集 id；没有则返回 null。
 * 只对已解锁剧集调用 hasSeen，并在找到首个未看剧集后立即停止。
 */
export function nextRecommendedEpisodeId(
  unlockedCount: number,
  hasSeen: (id: SeriesEpisodeId) => boolean,
): SeriesEpisodeId | null {
  for (const [index, id] of SERIES_EPISODE_IDS.entries()) {
    if (index + 1 > unlockedCount) continue;
    if (!hasSeen(id)) return id;
  }
  return null;
}
