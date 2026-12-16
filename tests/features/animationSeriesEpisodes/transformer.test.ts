import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { createConceptRenderer } from '../../../src/features/animation-series/conceptRenderer';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import episode from '../../../src/features/animation-series/episodes/transformer';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { buildConceptTimeline } from '../../../src/features/animation-series/timeline';
import type {
  ConceptEpisodeScript,
  ConceptSceneId,
  ConceptTimeline,
} from '../../../src/features/animation-series/types';
import { asCanvasContext, createMockContext } from '../../helpers/canvasMock';

const EXPECTED_SCRIPT: ConceptEpisodeScript = {
  hook: {
    kicker: '#03 · Transformer 架构',
    title: '模型长什么样？',
    question: '把注意力、词元、位置拼起来，会得到什么？',
    tags: ['Transformer Block', 'N 层堆叠'],
  },
  breakdown: {
    title: '一张架构地图',
    steps: [
      { label: '输入', detail: '文本切成词元，查表成嵌入，再加上位置信息。', tone: 'text' },
      { label: '积木块', detail: '每层 = 注意力子层 + 前馈子层，都带残差与归一化。', tone: 'attention' },
      { label: '输出', detail: 'N 层之后接输出头，在每个位置给词表打分。', tone: 'output' },
    ],
  },
  contrast: {
    title: '循环网络 vs Transformer',
    badLabel: '逐词串行',
    badItems: ['必须等上一个词算完', '长距离信息要一步步传'],
    goodLabel: '整句并行',
    goodItems: ['一次前向同时处理整句', '任意两词可直接建立联系'],
  },
  takeaway: {
    title: '一句话记住',
    line: 'Transformer = 堆 N 层的“注意力 + 前馈”。',
    bullets: ['输入：词元嵌入 + 位置编码', '每层：注意力混合信息，前馈加工信息', '输出头把向量变成下一个词的概率'],
    conceptTag: 'Transformer 架构 · Architecture',
    callout: 'GPT 这类模型就是很多层 Transformer 块堆出来的。',
  },
};

function draw(
  timeline: ConceptTimeline,
  sceneId: ConceptSceneId,
  t: number,
  options: { reduced?: boolean } = {},
): string[] {
  const renderer = createConceptRenderer(timeline);
  const ctx = createMockContext();
  const sceneIndex = timeline.scenes.findIndex((scene) => scene.id === sceneId);
  renderer.drawFrame(asCanvasContext(ctx), {
    sceneId,
    sceneIndex,
    t,
    reduced: Boolean(options.reduced),
  });
  return ctx.__texts;
}

