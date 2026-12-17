import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { APP_EPISODE, SERIES_EPISODES, SERIES_META } from '../../src/features/animation-series/episodes';
import { buildConceptTimeline, validateMechanismEpisode } from '../../src/features/animation-series/timeline';
import {
  APP_EPISODE_ID,
  MECHANISM_SCENE_COUNT_MAX,
  MECHANISM_SCENE_COUNT_MIN,
  MECHANISM_SCENE_DURATION_MAX,
  MECHANISM_SCENE_DURATION_MIN,
  MECHANISM_TOTAL_DURATION_MAX,
  MECHANISM_TOTAL_DURATION_MIN,
  SERIES_EPISODE_IDS,
  type SeriesEpisode,
  type SeriesEpisodeId,
} from '../../src/features/animation-series/types';
import { forbiddenApiViolations } from '../helpers/mechanismProbe';

interface ExpectedEpisode {
  order: number;
  title: string;
  short: string;
  conceptTag: string;
  tagline: string;
  keywords: readonly string[];
  duration: number;
  scenes: ReadonlyArray<readonly [id: string, title: string, short: string, duration: number]>;
}

/** 契约 §5 锁定的 7 集元数据与场景表。 */
const EXPECTED: Record<SeriesEpisodeId, ExpectedEpisode> = {
  attention: {
    order: 1,
    title: '注意力机制：模型如何“看重点”',
    short: '注意力',
    conceptTag: '注意力机制 · Attention',
    tagline: '按相关度打分，再对信息加权求和。',
    keywords: ['注意力', 'Attention', 'Query', 'Key', 'Value', 'softmax', '权重', '加权求和', '看重点'],
    duration: 53,
    scenes: [
      ['tokens-qkv', '词元与 Q/K/V', '词元', 10],
      ['qk-scores', 'Q 与 K 打分', '打分', 9],
      ['softmax-weights', 'softmax 权重', '权重', 10],
      ['weighted-sum', 'V 的加权汇合', '汇合', 9],
      ['uniform-vs-attention', '平均 vs 重点', '对比', 8],
      ['attention-formula', '动作公式', '公式', 7],
    ],
  },
  'self-attention': {
    order: 2,
    title: '自注意力与多头注意力：词与词互相打分',
    short: '自注意力',
    conceptTag: '自注意力与多头注意力 · Self-Attention & Multi-Head',
    tagline: '同一句话里词与词互相关注，多组头并行看不同关系。',
    keywords: ['自注意力', 'Self-Attention', '多头', 'Multi-Head', 'Q K V', '并行的头', '关系'],
    duration: 53,
    scenes: [
      ['full-connect', '全连接', '全连接', 9],
      ['score-matrix', '矩阵', '矩阵', 9],
      ['multi-head-split', '拆分多头', '分头', 10],
      ['head-outputs', '每头的输出', '合并', 9],
      ['parallel-relations', '并行看关系', '并行', 9],
      ['summary', '小结', '小结', 7],
    ],
  },
  transformer: {
    order: 3,
    title: 'Transformer 架构：一层层堆起来的积木',
    short: 'Transformer',
    conceptTag: 'Transformer 架构 · Architecture',
    tagline: '嵌入、注意力、前馈、残差与归一化如何堆成 N 层。',
    keywords: [
      'Transformer',
      '架构',
      '编码器',
      '解码器',
      '注意力',
      'Attention',
      '前馈网络',
      '残差',
      '层归一化',
      '堆叠',
    ],
    duration: 53,
    scenes: [
      ['input-layer', '输入层', '输入', 9],
      ['transformer-block', '一个 Block', '块内部', 10],
      ['layer-stack', '堆叠', '堆叠', 9],
      ['output-head', '输出头', '输出头', 9],
      ['overview', '全景', '全景', 9],
      ['wrap-up', '收束', '收束', 7],
    ],
  },
  'tokens-embeddings': {
    order: 4,
    title: '词元与嵌入：文字怎样变成向量',
    short: '词元与嵌入',
    conceptTag: '词元与嵌入 · Tokens & Embeddings',
    tagline: '先切成词元，再查表变成可计算的向量。',
    keywords: ['词元', 'Token', '分词', 'BPE', '嵌入', 'Embedding', '向量', '词表', 'ID'],
    duration: 47,
    scenes: [
      ['text-to-tokens', '从文字到词元', '分词', 10],
      ['embedding-lookup', '查嵌入表', '查表', 10],
      ['vector-space', '向量空间', '向量空间', 10],
      ['sequence-matrix', '序列矩阵', '序列矩阵', 9],
      ['wrap-up', '收束', '收束', 8],
    ],
  },
  'positional-encoding': {
    order: 5,
    title: '位置编码：词序从哪里来',
    short: '位置编码',
    conceptTag: '位置编码 · Positional Encoding',
    tagline: '注意力不分先后，位置编码把“第几个”写进向量。',
    keywords: ['位置编码', 'Positional Encoding', '位置', '顺序', '词序', 'RoPE', '旋转位置编码', '正弦'],
    duration: 46,
    scenes: [
      ['order-lost', '顺序丢失', '失序', 9],
      ['position-waves', '位置波', '位置波', 10],
      ['add-position', '加到词元上', '相加', 10],
      ['order-restored', '顺序恢复', '恢复', 10],
      ['wrap-up', '收束', '收束', 7],
    ],
  },
  'ffn-residual-layernorm': {
    order: 6,
    title: '前馈网络、残差与层归一化：每层的加工与稳定器',
    short: '前馈与残差',
    conceptTag: '前馈网络 · 残差 · LayerNorm',
    tagline: 'FFN 加工每个位置，残差与 LayerNorm 让深层网络稳得住。',
    keywords: ['前馈网络', 'FFN', 'MLP', '残差', 'Residual', '层归一化', 'LayerNorm', '归一化', '稳定训练'],
    duration: 52,
    scenes: [
      ['enter-sublayer', '进入子层', '进入', 8],
      ['layernorm-dist', 'LayerNorm', '归一化', 10],
      ['ffn-expand', 'FFN 展宽收缩', 'FFN', 9],
      ['residual-merge', '残差汇合', '残差汇合', 9],
      ['stability-compare', '有无稳定器', '对比', 9],
      ['wrap-up', '收束', '收束', 7],
    ],
  },
  'kv-cache-generation': {
    order: 7,
    title: 'KV Cache 与自回归生成：一个词一个词往外蹦',
    short: 'KV Cache',
    conceptTag: 'KV Cache 与自回归生成',
    tagline: '每次只预测下一个词元，缓存历史 Key/Value 避免重算。',
    keywords: ['KV Cache', '缓存', '自回归', 'Autoregressive', '预填充', '解码', '生成', 'Key', 'Value', '逐词'],
    duration: 54,
    scenes: [
      ['prefill', '预填充', '预填充', 9],
      ['first-token', '生成第一个新 token', '首词元', 10],
      ['cache-reuse', '循环与缓存复用', '复用', 10],
      ['recompute-vs-cache', '重算 vs 缓存', '对比', 10],
      ['cache-growth', '缓存增长', '增长', 9],
      ['wrap-up', '收束', '收束', 6],
    ],
  },
};

