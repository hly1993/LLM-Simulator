/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createConceptRenderer } from '../../../src/features/animation-series/conceptRenderer';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import tokensEmbeddings from '../../../src/features/animation-series/episodes/tokens-embeddings';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { buildConceptTimeline } from '../../../src/features/animation-series/timeline';
import type {
  ConceptSceneId,
  ConceptTimeline,
  SeriesEpisode,
} from '../../../src/features/animation-series/types';
import { asCanvasContext, createMockContext } from '../../helpers/canvasMock';

/** 规格 §3.2/§3.3 第 04 集固定内容（逐字锁定）。 */
const expectedEpisode: SeriesEpisode = {
  order: 4,
  id: 'tokens-embeddings',
  title: '词元与嵌入：文字怎样变成向量',
  short: '词元与嵌入',
  conceptTag: '词元与嵌入 · Tokens & Embeddings',
  tagline: '先切成词元，再查表变成可计算的向量。',
  keywords: ['词元', 'Token', '分词', 'BPE', '嵌入', 'Embedding', '向量', '词表', 'ID'],
  duration: 30,
  script: {
    hook: {
      kicker: '#04 · 词元与嵌入',
      title: '文字怎么进模型？',
      question: '模型不认识汉字和字母，它先看到了什么？',
      tags: ['Token', 'Embedding'],
    },
    breakdown: {
      title: '两步：切、查',
      steps: [
        { label: '分词元', detail: '文本被切成词元，常见词或子词各算一个。', tone: 'text' },
        { label: '查编号', detail: '每个词元在词表里对应一个整数 ID。', tone: 'neutral' },
        { label: '变向量', detail: '用 ID 查嵌入表，得到一串小数组成的向量。', tone: 'value' },
      ],
    },
    contrast: {
      title: '只认字面 vs 用向量',
      badLabel: '只认字面',
      badItems: ['比较字符串无法算“相似”', '每个词都要单独写规则'],
      goodLabel: '用向量表示',
      goodItems: ['语义相近的词向量也靠近', '所有运算都能在数字上进行'],
    },
    takeaway: {
      title: '一句话记住',
      line: '词元是单位，嵌入是它的数字坐标。',
      bullets: ['分词器决定怎样切词元', '词表把词元映射成 ID', '嵌入表把 ID 变成向量'],
      conceptTag: '词元与嵌入 · Tokens & Embeddings',
      callout: '“你好”和“您好”是否接近，取决于学到的向量。',
    },
  },
};

