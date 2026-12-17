import type { AnimationSpeed, Caption } from '../llm-animation/types';

export const SERIES_EPISODE_IDS = [
  'attention',
  'self-attention',
  'transformer',
  'tokens-embeddings',
  'positional-encoding',
  'ffn-residual-layernorm',
  'kv-cache-generation',
] as const;
export type SeriesEpisodeId = (typeof SERIES_EPISODE_IDS)[number];
export const APP_EPISODE_ID = 'multimodal' as const;
export type EpisodeViewId = SeriesEpisodeId | typeof APP_EPISODE_ID;
export type SeriesEpisodeOrder = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** 机制分镜结构约束（共享校验与测试使用）。 */
export const MECHANISM_SCENE_COUNT_MIN = 5;
export const MECHANISM_SCENE_COUNT_MAX = 6;
export const MECHANISM_TOTAL_DURATION_MIN = 45;
export const MECHANISM_TOTAL_DURATION_MAX = 60;
export const MECHANISM_SCENE_DURATION_MIN = 4;
export const MECHANISM_SCENE_DURATION_MAX = 12;

/** 每集脚本中声明的单镜（不含 number，number 由时间线派生）。 */
export interface MechanismScene {
  /** 本集内唯一、稳定的场景 id（见契约 §5 每集场景表）。 */
  id: string;
  /** 字幕条/DOM 场景标题（可较长；不直接画到画布）。 */
  title: string;
  /** 分幕 tab 短标签（2–4 字，见契约 §5 表）。 */
  short: string;
  /** 秒；4–12。 */
  duration: number;
  /** 屏幕阅读隐藏摘要（完整句子；不画到画布）。 */
  summary: string;
  /** 字幕条解释句；必须连续覆盖 [0, duration]，区间左闭右开。 */
  captions: Caption[];
  /** 视觉场景类型（本集绘制函数按它分派；每集内唯一）。 */
  visual: string;
}

/** 时间线中的场景：MechanismScene + 1 起始序号。 */
export interface ConceptSceneData extends MechanismScene {
  number: number; // 1..N（N = 5 或 6）
}

/** 兼容旧回调/控制器签名：场景 id 为开放字符串（由时间线校验）。 */
export type ConceptSceneId = string;

export interface MechanismSceneDrawArgs {
  scene: ConceptSceneData;
  sceneIndex: number; // 0..N-1
  sceneCount: number; // 5 或 6
  /** 幕内秒，已钳制到 [0, scene.duration]。 */
  t: number;
  duration: number;
  reduced: boolean;
}

export type MechanismDrawScene = (
  ctx: CanvasRenderingContext2D,
  args: MechanismSceneDrawArgs,
) => void;

export interface SeriesEpisode {
  order: SeriesEpisodeOrder;
  id: SeriesEpisodeId;
  title: string;
  short: string;
  conceptTag: string;
  tagline: string;
  keywords: readonly string[];
  /** 本集总时长（秒），必须等于 scenes 的 duration 之和，且 45–60。 */
  duration: number;
  /** 5–6 个机制分镜（按播放顺序）。 */
  scenes: readonly MechanismScene[];
  /** 本集专属绘制函数：只画主体机制图，不画 chrome/背景/进度条。 */
  drawScene: MechanismDrawScene;
}

/** 规格 §8 的命名别名。 */
export type MechanismEpisode = SeriesEpisode;

export interface ConceptTimeline {
  episodeId: SeriesEpisodeId;
  order: SeriesEpisodeOrder;
  title: string;
  short: string;
  conceptTag: string;
  totalDuration: number; // = sum(scenes.duration) = episode.duration
  scenes: ConceptSceneData[]; // 长度 5–6，number = 1..N
}

export type { AnimationSpeed };
