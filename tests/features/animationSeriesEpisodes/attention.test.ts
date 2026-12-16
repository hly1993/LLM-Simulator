import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { SERIES_EPISODES } from '../../../src/features/animation-series/episodes';
import attention from '../../../src/features/animation-series/episodes/attention';
import { createConceptRenderer } from '../../../src/features/animation-series/conceptRenderer';
import { filterSeriesEpisodes } from '../../../src/features/animation-series/search';
import { buildConceptTimeline } from '../../../src/features/animation-series/timeline';
import type {
  ConceptSceneId,
  ConceptTimeline,
  SeriesEpisode,
} from '../../../src/features/animation-series/types';
import { asCanvasContext, createMockContext } from '../../helpers/canvasMock';

const expected: SeriesEpisode = {
  order: 1,
  id: 'attention',
  title: '注意力机制：模型如何“看重点”',
  short: '注意力',
  conceptTag: '注意力机制 · Attention',
  tagline: '按相关度打分，再对信息加权求和。',
  keywords: ['注意力', 'Attention', 'Query', 'Key', 'Value', 'softmax', '权重', '加权求和', '看重点'],
  duration: 30,
  script: {
    hook: {
      kicker: '#01 · 注意力机制',
      title: '模型该看哪儿？',
      question: '一句话里，每个词该向谁“取信息”？',
      tags: ['Query / Key / Value', '按相关度加权'],
    },
    breakdown: {
      title: '三步算出注意力',
      steps: [
        { label: '打分', detail: '用 Query 和每个 Key 做点积，得到相关性分数。', tone: 'attention' },
        { label: '归一化', detail: '分数过 softmax，变成和为 1 的注意力权重。', tone: 'text' },
        { label: '汇总', detail: '用权重对 Value 加权求和，得到这一位置的输出。', tone: 'value' },
      ],
    },
    contrast: {
      title: '平均地看 vs 按相关度看',
      badLabel: '平均地看',
      badItems: ['每个词一视同仁', '重点被背景信息冲淡'],
      goodLabel: '按相关度看',
      goodItems: ['相关词获得更高权重', '信息按需汇入当前位置'],
    },
    takeaway: {
      title: '一句话记住',
      line: '注意力 = 按相关度，对信息加权求和。',
      bullets: [
        'Query 找相关，Key 被打分，Value 被汇总',
        'softmax 把分数变成和为 1 的权重',
        '权重高代表更相关，不是绝对正确',
      ],
      conceptTag: '注意力机制 · Attention',
      callout: '模型读长文时，靠它决定“看哪一段”。',
    },
  },
};

function episodeSourcePath(): string {
  return join(cwd(), 'src', 'features', 'animation-series', 'episodes', 'attention.ts');
}

function drawSceneTerminal(
  timeline: ConceptTimeline,
  sceneId: ConceptSceneId,
  reduced = false,
): string[] {
  const sceneIndex = timeline.scenes.findIndex((scene) => scene.id === sceneId);
  const scene = timeline.scenes[sceneIndex];
  if (!scene) throw new Error(`未找到场景：${sceneId}`);
  const renderer = createConceptRenderer(timeline);
  const ctx = createMockContext();
  renderer.drawFrame(asCanvasContext(ctx), {
    sceneId,
    sceneIndex,
    t: scene.duration,
    reduced,
  });
  return ctx.__texts;
}

