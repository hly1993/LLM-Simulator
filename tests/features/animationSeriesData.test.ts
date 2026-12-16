import { describe, expect, it } from 'vitest';
import { APP_EPISODE, SERIES_EPISODES, SERIES_META } from '../../src/features/animation-series/episodes';
import { buildConceptTimeline } from '../../src/features/animation-series/timeline';
import {
  APP_EPISODE_ID,
  CONCEPT_SCENE_DURATIONS,
  CONCEPT_SCENE_IDS,
  SERIES_EPISODE_IDS,
  type SeriesEpisode,
} from '../../src/features/animation-series/types';

const fixture: SeriesEpisode = {
  order: 3,
  id: 'transformer',
  title: '夹具标题',
  short: '夹具短标签',
  conceptTag: '夹具概念 · Fixture',
  tagline: '夹具简介',
  keywords: ['夹具', 'fixture'],
  duration: 30,
  script: {
    hook: {
      kicker: '#03 · 夹具',
      title: '夹具引入标题',
      question: '夹具核心问题？',
      tags: ['标签甲', '标签乙'],
    },
    breakdown: {
      title: '夹具拆解标题',
      steps: [
        { label: '步骤甲', detail: '步骤甲详情', tone: 'attention' },
        { label: '步骤乙', detail: '步骤乙详情', tone: 'text' },
        { label: '步骤丙', detail: '步骤丙详情', tone: 'output' },
      ],
    },
    contrast: {
      title: '夹具对比标题',
      badLabel: '坏标签',
      badItems: ['坏一', '坏二'],
      goodLabel: '好标签',
      goodItems: ['好一'],
    },
    takeaway: {
      title: '夹具总结标题',
      line: '夹具一句话。',
      bullets: ['要点一', '要点二', '要点三'],
      conceptTag: '夹具概念 · Fixture',
      callout: '夹具提示。',
    },
  },
};

describe('系列注册表：结构与固定顺序', () => {
  it('恰好 7 集，id/order/duration 与 SERIES_EPISODE_IDS 对齐', () => {
    expect(SERIES_EPISODES).toHaveLength(7);
    expect(SERIES_META.title).toBe('LLM 基础概念短片系列');
    expect(SERIES_META.id).toBe('llm-foundations');
    expect(SERIES_META.subtitle).toBe('7 集短片，每集只讲透一个基础概念');
    expect(SERIES_META.kicker).toBe('LLM FOUNDATIONS · 基础概念短片');
    expect(SERIES_EPISODES.map((e) => e.id)).toEqual([...SERIES_EPISODE_IDS]);
    SERIES_EPISODES.forEach((ep, i) => {
      expect(ep.order).toBe(i + 1);
      expect(ep.duration).toBe(30);
      expect(ep.title.length).toBeGreaterThan(0);
      expect(ep.short.length).toBeGreaterThan(0);
      expect(ep.conceptTag.length).toBeGreaterThan(0);
      expect(ep.tagline.length).toBeGreaterThan(0);
      expect(ep.keywords.length).toBeGreaterThan(0);
      for (const keyword of ep.keywords) {
        expect(keyword.length).toBeGreaterThan(0);
      }
      expect(ep.script.hook.kicker.length).toBeGreaterThan(0);
      expect(ep.script.hook.title.length).toBeGreaterThan(0);
      expect(ep.script.hook.question.length).toBeGreaterThan(0);
      expect(ep.script.hook.tags).toHaveLength(2);
      expect(ep.script.breakdown.title.length).toBeGreaterThan(0);
      expect(ep.script.breakdown.steps).toHaveLength(3);
      for (const step of ep.script.breakdown.steps) {
        expect(step.label.length).toBeGreaterThan(0);
        expect(step.detail.length).toBeGreaterThan(0);
        expect(['neutral', 'text', 'attention', 'output', 'value']).toContain(step.tone);
      }
      expect(ep.script.contrast.title.length).toBeGreaterThan(0);
      expect(ep.script.contrast.badLabel.length).toBeGreaterThan(0);
      expect(ep.script.contrast.goodLabel.length).toBeGreaterThan(0);
      expect(ep.script.contrast.badItems.length).toBeGreaterThanOrEqual(1);
      expect(ep.script.contrast.badItems.length).toBeLessThanOrEqual(2);
      expect(ep.script.contrast.goodItems.length).toBeGreaterThanOrEqual(1);
      expect(ep.script.contrast.goodItems.length).toBeLessThanOrEqual(2);
      for (const item of [...ep.script.contrast.badItems, ...ep.script.contrast.goodItems]) {
        expect(item.length).toBeGreaterThan(0);
      }
      expect(ep.script.takeaway.title.length).toBeGreaterThan(0);
      expect(ep.script.takeaway.line.length).toBeGreaterThan(0);
      expect(ep.script.takeaway.bullets).toHaveLength(3);
      for (const bullet of ep.script.takeaway.bullets) {
        expect(bullet.length).toBeGreaterThan(0);
      }
      expect(ep.script.takeaway.conceptTag.length).toBeGreaterThan(0);
      expect(ep.script.takeaway.callout.length).toBeGreaterThan(0);
    });
    expect(new Set(SERIES_EPISODES.map((e) => e.id)).size).toBe(7);
    expect(new Set(SERIES_EPISODES.map((e) => e.order)).size).toBe(7);
    expect(SERIES_EPISODES.some((e) => e.id === 'attention')).toBe(true);
    expect(SERIES_EPISODES.some((e) => e.id === 'transformer')).toBe(true);
    expect(APP_EPISODE.id).toBe(APP_EPISODE_ID);
    expect(APP_EPISODE.id).toBe('multimodal');
    expect(APP_EPISODE.label).toBe('应用篇 · 多模态读图');
    expect(APP_EPISODE.title).toBe('多模态大模型如何读懂一张图');
    expect(APP_EPISODE.short).toBe('多模态读图');
    expect(SERIES_EPISODE_IDS).not.toContain(APP_EPISODE_ID);
  });
});

