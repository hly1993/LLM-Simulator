import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import attentionShim from '../../../src/features/animation-series/episodes/attention';
import attention from '../../../src/features/animation-series/mechanism/episodes/attention';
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
  'attention.ts',
);

const EXPECTED_META = {
  order: 1,
  id: 'attention',
  title: '注意力机制：模型如何“看重点”',
  short: '注意力',
  conceptTag: '注意力机制 · Attention',
  tagline: '按相关度打分，再对信息加权求和。',
  keywords: ['注意力', 'Attention', 'Query', 'Key', 'Value', 'softmax', '权重', '加权求和', '看重点'],
} as const;

const EXPECTED_SCENES: readonly (readonly [string, string, string, number, string])[] = [
  ['tokens-qkv', '词元与 Q/K/V', '词元', 10, 'tokens-qkv'],
  ['qk-scores', 'Q 与 K 打分', '打分', 9, 'qk-scores'],
  ['softmax-weights', 'softmax 权重', '权重', 10, 'softmax-weights'],
  ['weighted-sum', 'V 的加权汇合', '汇合', 9, 'weighted-sum'],
  ['uniform-vs-attention', '平均 vs 重点', '对比', 8, 'uniform-vs-attention'],
  ['attention-formula', '动作公式', '公式', 7, 'attention-formula'],
];

const CAPTION_TERMS = [
  'Q',
  'K',
  'V',
  '点积',
  'softmax',
  '权重',
  '加权求和',
  '均匀',
  '平均',
  '注意力',
  '1.00',
  '矩阵',
] as const;

const SCENE_CAPTION_TERMS: Record<string, readonly string[]> = {
  'tokens-qkv': ['Q', 'K', 'V', '猫', '追', '狗'],
  'qk-scores': ['点积', '2.1', '0.7', '1.4', '弧线'],
  'softmax-weights': ['3×3', 'softmax', '1.00', '0.57', '0.14', '0.29'],
  'weighted-sum': ['V', '混合节点', '加权求和', '新'],
  'uniform-vs-attention': ['均匀', '平均', '注意力'],
  'attention-formula': ['QKᵀ', 'softmax', '×V', '加权求和'],
};

const REQUIRED_LABELS: Record<string, readonly string[]> = {
  'tokens-qkv': ['Q', 'K', 'V', '猫', '追', '狗'],
  'qk-scores': ['Q', 'K', 'Q·K', '2.1', '0.7', '1.4', '0.57', '0.14', '0.29', '猫', '追', '狗'],
  'softmax-weights': ['softmax', '3×3', '1.00', '0.57', '0.14', '0.29', '猫', '追', '狗'],
  'weighted-sum': ['V', '0.57', '0.14', '0.29', 'Σ', '追′', '猫', '追', '狗'],
  'uniform-vs-attention': ['均匀', '注意力', 'V′', '猫', '追', '狗'],
  'attention-formula': ['QKᵀ', 'softmax', '×V', 'Q', 'K', 'V', '输出'],
};

function hasLabel(texts: readonly string[], label: string): boolean {
  const needle = label.toUpperCase();
  return texts.some((text) => text.toUpperCase().includes(needle));
}

