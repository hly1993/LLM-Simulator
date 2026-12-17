import type { SeriesEpisode } from '../types';
import attention from '../mechanism/episodes/attention';
import selfAttention from '../mechanism/episodes/self-attention';
import transformer from '../mechanism/episodes/transformer';
import tokensEmbeddings from '../mechanism/episodes/tokens-embeddings';
import positionalEncoding from '../mechanism/episodes/positional-encoding';
import ffnResidualLayerNorm from '../mechanism/episodes/ffn-residual-layernorm';
import kvCacheGeneration from '../mechanism/episodes/kv-cache-generation';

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
