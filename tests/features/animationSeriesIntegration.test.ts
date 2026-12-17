import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { APP_EPISODE, SERIES_EPISODES, SERIES_META } from '../../src/features/animation-series/episodes';
import { buildConceptTimeline, validateMechanismEpisode } from '../../src/features/animation-series/timeline';
import { SERIES_EPISODE_IDS, type SeriesEpisodeId } from '../../src/features/animation-series/types';
import { PRESETS } from '../../src/features/llm-animation/presets';
import { compileScenario } from '../../src/features/llm-animation/scenario';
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

/** 契约 §5 锁定的 7 集元数据与场景表（集成期最终核对）。 */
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

function readProject(...parts: string[]): string {
  return readFileSync(join(cwd(), ...parts), 'utf8');
}

function collectFiles(dir: string, extensions: readonly string[]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full, extensions));
    else if (extensions.some((ext) => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

const TARGET_DURATIONS: Record<SeriesEpisodeId, number> = {
  attention: 53,
  'self-attention': 53,
  transformer: 53,
  'tokens-embeddings': 47,
  'positional-encoding': 46,
  'ffn-residual-layernorm': 52,
  'kv-cache-generation': 54,
};

describe('集成：7 集最终注册表、元数据与场景表', () => {
  it('注册表 7 集顺序/id/元数据/duration/场景表逐项等于契约 §5，validate 全部通过', () => {
    expect(SERIES_EPISODES).toHaveLength(7);
    expect(SERIES_EPISODES.map((episode) => episode.id)).toEqual([...SERIES_EPISODE_IDS]);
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
    const durations: number[] = [];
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
      expect(episode.duration).toBe(TARGET_DURATIONS[episode.id]);
      expect(episode.duration).toBeGreaterThanOrEqual(45);
      expect(episode.duration).toBeLessThanOrEqual(60);
      durations.push(episode.duration);
      expect(episode.scenes.length).toBeGreaterThanOrEqual(5);
      expect(episode.scenes.length).toBeLessThanOrEqual(6);
      expect(episode.scenes.map((scene) => [scene.id, scene.title, scene.short, scene.duration])).toEqual(
        expected.scenes.map((item) => [...item]),
      );
      for (const scene of episode.scenes) {
        expect(scene.visual).toBe(scene.id);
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
      expect(validateMechanismEpisode(episode)).toEqual([]);
      const timeline = buildConceptTimeline(episode);
      expect(timeline.totalDuration).toBe(episode.duration);
      expect(timeline.scenes.map((scene) => scene.number)).toEqual(
        episode.scenes.map((_, sceneIndex) => sceneIndex + 1),
      );
      expect(buildConceptTimeline(episode)).toEqual(timeline);
    });
    expect(durations).toEqual([53, 53, 53, 47, 46, 52, 54]);
  });

  it('每集模块仅依赖 ../../types 与 ../kit（或 ../theme），无占位/待绘制/TODO，无禁止 API', () => {
    const allowedImports = new Set(["'../../types'", '"../../types"', "'../kit'", '"../kit"', "'../theme'", '"../theme"']);
    for (const id of SERIES_EPISODE_IDS) {
      const source = readProject('src', 'features', 'animation-series', 'mechanism', 'episodes', `${id}.ts`);
      expect(source, `${id} 不应含占位标记`).not.toMatch(/占位|待绘制|TODO|FIXME/);
      expect(forbiddenApiViolations(source), `${id} 禁止 API`).toEqual([]);
      expect(source).toContain(`id: '${id}'`);
      const specifiers = [...source.matchAll(/from\s+(['"][^'"]+['"])/g)].map((match) => match[1]);
      expect(specifiers.length, `${id} 应至少导入类型与 kit`).toBeGreaterThanOrEqual(2);
      for (const specifier of specifiers) {
        expect(allowedImports.has(specifier as string), `${id} 越界导入 ${String(specifier)}`).toBe(true);
      }
    }
  });
});

describe('集成：旧四幕模板零残留、shim/注册表与静态约束', () => {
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

  it('旧 episodes/<id>.ts 仅一行 shim；index.ts 指向 mechanism/episodes；全部动画源码无旧模板', () => {
    for (const id of SERIES_EPISODE_IDS) {
      const shim = readProject('src', 'features', 'animation-series', 'episodes', `${id}.ts`);
      expect(shim.trim()).toBe(`export { default } from '../mechanism/episodes/${id}';`);
      expect(shim.trim().split('\n')).toHaveLength(1);
    }
    const index = readProject('src', 'features', 'animation-series', 'episodes', 'index.ts');
    for (const id of SERIES_EPISODE_IDS) {
      expect(index).toContain(`from '../mechanism/episodes/${id}'`);
    }
    expect(index).not.toMatch(/from '\.\/(?:attention|self-attention|transformer|tokens-embeddings|positional-encoding|ffn-residual-layernorm|kv-cache-generation)'/);

    const files = collectFiles(join(cwd(), 'src', 'features', 'animation-series'), ['.ts', '.tsx']);
    expect(files.length).toBeGreaterThanOrEqual(25);
    for (const file of files) {
      // timeline.ts 的 LEGACY_SCENE_IDS 是契约 §2.1 要求的校验拒绝清单，仅剔除该声明行。
      const source = readFileSync(file, 'utf8').replace(
        /const LEGACY_SCENE_IDS = new Set\(\[[^\]]*\]\);/u,
        '',
      );
      for (const pattern of legacyMarkers) {
        expect(pattern.test(source), `${file} 命中旧模板标记 ${String(pattern)}`).toBe(false);
      }
      expect(source, `${file} 不应有占位/待绘制/TODO`).not.toMatch(/占位|待绘制|TODO|FIXME/);
      expect(source.includes('@ts-nocheck'), file).toBe(false);
      const allowRaf =
        file.endsWith('conceptController.ts') || file.endsWith('ConceptEpisodePlayer.tsx');
      expect(forbiddenApiViolations(source, { allowRaf }), file).toEqual([]);
    }
  });
});