describe('共享时间线模板', () => {
  const episodes: SeriesEpisode[] = [fixture, ...SERIES_EPISODES];

  it('任意合法剧集都生成 4 幕 [6,10,8,6] 总长 30 的连续时间线', () => {
    for (const episode of episodes) {
      const timeline = buildConceptTimeline(episode);
      expect(timeline.episodeId).toBe(episode.id);
      expect(timeline.order).toBe(episode.order);
      expect(timeline.title).toBe(episode.title);
      expect(timeline.short).toBe(episode.short);
      expect(timeline.conceptTag).toBe(episode.conceptTag);
      expect(timeline.totalDuration).toBe(30);
      expect(timeline.scenes.map((s) => s.id)).toEqual([...CONCEPT_SCENE_IDS]);
      expect(timeline.scenes.map((s) => s.duration)).toEqual([...CONCEPT_SCENE_DURATIONS]);
      expect(timeline.scenes.map((s) => s.number)).toEqual([1, 2, 3, 4]);
      expect(timeline.scenes.map((s) => s.short)).toEqual(['引入', '拆解', '对比', '总结']);
      expect(timeline.scenes.map((s) => s.title)).toEqual([
        episode.script.hook.title,
        episode.script.breakdown.title,
        episode.script.contrast.title,
        episode.script.takeaway.title,
      ]);
      for (const scene of timeline.scenes) {
        expect(scene.captions.length).toBeGreaterThan(0);
        expect(scene.captions[0]?.from).toBe(0);
        expect(scene.captions[scene.captions.length - 1]?.to).toBe(scene.duration);
        for (let i = 0; i < scene.captions.length; i += 1) {
          const caption = scene.captions[i];
          expect(caption).toBeDefined();
          if (!caption) continue;
          expect(caption.to).toBeGreaterThan(caption.from);
          expect(caption.text.length).toBeGreaterThan(0);
          if (i > 0) {
            const prev = scene.captions[i - 1];
            expect(prev?.to).toBe(caption.from);
          }
        }
        expect(scene.summary.length).toBeGreaterThan(0);
      }
      // 确定性：两次调用深相等。
      expect(buildConceptTimeline(episode)).toEqual(timeline);
    }
  });

  it('夹具剧集：字幕文本与隐藏摘要严格按 §3.4 模板生成', () => {
    const timeline = buildConceptTimeline(fixture);
    const [hook, breakdown, contrast, takeaway] = timeline.scenes;
    expect(hook.captions).toEqual([
      { from: 0, to: 2.5, text: '#03 · 夹具：夹具核心问题？', hot: true },
      { from: 2.5, to: 4.5, text: '本集只讲一个概念：夹具概念 · Fixture。' },
      { from: 4.5, to: 6, text: '关键词：标签甲 / 标签乙。' },
    ]);
    expect(hook.summary).toBe('第 1 幕 引入：夹具核心问题？ 本集只讲一个概念：夹具概念 · Fixture。');
    expect(breakdown.captions).toEqual([
      { from: 0, to: 3.4, text: '1. 步骤甲：步骤甲详情' },
      { from: 3.4, to: 6.7, text: '2. 步骤乙：步骤乙详情' },
      { from: 6.7, to: 10, text: '3. 步骤丙：步骤丙详情' },
    ]);
    expect(breakdown.summary).toBe(
      '第 2 幕 拆解：① 步骤甲：步骤甲详情 ② 步骤乙：步骤乙详情 ③ 步骤丙：步骤丙详情',
    );
    expect(contrast.captions).toEqual([
      { from: 0, to: 4, text: '坏标签：坏一；坏二。' },
      { from: 4, to: 8, text: '好标签：好一。' },
    ]);
    expect(contrast.summary).toBe('第 3 幕 对比：坏标签 → 坏一、坏二；好标签 → 好一。');
    expect(takeaway.captions).toEqual([
      { from: 0, to: 2.5, text: '夹具一句话。' },
      { from: 2.5, to: 4.5, text: '记住三点：要点一；要点二；要点三。' },
      { from: 4.5, to: 6, text: '夹具提示。' },
    ]);
    expect(takeaway.summary).toBe(
      '第 4 幕 总结：夹具一句话。 要点：① 要点一 ② 要点二 ③ 要点三 呼应：夹具提示。',
    );
  });

  it('注册表剧集：hook/breakdown/contrast/takeaway 字幕与摘要含各自脚本字段', () => {
    for (const episode of SERIES_EPISODES) {
      const timeline = buildConceptTimeline(episode);
      const [hook, breakdown, contrast, takeaway] = timeline.scenes;
      const script = episode.script;
      expect(hook.captions[0]?.text).toContain(script.hook.question);
      expect(hook.captions[0]?.text).toContain(script.hook.kicker);
      expect(hook.captions[1]?.text).toContain(script.takeaway.conceptTag);
      expect(hook.captions[2]?.text).toContain(script.hook.tags[0]);
      expect(hook.captions[2]?.text).toContain(script.hook.tags[1]);
      expect(hook.summary).toContain(script.hook.question);
      expect(hook.summary).toContain(script.takeaway.conceptTag);
      script.breakdown.steps.forEach((step, i) => {
        expect(breakdown.captions[i]?.text).toBe(`${i + 1}. ${step.label}：${step.detail}`);
        expect(breakdown.summary).toContain(step.label);
        expect(breakdown.summary).toContain(step.detail);
      });
      expect(contrast.captions[0]?.text).toContain(script.contrast.badLabel);
      expect(contrast.captions[1]?.text).toContain(script.contrast.goodLabel);
      for (const item of script.contrast.badItems) {
        expect(contrast.captions[0]?.text).toContain(item);
        expect(contrast.summary).toContain(item);
      }
      for (const item of script.contrast.goodItems) {
        expect(contrast.captions[1]?.text).toContain(item);
        expect(contrast.summary).toContain(item);
      }
      expect(takeaway.captions[0]?.text).toBe(script.takeaway.line);
      expect(takeaway.captions[1]?.text).toContain(script.takeaway.bullets.join('；'));
      expect(takeaway.captions[2]?.text).toBe(script.takeaway.callout);
      expect(takeaway.summary).toContain(script.takeaway.line);
      for (const bullet of script.takeaway.bullets) {
        expect(takeaway.summary).toContain(bullet);
      }
      expect(takeaway.summary).toContain(script.takeaway.callout);
    }
  });
});
