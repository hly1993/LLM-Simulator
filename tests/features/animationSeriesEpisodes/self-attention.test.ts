import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createConceptRenderer } from '../../../src/features/animation-series/conceptRenderer';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import selfAttention from '../../../src/features/animation-series/episodes/self-attention';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { buildConceptTimeline } from '../../../src/features/animation-series/timeline';
import type {
  ConceptEpisodeScript,
  ConceptSceneId,
  ConceptTimeline,
} from '../../../src/features/animation-series/types';
import { asCanvasContext, createMockContext } from '../../helpers/canvasMock';

const expectedScript: ConceptEpisodeScript = {
  hook: {
    kicker: '#02 · 自注意力与多头注意力',
    title: '谁在注意谁？',
    question: '同一句话里，词与词之间怎么互相“看见”？',
    tags: ['Self-Attention', 'Multi-Head'],
  },
  breakdown: {
    title: '自注意力 + 多头',
    steps: [
      { label: '同一来源', detail: 'Q、K、V 全来自同一句话的同一批词元。', tone: 'text' },
      { label: '互相关注', detail: '每个词给整句打分，再汇总整句的信息。', tone: 'attention' },
      { label: '多头并行', detail: '多组 Q/K/V 各自算注意力，再拼接投影。', tone: 'value' },
    ],
  },
  contrast: {
    title: '单头 vs 多头',
    badLabel: '只看一种关系',
    badItems: ['所有词只按同一套权重汇总', '关系多了容易顾此失彼'],
    goodLabel: '多头各看一面',
    goodItems: ['不同头关注指代、搭配等关系', '拼接后信息更丰富'],
  },
  takeaway: {
    title: '一句话记住',
    line: '自注意力 = 同一序列里，词与词互相关注。',
    bullets: ['Q/K/V 同源，才有“自”注意力', '每个头是一套独立的投影', '多头 = 并行多组视角再合并'],
    conceptTag: '自注意力与多头注意力 · Self-Attention & Multi-Head',
    callout: 'Transformer 每一层都靠它混合上下文。',
  },
};

function draw(
  timeline: ConceptTimeline,
  sceneId: ConceptSceneId,
  t: number,
  reduced = false,
): string[] {
  const renderer = createConceptRenderer(timeline);
  const ctx = createMockContext();
  const sceneIndex = timeline.scenes.findIndex((scene) => scene.id === sceneId);
  renderer.drawFrame(asCanvasContext(ctx), { sceneId, sceneIndex, t, reduced });
  return ctx.__texts;
}

describe('第 02 集元数据与脚本（AC-EP-02）', () => {
  it('元数据与规格逐字一致，且已注册为第 2 集', () => {
    expect(selfAttention.order).toBe(2);
    expect(selfAttention.id).toBe('self-attention');
    expect(selfAttention.title).toBe('自注意力与多头注意力：词与词互相打分');
    expect(selfAttention.short).toBe('自注意力');
    expect(selfAttention.conceptTag).toBe('自注意力与多头注意力 · Self-Attention & Multi-Head');
    expect(selfAttention.tagline).toBe('同一句话里词与词互相关注，多组头并行看不同关系。');
    expect(selfAttention.keywords).toEqual([
      '自注意力',
      'Self-Attention',
      '多头',
      'Multi-Head',
      'Q K V',
      '并行的头',
      '关系',
    ]);
    expect(selfAttention.duration).toBe(30);

    // 注册表第 2 项就是本集默认导出对象（骨架占位已被完整替换）。
    expect(SERIES_EPISODES).toHaveLength(7);
    expect(SERIES_EPISODES[1]).toBe(selfAttention);
    expect(SERIES_EPISODES.find((episode) => episode.id === 'self-attention')).toBe(selfAttention);
  });

  it('script 四幕全部字段与规格逐字一致', () => {
    expect(selfAttention.script).toEqual(expectedScript);
    expect(selfAttention.script.takeaway.line).toBe('自注意力 = 同一序列里，词与词互相关注。');
    expect(selfAttention.script.takeaway.callout).toBe('Transformer 每一层都靠它混合上下文。');
  });
});

