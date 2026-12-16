import {
  CONCEPT_SCENE_DURATIONS,
  CONCEPT_TOTAL_DURATION,
  type ConceptSceneData,
  type ConceptTimeline,
  type SeriesEpisode,
} from './types';

/**
 * 确定性生成共享 4 幕概念短片时间线（模板见规格 §3.4）。
 * 纯函数：不读取随机数、墙钟、网络或存储。
 */
export function buildConceptTimeline(episode: SeriesEpisode): ConceptTimeline {
  const { script } = episode;
  const { hook, breakdown, contrast, takeaway } = script;
  const [hookDuration, breakdownDuration, contrastDuration, takeawayDuration] = CONCEPT_SCENE_DURATIONS;
  const breakdownStarts = [0, 3.4, 6.7] as const;
  const steps = breakdown.steps;

  const hookScene: ConceptSceneData = {
    id: 'hook',
    number: 1,
    title: hook.title,
    short: '引入',
    duration: hookDuration,
    summary: `第 1 幕 引入：${hook.question} 本集只讲一个概念：${takeaway.conceptTag}。`,
    captions: [
      { from: 0, to: 2.5, text: `${hook.kicker}：${hook.question}`, hot: true },
      { from: 2.5, to: 4.5, text: `本集只讲一个概念：${takeaway.conceptTag}。` },
      { from: 4.5, to: 6, text: `关键词：${hook.tags[0]} / ${hook.tags[1]}。` },
    ],
  };

  const breakdownScene: ConceptSceneData = {
    id: 'breakdown',
    number: 2,
    title: breakdown.title,
    short: '拆解',
    duration: breakdownDuration,
    summary:
      `第 2 幕 拆解：① ${steps[0].label}：${steps[0].detail} ` +
      `② ${steps[1].label}：${steps[1].detail} ` +
      `③ ${steps[2].label}：${steps[2].detail}`,
    captions: [
      { from: breakdownStarts[0], to: 3.4, text: `1. ${steps[0].label}：${steps[0].detail}` },
      { from: breakdownStarts[1], to: 6.7, text: `2. ${steps[1].label}：${steps[1].detail}` },
      { from: breakdownStarts[2], to: 10, text: `3. ${steps[2].label}：${steps[2].detail}` },
    ],
  };

  const contrastScene: ConceptSceneData = {
    id: 'contrast',
    number: 3,
    title: contrast.title,
    short: '对比',
    duration: contrastDuration,
    summary:
      `第 3 幕 对比：${contrast.badLabel} → ${contrast.badItems.join('、')}；` +
      `${contrast.goodLabel} → ${contrast.goodItems.join('、')}。`,
    captions: [
      { from: 0, to: 4, text: `${contrast.badLabel}：${contrast.badItems.join('；')}。` },
      { from: 4, to: 8, text: `${contrast.goodLabel}：${contrast.goodItems.join('；')}。` },
    ],
  };

  const takeawayScene: ConceptSceneData = {
    id: 'takeaway',
    number: 4,
    title: takeaway.title,
    short: '总结',
    duration: takeawayDuration,
    summary:
      `第 4 幕 总结：${takeaway.line} 要点：① ${takeaway.bullets[0]} ` +
      `② ${takeaway.bullets[1]} ③ ${takeaway.bullets[2]} 呼应：${takeaway.callout}`,
    captions: [
      { from: 0, to: 2.5, text: takeaway.line },
      { from: 2.5, to: 4.5, text: `记住三点：${takeaway.bullets.join('；')}。` },
      { from: 4.5, to: 6, text: takeaway.callout },
    ],
  };

  return {
    episodeId: episode.id,
    order: episode.order,
    title: episode.title,
    short: episode.short,
    conceptTag: episode.conceptTag,
    totalDuration: CONCEPT_TOTAL_DURATION,
    scenes: [hookScene, breakdownScene, contrastScene, takeawayScene],
  };
}
