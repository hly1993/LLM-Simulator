import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import selfAttentionShim from '../../../src/features/animation-series/episodes/self-attention';
import selfAttention from '../../../src/features/animation-series/mechanism/episodes/self-attention';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import {
  buildConceptTimeline,
  validateMechanismEpisode,
} from '../../../src/features/animation-series/timeline';
import {
  forbiddenApiViolations,
  nonTextOpSummary,
  probeSceneDraw,
  textPolicyViolations,
} from '../../helpers/mechanismProbe';

const MODULE_PATH = join(
  cwd(),
  'src',
  'features',
  'animation-series',
  'mechanism',
  'episodes',
  'self-attention.ts',
);

const EXPECTED_META = {
  order: 2,
  id: 'self-attention',
  title: '自注意力与多头注意力：词与词互相打分',
  short: '自注意力',
  conceptTag: '自注意力与多头注意力 · Self-Attention & Multi-Head',
  tagline: '同一句话里词与词互相关注，多组头并行看不同关系。',
  keywords: ['自注意力', 'Self-Attention', '多头', 'Multi-Head', 'Q K V', '并行的头', '关系'],
} as const;

const EXPECTED_SCENES: readonly (readonly [string, string, string, number, string])[] = [
  ['full-connect', '全连接', '全连接', 9, 'full-connect'],
  ['score-matrix', '矩阵', '矩阵', 9, 'score-matrix'],
  ['multi-head-split', '拆分多头', '分头', 10, 'multi-head-split'],
  ['head-outputs', '每头的输出', '合并', 9, 'head-outputs'],
  ['parallel-relations', '并行看关系', '并行', 9, 'parallel-relations'],
  ['summary', '小结', '小结', 7, 'summary'],
];

const CAPTION_TERMS = [
  '自注意力',
  '全连接',
  '5×5',
  '分数矩阵',
  '多头',
  'head 1',
  'head 2',
  'head 3',
  'concat',
  '投影',
  '并行',
  '上下文',
  '拼接',
  '维度',
  'Q',
  'K',
  'V',
] as const;

const SCENE_CAPTION_TERMS: Record<string, readonly string[]> = {
  'full-connect': ['词元', '弧线', '环', '全连接'],
  'score-matrix': ['5×5', '矩阵', '逐行点亮', '加粗', '互相打分'],
  'multi-head-split': ['head 1', 'head 2', 'head 3', '相邻词', '动作搭配', '远距离', '多头注意力'],
  'head-outputs': ['concat', '拼接', '投影', '维度 d', '三个头'],
  'parallel-relations': ['原文', 'head 1', 'head 2', 'head 3', '彩色块', '上下文'],
  summary: ['多头', '并行', 'concat', '上下文', '弧线'],
};

const REQUIRED_LABELS: Record<string, readonly string[]> = {
  'full-connect': ['自注意力', '猫', '追', '狗', '在', '跑'],
  'score-matrix': ['5×5', '猫', '追', '狗', '在', '跑'],
  'multi-head-split': ['5×5', 'head 1', 'head 2', 'head 3', '猫', '追', '狗', '在', '跑'],
  'head-outputs': ['head 1', 'head 2', 'head 3', 'concat', '3d', 'd', '投影', '输出'],
  'parallel-relations': ['head 1', 'head 2', 'head 3', '猫', '追', '狗', '在', '跑'],
  summary: ['concat', '上下文', 'head 1', 'head 2', 'head 3', '猫', '追', '狗', '在', '跑'],
};

function hasLabel(texts: readonly string[], label: string): boolean {
  const needle = label.toUpperCase();
  return texts.some((text) => text.toUpperCase().includes(needle));
}

