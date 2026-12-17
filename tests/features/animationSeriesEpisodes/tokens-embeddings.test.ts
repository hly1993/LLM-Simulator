/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import tokensEmbeddingsShim from '../../../src/features/animation-series/episodes/tokens-embeddings';
import tokensEmbeddings from '../../../src/features/animation-series/mechanism/episodes/tokens-embeddings';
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
  'src/features/animation-series/mechanism/episodes/tokens-embeddings.ts',
);

/** 契约 §5 锁定的第 04 集元数据（沿用旧值，仅 duration 改为 47）。 */
const EXPECTED_META = {
  order: 4,
  id: 'tokens-embeddings',
  title: '词元与嵌入：文字怎样变成向量',
  short: '词元与嵌入',
  conceptTag: '词元与嵌入 · Tokens & Embeddings',
  tagline: '先切成词元，再查表变成可计算的向量。',
  keywords: ['词元', 'Token', '分词', 'BPE', '嵌入', 'Embedding', '向量', '词表', 'ID'],
};

/** 契约 §5 锁定的第 04 集场景表：[id, title, short, duration, visual]。 */
const EXPECTED_SCENES: ReadonlyArray<readonly [string, string, string, number, string]> = [
  ['text-to-tokens', '从文字到词元', '分词', 10, 'text-to-tokens'],
  ['embedding-lookup', '查嵌入表', '查表', 10, 'embedding-lookup'],
  ['vector-space', '向量空间', '向量空间', 10, 'vector-space'],
  ['sequence-matrix', '序列矩阵', '序列矩阵', 9, 'sequence-matrix'],
  ['wrap-up', '收束', '收束', 8, 'wrap-up'],
];

/** 每景终态必须出现的短标签/符号（大小写不敏感，允许作为更长标签的子串）。 */
const SCENE_KEYS: Record<string, readonly string[]> = {
  'text-to-tokens': ['BPE', '词表 ID', 'T01', 'T02', 'T03', '小猫', '追', '小狗', '合并 1', '合并 2', '字符'],
  'embedding-lookup': ['嵌入表', 'd_model = 10', 'T01', 'T02', 'T03', '小猫', '追', '小狗', 'd1', 'd10', '向量'],
  'vector-space': ['向量空间', '你好', '您好', '猫', '狗', 'cos', '近', '远', '0.92', '0.86', '0.12'],
  'sequence-matrix': ['序列矩阵', 'T01', 'T02', 'T03', '小猫', '追', '小狗', 'd_model = 10', '同一个坐标', 'd1', 'd10', 'd4'],
  'wrap-up': ['文字', 'ID', '向量', '序列矩阵', 'T01', 'T02', 'T03', 'd_model', '小猫', '追', '小狗'],
};

/** 字幕/摘要必须覆盖的核心术语（大小写不敏感）。 */
const REQUIRED_TERMS = [
  '分词',
  'BPE',
  '词元',
  '词表',
  '编号',
  'ID',
  '嵌入表',
  '查表',
  '向量',
  'd_model',
  '向量空间',
  '相似度',
  '聚类',
  '序列矩阵',
  '维度',
];

function hasText(texts: readonly string[], key: string): boolean {
  const target = key.toLowerCase();
  return texts.some((text) => text.toLowerCase().includes(target));
}

