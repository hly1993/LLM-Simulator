import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { createConceptRenderer } from '../../../src/features/animation-series/conceptRenderer';
import episode from '../../../src/features/animation-series/episodes/kv-cache-generation';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { buildConceptTimeline } from '../../../src/features/animation-series/timeline';
import type {
  ConceptEpisodeScript,
  ConceptSceneId,
  SeriesEpisode,
} from '../../../src/features/animation-series/types';
import { asCanvasContext, createMockContext } from '../../helpers/canvasMock';

const EXPECTED_SCRIPT: ConceptEpisodeScript = {
  hook: {
    kicker: '#07 · KV Cache 与自回归生成',
    title: '回答为什么一个词一个词出来？',
    question: '每生成一个词，模型都要重算整句话吗？',
    tags: ['自回归', 'KV Cache'],
  },
  breakdown: {
    title: '生成循环 + 缓存',
    steps: [
      {
        label: '预测下一个',
        detail: '用当前位置的输出给词表打分，选出一个新词元。',
        tone: 'output',
      },
      {
        label: '接到末尾',
        detail: '把新词元拼回输入，再预测下一个，循环往复。',
        tone: 'text',
      },
      {
        label: '只算新的',
        detail: '历史 Key/Value 存入缓存；每步只为新词元算 K/V。',
        tone: 'value',
      },
    ],
  },
  contrast: {
    title: '每步重算 vs KV Cache',
    badLabel: '每步重算整句',
    badItems: ['历史 token 的 K/V 反复计算', '越长越慢，浪费算力'],
    goodLabel: '缓存历史 K/V',
    goodItems: ['预填充算一次，缓存复用', '解码每步只算新词元的 Q/K/V'],
  },
  takeaway: {
    title: '一句话记住',
    line: '自回归逐词生成，KV Cache 让历史不再重算。',
    bullets: ['每步只预测 1 个新词元', '预填充并行，解码串行', '缓存 Key/Value，不缓存结果'],
    conceptTag: 'KV Cache 与自回归生成',
    callout: '对话越长、缓存越大，这也是显存的压力来源。',
  },
};

const EPISODE_FILE = join(
  cwd(),
  'src',
  'features',
  'animation-series',
  'episodes',
  'kv-cache-generation.ts',
);

function drawnTexts(sceneId: ConceptSceneId): string[] {
  const timeline = buildConceptTimeline(episode);
  const renderer = createConceptRenderer(timeline);
  const ctx = createMockContext();
  const sceneIndex = timeline.scenes.findIndex((scene) => scene.id === sceneId);
  const scene = timeline.scenes[sceneIndex];
  if (!scene) throw new Error(`未知场景：${sceneId}`);
  renderer.drawFrame(asCanvasContext(ctx), {
    sceneId,
    sceneIndex,
    t: scene.duration,
    reduced: false,
  });
  return ctx.__texts;
}

describe('第 07 集 · KV Cache 与自回归生成：元数据与脚本逐字锁定', () => {
  it('固定元数据与规格 §3.2/§3.3 第 07 集一致，且注册表第 7 项即本集', () => {
    const typed: SeriesEpisode = episode;
    expect(typed.order).toBe(7);
    expect(typed.id).toBe('kv-cache-generation');
    expect(typed.title).toBe('KV Cache 与自回归生成：一个词一个词往外蹦');
    expect(typed.short).toBe('KV Cache');
    expect(typed.conceptTag).toBe('KV Cache 与自回归生成');
    expect(typed.tagline).toBe('每次只预测下一个词元，缓存历史 Key/Value 避免重算。');
    expect(typed.keywords).toEqual([
      'KV Cache',
      '缓存',
      '自回归',
      'Autoregressive',
      '预填充',
      '解码',
      '生成',
      'Key',
      'Value',
      '逐词',
    ]);
    expect(typed.keywords).toContain('KV Cache');
    expect(typed.keywords).toContain('自回归');
    expect(typed.duration).toBe(30);
    expect(episode).toBe(SERIES_EPISODES[6]);
    expect(SERIES_EPISODES[6].id).toBe('kv-cache-generation');
    expect(SERIES_EPISODES[6].order).toBe(7);
  });

  it('script 4 幕全部字段逐字等于规格 §3.3 第 07 集', () => {
    expect(episode.script).toEqual(EXPECTED_SCRIPT);
    expect(episode.script.takeaway.line).toBe('自回归逐词生成，KV Cache 让历史不再重算。');
    expect(episode.script.takeaway.callout).toBe('对话越长、缓存越大，这也是显存的压力来源。');
    expect(episode.script.breakdown.steps.map((step) => step.tone)).toEqual([
      'output',
      'text',
      'value',
    ]);
    expect(episode.script.breakdown.steps).toHaveLength(3);
    expect(episode.script.contrast.badItems).toHaveLength(2);
    expect(episode.script.contrast.goodItems).toHaveLength(2);
    expect(episode.script.takeaway.bullets).toHaveLength(3);
  });
});

