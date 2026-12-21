import { VECTOR_TOP_K, knowledgeChunkTokens, rankChunks } from './vector';
import type {
  GameEvent,
  GameState,
  KnowledgeChunk,
  ToolArgValue,
  ToolId,
  ToolResultSpec,
} from './types';
import { pushEvent } from './actions/shared';

export type VectorToolId = 'build_index' | 'vector_search' | 'view_chunk';

export function isVectorTool(id: ToolId): id is VectorToolId {
  return id === 'build_index' || id === 'vector_search' || id === 'view_chunk';
}

/** 逗号 / 中文逗号 / 顿号 / 分号 / 空白分隔的来源列表（去重、去空）。 */
export function splitSources(text: string): string[] {
  const sources: string[] = [];
  for (const raw of text.split(/[,，、;；\s]+/)) {
    const source = raw.trim();
    if (source.length === 0) continue;
    if (!sources.includes(source)) sources.push(source);
  }
  return sources;
}

export interface VectorPreflightOk {
  ok: true;
  /** view_chunk 额外扣的 chunk token（其他工具为 0）。 */
  extraTokens: number;
  sources: string[];
  newChunkIds: string[];
  query: string;
  chunk: KnowledgeChunk | null;
}

export interface VectorPreflightFail {
  ok: false;
  detail: string;
}

export type VectorPreflight = VectorPreflightOk | VectorPreflightFail;

function knownSourceList(chunks: readonly KnowledgeChunk[]): string {
  const sources: string[] = [];
  for (const chunk of chunks) if (!sources.includes(chunk.source)) sources.push(chunk.source);
  return sources.join('、');
}

/**
 * 向量工具的运行时前置校验（纯函数）。
 * 返回 null 表示「不是知识库工具」，交给通用 tool 流程；
 * 返回失败时调用方在扣费/计步之前拒绝——非法调用不花资源、不推进步数。
 */
export function preflightVectorTool(
  state: GameState,
  toolId: ToolId,
  args: Record<string, ToolArgValue>,
): VectorPreflight | null {
  if (!isVectorTool(toolId)) return null;
  const chunks = state.level.knowledgeBase?.chunks;
  if (!chunks || chunks.length === 0) {
    return { ok: false, detail: '本关没有知识库，无法建立索引或检索。' };
  }

  if (toolId === 'build_index') {
    const rawSources = splitSources(String(args.sources ?? ''));
    if (rawSources.length === 0) {
      return {
        ok: false,
        detail: 'sources 不能为空：写上要索引的文档来源（逗号分隔）。',
      };
    }
    const known = [...new Set(chunks.map((chunk) => chunk.source))];
    const resolveSource = (raw: string): string | null => {
      if (known.includes(raw)) return raw;
      const target = raw.toLowerCase();
      const matches = known.filter((source) => {
        const base = source.split('/').pop() ?? source;
        const stem = base.replace(/\.[^.]+$/, '');
        return (
          target === source.toLowerCase() ||
          target === base.toLowerCase() ||
          target === stem.toLowerCase()
        );
      });
      return matches.length === 1 ? matches[0]! : null;
    };
    const resolved = rawSources.map(resolveSource);
    const unknown = rawSources.filter((_, index) => resolved[index] === null);
    if (unknown.length > 0) {
      return {
        ok: false,
        detail: `未知来源：${unknown.join('、')}。可用来源：${knownSourceList(chunks)}。`,
      };
    }
    const sources = [...new Set(resolved.filter((source): source is string => source !== null))];
    const newChunkIds = chunks
      .filter(
        (chunk) =>
          sources.includes(chunk.source) && !state.vector.indexedChunkIds.includes(chunk.id),
      )
      .map((chunk) => chunk.id);
    if (newChunkIds.length === 0) {
      return {
        ok: false,
        detail: '这些来源已经建过索引了：直接检索，或换一个来源再建。',
      };
    }
    return {
      ok: true,
      // P5/G-04：索引按来源计费（工具基础价 + 10/份）。
      extraTokens: 10 * sources.length,
      sources,
      newChunkIds,
      query: '',
      chunk: null,
    };
  }

  if (toolId === 'vector_search') {
    if (state.vector.indexedChunkIds.length === 0) {
      return {
        ok: false,
        detail: '还没有索引：先调用 build_index（sources=…）把文档编入索引，再检索。',
      };
    }
    const query = String(args.query ?? '').trim();
    if (query.length === 0) {
      return { ok: false, detail: '检索问题不能为空。' };
    }
    return { ok: true, extraTokens: 0, sources: [], newChunkIds: [], query, chunk: null };
  }

  const chunkId = String(args.chunkId ?? '').trim();
  const candidate = state.vector.candidates.find((item) => item.chunkId === chunkId);
  if (!candidate) {
    return {
      ok: false,
      detail: `「${chunkId}」不在当前候选里：先 vector_search，再从候选面板里选。`,
    };
  }
  const chunk = chunks.find((item) => item.id === chunkId);
  if (!chunk) {
    return { ok: false, detail: `候选「${chunkId}」没有正文（关卡数据缺失）。` };
  }
  if (state.vector.viewedChunkIds.includes(chunkId)) {
    return {
      ok: false,
      detail: `「${chunk.title}」已经看过了：正文已在上下文里，不要重复付费。`,
    };
  }
  return {
    ok: true,
    extraTokens: knowledgeChunkTokens(chunk),
    sources: [],
    newChunkIds: [],
    query: '',
    chunk,
  };
}

