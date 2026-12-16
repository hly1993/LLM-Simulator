import { SERIES_EPISODES } from './episodes';
import type { SeriesEpisode } from './types';

function searchTextOf(episode: SeriesEpisode): string {
  return [
    episode.id,
    String(episode.order),
    String(episode.order).padStart(2, '0'),
    episode.title,
    episode.short,
    episode.conceptTag,
    episode.tagline,
    ...episode.keywords,
  ]
    .join(' ')
    .toLowerCase();
}

/**
 * 本地关键词搜索：空/空白查询返回传入列表全部（新数组，保持顺序）；
 * 否则按空白拆 token 做 AND 子串匹配（大小写不敏感），只作用于目录数据。
 */
export function filterSeriesEpisodes(
  query: string,
  episodes: readonly SeriesEpisode[] = SERIES_EPISODES,
): SeriesEpisode[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...episodes];
  return episodes.filter((episode) => {
    const haystack = searchTextOf(episode);
    return tokens.every((token) => haystack.includes(token));
  });
}