describe('第 07 集 · 时间线与渲染器关键文本', () => {
  it('buildConceptTimeline 生成 4 幕 [6,10,8,6] 连续字幕与摘要', () => {
    const timeline = buildConceptTimeline(episode);
    expect(timeline.episodeId).toBe('kv-cache-generation');
    expect(timeline.order).toBe(7);
    expect(timeline.title).toBe(episode.title);
    expect(timeline.short).toBe('KV Cache');
    expect(timeline.conceptTag).toBe('KV Cache 与自回归生成');
    expect(timeline.totalDuration).toBe(30);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual([
      'hook',
      'breakdown',
      'contrast',
      'takeaway',
    ]);
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([6, 10, 8, 6]);
    expect(timeline.scenes.map((scene) => scene.number)).toEqual([1, 2, 3, 4]);
    expect(timeline.scenes.map((scene) => scene.short)).toEqual(['引入', '拆解', '对比', '总结']);
    expect(timeline.scenes.map((scene) => scene.title)).toEqual([
      '回答为什么一个词一个词出来？',
      '生成循环 + 缓存',
      '每步重算 vs KV Cache',
      '一句话记住',
    ]);

    const [hook, breakdown, contrast, takeaway] = timeline.scenes;
    expect(hook.captions).toEqual([
      {
        from: 0,
        to: 2.5,
        text: '#07 · KV Cache 与自回归生成：每生成一个词，模型都要重算整句话吗？',
        hot: true,
      },
      { from: 2.5, to: 4.5, text: '本集只讲一个概念：KV Cache 与自回归生成。' },
      { from: 4.5, to: 6, text: '关键词：自回归 / KV Cache。' },
    ]);
    expect(hook.summary).toBe(
      '第 1 幕 引入：每生成一个词，模型都要重算整句话吗？ 本集只讲一个概念：KV Cache 与自回归生成。',
    );
    expect(breakdown.captions).toEqual([
      { from: 0, to: 3.4, text: '1. 预测下一个：用当前位置的输出给词表打分，选出一个新词元。' },
      { from: 3.4, to: 6.7, text: '2. 接到末尾：把新词元拼回输入，再预测下一个，循环往复。' },
      {
        from: 6.7,
        to: 10,
        text: '3. 只算新的：历史 Key/Value 存入缓存；每步只为新词元算 K/V。',
      },
    ]);
    expect(breakdown.summary).toBe(
      '第 2 幕 拆解：① 预测下一个：用当前位置的输出给词表打分，选出一个新词元。 ' +
        '② 接到末尾：把新词元拼回输入，再预测下一个，循环往复。 ' +
        '③ 只算新的：历史 Key/Value 存入缓存；每步只为新词元算 K/V。',
    );
    expect(contrast.captions).toEqual([
      {
        from: 0,
        to: 4,
        text: '每步重算整句：历史 token 的 K/V 反复计算；越长越慢，浪费算力。',
      },
      {
        from: 4,
        to: 8,
        text: '缓存历史 K/V：预填充算一次，缓存复用；解码每步只算新词元的 Q/K/V。',
      },
    ]);
    expect(contrast.summary).toBe(
      '第 3 幕 对比：每步重算整句 → 历史 token 的 K/V 反复计算、越长越慢，浪费算力；' +
        '缓存历史 K/V → 预填充算一次，缓存复用、解码每步只算新词元的 Q/K/V。',
    );
    expect(takeaway.captions).toEqual([
      { from: 0, to: 2.5, text: '自回归逐词生成，KV Cache 让历史不再重算。' },
      {
        from: 2.5,
        to: 4.5,
        text: '记住三点：每步只预测 1 个新词元；预填充并行，解码串行；缓存 Key/Value，不缓存结果。',
      },
      { from: 4.5, to: 6, text: '对话越长、缓存越大，这也是显存的压力来源。' },
    ]);
    expect(takeaway.summary).toBe(
      '第 4 幕 总结：自回归逐词生成，KV Cache 让历史不再重算。 ' +
        '要点：① 每步只预测 1 个新词元 ② 预填充并行，解码串行 ③ 缓存 Key/Value，不缓存结果 ' +
        '呼应：对话越长、缓存越大，这也是显存的压力来源。',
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
  });

  it('渲染器 4 幕终态绘制含本集问题、步骤、对比、金句、要点、概念标签与 callout', () => {
    const script = episode.script;
    const hook = drawnTexts('hook');
    expect(hook).toContain('LLM 基础概念 · 07 / 07');
    expect(hook).toContain(episode.conceptTag);
    expect(hook).toContain('01 / 04 · 引入');
    expect(hook).toContain(script.hook.title);
    expect(hook).toContain('回答为什么一个词一个词出来？');
    expect(hook).toContain(script.hook.kicker);
    expect(hook).toContain(script.hook.question);
    expect(hook).toContain('每生成一个词，模型都要重算整句话吗？');
    expect(hook).toContain(script.hook.tags[0]);
    expect(hook).toContain(script.hook.tags[1]);

    const breakdown = drawnTexts('breakdown');
    expect(breakdown).toContain('02 / 04 · 拆解');
    expect(breakdown).toContain(script.breakdown.title);
    expect(breakdown).toContain('生成循环 + 缓存');
    expect(breakdown).toContain('预测下一个');
    expect(breakdown).toContain('接到末尾');
    expect(breakdown).toContain('只算新的');
    expect(breakdown).toContain('历史 Key/Value 存入缓存；每步只为新词元算 K/V。');
    for (const step of script.breakdown.steps) {
      expect(breakdown).toContain(step.label);
      expect(breakdown).toContain(step.detail);
    }

    const contrast = drawnTexts('contrast');
    expect(contrast).toContain('03 / 04 · 对比');
    expect(contrast).toContain(script.contrast.title);
    expect(contrast).toContain(script.contrast.badLabel);
    expect(contrast).toContain(script.contrast.goodLabel);
    expect(contrast).toContain('每步重算整句');
    expect(contrast).toContain('缓存历史 K/V');
    expect(contrast).toContain('解码每步只算新词元的 Q/K/V');
    for (const item of script.contrast.badItems) expect(contrast).toContain(item);
    for (const item of script.contrast.goodItems) expect(contrast).toContain(item);

    const takeaway = drawnTexts('takeaway');
    expect(takeaway).toContain('04 / 04 · 总结');
    expect(takeaway).toContain(script.takeaway.title);
    expect(takeaway).toContain(script.takeaway.line);
    expect(takeaway).toContain('自回归逐词生成，KV Cache 让历史不再重算。');
    for (const bullet of script.takeaway.bullets) expect(takeaway).toContain(bullet);
    expect(takeaway).toContain('缓存 Key/Value，不缓存结果');
    expect(takeaway).toContain(script.takeaway.callout);
    expect(takeaway).toContain('对话越长、缓存越大，这也是显存的压力来源。');
    expect(takeaway.filter((text) => text === episode.conceptTag).length).toBeGreaterThanOrEqual(2);

    for (const texts of [hook, breakdown, contrast, takeaway]) {
      expect(texts.join('\n')).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');
    }
  });
});

describe('第 07 集 · 搜索命中与文件纯数据约束', () => {
  it('filterSeriesEpisodes 对 KV Cache / 自回归 / 关键词命中第 07 集', () => {
    expect(filterSeriesEpisodes('KV Cache').map((item) => item.id)).toContain('kv-cache-generation');
    expect(filterSeriesEpisodes('kv cache').map((item) => item.id)).toContain('kv-cache-generation');
    expect(filterSeriesEpisodes('自回归').map((item) => item.id)).toContain('kv-cache-generation');
    expect(filterSeriesEpisodes('Autoregressive').map((item) => item.id)).toContain(
      'kv-cache-generation',
    );
    expect(filterSeriesEpisodes('预填充').map((item) => item.id)).toContain('kv-cache-generation');
  });

  it('剧集文件为纯数据：无占位文案、无随机/墙钟/网络/存储调用、不 import 其它剧集', () => {
    const source = readFileSync(EPISODE_FILE, 'utf8');
    expect(source).not.toContain('脚本占位');
    expect(source).not.toContain('待对应剧集作者替换');
    expect(source).not.toContain('占位');
    for (const token of [
      'Math.random',
      'Date.now',
      'new Date(',
      'localStorage',
      'sessionStorage',
      'fetch(',
      'XMLHttpRequest',
      'WebSocket',
      'setTimeout',
      'setInterval',
    ]) {
      expect(source.includes(token), `剧集文件不应包含 ${token}`).toBe(false);
    }
    expect(source).not.toMatch(/from\s+['"]\.\/(?!\.\.)/u);
    expect(source.match(/^export\s.+$/gmu)).toEqual(['export default episode;']);
    expect(source).toContain("import type { SeriesEpisode } from '../types';");
  });
});