describe('第 01 集 attention：元数据与场景表锁定', () => {
  it('元数据逐项沿用旧值，时长 53s，注册为第 1 集且旧 shim 指向本模块', () => {
    expect(attention.order).toBe(EXPECTED_META.order);
    expect(attention.id).toBe(EXPECTED_META.id);
    expect(attention.title).toBe(EXPECTED_META.title);
    expect(attention.short).toBe(EXPECTED_META.short);
    expect(attention.conceptTag).toBe(EXPECTED_META.conceptTag);
    expect(attention.tagline).toBe(EXPECTED_META.tagline);
    expect(attention.keywords).toEqual([...EXPECTED_META.keywords]);
    expect(attention.duration).toBe(53);
    expect(SERIES_EPISODES[0]).toBe(attention);
    expect(attentionShim).toBe(attention);
  });

  it('6 镜场景表（id/title/short/duration/visual）与契约一致', () => {
    expect(attention.scenes).toHaveLength(6);
    expect(attention.scenes.map((scene) => [scene.id, scene.title, scene.short, scene.duration, scene.visual])).toEqual(
      EXPECTED_SCENES.map((row) => [...row]),
    );
  });

  it('validateMechanismEpisode 通过，时间线总时长 53s 且确定性', () => {
    expect(validateMechanismEpisode(attention)).toEqual([]);
    const first = buildConceptTimeline(attention);
    const second = buildConceptTimeline(attention);
    expect(first.totalDuration).toBe(53);
    expect(first.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(second).toEqual(first);
  });
});

describe('第 01 集 attention：字幕与摘要', () => {
  it('每景 2–4 条字幕连续覆盖、摘要非空，全片覆盖核心术语', () => {
    const timeline = buildConceptTimeline(attention);
    for (const scene of attention.scenes) {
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

describe('第 01 集 attention：逐景机制画面', () => {
  const timeline = buildConceptTimeline(attention);

  for (const scene of timeline.scenes) {
    it(`${scene.id}：时间变化/文字规则/终态图元/关键短标签/reduced/确定性`, () => {
      const t25 = 0.25 * scene.duration;
      const t65 = 0.65 * scene.duration;
      const probe25 = probeSceneDraw(attention, scene, t25);
      const probe65 = probeSceneDraw(attention, scene, t65);
      const probeEnd = probeSceneDraw(attention, scene, scene.duration);
      const probeStart = probeSceneDraw(attention, scene, 0);
      const probeReduced = probeSceneDraw(attention, scene, scene.duration, { reduced: true });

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

      // 随时间变化：三处采样摘要两两不同
      expect(new Set([probe25.nonTextDigest, probe65.nonTextDigest, probeEnd.nonTextDigest]).size, `${scene.id} 时间采样`).toBe(3);
      expect(probe25.nonTextDigest).not.toBe(probeEnd.nonTextDigest);

      // 终态非文本操作 ≥20 且 ≥3 类
      const endSummary = nonTextOpSummary(probeEnd.nonTextOps);
      expect(endSummary.count, `${scene.id} 终态非文本操作数`).toBeGreaterThanOrEqual(20);
      expect(endSummary.kinds.length, `${scene.id} 终态图元类别`).toBeGreaterThanOrEqual(3);
      const reducedSummary = nonTextOpSummary(probeReduced.nonTextOps);
      expect(reducedSummary.count, `${scene.id} reduced 终态非文本操作数`).toBeGreaterThanOrEqual(20);
      expect(reducedSummary.kinds.length, `${scene.id} reduced 终态图元类别`).toBeGreaterThanOrEqual(3);

      // 终态与 reduced 终态：必读短标签
      for (const label of REQUIRED_LABELS[scene.id] ?? []) {
        expect(hasLabel(probeEnd.texts, label), `${scene.id} 终态缺少 ${label}`).toBe(true);
        expect(hasLabel(probeReduced.texts, label), `${scene.id} reduced 终态缺少 ${label}`).toBe(true);
      }

      // 同输入二次绘制确定性
      const probeAgain = probeSceneDraw(attention, scene, scene.duration);
      expect(probeAgain.texts).toEqual(probeEnd.texts);
      expect(probeAgain.textRecords).toEqual(probeEnd.textRecords);
      expect(probeAgain.nonTextOps).toEqual(probeEnd.nonTextOps);
      const probe65Again = probeSceneDraw(attention, scene, t65);
      expect(probe65Again.textRecords).toEqual(probe65.textRecords);
      expect(probe65Again.nonTextOps).toEqual(probe65.nonTextOps);
    });
  }

  it('全集终态短标签覆盖 Q/K/V/softmax/QKᵀ/1.00 与 猫/追/狗', () => {
    const allTerminal: string[] = [];
    for (const scene of timeline.scenes) {
      const probe = probeSceneDraw(attention, scene, scene.duration);
      allTerminal.push(...probe.texts);
    }
    for (const label of ['Q', 'K', 'V', 'softmax', 'QKᵀ', '1.00', '猫', '追', '狗']) {
      expect(hasLabel(allTerminal, label), `全片终态缺少 ${label}`).toBe(true);
    }
  });
});

describe('第 01 集 attention：静态约束与搜索', () => {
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
      expect(filterSeriesEpisodes(keyword).map((episode) => episode.id), `关键词 ${keyword}`).toContain('attention');
    }
  });
});
