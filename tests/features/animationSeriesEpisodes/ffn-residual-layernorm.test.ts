import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { createConceptRenderer } from '../../../src/features/animation-series/conceptRenderer';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import episode from '../../../src/features/animation-series/episodes/ffn-residual-layernorm';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { buildConceptTimeline } from '../../../src/features/animation-series/timeline';
import type {
  ConceptEpisodeScript,
  ConceptSceneId,
  ConceptTimeline,
  SeriesEpisode,
} from '../../../src/features/animation-series/types';
import { asCanvasContext, createMockContext } from '../../helpers/canvasMock';

const EXPECTED_SCRIPT: ConceptEpisodeScript = {
  hook: {
    kicker: '#06 · 前馈网络 · 残差 · 层归一化',
    title: '一层里除了注意力还有什么？',
    question: '注意力之后，每个位置还会被怎么处理？',
    tags: ['FFN', 'Residual / LayerNorm'],
  },
  breakdown: {
    title: '加工 + 稳定',
    steps: [
      { label: '前馈加工', detail: '先升维、过激活函数、再降维，逐位置做非线性变换。', tone: 'output' },
      { label: '残差捷径', detail: '把子层输入直接加到输出上：x + 子层(x)。', tone: 'value' },
      { label: '层归一化', detail: '对每个位置的向量做归一化，让数值保持稳定。', tone: 'text' },
    ],
  },
  contrast: {
    title: '没有稳定器 vs 有稳定器',
    badLabel: '硬堆深网络',
    badItems: ['梯度难传，深层易训不动', '激活值越堆越大或越跑越偏'],
    goodLabel: '残差 + LayerNorm',
    goodItems: ['捷径让梯度和信息容易回流', '归一化把数值拉回稳定区间'],
  },
  takeaway: {
    title: '一句话记住',
    line: '注意力混合信息，FFN 加工信息，残差与归一化保驾护航。',
    bullets: [
      'FFN 对每个位置独立做非线性加工',
      '残差：输出 = 输入 + 子层(输入)',
      'LayerNorm：按位置把向量归一化',
    ],
    conceptTag: '前馈网络 · 残差 · LayerNorm',
    callout: '没有它们，深层的 Transformer 很难训起来。',
  },
};

const EXPECTED_KEYWORDS = [
  '前馈网络',
  'FFN',
  'MLP',
  '残差',
  'Residual',
  '层归一化',
  'LayerNorm',
  '归一化',
  '稳定训练',
];

function drawScene(
  timeline: ConceptTimeline,
  sceneId: ConceptSceneId,
  t: number,
): string[] {
  const renderer = createConceptRenderer(timeline);
  const ctx = createMockContext();
  const sceneIndex = timeline.scenes.findIndex((scene) => scene.id === sceneId);
  renderer.drawFrame(asCanvasContext(ctx), {
    sceneId,
    sceneIndex,
    t,
    reduced: false,
  });
  return ctx.__texts;
}

describe('第 06 集 · 前馈网络、残差与层归一化：元数据锁定', () => {
  it('元数据与规格 §3.2 第 06 行逐字一致', () => {
    expect(episode.order).toBe(6);
    expect(episode.id).toBe('ffn-residual-layernorm');
    expect(episode.title).toBe('前馈网络、残差与层归一化：每层的加工与稳定器');
    expect(episode.short).toBe('前馈与残差');
    expect(episode.conceptTag).toBe('前馈网络 · 残差 · LayerNorm');
    expect(episode.tagline).toBe('FFN 加工每个位置，残差与 LayerNorm 让深层网络稳得住。');
    expect(episode.duration).toBe(30);
    expect([...episode.keywords]).toEqual(EXPECTED_KEYWORDS);
    expect(episode.keywords).toContain('FFN');
    expect(episode.keywords).toContain('Residual');
    expect(episode.keywords).toContain('LayerNorm');
  });

  it('注册表第 6 项即本集对象，占位脚本已全部替换', () => {
    const registered: SeriesEpisode | undefined = SERIES_EPISODES[5];
    expect(registered).toBeDefined();
    expect(registered?.id).toBe('ffn-residual-layernorm');
    expect(registered?.order).toBe(6);
    expect(registered).toEqual(episode);
    expect(JSON.stringify(episode)).not.toContain('脚本占位');
    expect(JSON.stringify(episode)).not.toContain('待对应剧集作者替换');
  });
});