function makeValidFixture(sceneCount = 5): SeriesEpisode {
  const duration = 9;
  const scenes = Array.from({ length: sceneCount }, (_, index) => ({
    id: `scene-${index + 1}`,
    title: `夹具场景标题 ${index + 1}`,
    short: `镜${index + 1}`,
    duration,
    visual: `visual-${index + 1}`,
    summary: `夹具第 ${index + 1} 幕摘要，完整句子。`,
    captions: [
      { from: 0, to: 4.5, text: `夹具第 ${index + 1} 幕前半字幕。` },
      { from: 4.5, to: duration, text: `夹具第 ${index + 1} 幕后半字幕。` },
    ],
  }));
  return {
    order: 3,
    id: 'transformer',
    title: '夹具剧集标题',
    short: '夹具短标签',
    conceptTag: '夹具概念 · Fixture',
    tagline: '夹具简介。',
    keywords: ['夹具', 'fixture'],
    duration: scenes.reduce((sum, scene) => sum + scene.duration, 0),
    scenes,
    drawScene: () => undefined,
  };
}

describe('系列注册表：结构与固定顺序', () => {
  it('恰好 7 集，SERIES_META/APP_EPISODE 与旧值一致，id/order 与 SERIES_EPISODE_IDS 对齐', () => {
    expect(SERIES_EPISODES).toHaveLength(7);
    expect(SERIES_META).toEqual({
      id: 'llm-foundations',
      title: 'LLM 基础概念短片系列',
      subtitle: '7 集短片，每集只讲透一个基础概念',
      kicker: 'LLM FOUNDATIONS · 基础概念短片',
    });
    expect(APP_EPISODE).toEqual({
      id: 'multimodal',
      label: '应用篇 · 多模态读图',
      title: '多模态大模型如何读懂一张图',
      short: '多模态读图',
    });
    expect(SERIES_EPISODES.map((episode) => episode.id)).toEqual([...SERIES_EPISODE_IDS]);
    expect(new Set(SERIES_EPISODES.map((episode) => episode.id)).size).toBe(7);
    expect(new Set(SERIES_EPISODES.map((episode) => episode.order)).size).toBe(7);
    expect(APP_EPISODE_ID).toBe('multimodal');
    expect(SERIES_EPISODE_IDS).not.toContain(APP_EPISODE_ID);
  });

  it('约束常量：5–6 景、总长 45–60s、单景 4–12s', () => {
    expect(MECHANISM_SCENE_COUNT_MIN).toBe(5);
    expect(MECHANISM_SCENE_COUNT_MAX).toBe(6);
    expect(MECHANISM_TOTAL_DURATION_MIN).toBe(45);
    expect(MECHANISM_TOTAL_DURATION_MAX).toBe(60);
    expect(MECHANISM_SCENE_DURATION_MIN).toBe(4);
    expect(MECHANISM_SCENE_DURATION_MAX).toBe(12);
  });
});