/**
 * 应用向量工具（写入 copyState 之后的状态），返回通用 tool 流程使用的 ToolResultSpec。
 * 只索引/检索的正文不会自动进入上下文；view_chunk 的结果交给通用流程插入上下文。
 */
export function applyVectorTool(
  state: GameState,
  events: GameEvent[],
  step: number,
  toolId: ToolId,
  preflight: VectorPreflightOk,
): ToolResultSpec {
  if (toolId === 'build_index') {
    const merged = [...state.vector.indexedChunkIds];
    for (const id of preflight.newChunkIds) if (!merged.includes(id)) merged.push(id);
    state.vector = {
      ...state.vector,
      indexedChunkIds: merged,
      candidates: [],
      viewedChunkIds: [...state.vector.viewedChunkIds],
    };
    delete state.vector.lastQuery;
    pushEvent(events, step, {
      type: 'vector_indexed',
      chunkIds: [...preflight.newChunkIds],
      sources: [...preflight.sources],
    });
    return {
      title: '索引已建立',
      body: `已索引 ${preflight.newChunkIds.length} 个 chunk（来源：${preflight.sources.join('、')}）。检索只会命中这些内容；正文不会自动进入上下文。`,
      tokens: 12,
      entersContext: false,
    };
  }

  if (toolId === 'vector_search') {
    const chunks = state.level.knowledgeBase?.chunks ?? [];
    const indexed = chunks.filter((chunk) => state.vector.indexedChunkIds.includes(chunk.id));
    const candidates = rankChunks(preflight.query, indexed, VECTOR_TOP_K);
    state.vector = {
      ...state.vector,
      indexedChunkIds: [...state.vector.indexedChunkIds],
      lastQuery: preflight.query,
      candidates: candidates.map((candidate) => ({ ...candidate })),
      viewedChunkIds: [...state.vector.viewedChunkIds],
    };
    pushEvent(events, step, {
      type: 'vector_searched',
      query: preflight.query,
      candidates: candidates.map((candidate) => ({ ...candidate })),
    });
    return {
      title: '检索完成',
      body:
        candidates.length === 0
          ? '没有命中任何候选：换一个问法，或确认索引里的文档是否正确。'
          : `命中 ${candidates.length} 个候选。相似度与来源在候选面板里查看；正文要「查看答案」后才进入上下文。`,
      tokens: 12,
      entersContext: false,
    };
  }

  const chunk = preflight.chunk;
  if (!chunk) {
    // preflightVectorTool 已保证 view_chunk 一定带 chunk；这里只做类型收窄兜底。
    return {
      title: '查看答案',
      body: '候选正文缺失。',
      tokens: 12,
      entersContext: false,
    };
  }
  state.vector = {
    ...state.vector,
    indexedChunkIds: [...state.vector.indexedChunkIds],
    candidates: state.vector.candidates.map((candidate) => ({ ...candidate })),
    viewedChunkIds: [...state.vector.viewedChunkIds, chunk.id],
  };
  const score = state.vector.candidates.find((candidate) => candidate.chunkId === chunk.id);
  pushEvent(events, step, {
    type: 'chunk_viewed',
    chunkId: chunk.id,
    score: score?.score ?? null,
  });
  return {
    title: chunk.title,
    body: chunk.body,
    factIds: [...chunk.factIds],
    tokens: knowledgeChunkTokens(chunk),
    source: 'external',
    trust: 'unverified',
    from: chunk.source,
    entersContext: true,
  };
}
