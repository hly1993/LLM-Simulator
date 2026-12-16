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

export const CONCEPT_SCENE_IDS = ['hook', 'breakdown', 'contrast', 'takeaway'] as const;
export type ConceptSceneId = (typeof CONCEPT_SCENE_IDS)[number];
export const CONCEPT_SCENE_DURATIONS = [6, 10, 8, 6] as const;
export const CONCEPT_TOTAL_DURATION = 30;
export type ConceptTone = 'neutral' | 'text' | 'attention' | 'output' | 'value';

export interface ConceptStep {
  label: string;
  detail: string;
  tone: ConceptTone;
}

export interface ConceptEpisodeScript {
  hook: { kicker: string; title: string; question: string; tags: [string, string] };
  breakdown: { title: string; steps: [ConceptStep, ConceptStep, ConceptStep] };
  contrast: {
    title: string;
    badLabel: string;
    badItems: [string] | [string, string];
    goodLabel: string;
    goodItems: [string] | [string, string];
  };
  takeaway: {
    title: string;
    line: string;
    bullets: [string, string, string];
    conceptTag: string;
    callout: string;
  };
}

export interface SeriesEpisode {
  order: SeriesEpisodeOrder;
  id: SeriesEpisodeId;
  title: string;
  short: string;
  conceptTag: string;
  tagline: string;
  keywords: readonly string[];
  duration: typeof CONCEPT_TOTAL_DURATION;
  script: ConceptEpisodeScript;
}

export interface ConceptSceneData {
  id: ConceptSceneId;
  number: 1 | 2 | 3 | 4;
  title: string;
  short: string;
  duration: number; // 6 / 10 / 8 / 6
  summary: string;
  captions: Caption[]; // { from, to, text, hot? }
}

export interface ConceptTimeline {
  episodeId: SeriesEpisodeId;
  order: SeriesEpisodeOrder;
  title: string;
  short: string;
  conceptTag: string;
  totalDuration: typeof CONCEPT_TOTAL_DURATION;
  scenes: [ConceptSceneData, ConceptSceneData, ConceptSceneData, ConceptSceneData];
}

export type { AnimationSpeed };