describe('集成：总览页数据与系列页/浮层文案迁移', () => {
  it('总览页 7 集 + 2 应用预设 = 9 个播放器；概念集时长/幕数全部在 45–60s / 5–6 幕；应用预设动态时长保留', () => {
    expect(SERIES_EPISODES).toHaveLength(7);
    expect(PRESETS).toHaveLength(2);
    expect(PRESETS.map((preset) => preset.label)).toEqual(['月夜灯塔', '橘猫窗台']);
    const totalPlayers = SERIES_EPISODES.length + PRESETS.length;
    expect(totalPlayers).toBe(9);
    for (const episode of SERIES_EPISODES) {
      expect(episode.duration).toBeGreaterThanOrEqual(45);
      expect(episode.duration).toBeLessThanOrEqual(60);
      expect(episode.scenes.length).toBeGreaterThanOrEqual(5);
      expect(episode.scenes.length).toBeLessThanOrEqual(6);
    }
    const compiled = PRESETS.map((preset) => compileScenario(preset.scenario));
    compiled.forEach((result, index) => {
      expect(result.ok, `预设 #${index + 1} 应能编译`).toBe(true);
      if (result.ok) {
        expect(result.data.scenes).toHaveLength(7);
        expect(result.data.meta.totalDuration).toBeGreaterThanOrEqual(90);
      }
    });
    // 应用篇保留动态时长：两个内置预设的编译总时长与场景数可推导且不压到 45–60 秒。
    const appDurations = compiled.map((result) => (result.ok ? result.data.meta.totalDuration : 0));
    expect(Math.max(...appDurations)).toBeGreaterThan(60);
  });

  it('总览源码：无旧「30 秒/4 幕」硬编码，卡片时长/幕数由 episode 数据推导，保留 9 播放器结构', () => {
    const main = readProject('standalone', 'all-animations.src', 'main.tsx');
    expect(main).not.toMatch(/30 秒/);
    expect(main).not.toMatch(/7 集 × 30/);
    expect(main).not.toMatch(/每集 30/);
    expect(main).not.toMatch(/>4 幕</);
    expect(main).toContain('episode.duration');
    expect(main).toContain('episode.scenes.length');
    expect(main).toContain('SERIES_EPISODES.map');
    expect(main).toContain('APP_CARDS.map');
    expect(main).toContain('<ConceptEpisodePlayer');
    expect(main).toContain('<LlmProcessAnimation');
    expect(main).toContain('SERIES_EPISODES.length + APP_CARDS.length');
    expect(main).toContain('CONCEPT_RANGE_LABEL');
    expect(main).toContain('Math.min(...CONCEPT_DURATIONS)');
    expect(main).toContain('Math.max(...CONCEPT_SCENE_COUNTS)');
  });

  it('系列页/浮层源码：无 30 秒硬编码与旧场景 id；详情/目录使用真实时长与幕数', () => {
    const screen = readProject('src', 'ui', 'screens', 'LlmAnimationScreen.tsx');
    expect(screen).not.toMatch(/30 秒/);
    expect(screen).toContain('{episode.duration} 秒');
    expect(screen).toContain('{selectedEpisode.duration} 秒');
    expect(screen).toContain('{selectedEpisode.scenes.length} 幕');
    expect(screen).toContain('data-testid="series-detail-meta"');
    expect(screen).toContain('7 幕 · 108 秒');
    const modal = readProject('src', 'ui', 'components', 'GameAnimationModal.tsx');
    expect(modal).not.toMatch(/30 秒/);
    expect(modal).not.toMatch(/['"](?:hook|breakdown|contrast|takeaway)['"]/);
    expect(modal).not.toMatch(/data-scene-id/);
  });

  it('总览构建源码/脚本保留，standalone/all-animations.html 已重建且含新内容', () => {
    expect(existsSync(join(cwd(), 'scripts', 'build-all-animations.mjs'))).toBe(true);
    expect(existsSync(join(cwd(), 'standalone', 'all-animations.src', 'main.tsx'))).toBe(true);
    expect(existsSync(join(cwd(), 'standalone', 'all-animations.src', 'index.html'))).toBe(true);
    expect(existsSync(join(cwd(), 'standalone', 'all-animations.src', 'gallery.css'))).toBe(true);
    const artifactPath = join(cwd(), 'standalone', 'all-animations.html');
    expect(existsSync(artifactPath)).toBe(true);
    const stats = statSync(artifactPath);
    expect(stats.size).toBeGreaterThan(150_000);
    const html = readFileSync(artifactPath, 'utf8');
    expect(html).toContain('推理动画总览');
    expect(html).toContain('tokens-qkv');
    expect(html).toContain('kv-cache-generation');
    expect(html).toContain('月夜灯塔');
    // 离线单文件：不得有外链 script/link 资源。
    expect(html).not.toMatch(/<script\b[^>]*\bsrc=/i);
    expect(html).not.toMatch(/<link\b[^>]*\bhref=/i);
    expect(html).not.toMatch(/@import\s+url\(/i);
  });
});