describe('第 02 集 self-attention：元数据与场景表锁定', () => {
  it('元数据逐项沿用旧值，时长 53s，注册为第 2 集且旧 shim 指向本模块', () => {
    expect(selfAttention.order).toBe(EXPECTED_META.order);
    expect(selfAttention.id).toBe(EXPECTED_META.id);
    expect(selfAttention.title).toBe(EXPECTED_META.title);
    expect(selfAttention.short).toBe(EXPECTED_META.short);
    expect(selfAttention.conceptTag).toBe(EXPECTED_META.conceptTag);
    expect(selfAttention.tagline).toBe(EXPECTED_META.tagline);
    expect(selfAttention.keywords).toEqual([...EXPECTED_META.keywords]);
    expect(selfAttention.duration).toBe(53);
    expect(SERIES_EPISODES[1]).toBe(selfAttention);
    expect(selfAttentionShim).toBe(selfAttention);
  });

  it('6 镜场景表（id/title/short/duration/visual）与契约一致', () => {
    expect(selfAttention.scenes).toHaveLength(6);
    expect(
      selfAttention.scenes.map((scene) => [scene.id, scene.title, scene.short, scene.duration, scene.visual]),
    ).toEqual(EXPECTED_SCENES.map((row) => [...row]));
  });

  it('validateMechanismEpisode 通过，时间线总时长 53s 且确定性', () => {
    expect(validateMechanismEpisode(selfAttention)).toEqual([]);
    const first = buildConceptTimeline(selfAttention);
    const second = buildConceptTimeline(selfAttention);
    expect(first.totalDuration).toBe(53);
    expect(first.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(second).toEqual(first);
  });
});

describe('第 02 集 self-attention：字幕与摘要', () => {
  it('每景 2–4 条字幕连续覆盖、摘要非空，全片覆盖核心术语', () => {
    const timeline = buildConceptTimeline(selfAttention);
    for (const scene of selfAttention.scenes) {
      expect(scene.summary.trim().length).toBeGreaterThan(0);
      expect(scene.captions.length).toBeGreaterThanOrEqual(2);
      expect(scene.captions.length).toBeLessThanOrEqual(4);
      expect(scene.captions[0]?.from).toBe(0);
      expect(scene.captions[scene.captions.length - 1]?.to).toBe(scene.duration);
      scene.captions.forEach((caption, index) => {
        expect(caption.to).toBeGreaterThan(caption.from);
        expect(caption.text.trim().length).toBeGreaterThan(0);
        expect(caption.text).not.toContain('占位');
        if (index > 0) {
          expect(scene.captions[index - 1]?.to).toBe(caption.from);
        }
      });
      expect(scene.summary).not.toContain('占位');
    }
    const corpus = timeline.scenes
      .map((scene) => `${scene.summary}\n${scene.captions.map((caption) => caption.text).join('\n')}`)
      .join('\n')
      .toUpperCase();
    for (const term of CAPTION_TERMS) {
      expect(corpus).toContain(term.toUpperCase());
    }
    for (const scene of timeline.scenes) {
      const sceneCorpus = `${scene.summary}\n${scene.captions
        .map((caption) => caption.text)
        .join('\n')}`.toUpperCase();
      for (const term of SCENE_CAPTION_TERMS[scene.id] ?? []) {
        expect(sceneCorpus, `${scene.id} 应包含术语 ${term}`).toContain(term.toUpperCase());
      }
    }
  });
});

describe('第 02 集 self-attention：逐景机制画面', () => {
  const timeline = buildConceptTimeline(selfAttention);

  for (const scene of timeline.scenes) {
    it(`${scene.id}：时间变化/文字规则/终态图元/关键短标签/reduced/确定性`, () => {
      const t25 = 0.25 * scene.duration;
      const t65 = 0.65 * scene.duration;
      const probe25 = probeSceneDraw(selfAttention, scene, t25);
      const probe65 = probeSceneDraw(selfAttention, scene, t65);
      const probeEnd = probeSceneDraw(selfAttention, scene, scene.duration);
      const probeStart = probeSceneDraw(selfAttention, scene, 0);
      const probeReduced = probeSceneDraw(selfAttention, scene, scene.duration, { reduced: true });

      for (const [name, probe] of [
        ['t=0', probeStart],
        ['0.25d', probe25],
        ['0.65d', probe65],
        ['t=d', probeEnd],
        ['reduced t=d', probeReduced],
      ] as const) {
        expect(textPolicyViolations(probe.textRecords), `${scene.id} ${name} 文本规则`).toEqual([]);
        expect(probe.texts.every((text) => !text.includes('…')), `${scene.id} ${name} 无省略号`).toBe(true);
        expect(probe.texts, `${scene.id} ${name} 摘要不整句上画布`).not.toContain(scene.summary);
        expect(probe.texts.join('\n'), `${scene.id} ${name} 摘要不整句上画布`).not.toContain(scene.summary);
        for (const caption of scene.captions) {
          expect(probe.texts, `${scene.id} ${name} 字幕不整句上画布`).not.toContain(caption.text);
        }
      }

      expect(
        new Set([probe25.nonTextDigest, probe65.nonTextDigest, probeEnd.nonTextDigest]).size,
        `${scene.id} 时间采样`,
      ).toBe(3);
      expect(probe25.nonTextDigest).not.toBe(probeEnd.nonTextDigest);

      const endSummary = nonTextOpSummary(probeEnd.nonTextOps);
      expect(endSummary.count, `${scene.id} 终态非文本操作数`).toBeGreaterThanOrEqual(20);
      expect(endSummary.kinds.length, `${scene.id} 终态图元类别`).toBeGreaterThanOrEqual(3);
      const reducedSummary = nonTextOpSummary(probeReduced.nonTextOps);
      expect(reducedSummary.count, `${scene.id} reduced 终态非文本操作数`).toBeGreaterThanOrEqual(20);
      expect(reducedSummary.kinds.length, `${scene.id} reduced 终态图元类别`).toBeGreaterThanOrEqual(3);

      for (const label of REQUIRED_LABELS[scene.id] ?? []) {
        expect(hasLabel(probeEnd.texts, label), `${scene.id} 终态缺少 ${label}`).toBe(true);
        expect(hasLabel(probeReduced.texts, label), `${scene.id} reduced 终态缺少 ${label}`).toBe(true);
      }

      const probeAgain = probeSceneDraw(selfAttention, scene, scene.duration);
      expect(probeAgain.texts).toEqual(probeEnd.texts);
      expect(probeAgain.textRecords).toEqual(probeEnd.textRecords);
      expect(probeAgain.nonTextOps).toEqual(probeEnd.nonTextOps);
      const probe65Again = probeSceneDraw(selfAttention, scene, t65);
      expect(probe65Again.textRecords).toEqual(probe65.textRecords);
      expect(probe65Again.nonTextOps).toEqual(probe65.nonTextOps);
    });
  }

  it('全集终态短标签覆盖 猫/追/狗/在/跑、head 1/2/3、concat 与 5×5', () => {
    const allTerminal: string[] = [];
    for (const scene of timeline.scenes) {
      const probe = probeSceneDraw(selfAttention, scene, scene.duration);
      allTerminal.push(...probe.texts);
    }
    for (const label of ['猫', '追', '狗', '在', '跑', 'head 1', 'head 2', 'head 3', 'concat', '5×5']) {
      expect(hasLabel(allTerminal, label), `全片终态缺少 ${label}`).toBe(true);
    }
  });
});

describe('第 02 集 self-attention：静态约束与搜索', () => {
  const source = readFileSync(MODULE_PATH, 'utf8');

  it('无随机/墙钟/网络/存储/rAF，仅从 ../../types 与 ../kit 导入', () => {
    expect(forbiddenApiViolations(source)).toEqual([]);
    const specs = [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)].map((match) => match[1]);
    expect(specs.length).toBeGreaterThan(0);
    for (const spec of specs) {
      expect(['../../types', '../kit', '../theme']).toContain(spec);
    }
    expect(source).not.toMatch(/from\s+['"][^'"]*episodes[^'"]*['"]/u);
  });

  it('无占位/旧四幕模板标记', () => {
    for (const marker of ['占位', '待绘制', 'TODO', 'FIXME']) {
      expect(source, `不应包含 ${marker}`).not.toContain(marker);
    }
    for (const legacy of [
      'ConceptEpisodeScript',
      'ConceptStep',
      'ConceptTone',
      'CONCEPT_SCENE_IDS',
      'CONCEPT_SCENE_DURATIONS',
      'CONCEPT_TOTAL_DURATION',
      'script:',
    ]) {
      expect(source, `不应包含 ${legacy}`).not.toContain(legacy);
    }
    expect(source).not.toMatch(/\b(hook|breakdown|contrast|takeaway)\b/u);
  });

  it('既有搜索关键词命中本集', () => {
    for (const keyword of EXPECTED_META.keywords) {
      expect(filterSeriesEpisodes(keyword).map((episode) => episode.id), `关键词 ${keyword}`).toContain(
        'self-attention',
      );
    }
  });
});