describe('第 02 集时间线关键文本（AC-EP-02）', () => {
  const timeline = buildConceptTimeline(selfAttention);
  const [hook, breakdown, contrast, takeaway] = timeline.scenes;
  const script = selfAttention.script;

  it('4 幕 [6,10,8,6] 总长 30，字幕连续覆盖且摘要非空', () => {
    expect(timeline.totalDuration).toBe(30);
    expect(timeline.episodeId).toBe('self-attention');
    expect(timeline.scenes.map((scene) => scene.id)).toEqual([
      'hook',
      'breakdown',
      'contrast',
      'takeaway',
    ]);
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([6, 10, 8, 6]);
    expect(timeline.scenes.map((scene) => scene.title)).toEqual([
      script.hook.title,
      script.breakdown.title,
      script.contrast.title,
      script.takeaway.title,
    ]);
    for (const scene of timeline.scenes) {
      expect(scene.summary.length).toBeGreaterThan(0);
      expect(scene.captions.length).toBeGreaterThan(0);
      expect(scene.captions[0]?.from).toBe(0);
      expect(scene.captions[scene.captions.length - 1]?.to).toBe(scene.duration);
      scene.captions.forEach((caption, index) => {
        expect(caption.text.length).toBeGreaterThan(0);
        expect(caption.to).toBeGreaterThan(caption.from);
        if (index > 0) {
          expect(scene.captions[index - 1]?.to).toBe(caption.from);
        }
      });
    }
  });

  it('hook 字幕含 kicker/question/conceptTag/tags，摘要含问题与概念标签', () => {
    const hookTexts = hook?.captions.map((caption) => caption.text) ?? [];
    expect(hookTexts.join('\n')).toContain(script.hook.kicker);
    expect(hookTexts.join('\n')).toContain(script.hook.question);
    expect(hookTexts).toContain(`本集只讲一个概念：${script.takeaway.conceptTag}。`);
    expect(hookTexts.join('\n')).toContain(script.hook.tags[0]);
    expect(hookTexts.join('\n')).toContain(script.hook.tags[1]);
    expect(hook?.summary).toContain(script.hook.question);
    expect(hook?.summary).toContain(script.takeaway.conceptTag);
  });

  it('breakdown 字幕含 3 个步骤 label/detail', () => {
    expect(breakdown?.captions.map((caption) => caption.text)).toEqual([
      `1. ${script.breakdown.steps[0].label}：${script.breakdown.steps[0].detail}`,
      `2. ${script.breakdown.steps[1].label}：${script.breakdown.steps[1].detail}`,
      `3. ${script.breakdown.steps[2].label}：${script.breakdown.steps[2].detail}`,
    ]);
    for (const step of script.breakdown.steps) {
      expect(breakdown?.summary).toContain(step.label);
      expect(breakdown?.summary).toContain(step.detail);
    }
  });

  it('contrast 字幕含 bad/good 标签与全部条目', () => {
    const contrastTexts = contrast?.captions.map((caption) => caption.text) ?? [];
    const all = contrastTexts.join('\n');
    expect(all).toContain(script.contrast.badLabel);
    expect(all).toContain(script.contrast.goodLabel);
    for (const item of [...script.contrast.badItems, ...script.contrast.goodItems]) {
      expect(all).toContain(item);
      expect(contrast?.summary).toContain(item);
    }
    expect(contrastTexts[0]).toBe(`${script.contrast.badLabel}：${script.contrast.badItems.join('；')}。`);
    expect(contrastTexts[1]).toBe(`${script.contrast.goodLabel}：${script.contrast.goodItems.join('；')}。`);
  });

  it('takeaway 字幕含 line、3 个 bullets 与 callout', () => {
    const takeawayTexts = takeaway?.captions.map((caption) => caption.text) ?? [];
    expect(takeawayTexts[0]).toBe(script.takeaway.line);
    expect(takeawayTexts[1]).toBe(`记住三点：${script.takeaway.bullets.join('；')}。`);
    expect(takeawayTexts[2]).toBe(script.takeaway.callout);
    expect(takeaway?.summary).toContain(script.takeaway.line);
    for (const bullet of script.takeaway.bullets) {
      expect(takeaway?.summary).toContain(bullet);
    }
    expect(takeaway?.summary).toContain(script.takeaway.callout);
  });
});

