import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createConceptRenderer } from '../../../src/features/animation-series/conceptRenderer';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import positionalEncoding from '../../../src/features/animation-series/episodes/positional-encoding';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { buildConceptTimeline } from '../../../src/features/animation-series/timeline';
import {
  CONCEPT_SCENE_DURATIONS,
  CONCEPT_SCENE_IDS,
  CONCEPT_TOTAL_DURATION,
  type ConceptEpisodeScript,
  type ConceptSceneId,
} from '../../../src/features/animation-series/types';
import { asCanvasContext, createMockContext } from '../../helpers/canvasMock';

const expectedScript: ConceptEpisodeScript = {
  hook: {
    kicker: '#05 · 位置编码',
    title: '顺序去哪儿了？',
    question: '把词打乱，注意力看到的有什么不同？',
    tags: ['位置信息', '词序'],
  },
  breakdown: {
    title: '把顺序写进向量',
    steps: [
      { label: '天生的盲区', detail: '注意力只看相关度，本身不含先后顺序。', tone: 'attention' },
      { label: '生成位置向量', detail: '按位置序号生成（或学习出）一个同维度的向量。', tone: 'text' },
      { label: '加起来', detail: '把位置向量加到词元嵌入上，顺序就进入表示。', tone: 'value' },
    ],
  },
  contrast: {
    title: '不加位置 vs 加位置',
    badLabel: '一袋词',
    badItems: ['“猫追狗”和“狗追猫”看起来一样', '顺序信息完全丢失'],
    goodLabel: '有序的序列',
    goodItems: ['每个位置有独特的位置向量', '相同词在不同位置表示不同'],
  },
  takeaway: {
    title: '一句话记住',
    line: '位置编码 = 给每个词元加上“第几个”的信息。',
    bullets: [
      '注意力对顺序不敏感',
      '位置向量与词元嵌入逐维相加',
      '正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法',
    ],
    conceptTag: '位置编码 · Positional Encoding',
    callout: '删掉位置编码，“我打你”和“你打我”就难分了。',
  },
};

function renderSceneAtEnd(sceneId: ConceptSceneId): string[] {
  const timeline = buildConceptTimeline(positionalEncoding);
  const renderer = createConceptRenderer(timeline);
  const ctx = createMockContext();
  const sceneIndex = timeline.scenes.findIndex((scene) => scene.id === sceneId);
  const scene = timeline.scenes[sceneIndex];
  if (!scene) throw new Error(`缺少场景 ${sceneId}`);
  renderer.drawFrame(asCanvasContext(ctx), {
    sceneId,
    sceneIndex,
    t: scene.duration,
    reduced: false,
  });
  return ctx.__texts;
}

describe('第 05 集 · 位置编码：元数据与固定脚本（AC-EP-05）', () => {
  it('元数据逐字锁定，且注册到 SERIES_EPISODES 第 5 项', () => {
    expect(positionalEncoding).toBe(SERIES_EPISODES[4]);
    expect(positionalEncoding.order).toBe(5);
    expect(positionalEncoding.id).toBe('positional-encoding');
    expect(positionalEncoding.title).toBe('位置编码：词序从哪里来');
    expect(positionalEncoding.short).toBe('位置编码');
    expect(positionalEncoding.conceptTag).toBe('位置编码 · Positional Encoding');
    expect(positionalEncoding.tagline).toBe('注意力不分先后，位置编码把“第几个”写进向量。');
    expect(positionalEncoding.keywords).toEqual([
      '位置编码',
      'Positional Encoding',
      '位置',
      '顺序',
      '词序',
      'RoPE',
      '旋转位置编码',
      '正弦',
    ]);
    expect(positionalEncoding.duration).toBe(30);
    expect(positionalEncoding.duration).toBe(CONCEPT_TOTAL_DURATION);
  });

  it('script 与 spec §3.3 第 05 集全部字段逐字一致', () => {
    expect(positionalEncoding.script).toEqual(expectedScript);
    expect(positionalEncoding.script.takeaway.line).toBe('位置编码 = 给每个词元加上“第几个”的信息。');
    expect(positionalEncoding.script.takeaway.bullets[2]).toBe(
      '正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法',
    );
    expect(positionalEncoding.script.takeaway.callout).toBe(
      '删掉位置编码，“我打你”和“你打我”就难分了。',
    );
  });
});

