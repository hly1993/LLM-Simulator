/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import kvCacheShim from '../../../src/features/animation-series/episodes/kv-cache-generation';
import kvCacheGeneration from '../../../src/features/animation-series/mechanism/episodes/kv-cache-generation';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import {
  buildConceptTimeline,
  validateMechanismEpisode,
} from '../../../src/features/animation-series/timeline';
import type { SeriesEpisode } from '../../../src/features/animation-series/types';
import {
  forbiddenApiViolations,
  nonTextOpSummary,
  probeSceneDraw,
  textPolicyViolations,
} from '../../helpers/mechanismProbe';

const SOURCE_PATH = resolve(
  process.cwd(),
  'src/features/animation-series/mechanism/episodes/kv-cache-generation.ts',
);

/** 契约 §5 锁定的第 07 集元数据（沿用旧值，仅 duration 改为 54）。 */
const EXPECTED_META = {
  order: 7,
  id: 'kv-cache-generation',
  title: 'KV Cache 与自回归生成：一个词一个词往外蹦',
  short: 'KV Cache',
  conceptTag: 'KV Cache 与自回归生成',
  tagline: '每次只预测下一个词元，缓存历史 Key/Value 避免重算。',
  keywords: ['KV Cache', '缓存', '自回归', 'Autoregressive', '预填充', '解码', '生成', 'Key', 'Value', '逐词'],
};

/** 契约 §5 锁定的第 07 集场景表：[id, title, short, duration, visual]。 */
const EXPECTED_SCENES: ReadonlyArray<readonly [string, string, string, number, string]> = [
  ['prefill', '预填充', '预填充', 9, 'prefill'],
  ['first-token', '生成第一个新 token', '首词元', 10, 'first-token'],
  ['cache-reuse', '循环与缓存复用', '复用', 10, 'cache-reuse'],
  ['recompute-vs-cache', '重算 vs 缓存', '对比', 10, 'recompute-vs-cache'],
  ['cache-growth', '缓存增长', '增长', 9, 'cache-growth'],
  ['wrap-up', '收束', '收束', 6, 'wrap-up'],
];