describe('第 06 集 · 前馈网络、残差与层归一化：脚本锁定', () => {
  it('script 与规格 §3.3 第 06 集全部字段逐字一致', () => {
    expect(episode.script).toEqual(EXPECTED_SCRIPT);
    expect(episode.script.hook.kicker).toBe('#06 · 前馈网络 · 残差 · 层归一化');
    expect(episode.script.hook.title).toBe('一层里除了注意力还有什么？');
    expect(episode.script.hook.question).toBe('注意力之后，每个位置还会被怎么处理？');
    expect(episode.script.hook.tags).toEqual(['FFN', 'Residual / LayerNorm']);
    expect(episode.script.breakdown.title).toBe('加工 + 稳定');
    expect(episode.script.breakdown.steps).toHaveLength(3);
    expect(episode.script.breakdown.steps.map((step) => step.label)).toEqual([
      '前馈加工',
      '残差捷径',
      '层归一化',
    ]);
    expect(episode.script.breakdown.steps.map((step) => step.tone)).toEqual([
      'output',
      'value',
      'text',
    ]);
    expect(episode.script.contrast).toEqual(EXPECTED_SCRIPT.contrast);
    expect(episode.script.takeaway.title).toBe('一句话记住');
    expect(episode.script.takeaway.line).toBe('注意力混合信息，FFN 加工信息，残差与归一化保驾护航。');
    expect(episode.script.takeaway.bullets).toEqual([
      'FFN 对每个位置独立做非线性加工',
      '残差：输出 = 输入 + 子层(输入)',
      'LayerNorm：按位置把向量归一化',
    ]);
    expect(episode.script.takeaway.conceptTag).toBe('前馈网络 · 残差 · LayerNorm');
    expect(episode.script.takeaway.callout).toBe('没有它们，深层的 Transformer 很难训起来。');
  });

  it('所有脚本字符串非空且与元数据 conceptTag 一致', () => {
    const { script } = episode;
    const strings = [
      script.hook.kicker,
      script.hook.title,
      script.hook.question,
      ...script.hook.tags,
      script.breakdown.title,
      ...script.breakdown.steps.flatMap((step) => [step.label, step.detail]),
      script.contrast.title,
      script.contrast.badLabel,
      ...script.contrast.badItems,
      script.contrast.goodLabel,
      ...script.contrast.goodItems,
      script.takeaway.title,
      script.takeaway.line,
      ...script.takeaway.bullets,
      script.takeaway.conceptTag,
      script.takeaway.callout,
    ];
    for (const value of strings) {
      expect(value.length).toBeGreaterThan(0);
    }
    expect(script.takeaway.conceptTag).toBe(episode.conceptTag);
  });
});

describe('第 06 集 · 时间线字幕与摘要', () => {
  const timeline = buildConceptTimeline(episode);

  it('4 幕时长 [6,10,8,6] 总长 30，字幕连续覆盖、摘要非空', () => {
    expect(timeline.episodeId).toBe('ffn-residual-layernorm');
    expect(timeline.order).toBe(6);
    expect(timeline.title).toBe(episode.title);
    expect(timeline.short).toBe('前馈与残差');
    expect(timeline.conceptTag).toBe('前馈网络 · 残差 · LayerNorm');
    expect(timeline.totalDuration).toBe(30);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual([
      'hook',
      'breakdown',
      'contrast',
      'takeaway',
    ]);
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([6, 10, 8, 6]);
    for (const scene of timeline.scenes) {
      expect(scene.summary.length).toBeGreaterThan(0);
      expect(scene.captions[0]?.from).toBe(0);
      expect(scene.captions[scene.captions.length - 1]?.to).toBe(scene.duration);
      scene.captions.forEach((caption, index) => {
        expect(caption.to).toBeGreaterThan(caption.from);
        expect(caption.text.length).toBeGreaterThan(0);
        if (index > 0) {
          expect(scene.captions[index - 1]?.to).toBe(caption.from);
        }
      });
    }
  });

  it('各幕字幕与摘要包含本集关键文本', () => {
    const [hook, breakdown, contrast, takeaway] = timeline.scenes;
    const { script } = episode;

    const hookText = hook.captions.map((caption) => caption.text).join('\n');
    expect(hookText).toContain('注意力之后，每个位置还会被怎么处理？');
    expect(hookText).toContain('#06 · 前馈网络 · 残差 · 层归一化');
    expect(hookText).toContain('前馈网络 · 残差 · LayerNorm');
    expect(hookText).toContain('FFN');
    expect(hookText).toContain('Residual / LayerNorm');
    expect(hook.summary).toContain('注意力之后，每个位置还会被怎么处理？');
    expect(hook.summary).toContain('前馈网络 · 残差 · LayerNorm');

    const breakdownText = breakdown.captions.map((caption) => caption.text).join('\n');
    for (const step of script.breakdown.steps) {
      expect(breakdownText).toContain(step.label);
      expect(breakdownText).toContain(step.detail);
      expect(breakdown.summary).toContain(step.label);
      expect(breakdown.summary).toContain(step.detail);
    }
    expect(breakdownText).toContain('先升维、过激活函数、再降维，逐位置做非线性变换。');
    expect(breakdownText).toContain('把子层输入直接加到输出上：x + 子层(x)。');
    expect(breakdownText).toContain('对每个位置的向量做归一化，让数值保持稳定。');

    const contrastText = contrast.captions.map((caption) => caption.text).join('\n');
    expect(contrastText).toContain('硬堆深网络');
    expect(contrastText).toContain('梯度难传，深层易训不动');
    expect(contrastText).toContain('激活值越堆越大或越跑越偏');
    expect(contrastText).toContain('残差 + LayerNorm');
    expect(contrastText).toContain('捷径让梯度和信息容易回流');
    expect(contrastText).toContain('归一化把数值拉回稳定区间');
    for (const item of [...script.contrast.badItems, ...script.contrast.goodItems]) {
      expect(contrast.summary).toContain(item);
    }

    const takeawayText = takeaway.captions.map((caption) => caption.text).join('\n');
    expect(takeawayText).toContain('注意力混合信息，FFN 加工信息，残差与归一化保驾护航。');
    for (const bullet of script.takeaway.bullets) {
      expect(takeawayText).toContain(bullet);
      expect(takeaway.summary).toContain(bullet);
    }
    expect(takeawayText).toContain('没有它们，深层的 Transformer 很难训起来。');
    expect(takeaway.summary).toContain('注意力混合信息，FFN 加工信息，残差与归一化保驾护航。');
    expect(takeaway.summary).toContain('没有它们，深层的 Transformer 很难训起来。');
  });
});