describe('第 04 集 · 词元与嵌入：元数据、场景表与字幕', () => {
  it('元数据沿用旧值、duration 为 47、注册表第 4 项与旧路径 shim 指向同一对象', () => {
    const typed: SeriesEpisode = tokensEmbeddings;
    expect({
      order: typed.order,
      id: typed.id,
      title: typed.title,
      short: typed.short,
      conceptTag: typed.conceptTag,
      tagline: typed.tagline,
      keywords: [...typed.keywords],
    }).toEqual(EXPECTED_META);
    expect(typed.duration).toBe(47);
    expect(typed.keywords).toContain('BPE');
    expect(typed.keywords).toContain('Embedding');
    expect(SERIES_EPISODES[3]).toBe(tokensEmbeddings);
    expect(tokensEmbeddingsShim).toBe(tokensEmbeddings);
    expect(SERIES_EPISODES.map((episode) => episode.id)).toEqual([
      'attention',
      'self-attention',
      'transformer',
      'tokens-embeddings',
      'positional-encoding',
      'ffn-residual-layernorm',
      'kv-cache-generation',
    ]);
  });

  it('场景表逐项锁定、validateMechanismEpisode 通过、时间线总时长 47 且两次构建深相等', () => {
    expect(
      tokensEmbeddings.scenes.map((scene) => [scene.id, scene.title, scene.short, scene.duration, scene.visual]),
    ).toEqual(EXPECTED_SCENES.map((row) => [...row]));
    expect(validateMechanismEpisode(tokensEmbeddings)).toEqual([]);
    const timeline = buildConceptTimeline(tokensEmbeddings);
    expect(timeline.episodeId).toBe('tokens-embeddings');
    expect(timeline.order).toBe(4);
    expect(timeline.totalDuration).toBe(47);
    expect(timeline.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4, 5]);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual(EXPECTED_SCENES.map((row) => row[0]));
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([10, 10, 10, 9, 8]);
    expect(buildConceptTimeline(tokensEmbeddings)).toEqual(timeline);
  });

  it('每景字幕连续覆盖 [0, duration]、摘要非空；全集字幕+摘要覆盖核心机制术语', () => {
    for (const scene of tokensEmbeddings.scenes) {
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
    const corpus = tokensEmbeddings.scenes
      .map((scene) => `${scene.summary}\n${scene.captions.map((caption) => caption.text).join('\n')}`)
      .join('\n')
      .toLowerCase();
    for (const term of REQUIRED_TERMS) {
      expect(corpus.includes(term.toLowerCase()), `字幕/摘要缺少核心术语「${term}」`).toBe(true);
    }
    // 分词/BPE 在第 1 景、查嵌入表在第 2 景、向量空间/聚类在第 3 景、序列矩阵/维度在第 4 景。
    const sceneCorpus = (id: string): string => {
      const scene = tokensEmbeddings.scenes.find((item) => item.id === id);
      if (!scene) return '';
      return `${scene.summary}\n${scene.captions.map((caption) => caption.text).join('\n')}`.toLowerCase();
    };
    for (const term of ['分词', 'bpe']) expect(sceneCorpus('text-to-tokens')).toContain(term);
    for (const term of ['嵌入表', '查表', 'd_model']) expect(sceneCorpus('embedding-lookup')).toContain(term);
    for (const term of ['向量空间', '相似度', '聚类']) expect(sceneCorpus('vector-space')).toContain(term);
    for (const term of ['序列矩阵', '维度', 'd_model']) expect(sceneCorpus('sequence-matrix')).toContain(term);
  });
});

describe('第 04 集 · 机制画面（逐景探针）', () => {
  const timeline = buildConceptTimeline(tokensEmbeddings);
  for (let index = 0; index < timeline.scenes.length; index += 1) {
    const scene = timeline.scenes[index]!;
    it(`第 ${index + 1} 景「${scene.title}」随时间变化、文本合规、终态含关键短标签且 reduced 一致`, () => {
      const duration = scene.duration;
      const times = [0.25 * duration, 0.65 * duration, duration];
      const frames = times.map((t) => probeSceneDraw(tokensEmbeddings, scene, t, { sceneIndex: index }));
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

      const reduced = probeSceneDraw(tokensEmbeddings, scene, duration, { sceneIndex: index, reduced: true });
      expect(textPolicyViolations(reduced.textRecords), `${scene.id} reduced`).toEqual([]);
      for (const key of keys) {
        expect(hasText(reduced.texts, key), `${scene.id} reduced 终态缺少「${key}」`).toBe(true);
      }
      expect(reduced.texts, `${scene.id} reduced 不改变终态文字`).toEqual(finalFrame.texts);
      expect(reduced.nonTextOps, `${scene.id} reduced 不改变终态机制图形`).toEqual(finalFrame.nonTextOps);

      const again = probeSceneDraw(tokensEmbeddings, scene, duration, { sceneIndex: index });
      expect(again.texts).toEqual(finalFrame.texts);
      expect(again.textRecords).toEqual(finalFrame.textRecords);
      expect(again.nonTextOps).toEqual(finalFrame.nonTextOps);

      const zero = probeSceneDraw(tokensEmbeddings, scene, 0, { sceneIndex: index });
      expect(textPolicyViolations(zero.textRecords), `${scene.id} t=0`).toEqual([]);
    });
  }

  it('全集画布终态包含 T01 与 d_model 等核心短标签/编号', () => {
    const allTexts: string[] = [];
    for (let index = 0; index < timeline.scenes.length; index += 1) {
      const scene = timeline.scenes[index]!;
      const frame = probeSceneDraw(tokensEmbeddings, scene, scene.duration, { sceneIndex: index });
      allTexts.push(...frame.texts);
    }
    for (const key of ['T01', 'T02', 'T03', 'd_model', 'BPE', '嵌入表', '序列矩阵']) {
      expect(hasText(allTexts, key), `全集终态缺少「${key}」`).toBe(true);
    }
  });
});

describe('第 04 集 · 搜索兼容与源码静态约束', () => {
  it('filterSeriesEpisodes 对本集关键词命中 tokens-embeddings', () => {
    for (const query of ['词元', 'Token', 'token', '分词', 'BPE', '嵌入', 'Embedding', 'embedding', '向量', '词表', 'ID']) {
      expect(filterSeriesEpisodes(query).map((item) => item.id), `查询「${query}」`).toContain(
        'tokens-embeddings',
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
    expect(source).toMatch(/id:\s*['"]tokens-embeddings['"]/u);
  });
});