describe('第 02 集渲染器终态关键文本（AC-EP-02）', () => {
  const timeline = buildConceptTimeline(selfAttention);
  const script = selfAttention.script;

  it('顶部栏显示集数 02 / 07 与本集概念标签', () => {
    for (const scene of timeline.scenes) {
      const texts = draw(timeline, scene.id, scene.duration);
      const all = texts.join('\n');
      expect(texts).toContain('LLM 基础概念 · 02 / 07');
      expect(all).toContain(selfAttention.conceptTag);
      expect(texts).toContain(scene.title);
      expect(all).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');
    }
  });

  it('hook 终态含问题与两个标签', () => {
    const texts = draw(timeline, 'hook', 6);
    expect(texts).toContain(script.hook.kicker);
    expect(texts).toContain(script.hook.question);
    expect(texts).toContain(script.hook.tags[0]);
    expect(texts).toContain(script.hook.tags[1]);
  });

  it('breakdown 终态含 3 个步骤 label 与 detail', () => {
    const texts = draw(timeline, 'breakdown', 10);
    for (const step of script.breakdown.steps) {
      expect(texts).toContain(step.label);
      expect(texts).toContain(step.detail);
    }
  });

  it('contrast 终态含 bad/good 标签与全部条目', () => {
    const texts = draw(timeline, 'contrast', 8);
    expect(texts).toContain(script.contrast.badLabel);
    expect(texts).toContain(script.contrast.goodLabel);
    for (const item of script.contrast.badItems) {
      expect(texts).toContain(item);
    }
    for (const item of script.contrast.goodItems) {
      expect(texts).toContain(item);
    }
  });

  it('takeaway 终态含 line、3 个 bullets、conceptTag 与 callout', () => {
    const texts = draw(timeline, 'takeaway', 6);
    expect(texts).toContain(script.takeaway.line);
    for (const bullet of script.takeaway.bullets) {
      expect(texts).toContain(bullet);
    }
    expect(texts).toContain(script.takeaway.callout);
    expect(texts.filter((text) => text === selfAttention.conceptTag).length).toBeGreaterThanOrEqual(2);
  });

  it('reduced 终态与普通终态文本一致', () => {
    for (const scene of timeline.scenes) {
      expect(draw(timeline, scene.id, scene.duration, true)).toEqual(
        draw(timeline, scene.id, scene.duration, false),
      );
    }
  });
});

describe('第 02 集搜索命中（AC-EP-02）', () => {
  it("filterSeriesEpisodes('多头') 与 filterSeriesEpisodes('Self-Attention') 命中 self-attention", () => {
    expect(filterSeriesEpisodes('多头').map((episode) => episode.id)).toContain('self-attention');
    expect(filterSeriesEpisodes('Self-Attention').map((episode) => episode.id)).toContain(
      'self-attention',
    );
    expect(filterSeriesEpisodes('自注意力').map((episode) => episode.id)).toContain('self-attention');
  });
});

describe('第 02 集文件静态约束', () => {
  const source = readFileSync(
    resolve(process.cwd(), 'src/features/animation-series/episodes/self-attention.ts'),
    'utf8',
  );

  it('不含随机/墙钟/存储/网络调用，且无占位文案', () => {
    const forbidden = [
      'Math.random',
      'Date.now',
      'new Date(',
      'localStorage',
      'sessionStorage',
      'fetch(',
      'XMLHttpRequest',
      'WebSocket',
      '占位',
    ];
    for (const token of forbidden) {
      expect(source.includes(token), `self-attention.ts 不应包含 ${token}`).toBe(false);
    }
  });

  it('为纯数据剧集文件：不 import 其它剧集，仅默认导出本集对象', () => {
    expect(source).not.toMatch(/from '\.\//);
    expect(source).toMatch(/export default episode;/);
    expect(source).toContain("from '../types'");
  });
});
