import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import positionalEncodingShim from '../../../src/features/animation-series/episodes/positional-encoding';
import positionalEncoding from '../../../src/features/animation-series/mechanism/episodes/positional-encoding';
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
  'positional-encoding.ts',
);

const EXPECTED_META = {
  order: 5,
  id: 'positional-encoding',
  title: '位置编码：词序从哪里来',
  short: '位置编码',
  conceptTag: '位置编码 · Positional Encoding',
  tagline: '注意力不分先后，位置编码把“第几个”写进向量。',
  keywords: ['位置编码', 'Positional Encoding', '位置', '顺序', '词序', 'RoPE', '旋转位置编码', '正弦'],
} as const;

const EXPECTED_SCENES: readonly (readonly [string, string, string, number, string])[] = [
  ['order-lost', '顺序丢失', '失序', 9, 'order-lost'],
  ['position-waves', '位置波', '位置波', 10, 'position-waves'],
  ['add-position', '加到词元上', '相加', 10, 'add-position'],
  ['order-restored', '顺序恢复', '恢复', 10, 'order-restored'],
  ['wrap-up', '收束', '收束', 7, 'wrap-up'],
];

const CAPTION_TERMS = [
  '位置编码',
  '顺序',
  '无序词袋',
  '正弦',
  '相位',
  'sin',
  'cos',
  '嵌入',
  '相加',
  '位置向量',
  '恢复',
  'RoPE',
  '旋转位置编码',
  '位置波',
  '分叉',
] as const;

const SCENE_CAPTION_TERMS: Record<string, readonly string[]> = {
  'order-lost': ['猫', '追', '狗', '无序词袋', '注意力'],
  'position-waves': ['正弦', '位置', '相位', 'sin', 'cos', '位置向量'],
  'add-position': ['嵌入', '位置向量', '相加', '位置 0', '位置 2', '相同词'],
  'order-restored': ['弧线', '猫', '输出向量', '分叉'],
  'wrap-up': ['位置波', '有序向量', '位置 0', '位置 2', 'RoPE', '旋转位置编码'],
};

const REQUIRED_LABELS: Record<string, readonly string[]> = {
  'order-lost': ['无序词袋', '猫', '追', '狗'],
  'position-waves': ['0', '1', '2', '3', 'sin', 'cos', '相位', '位置'],
  'add-position': ['猫', '嵌入', '位置', '+', '相加', '=', '≠', '0', '2'],
  'order-restored': ['猫', '追', '狗', '输出', 'Σ', '≠', '0', '1', '2', '0.75', '0.22'],
  'wrap-up': ['猫', 'sin', '+', '有序', '0', '2', '≠'],
};

const REQUIRED_EPISODE_LABELS = ['0', '1', '2', '3', 'sin', 'cos', '+', '猫', '追', '狗'] as const;

function hasLabel(texts: readonly string[], label: string): boolean {
  const needle = label.toUpperCase();
  return texts.some((text) => text.toUpperCase().includes(needle));
}

describe('第 05 集 positional-encoding：元数据与场景表锁定', () => {
  it('元数据逐项沿用旧值，时长 46s，注册为第 5 集且旧 shim 指向本模块', () => {
    expect(positionalEncoding.order).toBe(EXPECTED_META.order);
    expect(positionalEncoding.id).toBe(EXPECTED_META.id);
    expect(positionalEncoding.title).toBe(EXPECTED_META.title);
    expect(positionalEncoding.short).toBe(EXPECTED_META.short);
    expect(positionalEncoding.conceptTag).toBe(EXPECTED_META.conceptTag);
    expect(positionalEncoding.tagline).toBe(EXPECTED_META.tagline);
    expect(positionalEncoding.keywords).toEqual([...EXPECTED_META.keywords]);
    expect(positionalEncoding.duration).toBe(46);
    expect(SERIES_EPISODES[4]).toBe(positionalEncoding);
    expect(positionalEncodingShim).toBe(positionalEncoding);
  });

  it('5 镜场景表（id/title/short/duration/visual）与契约一致', () => {
    expect(positionalEncoding.scenes).toHaveLength(5);
    expect(
      positionalEncoding.scenes.map((scene) => [
        scene.id,
        scene.title,
        scene.short,
        scene.duration,
        scene.visual,
      ]),
    ).toEqual(EXPECTED_SCENES.map((row) => [...row]));
  });

  it('validateMechanismEpisode 通过，时间线总时长 46s 且确定性', () => {
    expect(validateMechanismEpisode(positionalEncoding)).toEqual([]);
    const first = buildConceptTimeline(positionalEncoding);
    const second = buildConceptTimeline(positionalEncoding);
    expect(first.totalDuration).toBe(46);
    expect(first.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4, 5]);
    expect(second).toEqual(first);
  });
});

describe('第 05 集 positional-encoding：字幕与摘要', () => {
  it('每景 2–4 条字幕连续覆盖、摘要非空，全片覆盖核心术语', () => {
    const timeline = buildConceptTimeline(positionalEncoding);
    for (const scene of positionalEncoding.scenes) {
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

describe('第 05 集 positional-encoding：逐景机制画面', () => {
  const timeline = buildConceptTimeline(positionalEncoding);

  for (const scene of timeline.scenes) {
    it(`${scene.id}：时间变化/文字规则/终态图元/关键短标签/reduced/确定性`, () => {
      const t25 = 0.25 * scene.duration;
      const t65 = 0.65 * scene.duration;
      const probe25 = probeSceneDraw(positionalEncoding, scene, t25);
      const probe65 = probeSceneDraw(positionalEncoding, scene, t65);
      const probeEnd = probeSceneDraw(positionalEncoding, scene, scene.duration);
      const probeStart = probeSceneDraw(positionalEncoding, scene, 0);
      const probeReduced = probeSceneDraw(positionalEncoding, scene, scene.duration, { reduced: true });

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

      const probeAgain = probeSceneDraw(positionalEncoding, scene, scene.duration);
      expect(probeAgain.texts).toEqual(probeEnd.texts);
      expect(probeAgain.textRecords).toEqual(probeEnd.textRecords);
      expect(probeAgain.nonTextOps).toEqual(probeEnd.nonTextOps);
      const probe65Again = probeSceneDraw(positionalEncoding, scene, t65);
      expect(probe65Again.textRecords).toEqual(probe65.textRecords);
      expect(probe65Again.nonTextOps).toEqual(probe65.nonTextOps);
    });
  }

  it('全集终态短标签覆盖 0/1/2/3、sin/cos、+ 与 猫/追/狗', () => {
    const allTerminal: string[] = [];
    for (const scene of timeline.scenes) {
      const probe = probeSceneDraw(positionalEncoding, scene, scene.duration);
      allTerminal.push(...probe.texts);
    }
    for (const label of REQUIRED_EPISODE_LABELS) {
      expect(hasLabel(allTerminal, label), `全片终态缺少 ${label}`).toBe(true);
    }
  });
});

describe('第 05 集 positional-encoding：静态约束与搜索', () => {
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
        'positional-encoding',
      );
    }
  });
});