describe('7 集元数据、场景表与目标时长（契约 §5 锁定）', () => {
  it('每集元数据沿用旧值，duration 为 53/53/53/47/46/52/54，场景表逐项匹配且 visual === id', () => {
    const expectedDurations: Record<SeriesEpisodeId, number> = {
      attention: 53,
      'self-attention': 53,
      transformer: 53,
      'tokens-embeddings': 47,
      'positional-encoding': 46,
      'ffn-residual-layernorm': 52,
      'kv-cache-generation': 54,
    };
    SERIES_EPISODES.forEach((episode, index) => {
      const expected = EXPECTED[episode.id];
      expect(expected, episode.id).toBeDefined();
      expect(episode.order).toBe(index + 1);
      expect(episode.order).toBe(expected.order);
      expect(episode.title).toBe(expected.title);
      expect(episode.short).toBe(expected.short);
      expect(episode.conceptTag).toBe(expected.conceptTag);
      expect(episode.tagline).toBe(expected.tagline);
      expect([...episode.keywords]).toEqual([...expected.keywords]);
      expect(episode.duration).toBe(expectedDurations[episode.id]);
      expect(episode.duration).toBe(expected.duration);
      expect(episode.duration).toBeGreaterThanOrEqual(45);
      expect(episode.duration).toBeLessThanOrEqual(60);
      expect(episode.scenes.length).toBeGreaterThanOrEqual(5);
      expect(episode.scenes.length).toBeLessThanOrEqual(6);
      expect(episode.scenes.length).toBe(expected.scenes.length);
      const table = episode.scenes.map((scene) => [scene.id, scene.title, scene.short, scene.duration]);
      expect(table).toEqual(expected.scenes.map((item) => [...item]));
      for (const scene of episode.scenes) {
        expect(scene.visual).toBe(scene.id);
        expect(scene.duration).toBeGreaterThanOrEqual(4);
        expect(scene.duration).toBeLessThanOrEqual(12);
        expect(scene.summary.trim().length).toBeGreaterThan(0);
        expect(scene.captions.length).toBeGreaterThanOrEqual(2);
        expect(scene.captions[0]?.from).toBe(0);
        expect(scene.captions[scene.captions.length - 1]?.to).toBe(scene.duration);
        scene.captions.forEach((caption, captionIndex) => {
          expect(caption.to).toBeGreaterThan(caption.from);
          expect(caption.text.trim().length).toBeGreaterThan(0);
          if (captionIndex > 0) {
            expect(scene.captions[captionIndex - 1]?.to).toBe(caption.from);
          }
        });
      }
      expect(episode.scenes.reduce((sum, scene) => sum + scene.duration, 0)).toBe(episode.duration);
      expect(typeof episode.drawScene).toBe('function');
      expect(validateMechanismEpisode(episode)).toEqual([]);
    });
  });

  it('validateMechanismEpisode 对新模型夹具（5 景/6 景）返回空数组', () => {
    expect(validateMechanismEpisode(makeValidFixture(5))).toEqual([]);
    expect(validateMechanismEpisode(makeValidFixture(6))).toEqual([]);
  });
});

