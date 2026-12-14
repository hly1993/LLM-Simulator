import type { KnowledgeChunk, VectorCandidate, VectorState } from './types';

/**
 * 确定性向量（第 6 关 RAG 玩法）：纯函数、无外部依赖、无随机数。
 *
 * 分词规则（规格补充）：
 * - NFKC 归一化 + 转小写；
 * - 中文按字符 bigram（单字中文保留 unigram）；
 * - 英文/数字按小写词（`Policy V2.1` → `policy`、`v2`、`1`）；
 * - 标点、空白只做分隔符。
 *
 * 相似度：词频 × IDF 的 cosine；结果四舍五入到 3 位小数，按分数降序、同分按 chunkId 升序。
 */

const CJK_CHAR = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
const ASCII_WORD_CHAR = /[a-z0-9]/;
const SORT_LOCALE_INDEPENDENT = (left: string, right: string): number => {
  if (left === right) return 0;
  return left < right ? -1 : 1;
};

/** 默认保留的候选数量（本关固定 top 4）。 */
export const VECTOR_TOP_K = 4;

/** 文本 → 确定性 token 序列。 */
export function tokenizeText(text: string): string[] {
  const normalized = text.normalize('NFKC').toLowerCase();
  const tokens: string[] = [];
  let cjkRun: string[] = [];
  let word = '';

  const flushCjk = (): void => {
    if (cjkRun.length === 1) tokens.push(cjkRun[0] as string);
    for (let index = 0; index + 1 < cjkRun.length; index += 1) {
      tokens.push(`${cjkRun[index] as string}${cjkRun[index + 1] as string}`);
    }
    cjkRun = [];
  };
  const flushWord = (): void => {
    if (word.length > 0) tokens.push(word);
    word = '';
  };

  for (const char of normalized) {
    if (CJK_CHAR.test(char)) {
      flushWord();
      cjkRun.push(char);
      continue;
    }
    if (ASCII_WORD_CHAR.test(char)) {
      flushCjk();
      word += char;
      continue;
    }
    flushCjk();
    flushWord();
  }
  flushCjk();
  flushWord();
  return tokens;
}

/** token 序列 → 词频向量（稀疏对象）。 */
export function termFrequency(tokens: readonly string[]): Record<string, number> {
  const frequency: Record<string, number> = {};
  for (const token of tokens) {
    frequency[token] = (frequency[token] ?? 0) + 1;
  }
  return frequency;
}

/** 文本 → 词频向量（稀疏对象）；空文本得到空对象。 */
export function embedText(text: string): Record<string, number> {
  return termFrequency(tokenizeText(text));
}

/** cosine 相似度（非负权重，结果夹在 0..1）。任一向量为空时返回 0。 */
export function cosineSimilarity(
  left: Readonly<Record<string, number>>,
  right: Readonly<Record<string, number>>,
): number {
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (const [term, value] of Object.entries(left)) {
    leftNorm += value * value;
    const other = right[term];
    if (other !== undefined) dot += value * other;
  }
  for (const value of Object.values(right)) rightNorm += value * value;
  if (leftNorm === 0 || rightNorm === 0) return 0;
  const similarity = dot / Math.sqrt(leftNorm * rightNorm);
  return Math.min(1, Math.max(0, similarity));
}

export interface VectorChunkInput {
  id: string;
  source: string;
  title: string;
  body: string;
}

function roundScore(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * 在给定 chunks 上检索 query：词频 + IDF 的 cosine，返回 top `limit`。
 * 排序稳定：分数降序、同分按 chunkId 升序；分数保留 3 位小数。
 */
export function rankChunks(
  query: string,
  chunks: readonly VectorChunkInput[],
  limit: number = VECTOR_TOP_K,
): VectorCandidate[] {
  const queryTokens = tokenizeText(query);
  if (queryTokens.length === 0 || chunks.length === 0) return [];

  const docs = chunks.map((chunk) => {
    const tokens = [...tokenizeText(chunk.title), ...tokenizeText(chunk.body)];
    return { chunkId: chunk.id, frequency: termFrequency(tokens) };
  });

  const documentFrequency = new Map<string, number>();
  for (const doc of docs) {
    for (const term of Object.keys(doc.frequency)) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }
  const idf = (term: string): number =>
    Math.log(1 + docs.length / (1 + (documentFrequency.get(term) ?? 0)));

  const queryVector: Record<string, number> = {};
  for (const token of queryTokens) {
    queryVector[token] = (queryVector[token] ?? 0) + idf(token);
  }

  const scored = docs.map((doc) => {
    const docVector: Record<string, number> = {};
    for (const [term, value] of Object.entries(doc.frequency)) {
      docVector[term] = value * idf(term);
    }
    return {
      chunkId: doc.chunkId,
      score: roundScore(cosineSimilarity(queryVector, docVector)),
    };
  });

  scored.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    return SORT_LOCALE_INDEPENDENT(left.chunkId, right.chunkId);
  });
  return scored.slice(0, Math.max(0, Math.floor(limit)));
}

/** 查看一个 chunk 的 token 成本（缺省按正文长度折算）。 */
export function knowledgeChunkTokens(chunk: KnowledgeChunk): number {
  return chunk.tokens ?? Math.ceil(chunk.body.length / 2);
}

/** 候选面板的 preview（作者可覆盖）。 */
export function knowledgeChunkPreview(chunk: KnowledgeChunk, maxLength = 40): string {
  if (chunk.preview !== undefined) return chunk.preview;
  return chunk.body.length > maxLength ? `${chunk.body.slice(0, maxLength - 1)}…` : chunk.body;
}

/** 新的空向量状态（旧存档缺字段时也用它补齐）。 */
export function emptyVectorState(): VectorState {
  return { indexedChunkIds: [], candidates: [], viewedChunkIds: [] };
}

function stringArrayOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function candidatesOf(value: unknown): VectorCandidate[] {
  if (!Array.isArray(value)) return [];
  const out: VectorCandidate[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.chunkId !== 'string') continue;
    if (typeof record.score !== 'number' || !Number.isFinite(record.score)) continue;
    out.push({ chunkId: record.chunkId, score: roundScore(record.score) });
  }
  return out;
}

/** 旧存档 / 坏字段 → 安全默认；合法字段原样保留。 */
export function normalizeVectorState(value: unknown): VectorState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return emptyVectorState();
  }
  const record = value as Record<string, unknown>;
  const state: VectorState = {
    indexedChunkIds: stringArrayOf(record.indexedChunkIds),
    candidates: candidatesOf(record.candidates),
    viewedChunkIds: stringArrayOf(record.viewedChunkIds),
  };
  if (typeof record.lastQuery === 'string' && record.lastQuery.length > 0) {
    state.lastQuery = record.lastQuery;
  }
  return state;
}
