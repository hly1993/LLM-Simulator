import type { SeriesEpisode } from '../types';
import attention from './attention';
import selfAttention from './self-attention';
import transformer from './transformer';
import tokensEmbeddings from './tokens-embeddings';
import positionalEncoding from './positional-encoding';
import ffnResidualLayerNorm from './ffn-residual-layernorm';
import kvCacheGeneration from './kv-cache-generation';

export const SERIES_META = {
  id: 'llm-foundations',
  title: 'LLM 基础概念短片系列',
  subtitle: '7 集短片，每集只讲透一个基础概念',
  kicker: 'LLM FOUNDATIONS · 基础概念短片',
} as const;

export const APP_EPISODE = {
  id: 'multimodal',
  label: '应用篇 · 多模态读图',
  title: '多模态大模型如何读懂一张图',
  short: '多模态读图',
} as const;

export const SERIES_EPISODES = [
  attention,
  selfAttention,
  transformer,
  tokensEmbeddings,
  positionalEncoding,
  ffnResidualLayerNorm,
  kvCacheGeneration,
] as const satisfies readonly SeriesEpisode[];