describe('第 06 集 · 渲染器终态关键文本', () => {
  const timeline = buildConceptTimeline(episode);
  const { script } = episode;

  it('hook 终态绘制 kicker、标题、问题与两个标签', () => {
    const texts = drawScene(timeline, 'hook', 6);
    expect(texts).toContain(script.hook.kicker);
    expect(texts).toContain(script.hook.title);
    expect(texts).toContain(script.hook.question);
    expect(texts).toContain(script.hook.tags[0]);
    expect(texts).toContain(script.hook.tags[1]);
  });

  it('breakdown 终态绘制标题、3 个步骤 label 与 detail 及 tone 对应语义', () => {
    const texts = drawScene(timeline, 'breakdown', 10);
    expect(texts).toContain(script.breakdown.title);
    for (const step of script.breakdown.steps) {
      expect(texts).toContain(step.label);
      expect(texts).toContain(step.detail);
    }
    expect(script.breakdown.steps.map((step) => step.tone)).toEqual(['output', 'value', 'text']);
  });

  it('contrast 终态绘制 bad/good 标签与全部条目', () => {
    const texts = drawScene(timeline, 'contrast', 8);
    expect(texts).toContain(script.contrast.title);
    expect(texts).toContain(script.contrast.badLabel);
    expect(texts).toContain(script.contrast.goodLabel);
    for (const item of [...script.contrast.badItems, ...script.contrast.goodItems]) {
      expect(texts).toContain(item);
    }
  });

  it('takeaway 终态绘制关键句、3 条要点、conceptTag 与 callout', () => {
    const texts = drawScene(timeline, 'takeaway', 6);
    expect(texts).toContain(script.takeaway.line);
    for (const bullet of script.takeaway.bullets) {
      expect(texts).toContain(bullet);
    }
    expect(texts).toContain(script.takeaway.conceptTag);
    expect(texts).toContain(script.takeaway.callout);
    expect(texts.filter((text) => text === episode.conceptTag).length).toBeGreaterThanOrEqual(2);
  });

  it('每幕终态都含系列公共层文本（顶部集数/概念标签/教学声明）', () => {
    for (const scene of timeline.scenes) {
      const texts = drawScene(timeline, scene.id, scene.duration);
      const all = texts.join('\n');
      expect(texts).toContain('LLM 基础概念 · 06 / 07');
      expect(texts).toContain('前馈网络 · 残差 · LayerNorm');
      expect(all).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');
    }
  });
});

describe('第 06 集 · 搜索与静态约束', () => {
  it('filterSeriesEpisodes 按残差 / LayerNorm / FFN 命中本集', () => {
    expect(filterSeriesEpisodes('残差').map((item) => item.id)).toContain('ffn-residual-layernorm');
    expect(filterSeriesEpisodes('LayerNorm').map((item) => item.id)).toContain(
      'ffn-residual-layernorm',
    );
    expect(filterSeriesEpisodes('FFN').map((item) => item.id)).toContain('ffn-residual-layernorm');
    expect(filterSeriesEpisodes('层归一化').map((item) => item.id)).toContain(
      'ffn-residual-layernorm',
    );
    expect(filterSeriesEpisodes('Residual').map((item) => item.id)).toContain(
      'ffn-residual-layernorm',
    );
    expect(filterSeriesEpisodes('FFN LayerNorm').map((item) => item.id)).toContain(
      'ffn-residual-layernorm',
    );
  });

  it('剧集文件是纯数据，不含随机/墙钟/存储/网络调用', () => {
    const source = readFileSync(
      join(cwd(), 'src', 'features', 'animation-series', 'episodes', 'ffn-residual-layernorm.ts'),
      'utf8',
    );
    const forbidden = [
      'Math.random',
      'Date.now',
      'new Date(',
      'localStorage',
      'sessionStorage',
      'fetch(',
      'XMLHttpRequest',
      'WebSocket',
    ];
    for (const token of forbidden) {
      expect(source.includes(token), `剧集文件不应包含 ${token}`).toBe(false);
    }
    expect(source).not.toContain('脚本占位');
    expect(source).toContain('export default episode');
  });
});
