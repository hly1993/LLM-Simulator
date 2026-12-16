import { describe, expect, it } from 'vitest';
import { SERIES_EPISODES } from '../../src/features/animation-series/episodes';
import { filterSeriesEpisodes } from '../../src/features/animation-series/search';
import { SERIES_EPISODE_IDS, type SeriesEpisode } from '../../src/features/animation-series/types';

const emptyScript: SeriesEpisode['script'] = {
  hook: { kicker: '', title: '', question: '', tags: ['', ''] },
  breakdown: {
    title: '',
    steps: [
      { label: '', detail: '', tone: 'neutral' },
      { label: '', detail: '', tone: 'neutral' },
      { label: '', detail: '', tone: 'neutral' },
    ],
  },
  contrast: { title: '', badLabel: '', badItems: [''], goodLabel: '', goodItems: [''] },
  takeaway: { title: '', line: '', bullets: ['', '', ''], conceptTag: '', callout: '' },
};

function makeEpisode(overrides: Partial<SeriesEpisode> & Pick<SeriesEpisode, 'order' | 'id'>): SeriesEpisode {
  return {
    order: overrides.order,
    id: overrides.id,
    title: overrides.title ?? '',
    short: overrides.short ?? '',
    conceptTag: overrides.conceptTag ?? '',
    tagline: overrides.tagline ?? '',
    keywords: overrides.keywords ?? [],
    duration: overrides.duration ?? 30,
    script: overrides.script ?? emptyScript,
  };
}

const fixture: SeriesEpisode[] = [
  makeEpisode({
    order: 1,
    id: 'attention',
    title: '夹具注意力标题',
    short: '注意力',
    conceptTag: '注意力机制 · Attention Fixture',
    tagline: '按相关度加权。',
    keywords: ['Query', 'softmax', '权重'],
  }),
  makeEpisode({
    order: 2,
    id: 'transformer',
    title: 'Transformer 架构：夹具',
    short: 'Transformer',
    conceptTag: 'Transformer 架构 · Architecture',
    tagline: '堆叠 N 层。',
    keywords: ['注意力', 'N 层', '堆叠'],
  }),
  makeEpisode({
    order: 3,
    id: 'kv-cache-generation',
    title: '缓存与自回归',
    short: 'KV Cache',
    conceptTag: 'KV Cache · Cache',
    tagline: '复用历史 Key/Value。',
    keywords: ['KV', '自回归'],
  }),
];

describe('filterSeriesEpisodes：通用搜索规则', () => {
  it('空/空白查询返回传入列表全部（新数组）；默认返回 7 集且顺序等于 SERIES_EPISODE_IDS', () => {
    expect(filterSeriesEpisodes('').map((e) => e.id)).toEqual([...SERIES_EPISODE_IDS]);
    expect(filterSeriesEpisodes('   \t\n ').map((e) => e.id)).toEqual([...SERIES_EPISODE_IDS]);
    expect(filterSeriesEpisodes('', SERIES_EPISODES)).toHaveLength(7);

    const all = filterSeriesEpisodes('  ', fixture);
    expect(all).toEqual(fixture);
    expect(all).not.toBe(fixture);
    all.pop();
    expect(fixture).toHaveLength(3);
    expect(filterSeriesEpisodes('', fixture)).not.toBe(fixture);
  });

  it('大小写不敏感', () => {
    expect(filterSeriesEpisodes('TRANSFORMER', fixture).map((e) => e.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('softmax', fixture).map((e) => e.id)).toEqual(['attention']);
    expect(filterSeriesEpisodes('SOFTMAX', fixture).map((e) => e.id)).toEqual(['attention']);
    expect(filterSeriesEpisodes('kv cache', fixture).map((e) => e.id)).toEqual(['kv-cache-generation']);
  });

  it('多个空白分隔 token 采用 AND 语义', () => {
    expect(filterSeriesEpisodes('注意力 softmax', fixture).map((e) => e.id)).toEqual(['attention']);
    expect(filterSeriesEpisodes('transformer softmax', fixture).map((e) => e.id)).toEqual([]);
    expect(filterSeriesEpisodes('kv cache 自回归', fixture).map((e) => e.id)).toEqual([
      'kv-cache-generation',
    ]);
    expect(filterSeriesEpisodes('  注意力   权重  ', fixture).map((e) => e.id)).toEqual(['attention']);
  });

  it('只匹配 id/order/两位编号/title/short/conceptTag/tagline/keywords，不匹配脚本字段', () => {
    const fields: SeriesEpisode[] = [
      makeEpisode({
        order: 4,
        id: 'tokens-embeddings',
        title: '独特标题词',
        short: '独特短词',
        conceptTag: '独特概念词',
        tagline: '独特简介词',
        keywords: ['独特关键词'],
        script: {
          ...emptyScript,
          hook: { kicker: '脚本专用词', title: '脚本专用词', question: '脚本专用词', tags: ['脚本专用词', '脚本专用词'] },
        },
      }),
    ];
    for (const query of ['独特标题词', '独特短词', '独特概念词', '独特简介词', '独特关键词']) {
      expect(filterSeriesEpisodes(query, fields).map((e) => e.id)).toEqual(['tokens-embeddings']);
    }
    // id
    expect(filterSeriesEpisodes('tokens-embeddings', fields)).toHaveLength(1);
    // order 数字与两位编号
    expect(filterSeriesEpisodes('4', fields).map((e) => e.id)).toEqual(['tokens-embeddings']);
    expect(filterSeriesEpisodes('04', fields).map((e) => e.id)).toEqual(['tokens-embeddings']);
    // 不匹配脚本内容
    expect(filterSeriesEpisodes('脚本专用词', fields)).toEqual([]);
  });

  it('两位编号 01/02/03 与 order 数字按固定顺序匹配；字母 id 不含数字', () => {
    expect(filterSeriesEpisodes('01', fixture).map((e) => e.id)).toEqual(['attention']);
    expect(filterSeriesEpisodes('02', fixture).map((e) => e.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('03', fixture).map((e) => e.id)).toEqual(['kv-cache-generation']);
    expect(filterSeriesEpisodes('2', fixture).map((e) => e.id)).toEqual(['transformer']);
  });

  it('无命中返回 []；不修改入参；重复调用深相等，与锁定/已看无关', () => {
    const snapshot = structuredClone(fixture);
    expect(filterSeriesEpisodes('不存在的词', fixture)).toEqual([]);
    expect(filterSeriesEpisodes('zzz', fixture)).toEqual([]);
    const first = filterSeriesEpisodes('注意力', fixture);
    const second = filterSeriesEpisodes('注意力', fixture);
    expect(first).toEqual(second);
    expect(first.map((e) => e.id)).toEqual(['attention', 'transformer']);
    expect(fixture).toEqual(snapshot);
  });
});