describe('第 01 集 attention：元数据与脚本', () => {
  it('固定元数据与 §3.2 第 01 集逐字一致', () => {
    expect(attention.order).toBe(1);
    expect(attention.id).toBe('attention');
    expect(attention.title).toBe('注意力机制：模型如何“看重点”');
    expect(attention.short).toBe('注意力');
    expect(attention.conceptTag).toBe('注意力机制 · Attention');
    expect(attention.tagline).toBe('按相关度打分，再对信息加权求和。');
    expect(attention.keywords).toEqual([
      '注意力',
      'Attention',
      'Query',
      'Key',
      'Value',
      'softmax',
      '权重',
      '加权求和',
      '看重点',
    ]);
    expect(attention.keywords).toContain('softmax');
    expect(attention.duration).toBe(30);
    expect(attention).toEqual(expected);
  });

  it('SERIES_EPISODES[0] 即本集对象，骨架占位已被替换', () => {
    expect(SERIES_EPISODES[0]).toBe(attention);
    expect(SERIES_EPISODES[0]).toEqual(expected);
    const source = readFileSync(episodeSourcePath(), 'utf8');
    expect(source).not.toContain('脚本占位');
    expect(source).not.toContain('待对应剧集作者替换');
  });

  it('script 四幕字段与 §3.3 第 01 集逐字一致（含 tone 与标点）', () => {
    expect(attention.script).toEqual(expected.script);
    expect(attention.script.hook).toEqual({
      kicker: '#01 · 注意力机制',
      title: '模型该看哪儿？',
      question: '一句话里，每个词该向谁“取信息”？',
      tags: ['Query / Key / Value', '按相关度加权'],
    });
    expect(attention.script.breakdown.title).toBe('三步算出注意力');
    expect(attention.script.breakdown.steps).toEqual([
      { label: '打分', detail: '用 Query 和每个 Key 做点积，得到相关性分数。', tone: 'attention' },
      { label: '归一化', detail: '分数过 softmax，变成和为 1 的注意力权重。', tone: 'text' },
      { label: '汇总', detail: '用权重对 Value 加权求和，得到这一位置的输出。', tone: 'value' },
    ]);
    expect(attention.script.contrast).toEqual({
      title: '平均地看 vs 按相关度看',
      badLabel: '平均地看',
      badItems: ['每个词一视同仁', '重点被背景信息冲淡'],
      goodLabel: '按相关度看',
      goodItems: ['相关词获得更高权重', '信息按需汇入当前位置'],
    });
    expect(attention.script.takeaway).toEqual({
      title: '一句话记住',
      line: '注意力 = 按相关度，对信息加权求和。',
      bullets: [
        'Query 找相关，Key 被打分，Value 被汇总',
        'softmax 把分数变成和为 1 的权重',
        '权重高代表更相关，不是绝对正确',
      ],
      conceptTag: '注意力机制 · Attention',
      callout: '模型读长文时，靠它决定“看哪一段”。',
    });
    expect(attention.script.takeaway.line).toBe('注意力 = 按相关度，对信息加权求和。');
  });
});