function draw(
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

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

describe('第 04 集 · 词元与嵌入（tokens-embeddings）', () => {
  it('固定元数据与脚本字段与规格 §3.2/§3.3 第 04 集逐字一致', () => {
    expect(tokensEmbeddings).toEqual(expectedEpisode);
    expect(tokensEmbeddings.order).toBe(4);
    expect(tokensEmbeddings.id).toBe('tokens-embeddings');
    expect(tokensEmbeddings.duration).toBe(30);
    expect(tokensEmbeddings.keywords).toContain('BPE');
    expect(tokensEmbeddings.keywords).toContain('Embedding');
    expect(tokensEmbeddings.script.takeaway.line).toBe('词元是单位，嵌入是它的数字坐标。');
    expect(tokensEmbeddings.script.takeaway.callout).toBe('“你好”和“您好”是否接近，取决于学到的向量。');
    // 注册表固定位置引用同一对象，文件只含本集数据。
    expect(SERIES_EPISODES[3]).toBe(tokensEmbeddings);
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

  it('buildConceptTimeline 生成 4 幕 [6,10,8,6] 连续字幕与模板化隐藏摘要', () => {
    const timeline = buildConceptTimeline(tokensEmbeddings);
    expect(timeline.episodeId).toBe('tokens-embeddings');
    expect(timeline.order).toBe(4);
    expect(timeline.title).toBe(expectedEpisode.title);
    expect(timeline.conceptTag).toBe(expectedEpisode.conceptTag);
    expect(timeline.totalDuration).toBe(30);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual([
      'hook',
      'breakdown',
      'contrast',
      'takeaway',
    ]);
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([6, 10, 8, 6]);
    expect(timeline.scenes.map((scene) => scene.short)).toEqual(['引入', '拆解', '对比', '总结']);
    expect(timeline.scenes.map((scene) => scene.title)).toEqual([
      '文字怎么进模型？',
      '两步：切、查',
      '只认字面 vs 用向量',
      '一句话记住',
    ]);

    const [hook, breakdown, contrast, takeaway] = timeline.scenes;
    expect(hook.captions).toEqual([
      {
        from: 0,
        to: 2.5,
        text: '#04 · 词元与嵌入：模型不认识汉字和字母，它先看到了什么？',
        hot: true,
      },
      { from: 2.5, to: 4.5, text: '本集只讲一个概念：词元与嵌入 · Tokens & Embeddings。' },
      { from: 4.5, to: 6, text: '关键词：Token / Embedding。' },
    ]);
    expect(hook.summary).toBe(
      '第 1 幕 引入：模型不认识汉字和字母，它先看到了什么？ 本集只讲一个概念：词元与嵌入 · Tokens & Embeddings。',
    );

    expect(breakdown.captions).toEqual([
      { from: 0, to: 3.4, text: '1. 分词元：文本被切成词元，常见词或子词各算一个。' },
      { from: 3.4, to: 6.7, text: '2. 查编号：每个词元在词表里对应一个整数 ID。' },
      { from: 6.7, to: 10, text: '3. 变向量：用 ID 查嵌入表，得到一串小数组成的向量。' },
    ]);
    expect(breakdown.summary).toBe(
      '第 2 幕 拆解：① 分词元：文本被切成词元，常见词或子词各算一个。 ② 查编号：每个词元在词表里对应一个整数 ID。 ③ 变向量：用 ID 查嵌入表，得到一串小数组成的向量。',
    );

    expect(contrast.captions).toEqual([
      { from: 0, to: 4, text: '只认字面：比较字符串无法算“相似”；每个词都要单独写规则。' },
      { from: 4, to: 8, text: '用向量表示：语义相近的词向量也靠近；所有运算都能在数字上进行。' },
    ]);
    expect(contrast.summary).toBe(
      '第 3 幕 对比：只认字面 → 比较字符串无法算“相似”、每个词都要单独写规则；用向量表示 → 语义相近的词向量也靠近、所有运算都能在数字上进行。',
    );

    expect(takeaway.captions).toEqual([
      { from: 0, to: 2.5, text: '词元是单位，嵌入是它的数字坐标。' },
      {
        from: 2.5,
        to: 4.5,
        text: '记住三点：分词器决定怎样切词元；词表把词元映射成 ID；嵌入表把 ID 变成向量。',
      },
      { from: 4.5, to: 6, text: '“你好”和“您好”是否接近，取决于学到的向量。' },
    ]);
    expect(takeaway.summary).toBe(
      '第 4 幕 总结：词元是单位，嵌入是它的数字坐标。 要点：① 分词器决定怎样切词元 ② 词表把词元映射成 ID ③ 嵌入表把 ID 变成向量 呼应：“你好”和“您好”是否接近，取决于学到的向量。',
    );

    for (const scene of timeline.scenes) {
      expect(scene.captions[0]?.from).toBe(0);
      expect(scene.captions[scene.captions.length - 1]?.to).toBe(scene.duration);
      for (let i = 0; i < scene.captions.length; i += 1) {
        const caption = scene.captions[i];
        expect(caption).toBeDefined();
        if (!caption) continue;
        expect(caption.to).toBeGreaterThan(caption.from);
        expect(caption.text.length).toBeGreaterThan(0);
        if (i > 0) expect(scene.captions[i - 1]?.to).toBe(caption.from);
      }
      expect(scene.summary.length).toBeGreaterThan(0);
    }
    expect(buildConceptTimeline(tokensEmbeddings)).toEqual(timeline);
  });

  it('渲染器四幕终态绘制本集关键文本且确定性', () => {
    const timeline = buildConceptTimeline(tokensEmbeddings);
    const script = tokensEmbeddings.script;
    for (const scene of timeline.scenes) {
      const texts = draw(timeline, scene.id, scene.duration);
      const all = texts.join('\n');
      expect(texts).toContain('LLM 基础概念 · 04 / 07');
      expect(texts).toContain(tokensEmbeddings.conceptTag);
      expect(texts).toContain(scene.title);
      expect(texts).toContain(`${pad2(scene.number)} / 04 · ${scene.short}`);
      expect(all).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');
      if (scene.id === 'hook') {
        expect(texts).toContain(script.hook.kicker);
        expect(texts).toContain(script.hook.question);
        expect(texts).toContain('Token');
        expect(texts).toContain('Embedding');
      } else if (scene.id === 'breakdown') {
        for (const step of script.breakdown.steps) {
          expect(texts).toContain(step.label);
          expect(texts).toContain(step.detail);
        }
      } else if (scene.id === 'contrast') {
        expect(texts).toContain(script.contrast.badLabel);
        expect(texts).toContain(script.contrast.goodLabel);
        for (const item of script.contrast.badItems) expect(texts).toContain(item);
        for (const item of script.contrast.goodItems) expect(texts).toContain(item);
      } else {
        expect(texts).toContain(script.takeaway.line);
        for (const bullet of script.takeaway.bullets) expect(texts).toContain(bullet);
        expect(texts).toContain(script.takeaway.callout);
        expect(texts.filter((text) => text === tokensEmbeddings.conceptTag).length).toBeGreaterThanOrEqual(2);
      }
    }
    expect(draw(timeline, 'takeaway', 6)).toEqual(draw(timeline, 'takeaway', 6));
  });

  it('搜索命中本集关键词且不依赖大小写', () => {
    for (const query of ['词元', 'BPE', 'Embedding', 'embedding', '分词', '向量', '词表']) {
      const ids = filterSeriesEpisodes(query).map((episode) => episode.id);
      expect(ids, `查询「${query}」应包含 tokens-embeddings`).toContain('tokens-embeddings');
    }
    // 元数据固定后，本集标题/短标签/概念标签都在搜索串中。
    expect(filterSeriesEpisodes('词元与嵌入').map((episode) => episode.id)).toContain(
      'tokens-embeddings',
    );
  });

  it('剧集文件为纯数据且不含随机/墙钟/存储/网络/占位文案', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/features/animation-series/episodes/tokens-embeddings.ts'),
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
      '脚本占位',
      '待对应剧集作者替换',
    ];
    for (const token of forbidden) {
      expect(source.includes(token), `不应包含 ${token}`).toBe(false);
    }
    expect(source).toContain('export default episode;');
  });
});