describe('第 03 集 Transformer 架构（episodes/transformer.ts）', () => {
  it('固定元数据与规格 §3.2/§3.3 逐字一致，且已替换注册表骨架', () => {
    expect(episode.id).toBe('transformer');
    expect(episode.order).toBe(3);
    expect(episode.duration).toBe(30);
    expect(episode.title).toBe('Transformer 架构：一层层堆起来的积木');
    expect(episode.short).toBe('Transformer');
    expect(episode.conceptTag).toBe('Transformer 架构 · Architecture');
    expect(episode.tagline).toBe('嵌入、注意力、前馈、残差与归一化如何堆成 N 层。');
    expect(episode.keywords).toEqual([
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
    ]);
    expect(SERIES_EPISODES[2]).toBe(episode);
    expect(SERIES_EPISODES.filter((item) => item.id === 'transformer')).toHaveLength(1);
    // 不再是骨架占位文案。
    expect(JSON.stringify(episode)).not.toContain('占位');
  });

  it('脚本四幕字段与规格 §3.3 第 03 集逐字一致', () => {
    expect(episode.script).toEqual(EXPECTED_SCRIPT);
    expect(episode.script.hook.kicker).toBe('#03 · Transformer 架构');
    expect(episode.script.breakdown.steps.map((step) => step.tone)).toEqual(['text', 'attention', 'output']);
    expect(episode.script.takeaway.line).toBe('Transformer = 堆 N 层的“注意力 + 前馈”。');
    expect(episode.script.takeaway.callout).toBe('GPT 这类模型就是很多层 Transformer 块堆出来的。');
    expect(episode.script.takeaway.conceptTag).toBe(episode.conceptTag);
  });

  it('时间线为 4 幕 [6,10,8,6] 连续字幕与摘要，并含本集关键文案', () => {
    const timeline = buildConceptTimeline(episode);
    expect(timeline.episodeId).toBe('transformer');
    expect(timeline.order).toBe(3);
    expect(timeline.title).toBe(episode.title);
    expect(timeline.conceptTag).toBe('Transformer 架构 · Architecture');
    expect(timeline.totalDuration).toBe(30);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual(['hook', 'breakdown', 'contrast', 'takeaway']);
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([6, 10, 8, 6]);

    for (const scene of timeline.scenes) {
      expect(scene.summary.length).toBeGreaterThan(0);
      expect(scene.captions.length).toBeGreaterThan(0);
      expect(scene.captions[0]?.from).toBe(0);
      expect(scene.captions[scene.captions.length - 1]?.to).toBe(scene.duration);
      for (let i = 0; i < scene.captions.length; i += 1) {
        const caption = scene.captions[i];
        expect(caption).toBeDefined();
        if (!caption) continue;
        expect(caption.to).toBeGreaterThan(caption.from);
        if (i > 0) {
          expect(scene.captions[i - 1]?.to).toBe(caption.from);
        }
      }
    }

    const [hook, breakdown, contrast, takeaway] = timeline.scenes;
    expect(hook.captions[0]?.text).toContain('把注意力、词元、位置拼起来，会得到什么？');
    expect(hook.captions[0]?.text).toContain('#03 · Transformer 架构');
    expect(hook.captions[0]?.hot).toBe(true);
    expect(hook.captions[1]?.text).toContain('Transformer 架构 · Architecture');
    expect(hook.captions[2]?.text).toContain('Transformer Block');
    expect(hook.captions[2]?.text).toContain('N 层堆叠');
    expect(hook.summary).toContain('把注意力、词元、位置拼起来，会得到什么？');

    EXPECTED_SCRIPT.breakdown.steps.forEach((step, i) => {
      expect(breakdown.captions[i]?.text).toBe(`${i + 1}. ${step.label}：${step.detail}`);
      expect(breakdown.summary).toContain(step.label);
      expect(breakdown.summary).toContain(step.detail);
    });
    expect(breakdown.captions.map((caption) => caption.from)).toEqual([0, 3.4, 6.7]);

    expect(contrast.captions[0]?.text).toContain('逐词串行');
    expect(contrast.captions[0]?.text).toContain('必须等上一个词算完');
    expect(contrast.captions[0]?.text).toContain('长距离信息要一步步传');
    expect(contrast.captions[1]?.text).toContain('整句并行');
    expect(contrast.captions[1]?.text).toContain('一次前向同时处理整句');
    expect(contrast.captions[1]?.text).toContain('任意两词可直接建立联系');
    expect(contrast.title).toBe('循环网络 vs Transformer');
    expect(contrast.summary).toContain('逐词串行');
    expect(contrast.summary).toContain('整句并行');

    expect(takeaway.captions[0]?.text).toBe('Transformer = 堆 N 层的“注意力 + 前馈”。');
    expect(takeaway.captions[1]?.text).toContain('输入：词元嵌入 + 位置编码');
    expect(takeaway.captions[1]?.text).toContain('每层：注意力混合信息，前馈加工信息');
    expect(takeaway.captions[1]?.text).toContain('输出头把向量变成下一个词的概率');
    expect(takeaway.captions[2]?.text).toBe('GPT 这类模型就是很多层 Transformer 块堆出来的。');
    expect(takeaway.summary).toContain('Transformer = 堆 N 层的“注意力 + 前馈”。');
    expect(takeaway.summary).toContain('GPT 这类模型就是很多层 Transformer 块堆出来的。');
  });

  it('渲染器 4 幕终态绘制关键字段与顶部集数/概念标签/幕号/教学声明', () => {
    const timeline = buildConceptTimeline(episode);
    const script = episode.script;

    const hookTexts = draw(timeline, 'hook', 6);
    expect(hookTexts).toContain('LLM 基础概念 · 03 / 07');
    expect(hookTexts).toContain('Transformer 架构 · Architecture');
    expect(hookTexts).toContain('01 / 04 · 引入');
    expect(hookTexts).toContain(script.hook.kicker);
    expect(hookTexts).toContain(script.hook.title);
    expect(hookTexts).toContain(script.hook.question);
    expect(hookTexts).toContain('Transformer Block');
    expect(hookTexts).toContain('N 层堆叠');
    expect(hookTexts).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');

    const breakdownTexts = draw(timeline, 'breakdown', 10);
    expect(breakdownTexts).toContain('02 / 04 · 拆解');
    expect(breakdownTexts).toContain(script.breakdown.title);
    for (const step of script.breakdown.steps) {
      expect(breakdownTexts).toContain(step.label);
      expect(breakdownTexts).toContain(step.detail);
    }
    expect(breakdownTexts).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');

    const contrastTexts = draw(timeline, 'contrast', 8);
    expect(contrastTexts).toContain('03 / 04 · 对比');
    expect(contrastTexts).toContain(script.contrast.title);
    expect(contrastTexts).toContain(script.contrast.badLabel);
    expect(contrastTexts).toContain(script.contrast.goodLabel);
    for (const item of script.contrast.badItems) {
      expect(contrastTexts).toContain(item);
    }
    for (const item of script.contrast.goodItems) {
      expect(contrastTexts).toContain(item);
    }
    expect(contrastTexts).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');

    const takeawayTexts = draw(timeline, 'takeaway', 6);
    expect(takeawayTexts).toContain('04 / 04 · 总结');
    expect(takeawayTexts).toContain(script.takeaway.title);
    expect(takeawayTexts).toContain(script.takeaway.line);
    for (const bullet of script.takeaway.bullets) {
      expect(takeawayTexts).toContain(bullet);
    }
    expect(takeawayTexts).toContain(script.takeaway.callout);
    expect(takeawayTexts.filter((text) => text === episode.conceptTag).length).toBeGreaterThanOrEqual(2);
    expect(takeawayTexts).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');
  });

  it('reduced 静态终态关键文本与普通终态一致', () => {
    const timeline = buildConceptTimeline(episode);
    for (const scene of timeline.scenes) {
      const normal = draw(timeline, scene.id, scene.duration);
      const reduced = draw(timeline, scene.id, scene.duration, { reduced: true });
      expect(reduced).toEqual(normal);
    }
  });

  it('搜索：Transformer 关键词唯一命中本集，架构/注意力/残差等命中本集', () => {
    expect(filterSeriesEpisodes('Transformer').map((item) => item.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('transformer').map((item) => item.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('TRANSFORMER').map((item) => item.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('Transformer 架构').map((item) => item.id)).toEqual(['transformer']);
    expect(filterSeriesEpisodes('架构').map((item) => item.id)).toContain('transformer');
    expect(filterSeriesEpisodes('注意力').map((item) => item.id)).toContain('transformer');
    expect(filterSeriesEpisodes('残差').map((item) => item.id)).toContain('transformer');
    expect(filterSeriesEpisodes('堆叠').map((item) => item.id)).toContain('transformer');
    expect(filterSeriesEpisodes('03').map((item) => item.id)).toContain('transformer');
  });

  it('剧集文件为纯数据：无随机/墙钟/存储/网络调用', () => {
    const source = readFileSync(
      join(cwd(), 'src', 'features', 'animation-series', 'episodes', 'transformer.ts'),
      'utf8',
    );
    for (const forbidden of [
      'Math.random',
      'Date.now',
      'new Date(',
      'localStorage',
      'sessionStorage',
      'fetch(',
      'XMLHttpRequest',
    ]) {
      expect(source).not.toContain(forbidden);
    }
    expect(source).toContain('export default episode');
  });
});