describe('buildConceptTimeline：确定性、深拷贝与不修改入参', () => {
  it('7 集与夹具都生成连续时间线：totalDuration === duration、number = 1..N、场景深拷贝', () => {
    const episodes: SeriesEpisode[] = [...SERIES_EPISODES, makeValidFixture(5), makeValidFixture(6)];
    for (const episode of episodes) {
      const snapshot = {
        ...episode,
        keywords: [...episode.keywords],
        scenes: episode.scenes.map((scene) => ({
          ...scene,
          captions: scene.captions.map((caption) => ({ ...caption })),
        })),
      };
      const timeline = buildConceptTimeline(episode);
      expect(timeline.episodeId).toBe(episode.id);
      expect(timeline.order).toBe(episode.order);
      expect(timeline.title).toBe(episode.title);
      expect(timeline.short).toBe(episode.short);
      expect(timeline.conceptTag).toBe(episode.conceptTag);
      expect(timeline.totalDuration).toBe(episode.duration);
      expect(timeline.totalDuration).toBe(
        episode.scenes.reduce((sum, scene) => sum + scene.duration, 0),
      );
      expect(timeline.scenes.map((scene) => scene.number)).toEqual(
        episode.scenes.map((_, index) => index + 1),
      );
      expect(timeline.scenes.map((scene) => scene.id)).toEqual(episode.scenes.map((scene) => scene.id));
      expect(timeline.scenes.map((scene) => scene.visual)).toEqual(
        episode.scenes.map((scene) => scene.visual),
      );
      for (let index = 0; index < timeline.scenes.length; index += 1) {
        const source = episode.scenes[index];
        const copied = timeline.scenes[index];
        expect(copied?.captions).toEqual(source?.captions);
        expect(copied?.captions).not.toBe(source?.captions);
        expect(copied?.captions[0]).not.toBe(source?.captions[0]);
      }
      expect(buildConceptTimeline(episode)).toEqual(timeline);
      // 入参未被修改。
      expect(episode.keywords).toEqual(snapshot.keywords);
      expect(episode.scenes).toEqual(snapshot.scenes);
      expect(episode.duration).toBe(snapshot.duration);
    }
  });
});

describe('validateMechanismEpisode：逐条校验并用中文错误描述', () => {
  function errorsOf(mutate: (episode: SeriesEpisode) => SeriesEpisode): string[] {
    return validateMechanismEpisode(mutate(makeValidFixture(5)));
  }

  it('元数据与总时长错误', () => {
    expect(errorsOf((episode) => ({ ...episode, title: '  ' })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, short: '' })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, conceptTag: '' })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, tagline: ' ' })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, keywords: [] })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, keywords: ['ok', ' '] })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, duration: 30 })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, duration: 61 })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, duration: Number.NaN })).length).toBeGreaterThan(0);
    const mismatch = errorsOf((episode) => ({ ...episode, duration: 46 }));
    expect(mismatch.some((message) => message.includes('总时长'))).toBe(true);
  });

  it('场景数量、单景时长与重复/旧模板 id', () => {
    expect(errorsOf(makeFourSceneFixture).some((message) => message.includes('场景'))).toBe(true);
    expect(errorsOf((episode) => ({ ...episode, scenes: [...episode.scenes, { ...episode.scenes[0]!, id: 'x7', visual: 'v7' }], duration: 63 })).some((message) => message.includes('场景'))).toBe(true);
    expect(errorsOf((episode) => ({
      ...episode,
      scenes: episode.scenes.map((scene, index) => (index === 0 ? { ...scene, duration: 3 } : scene)),
    })).some((message) => message.includes('时长'))).toBe(true);
    expect(errorsOf((episode) => ({
      ...episode,
      scenes: episode.scenes.map((scene, index) => (index === 0 ? { ...scene, duration: 13 } : scene)),
    })).some((message) => message.includes('时长'))).toBe(true);
    expect(errorsOf((episode) => ({
      ...episode,
      scenes: episode.scenes.map((scene, index) => (index === 0 ? { ...scene, duration: Number.NaN } : scene)),
    })).some((message) => message.includes('时长'))).toBe(true);
    const duplicateId = errorsOf((episode) => ({
      ...episode,
      scenes: episode.scenes.map((scene, index) => (index === 1 ? { ...scene, id: episode.scenes[0]!.id } : scene)),
    }));
    expect(duplicateId.some((message) => message.includes('id'))).toBe(true);
    const duplicateVisual = errorsOf((episode) => ({
      ...episode,
      scenes: episode.scenes.map((scene, index) => (index === 1 ? { ...scene, visual: episode.scenes[0]!.visual } : scene)),
    }));
    expect(duplicateVisual.some((message) => message.includes('visual'))).toBe(true);
    for (const legacy of ['hook', 'breakdown', 'contrast', 'takeaway']) {
      expect(errorsOf((episode) => ({
        ...episode,
        scenes: episode.scenes.map((scene, index) => (index === 0 ? { ...scene, id: legacy } : scene)),
      })).length).toBeGreaterThan(0);
      expect(errorsOf((episode) => ({
        ...episode,
        scenes: episode.scenes.map((scene, index) => (index === 0 ? { ...scene, visual: legacy } : scene)),
      })).length).toBeGreaterThan(0);
    }
  });

  it('场景元数据与字幕连续覆盖错误', () => {
    const mutateScene = (
      index: number,
      mutate: (scene: SeriesEpisode['scenes'][number]) => SeriesEpisode['scenes'][number],
    ): string[] =>
      errorsOf((episode) => ({
        ...episode,
        scenes: episode.scenes.map((scene, i) => (i === index ? mutate(scene) : scene)),
      }));

    expect(mutateScene(0, (scene) => ({ ...scene, id: '' })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({ ...scene, visual: '' })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({ ...scene, title: '' })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({ ...scene, short: ' ' })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({ ...scene, summary: '' })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({ ...scene, captions: [] })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({
      ...scene,
      captions: scene.captions.map((caption, i) => (i === 0 ? { ...caption, from: 1 } : caption)),
    })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({
      ...scene,
      captions: [
        { from: 0, to: 4, text: '甲。' },
        { from: 4.5, to: 9, text: '乙。' },
      ],
    })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({
      ...scene,
      captions: [
        { from: 0, to: 4.5, text: '甲。' },
        { from: 4.5, to: 8, text: '乙。' },
      ],
    })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({
      ...scene,
      captions: [
        { from: 0, to: 4.5, text: '甲。' },
        { from: 4.5, to: 9, text: '  ' },
      ],
    })).length).toBeGreaterThan(0);
    expect(mutateScene(0, (scene) => ({
      ...scene,
      captions: [
        { from: 0, to: 5, text: '甲。' },
        { from: 5, to: 5, text: '乙。' },
      ],
    })).length).toBeGreaterThan(0);
    expect(errorsOf((episode) => ({ ...episode, drawScene: undefined as never })).some((message) =>
      message.includes('drawScene'),
    )).toBe(true);
  });
});