describe('第 01 集 attention：共享时间线', () => {
  const timeline = buildConceptTimeline(attention);

  it('4 幕顺序/时长/标题正确且字幕连续覆盖、摘要非空', () => {
    expect(timeline.episodeId).toBe('attention');
    expect(timeline.order).toBe(1);
    expect(timeline.title).toBe(attention.title);
    expect(timeline.conceptTag).toBe('注意力机制 · Attention');
    expect(timeline.totalDuration).toBe(30);
    expect(timeline.scenes.map((scene) => scene.id)).toEqual([
      'hook',
      'breakdown',
      'contrast',
      'takeaway',
    ]);
    expect(timeline.scenes.map((scene) => scene.duration)).toEqual([6, 10, 8, 6]);
    expect(timeline.scenes.map((scene) => scene.title)).toEqual([
      '模型该看哪儿？',
      '三步算出注意力',
      '平均地看 vs 按相关度看',
      '一句话记住',
    ]);
    for (const scene of timeline.scenes) {
      expect(scene.summary.trim().length).toBeGreaterThan(0);
      expect(scene.captions.length).toBeGreaterThan(0);
      expect(scene.captions[0]?.from).toBe(0);
      expect(scene.captions[scene.captions.length - 1]?.to).toBe(scene.duration);
      scene.captions.forEach((caption, index) => {
        expect(caption.to).toBeGreaterThan(caption.from);
        expect(caption.text.trim().length).toBeGreaterThan(0);
        if (index > 0) {
          expect(scene.captions[index - 1]?.to).toBe(caption.from);
        }
      });
    }
  });

  it('hook 字幕与摘要含核心问题、概念标签与两个标签', () => {
    const hook = timeline.scenes[0];
    expect(hook).toBeDefined();
    if (!hook) return;
    const joined = hook.captions.map((caption) => caption.text).join('\n');
    expect(hook.captions[0]?.text).toBe('#01 · 注意力机制：一句话里，每个词该向谁“取信息”？');
    expect(joined).toContain('一句话里，每个词该向谁“取信息”？');
    expect(joined).toContain('注意力机制 · Attention');
    expect(joined).toContain('Query / Key / Value');
    expect(joined).toContain('按相关度加权');
    expect(hook.summary).toContain('一句话里，每个词该向谁“取信息”？');
    expect(hook.summary).toContain('注意力机制 · Attention');
  });

  it('breakdown 字幕与摘要含三个步骤的 label 与 detail', () => {
    const breakdown = timeline.scenes[1];
    expect(breakdown).toBeDefined();
    if (!breakdown) return;
    const joined = breakdown.captions.map((caption) => caption.text).join('\n');
    attention.script.breakdown.steps.forEach((step, index) => {
      expect(breakdown.captions[index]?.text).toBe(`${index + 1}. ${step.label}：${step.detail}`);
      expect(joined).toContain(step.label);
      expect(joined).toContain(step.detail);
      expect(breakdown.summary).toContain(step.label);
      expect(breakdown.summary).toContain(step.detail);
    });
    expect(joined).toContain('softmax');
  });

  it('contrast 字幕与摘要含坏/好标签与条目', () => {
    const contrast = timeline.scenes[2];
    expect(contrast).toBeDefined();
    if (!contrast) return;
    const bad = contrast.captions[0]?.text ?? '';
    const good = contrast.captions[1]?.text ?? '';
    expect(bad).toContain('平均地看');
    expect(bad).toContain('每个词一视同仁');
    expect(bad).toContain('重点被背景信息冲淡');
    expect(good).toContain('按相关度看');
    expect(good).toContain('相关词获得更高权重');
    expect(good).toContain('信息按需汇入当前位置');
    for (const text of [
      '平均地看',
      '每个词一视同仁',
      '重点被背景信息冲淡',
      '按相关度看',
      '相关词获得更高权重',
      '信息按需汇入当前位置',
    ]) {
      expect(contrast.summary).toContain(text);
    }
  });

  it('takeaway 字幕与摘要含 line、3 个 bullets 与 callout', () => {
    const takeaway = timeline.scenes[3];
    expect(takeaway).toBeDefined();
    if (!takeaway) return;
    const joined = takeaway.captions.map((caption) => caption.text).join('\n');
    expect(joined).toContain('注意力 = 按相关度，对信息加权求和。');
    for (const bullet of attention.script.takeaway.bullets) {
      expect(joined).toContain(bullet);
      expect(takeaway.summary).toContain(bullet);
    }
    expect(joined).toContain('模型读长文时，靠它决定“看哪一段”。');
    expect(takeaway.summary).toContain('注意力 = 按相关度，对信息加权求和。');
    expect(takeaway.summary).toContain('模型读长文时，靠它决定“看哪一段”。');
  });
});