describe('第 05 集 · 时间线、渲染器与搜索', () => {
  it('buildConceptTimeline 生成 4 幕连续时间线，字幕与摘要含本集固定文本', () => {
    const timeline = buildConceptTimeline(positionalEncoding);
    expect(timeline.episodeId).toBe('positional-encoding');
    expect(timeline.order).toBe(5);
    expect(timeline.title).toBe('位置编码：词序从哪里来');
    expect(timeline.short).toBe('位置编码');
    expect(timeline.conceptTag).toBe('位置编码 · Positional Encoding');
    expect(timeline.totalDuration).toBe(30);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual([...CONCEPT_SCENE_IDS]);
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([...CONCEPT_SCENE_DURATIONS]);
    expect(timeline.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4]);

    for (const scene of timeline.scenes) {
      expect(scene.summary.trim().length).toBeGreaterThan(0);
      expect(scene.captions.length).toBeGreaterThan(0);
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

    const [hook, breakdown, contrast, takeaway] = timeline.scenes;
    expect(hook.title).toBe('顺序去哪儿了？');
    expect(hook.captions.map((caption) => caption.text)).toEqual([
      '#05 · 位置编码：把词打乱，注意力看到的有什么不同？',
      '本集只讲一个概念：位置编码 · Positional Encoding。',
      '关键词：位置信息 / 词序。',
    ]);
    expect(hook.summary).toContain('把词打乱，注意力看到的有什么不同？');
    expect(hook.summary).toContain('位置编码 · Positional Encoding');

    expect(breakdown.title).toBe('把顺序写进向量');
    expect(breakdown.captions.map((caption) => caption.text)).toEqual([
      '1. 天生的盲区：注意力只看相关度，本身不含先后顺序。',
      '2. 生成位置向量：按位置序号生成（或学习出）一个同维度的向量。',
      '3. 加起来：把位置向量加到词元嵌入上，顺序就进入表示。',
    ]);
    expect(breakdown.summary).toContain('天生的盲区');
    expect(breakdown.summary).toContain('生成位置向量');
    expect(breakdown.summary).toContain('加起来');

    expect(contrast.title).toBe('不加位置 vs 加位置');
    expect(contrast.captions.map((caption) => caption.text)).toEqual([
      '一袋词：“猫追狗”和“狗追猫”看起来一样；顺序信息完全丢失。',
      '有序的序列：每个位置有独特的位置向量；相同词在不同位置表示不同。',
    ]);
    expect(contrast.summary).toContain('“猫追狗”和“狗追猫”看起来一样');
    expect(contrast.summary).toContain('每个位置有独特的位置向量');

    expect(takeaway.title).toBe('一句话记住');
    expect(takeaway.captions.map((caption) => caption.text)).toEqual([
      '位置编码 = 给每个词元加上“第几个”的信息。',
      '记住三点：注意力对顺序不敏感；位置向量与词元嵌入逐维相加；正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法。',
      '删掉位置编码，“我打你”和“你打我”就难分了。',
    ]);
    expect(takeaway.summary).toContain('位置编码 = 给每个词元加上“第几个”的信息。');
    expect(takeaway.summary).toContain('注意力对顺序不敏感');
    expect(takeaway.summary).toContain('正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法');
    expect(takeaway.summary).toContain('删掉位置编码，“我打你”和“你打我”就难分了。');
  });

  it('渲染器 4 幕终态文本包含本集全部关键字段', () => {
    const script = positionalEncoding.script;
    const hook = renderSceneAtEnd('hook');
    expect(hook).toContain('#05 · 位置编码');
    expect(hook).toContain('顺序去哪儿了？');
    expect(hook).toContain('把词打乱，注意力看到的有什么不同？');
    expect(hook).toContain('位置信息');
    expect(hook).toContain('词序');

    const breakdown = renderSceneAtEnd('breakdown');
    expect(breakdown).toContain('把顺序写进向量');
    for (const step of script.breakdown.steps) {
      expect(breakdown).toContain(step.label);
      expect(breakdown).toContain(step.detail);
    }

    const contrast = renderSceneAtEnd('contrast');
    expect(contrast).toContain('不加位置 vs 加位置');
    expect(contrast).toContain(script.contrast.badLabel);
    expect(contrast).toContain(script.contrast.goodLabel);
    for (const item of [...script.contrast.badItems, ...script.contrast.goodItems]) {
      expect(contrast).toContain(item);
    }

    const takeaway = renderSceneAtEnd('takeaway');
    expect(takeaway).toContain('一句话记住');
    expect(takeaway).toContain(script.takeaway.line);
    for (const bullet of script.takeaway.bullets) {
      expect(takeaway).toContain(bullet);
    }
    expect(takeaway).toContain(script.takeaway.callout);
    expect(takeaway.filter((text) => text === '位置编码 · Positional Encoding').length).toBeGreaterThanOrEqual(2);

    for (const texts of [hook, breakdown, contrast, takeaway]) {
      expect(texts).toContain('LLM 基础概念 · 05 / 07');
      expect(texts).toContain('位置编码 · Positional Encoding');
      expect(texts.join('\n')).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');
    }
  });

  it('搜索命中：位置 / RoPE / 位置编码 / Positional Encoding / 正弦', () => {
    expect(filterSeriesEpisodes('位置').map((episode) => episode.id)).toContain('positional-encoding');
    expect(filterSeriesEpisodes('RoPE').map((episode) => episode.id)).toContain('positional-encoding');
    expect(filterSeriesEpisodes('位置编码').map((episode) => episode.id)).toContain(
      'positional-encoding',
    );
    expect(filterSeriesEpisodes('Positional Encoding').map((episode) => episode.id)).toContain(
      'positional-encoding',
    );
    expect(filterSeriesEpisodes('正弦').map((episode) => episode.id)).toContain('positional-encoding');
  });

  it('剧集文件为纯数据：无随机/墙钟/存储/网络调用，且不含占位文案', () => {
    const source = readFileSync(
      resolve('src/features/animation-series/episodes/positional-encoding.ts'),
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
    expect(source).not.toContain('待对应剧集作者');
  });
});