function makeFourSceneFixture(): SeriesEpisode {
  const fixture = makeValidFixture(4);
  return fixture;
}

describe('旧四幕模板与禁止 API：animation-series 源码零残留', () => {
  function collectFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectFiles(full));
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full);
    }
    return out;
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

  it('旧 episodes/<id>.ts 仅为一行转发 shim；index.ts 指向 mechanism/episodes', () => {
    for (const id of SERIES_EPISODE_IDS) {
      const shim = readFileSync(
        join(cwd(), 'src', 'features', 'animation-series', 'episodes', `${id}.ts`),
        'utf8',
      );
      expect(shim.trim(), id).toBe(`export { default } from '../mechanism/episodes/${id}';`);
      expect(shim.trim().split('\n')).toHaveLength(1);
      const modulePath = join(
        cwd(),
        'src',
        'features',
        'animation-series',
        'mechanism',
        'episodes',
        `${id}.ts`,
      );
      const source = readFileSync(modulePath, 'utf8');
      expect(source).toMatch(new RegExp(`id:\\s*['"]${id}['"]`));
      expect(source).toContain('drawScene');
    }
    const index = readFileSync(
      join(cwd(), 'src', 'features', 'animation-series', 'episodes', 'index.ts'),
      'utf8',
    );
    expect(index).toContain("from '../mechanism/episodes/attention'");
    expect(index).toContain("from '../mechanism/episodes/kv-cache-generation'");
  });

  it('源码不含旧四幕类型/常量/场景 id 与旧 script 字段', () => {
    const files = collectFiles(join(cwd(), 'src', 'features', 'animation-series'));
    expect(files.length).toBeGreaterThanOrEqual(20);
    for (const file of files) {
      // timeline.ts 的 LEGACY_SCENE_IDS 是 §2.1 要求的校验拒绝清单（不是模板残留），扫描时仅剔除该声明行。
      const source = readFileSync(file, 'utf8').replace(
        /const LEGACY_SCENE_IDS = new Set\(\[[^\]]*\]\);/u,
        '',
      );
      for (const pattern of legacyMarkers) {
        expect(pattern.test(source), `${file} 命中旧模板标记 ${String(pattern)}`).toBe(false);
      }
    }
  });

  it('源码不含随机/墙钟/网络/存储；rAF 仅允许在 controller/player', () => {
    const files = collectFiles(join(cwd(), 'src', 'features', 'animation-series'));
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      const allowRaf =
        file.endsWith('conceptController.ts') || file.endsWith('ConceptEpisodePlayer.tsx');
      expect(forbiddenApiViolations(source, { allowRaf }), file).toEqual([]);
      expect(source.includes('@ts-nocheck'), file).toBe(false);
    }
  });
});