/** 每景终态必须出现的短标签/符号（大小写不敏感，允许作为更长标签的子串）。 */
const SCENE_KEYS: Record<string, readonly string[]> = {
  prefill: ['KV', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', '春', '风', '吹', '来', 'P1', 'P2', 'P3', 'P4', '并行计算', '预填充', '列 4'],
  'first-token': ['KV', 'L1', 'L6', 'Q', '查询', '预测', '花', 'O01', '列 5', '新列', '春', '风', '吹', '来'],
  'cache-reuse': ['KV', 'L1', 'L6', 'Q', '复用', '只写新列', '步 2', '列 6', '花', '开', 'O01', 'O02', '输入', '输出'],
  'recompute-vs-cache': ['无缓存', 'KV 缓存', '每步重算', '只算新的', '步 1', '步 2', '步 3', '15 块', '3 块', '×5', '计算量', '有缓存'],
  'cache-growth': ['KV', 'L1', 'L6', 'O01', 'O02', 'O03', 'O04', '步 4', '列 8', '循环', '花', '开', '满', '园', '春', '风', '吹', '来'],
  'wrap-up': ['KV', 'L1', 'L6', '预填充', '并行', '解码', '逐词', '花', '开', '满', '园', 'O01', '步 4', '列 8', '输出'],
};

/** 全集终态必须出现的符号/短标签（契约 §5：KV、L1…L6、O01 等输出短标签、列/步数字、×）。 */
const EPISODE_KEYS = ['KV', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'O01', 'O02', '×'];

/** 字幕/摘要必须覆盖的核心术语（大小写不敏感）。 */
const REQUIRED_TERMS = [
  '预填充',
  '并行',
  'KV',
  '缓存',
  '自回归',
  '逐词',
  '解码',
  'Key',
  'Value',
  '复用',
  '只写新列',
  '重算',
  '增长',
  '循环',
  '注意力',
  '词元',
  '生成',
  'token',
];

function hasText(texts: readonly string[], key: string): boolean {
  const target = key.toLowerCase();
  return texts.some((text) => text.toLowerCase().includes(target));
}

describe('第 07 集 · KV Cache 与自回归生成：元数据、场景表与字幕', () => {
  it('元数据沿用旧值、duration 为 54、注册表第 7 项与旧路径 shim 指向同一对象', () => {
    const typed: SeriesEpisode = kvCacheGeneration;
    expect({
      order: typed.order,
      id: typed.id,
      title: typed.title,
      short: typed.short,
      conceptTag: typed.conceptTag,
      tagline: typed.tagline,
      keywords: [...typed.keywords],
    }).toEqual(EXPECTED_META);
    expect(typed.duration).toBe(54);
    expect(typed.keywords).toContain('KV Cache');
    expect(typed.keywords).toContain('自回归');
    expect(SERIES_EPISODES[6]).toBe(kvCacheGeneration);
    expect(kvCacheShim).toBe(kvCacheGeneration);
    expect(SERIES_EPISODES[6].id).toBe('kv-cache-generation');
    expect(SERIES_EPISODES[6].order).toBe(7);
  });

  it('场景表逐项锁定、validateMechanismEpisode 通过、时间线总时长 54 且两次构建深相等', () => {
    expect(
      kvCacheGeneration.scenes.map((scene) => [scene.id, scene.title, scene.short, scene.duration, scene.visual]),
    ).toEqual(EXPECTED_SCENES.map((row) => [...row]));
    expect(validateMechanismEpisode(kvCacheGeneration)).toEqual([]);
    const timeline = buildConceptTimeline(kvCacheGeneration);
    expect(timeline.episodeId).toBe('kv-cache-generation');
    expect(timeline.order).toBe(7);
    expect(timeline.totalDuration).toBe(54);
    expect(timeline.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual(EXPECTED_SCENES.map((row) => row[0]));
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([9, 10, 10, 10, 9, 6]);
    expect(buildConceptTimeline(kvCacheGeneration)).toEqual(timeline);
  });

  it('每景字幕连续覆盖 [0, duration]、摘要非空；全集字幕+摘要覆盖核心机制术语', () => {
    for (const scene of kvCacheGeneration.scenes) {
      expect(scene.captions.length, scene.id).toBeGreaterThanOrEqual(2);
      expect(scene.summary.trim().length, scene.id).toBeGreaterThan(0);
      expect(scene.captions[0]?.from, scene.id).toBe(0);
      expect(scene.captions[scene.captions.length - 1]?.to, scene.id).toBe(scene.duration);
      scene.captions.forEach((caption, index) => {
        expect(caption.to).toBeGreaterThan(caption.from);
        expect(caption.text.trim().length).toBeGreaterThan(0);
        if (index > 0) expect(scene.captions[index - 1]?.to).toBe(caption.from);
      });
    }
    const corpus = kvCacheGeneration.scenes
      .map((scene) => `${scene.summary}\n${scene.captions.map((caption) => caption.text).join('\n')}`)
      .join('\n')
      .toLowerCase();
    for (const term of REQUIRED_TERMS) {
      expect(corpus.includes(term.toLowerCase()), `字幕/摘要缺少核心术语「${term}」`).toBe(true);
    }
    const sceneCorpus = (id: string): string => {
      const scene = kvCacheGeneration.scenes.find((item) => item.id === id);
      if (!scene) return '';
      return `${scene.summary}\n${scene.captions.map((caption) => caption.text).join('\n')}`.toLowerCase();
    };
    // 预填充并行写入；首 token + 新列；缓存复用/只写新列；重算 vs 缓存；缓存增长循环。
    for (const term of ['预填充', '并行', 'kv']) expect(sceneCorpus('prefill')).toContain(term);
    for (const term of ['第一个新 token', '注意力', '新列']) expect(sceneCorpus('first-token')).toContain(term);
    for (const term of ['复用', '只写新列', '输出行']) expect(sceneCorpus('cache-reuse')).toContain(term);
    for (const term of ['重算', '15 块', '3 块']) expect(sceneCorpus('recompute-vs-cache')).toContain(term);
    for (const term of ['增长', '循环', '注意力弧线']) expect(sceneCorpus('cache-growth')).toContain(term);
    for (const term of ['生成循环', '复用', '预填充', '解码']) expect(sceneCorpus('wrap-up')).toContain(term);
  });
});

describe('第 07 集 · 机制画面（逐景探针）', () => {
  const timeline = buildConceptTimeline(kvCacheGeneration);
  for (let index = 0; index < timeline.scenes.length; index += 1) {
    const scene = timeline.scenes[index]!;
    it(`第 ${index + 1} 景「${scene.title}」随时间变化、文本合规、终态含关键短标签且 reduced 一致`, () => {
      const duration = scene.duration;
      const times = [0.25 * duration, 0.65 * duration, duration];
      const frames = times.map((t) => probeSceneDraw(kvCacheGeneration, scene, t, { sceneIndex: index }));
      const early = frames[0]!;
      const mid = frames[1]!;
      const finalFrame = frames[2]!;
      const keys = SCENE_KEYS[scene.id] ?? [];
      expect(keys.length, scene.id).toBeGreaterThan(0);

      for (const frame of frames) {
        expect(textPolicyViolations(frame.textRecords), scene.id).toEqual([]);
        expect(frame.texts.join('\n')).not.toContain('…');
        for (const caption of scene.captions) {
          expect(frame.texts).not.toContain(caption.text);
          expect(frame.texts.join('\n')).not.toContain(caption.text);
        }
        expect(frame.texts).not.toContain(scene.summary);
        expect(frame.texts.join('\n')).not.toContain(scene.summary);
      }

      const opSummary = nonTextOpSummary(finalFrame.nonTextOps);
      expect(opSummary.count, `${scene.id} 终态非文本操作数`).toBeGreaterThanOrEqual(20);
      expect(opSummary.kinds.length, `${scene.id} 终态图元类别`).toBeGreaterThanOrEqual(3);
      for (const key of keys) {
        expect(hasText(finalFrame.texts, key), `${scene.id} 终态缺少短标签「${key}」`).toBe(true);
      }

      expect(early.nonTextDigest, `${scene.id} 0.25d 与 0.65d 画面不应相同`).not.toBe(mid.nonTextDigest);
      expect(mid.nonTextDigest, `${scene.id} 0.65d 与终态画面不应相同`).not.toBe(finalFrame.nonTextDigest);
      expect(early.nonTextDigest, `${scene.id} 0.25d 与终态画面不应相同`).not.toBe(finalFrame.nonTextDigest);

      const reduced = probeSceneDraw(kvCacheGeneration, scene, duration, { sceneIndex: index, reduced: true });
      expect(textPolicyViolations(reduced.textRecords), `${scene.id} reduced`).toEqual([]);
      for (const key of keys) {
        expect(hasText(reduced.texts, key), `${scene.id} reduced 终态缺少「${key}」`).toBe(true);
      }
      expect(reduced.texts, `${scene.id} reduced 不改变终态文字`).toEqual(finalFrame.texts);
      expect(reduced.nonTextOps, `${scene.id} reduced 不改变终态机制图形`).toEqual(finalFrame.nonTextOps);

      const again = probeSceneDraw(kvCacheGeneration, scene, duration, { sceneIndex: index });
      expect(again.texts).toEqual(finalFrame.texts);
      expect(again.textRecords).toEqual(finalFrame.textRecords);
      expect(again.nonTextOps).toEqual(finalFrame.nonTextOps);

      const zero = probeSceneDraw(kvCacheGeneration, scene, 0, { sceneIndex: index });
      expect(textPolicyViolations(zero.textRecords), `${scene.id} t=0`).toEqual([]);
    });
  }

  it('全集画布终态包含 KV、L1…L6、输出短标签、列/步读数与 ×', () => {
    const allTexts: string[] = [];
    for (let index = 0; index < timeline.scenes.length; index += 1) {
      const scene = timeline.scenes[index]!;
      const frame = probeSceneDraw(kvCacheGeneration, scene, scene.duration, { sceneIndex: index });
      allTexts.push(...frame.texts);
    }
    for (const key of EPISODE_KEYS) {
      expect(hasText(allTexts, key), `全集终态缺少「${key}」`).toBe(true);
    }
    for (const key of ['步 4', '列 8', '列 5', '新列']) {
      expect(hasText(allTexts, key), `全集终态缺少「${key}」`).toBe(true);
    }
  });

  it('first-token：输出「花」/预测/新列与字幕边界 6.4s 对齐，不出现在前一句字幕期间', () => {
    const timeline = buildConceptTimeline(kvCacheGeneration);
    const scene = timeline.scenes.find((item) => item.id === 'first-token');
    if (!scene) throw new Error('缺少 first-token 场景');
    const visible = (t: number, text: string): boolean =>
      probeSceneDraw(kvCacheGeneration, scene, t).textRecords.some(
        (record) => record.text === text && record.alpha > 0.02,
      );
    expect(visible(6.3, '花')).toBe(false);
    expect(visible(6.5, '花')).toBe(true);
    expect(visible(6.3, '预测')).toBe(false);
    expect(visible(6.55, '预测')).toBe(true);
    expect(visible(6.3, '新列')).toBe(false);
    expect(visible(7.2, '新列')).toBe(true);
    expect(visible(6.3, '列 5')).toBe(false);
    expect(visible(7.4, '列 5')).toBe(true);
  });

  it('cache-reuse：输出「开」/只写新列/列 6 与字幕边界 6.4s 对齐，不提前出现', () => {
    const timeline = buildConceptTimeline(kvCacheGeneration);
    const scene = timeline.scenes.find((item) => item.id === 'cache-reuse');
    if (!scene) throw new Error('缺少 cache-reuse 场景');
    const visible = (t: number, text: string): boolean =>
      probeSceneDraw(kvCacheGeneration, scene, t).textRecords.some(
        (record) => record.text === text && record.alpha > 0.02,
      );
    expect(visible(6.3, '开')).toBe(false);
    expect(visible(6.5, '开')).toBe(true);
    expect(visible(6.3, '只写新列')).toBe(false);
    expect(visible(6.5, '只写新列')).toBe(true);
    expect(visible(6.3, '列 6')).toBe(false);
    expect(visible(6.7, '列 6')).toBe(true);
    expect(visible(6.7, '列 5')).toBe(false);
    expect(visible(6.3, '列 5')).toBe(true);
  });

  it('cache-growth：循环回环与「循环」标签在第三句字幕（6.0s）出现，不提前到前两句', () => {
    const timeline = buildConceptTimeline(kvCacheGeneration);
    const scene = timeline.scenes.find((item) => item.id === 'cache-growth');
    if (!scene) throw new Error('缺少 cache-growth 场景');
    const visible = (t: number, text: string): boolean =>
      probeSceneDraw(kvCacheGeneration, scene, t).textRecords.some(
        (record) => record.text === text && record.alpha > 0.02,
      );
    expect(visible(5.5, '循环')).toBe(false);
    expect(visible(6.5, '循环')).toBe(true);
    expect(visible(5.5, '列 8')).toBe(false);
    expect(visible(9, '列 8')).toBe(true);
  });
});

describe('第 07 集 · 搜索兼容与源码静态约束', () => {
  it('filterSeriesEpisodes 对 KV Cache / 自回归 / 关键词命中 kv-cache-generation', () => {
    for (const query of ['KV Cache', 'kv cache', '缓存', '自回归', 'Autoregressive', '预填充', '解码', '生成', 'Key', 'Value', '逐词']) {
      expect(filterSeriesEpisodes(query).map((item) => item.id), `查询「${query}」`).toContain(
        'kv-cache-generation',
      );
    }
  });

  it('模块仅依赖 ../kit 与类型、无随机/墙钟/网络/存储、无旧四幕/占位标记、仅默认导出', () => {
    const source = readFileSync(SOURCE_PATH, 'utf8');
    expect(forbiddenApiViolations(source)).toEqual([]);
    expect(source).not.toMatch(/@ts-nocheck/);
    for (const marker of ['占位', '待绘制', 'TODO']) {
      expect(source.includes(marker), `不应包含占位标记「${marker}」`).toBe(false);
    }
    const legacyMarkers = [
      /CONCEPT_SCENE_IDS/,
      /CONCEPT_SCENE_DURATIONS/,
      /CONCEPT_TOTAL_DURATION/,
      /\bConceptTone\b/,
      /\bConceptStep\b/,
      /\bConceptEpisodeScript\b/,
      /['"](?:hook|breakdown|contrast|takeaway)['"]/,
      /\bscript\s*:/,
    ];
    for (const pattern of legacyMarkers) {
      expect(pattern.test(source), `命中旧四幕模板标记 ${String(pattern)}`).toBe(false);
    }
    const modules = [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)].map((match) => match[1]);
    expect([...new Set(modules)].sort()).toEqual(['../../types', '../kit'].sort());
    expect(source).toContain("import type { SeriesEpisode } from '../../types';");
    expect(source).not.toMatch(/from\s+['"][^'"]*episodes\//u);
    const exported = source.match(/^export\s.+$/gmu) ?? [];
    expect(exported).toEqual(['export default episode;']);
    expect(source).toContain('drawScene');
    expect(source).toMatch(/id:\s*['"]kv-cache-generation['"]/u);
  });
});