describe('第 01 集 attention：概念渲染器终态文本', () => {
  const timeline = buildConceptTimeline(attention);

  it('hook 终态绘制 kicker/title/question/两个 tags 与公共层', () => {
    const texts = drawSceneTerminal(timeline, 'hook');
    expect(texts).toContain('#01 · 注意力机制');
    expect(texts).toContain('模型该看哪儿？');
    expect(texts).toContain('一句话里，每个词该向谁“取信息”？');
    expect(texts).toContain('Query / Key / Value');
    expect(texts).toContain('按相关度加权');
    expect(texts).toContain('LLM 基础概念 · 01 / 07');
    expect(texts).toContain('注意力机制 · Attention');
    expect(texts).toContain('01 / 04 · 引入');
    expect(texts).toContain('教学示意 · 非真实模型参数 · 每个短片只讲一个概念');
  });

  it('breakdown 终态绘制标题与 3 个步骤 label/detail', () => {
    const texts = drawSceneTerminal(timeline, 'breakdown');
    expect(texts).toContain('三步算出注意力');
    for (const step of attention.script.breakdown.steps) {
      expect(texts).toContain(step.label);
      expect(texts).toContain(step.detail);
    }
    expect(texts).toContain('02 / 04 · 拆解');
  });

  it('contrast 终态绘制标题与坏/好标签及条目', () => {
    const texts = drawSceneTerminal(timeline, 'contrast');
    expect(texts).toContain('平均地看 vs 按相关度看');
    expect(texts).toContain('平均地看');
    expect(texts).toContain('每个词一视同仁');
    expect(texts).toContain('重点被背景信息冲淡');
    expect(texts).toContain('按相关度看');
    expect(texts).toContain('相关词获得更高权重');
    expect(texts).toContain('信息按需汇入当前位置');
    expect(texts).toContain('03 / 04 · 对比');
  });

  it('takeaway 终态绘制 line、3 个 bullets、callout 与 conceptTag', () => {
    const texts = drawSceneTerminal(timeline, 'takeaway');
    expect(texts).toContain('一句话记住');
    expect(texts).toContain('注意力 = 按相关度，对信息加权求和。');
    for (const bullet of attention.script.takeaway.bullets) {
      expect(texts).toContain(bullet);
    }
    expect(texts).toContain('模型读长文时，靠它决定“看哪一段”。');
    expect(texts).toContain('注意力机制 · Attention');
    expect(texts.filter((text) => text === '注意力机制 · Attention').length).toBeGreaterThanOrEqual(2);
    expect(texts).toContain('04 / 04 · 总结');
  });

  it('reduced 静态终态仍包含四幕关键文本', () => {
    expect(drawSceneTerminal(timeline, 'hook', true)).toContain('模型该看哪儿？');
    expect(drawSceneTerminal(timeline, 'breakdown', true)).toContain(
      '用权重对 Value 加权求和，得到这一位置的输出。',
    );
    expect(drawSceneTerminal(timeline, 'contrast', true)).toContain('信息按需汇入当前位置');
    expect(drawSceneTerminal(timeline, 'takeaway', true)).toContain(
      '权重高代表更相关，不是绝对正确',
    );
  });
});

describe('第 01 集 attention：搜索命中', () => {
  it('注意力 / softmax / Attention 均命中 attention', () => {
    expect(filterSeriesEpisodes('注意力').map((episode) => episode.id)).toContain('attention');
    expect(filterSeriesEpisodes('softmax').map((episode) => episode.id)).toContain('attention');
    expect(filterSeriesEpisodes('Attention').map((episode) => episode.id)).toContain('attention');
  });
});

describe('第 01 集 attention：剧集文件静态约束与接口', () => {
  const source = readFileSync(episodeSourcePath(), 'utf8');

  it('纯数据字面量：只导入 SeriesEpisode 类型并默认导出', () => {
    const importLines = source
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('import '));
    expect(importLines).toEqual(["import type { SeriesEpisode } from '../types';"]);
    expect(source.match(/^export /gm) ?? []).toHaveLength(1);
    expect(source).toContain('export default episode;');
    expect(source).not.toContain('function ');
    expect(source).not.toContain('=>');
  });

  it('不含随机/墙钟/本地存储/网络调用与占位文案', () => {
    const forbidden = [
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
      '脚本占位',
    ];
    for (const token of forbidden) {
      expect(source.includes(token), `attention.ts 不应包含 ${token}`).toBe(false);
    }
  });
});
