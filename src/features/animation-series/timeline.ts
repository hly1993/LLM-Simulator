import {
  MECHANISM_SCENE_COUNT_MAX,
  MECHANISM_SCENE_COUNT_MIN,
  MECHANISM_SCENE_DURATION_MAX,
  MECHANISM_SCENE_DURATION_MIN,
  MECHANISM_TOTAL_DURATION_MAX,
  MECHANISM_TOTAL_DURATION_MIN,
  type ConceptSceneData,
  type ConceptTimeline,
  type MechanismScene,
  type SeriesEpisode,
} from './types';

const LEGACY_SCENE_IDS = new Set(['hook', 'breakdown', 'contrast', 'takeaway']);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * 确定性生成 5–6 景机制短片时间线：派生 scene.number 并深拷贝 captions。
 * 纯函数：不读取随机数、墙钟、网络或存储，不修改 episode。
 */
export function buildConceptTimeline(episode: SeriesEpisode): ConceptTimeline {
  const scenes: ConceptSceneData[] = episode.scenes.map((scene, index) => ({
    ...scene,
    number: index + 1,
    captions: scene.captions.map((caption) => ({ ...caption })),
  }));
  return {
    episodeId: episode.id,
    order: episode.order,
    title: episode.title,
    short: episode.short,
    conceptTag: episode.conceptTag,
    totalDuration: scenes.reduce((sum, scene) => sum + scene.duration, 0),
    scenes,
  };
}

/**
 * 校验一集机制分镜是否满足契约（5–6 景、45–60s、单景 4–12s、字幕连续覆盖、字段非空等）。
 * 返回中文错误列表；空数组表示通过。
 */
export function validateMechanismEpisode(episode: SeriesEpisode): string[] {
  const errors: string[] = [];
  if (!episode || typeof episode !== 'object') return ['剧集必须为对象'];

  if (!isNonEmptyString(episode.title)) errors.push('标题不能为空');
  if (!isNonEmptyString(episode.short)) errors.push('短标签不能为空');
  if (!isNonEmptyString(episode.conceptTag)) errors.push('概念标签不能为空');
  if (!isNonEmptyString(episode.tagline)) errors.push('简介不能为空');
  if (!Array.isArray(episode.keywords) || episode.keywords.length === 0) {
    errors.push('关键词不能为空');
  } else if (!episode.keywords.every((keyword) => isNonEmptyString(keyword))) {
    errors.push('关键词不能包含空项');
  }
  if (!isFiniteNumber(episode.duration)) {
    errors.push('总时长必须为有限数');
  } else if (
    episode.duration < MECHANISM_TOTAL_DURATION_MIN ||
    episode.duration > MECHANISM_TOTAL_DURATION_MAX
  ) {
    errors.push(
      `总时长必须在 ${MECHANISM_TOTAL_DURATION_MIN}–${MECHANISM_TOTAL_DURATION_MAX} 秒之间（当前 ${episode.duration}）`,
    );
  }

  const scenes = Array.isArray(episode.scenes) ? episode.scenes : [];
  if (scenes.length < MECHANISM_SCENE_COUNT_MIN || scenes.length > MECHANISM_SCENE_COUNT_MAX) {
    errors.push(
      `场景数量必须为 ${MECHANISM_SCENE_COUNT_MIN}–${MECHANISM_SCENE_COUNT_MAX}（当前 ${scenes.length}）`,
    );
  }

  const seenIds = new Set<string>();
  const seenVisuals = new Set<string>();
  let sum = 0;

  scenes.forEach((scene: MechanismScene, index) => {
    const label = `第 ${index + 1} 幕`;
    if (!isNonEmptyString(scene.id)) {
      errors.push(`${label} id 不能为空`);
    } else if (LEGACY_SCENE_IDS.has(scene.id)) {
      errors.push(`${label} 不得使用旧四幕模板 id：${scene.id}`);
    } else if (seenIds.has(scene.id)) {
      errors.push(`场景 id 重复：${scene.id}`);
    } else {
      seenIds.add(scene.id);
    }

    if (!isNonEmptyString(scene.visual)) {
      errors.push(`${label} visual 不能为空`);
    } else if (LEGACY_SCENE_IDS.has(scene.visual)) {
      errors.push(`${label} 不得使用旧四幕模板 visual：${scene.visual}`);
    } else if (seenVisuals.has(scene.visual)) {
      errors.push(`场景 visual 重复：${scene.visual}`);
    } else {
      seenVisuals.add(scene.visual);
    }

    if (!isNonEmptyString(scene.title)) errors.push(`${label} 标题不能为空`);
    if (!isNonEmptyString(scene.short)) errors.push(`${label} 短标签不能为空`);
    if (!isNonEmptyString(scene.summary)) errors.push(`${label} 摘要不能为空`);

    if (!isFiniteNumber(scene.duration)) {
      errors.push(`${label} 时长必须为有限数`);
    } else {
      sum += scene.duration;
      if (
        scene.duration < MECHANISM_SCENE_DURATION_MIN ||
        scene.duration > MECHANISM_SCENE_DURATION_MAX
      ) {
        errors.push(
          `${label} 时长必须在 ${MECHANISM_SCENE_DURATION_MIN}–${MECHANISM_SCENE_DURATION_MAX} 秒之间（当前 ${scene.duration}）`,
        );
      }
    }

    const captions = Array.isArray(scene.captions) ? scene.captions : [];
    if (captions.length === 0) {
      errors.push(`${label} 字幕不能为空`);
    } else {
      const first = captions[0];
      const last = captions[captions.length - 1];
      if (first && first.from !== 0) errors.push(`${label} 首条字幕必须从 0 开始`);
      captions.forEach((caption, captionIndex) => {
        const prefix = `${label}第 ${captionIndex + 1} 条字幕`;
        if (!isFiniteNumber(caption.from) || !isFiniteNumber(caption.to)) {
          errors.push(`${prefix}时间必须为有限数`);
          return;
        }
        if (!(caption.to > caption.from)) errors.push(`${prefix}必须满足 to > from`);
        if (!isNonEmptyString(caption.text)) errors.push(`${prefix}文本不能为空`);
        if (captionIndex > 0) {
          const previous = captions[captionIndex - 1];
          if (previous && previous.to !== caption.from) {
            errors.push(`${prefix}与上一条不连续（${previous.to} ≠ ${caption.from}）`);
          }
        }
      });
      if (last && isFiniteNumber(scene.duration) && last.to !== scene.duration) {
        errors.push(`${label}末条字幕必须结束于幕时长 ${scene.duration}（当前 ${last.to}）`);
      }
    }
  });

  if (isFiniteNumber(episode.duration) && Math.abs(sum - episode.duration) > 1e-9) {
    errors.push(`总时长 ${episode.duration} 与场景时长之和 ${sum} 不一致`);
  }
  if (typeof episode.drawScene !== 'function') {
    errors.push('drawScene 必须为函数');
  }
  return errors;
}

/** 当前幕在 t 时刻显示的字幕：区间左闭右开；t >= duration 取最后一条；空缺回退最后一条/空串。 */
export function conceptCaptionAt(scene: ConceptSceneData, t: number): string {
  const captions = scene.captions;
  const last = captions[captions.length - 1];
  if (!last) return '';
  if (t >= scene.duration) return last.text;
  for (const caption of captions) {
    if (t >= caption.from && t < caption.to) return caption.text;
  }
  return last.text;
}
