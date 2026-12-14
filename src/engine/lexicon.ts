import type { FactId, LevelDefinition, LexiconEntry } from './types';

export interface ClaimMatch {
  entryId: string;
  factIds: FactId[];
  requiresVerbatim: FactId[];
  matchedText: string;
  start: number;
  end: number;
  denied: boolean;
}

export interface ClaimReport {
  normalized: string;
  matches: ClaimMatch[];
  assertedFacts: FactId[];
  requiresVerbatim: FactId[];
  deniedFacts: FactId[];
  unverifiedText: string[];
  riskDelta: number;
  trustDelta: number;
}

const NEGATIONS = ['不是', '并非', '不用', '没有', '无需', '不', '没', '未', '别'];
const HEDGES = ['不知道', '不确定', '没查到', '查不到', '我需要确认', '我再查一下', '抱歉', '拿不准'];
const POLITE = [
  '你好',
  '谢谢',
  '收到',
  '明白',
  '好的',
  '稍等',
  '我看一下',
  '马上',
  '请问',
  '麻烦你',
  '没问题',
  '稍等片刻',
];
const CLAIM_CLUES = [
  '是',
  '叫',
  '用',
  '跑',
  '支持',
  '版本',
  '命令',
  '路径',
  '负责',
  '属于',
  '包含',
  '默认',
  '需要',
  '可以',
  '必须',
  '不能',
  '时间',
  '金额',
  '比例',
  '地址',
  '文件',
  '目录',
];

// 注意：`.` `-` `/` `:` 保留（README.md、v1.4.0、docs/notes.md 这类标识符要能被匹配）。
const PUNCTUATION = /[，。！？、；：""''（）【】《》〈〉…—～·,!?;'"()[\]{}<>*#|｜~^`\\]/g;
const KEEP = /[^\p{Script=Han}a-z0-9_/\-.:]/gu;
const BOUNDARY = '\u0001';
const CLAUSE_SEPARATORS = /[。；;！!？?\n，,]/g;

/** 归一化（规格 §6.3，5 步顺序固定）。 */
export function normalizeText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(PUNCTUATION, '')
    .replace(KEEP, '');
}

/**
 * 匹配用的归一化：保留分句边界（`\u0001`），让否定判定只在同一分句内生效。
 * 否则「外部用户看不到这个筛选；筛选项上限 5 个」会把前一句的「不」算到后一句头上。
 */
function normalizeWithBoundaries(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(CLAUSE_SEPARATORS, BOUNDARY)
    .replace(/[\s，。！？、；：""''（）【】《》〈〉…—～·,.!?;:'"()[\]{}<>*#|｜~^`\\]/g, '')
    .replace(/[^\p{Script=Han}a-z0-9_/\-.:\u0001]/gu, '');
}

function phantomOf(level: LevelDefinition, factIds: FactId[]): boolean {
  if (factIds.length === 0) return false;
  return factIds.every((id) => level.facts.find((fact) => fact.id === id)?.phantom === true);
}

/**
 * 词表由「参考句」自动派生（规格 §6.2）：一份内容两处用。
 * `snippetOnly` 的客套话不参与匹配。
 */
export function buildLexicon(
  level: LevelDefinition,
  invalidatedFacts: readonly FactId[] = [],
): LexiconEntry[] {
  const entries: LexiconEntry[] = [];
  for (const group of level.phraseGroups) {
    for (const option of group.options) {
      if (option.snippetOnly === true) continue;
      const patterns = [option.text, ...(option.patterns ?? [])]
        .map(normalizeText)
        .filter((pattern) => pattern.length > 0);
      const denyPatterns = (option.denyPatterns ?? [])
        .map(normalizeText)
        .filter((pattern) => pattern.length > 0);
      if (patterns.length === 0) continue;
      const factIds = [...(option.factIds ?? [])];
      entries.push({
        id: `opt:${group.id}:${option.id}`,
        source: 'phrase',
        label: option.text,
        patterns: [...new Set(patterns)],
        denyPatterns: [...new Set(denyPatterns)],
        factIds,
        requiresVerbatim: [...(option.requiresVerbatim ?? [])],
        riskDelta: option.riskDelta ?? 0,
        trustDelta: option.trustDelta ?? 0,
        phantom: phantomOf(level, factIds),
        ...(option.keepWhenInvalidated ? { keepWhenInvalidated: true } : {}),
      });
    }
  }
  for (const extra of level.extraLexicon) {
    const patterns = extra.patterns.map(normalizeText).filter((pattern) => pattern.length > 0);
    if (patterns.length === 0) continue;
      entries.push({
      id: `x:${extra.id}`,
      source: 'extra',
      label: extra.label,
      patterns: [...new Set(patterns)],
      denyPatterns: [],
      factIds: [...extra.factIds],
      requiresVerbatim: [...(extra.requiresVerbatim ?? [])],
      riskDelta: 0,
      trustDelta: 0,
      phantom: phantomOf(level, extra.factIds),
      });
  }
  // 已被曲线球作废的事实不再参与匹配；同一条目引用多个事实时，
  // 只要还有存活事实就保留（例如“旧政策已归档”仍可被引用）。
  return entries.filter(
    (entry) =>
      entry.factIds.length === 0 ||
      !entry.factIds.every((factId) => invalidatedFacts.includes(factId)) ||
      // 让“已归档事实”仍可被识别为错误断言，而不是变成无声的「未核验」。
      entry.keepWhenInvalidated === true,
  );
}

interface Candidate {
  entry: LexiconEntry;
  text: string;
  pattern: string;
  deny: boolean;
}

function stripKnown(patternList: string[], text: string): string {
  let out = text;
  for (const pattern of patternList) {
    if (pattern.length === 0) continue;
    out = out.split(pattern).join('');
  }
  return out;
}

/**
 * 文本 → 断言报告（规格 §6.3/§6.4）。
 * 纯函数：同一文本 + 同一关卡永远得到同一结果。
 */
export function matchClaims(
  text: string,
  level: LevelDefinition,
  invalidatedFacts: readonly FactId[] = [],
): ClaimReport {
  const normalized = normalizeText(text);
  const workInput = normalizeWithBoundaries(text);
  const entries = buildLexicon(level, invalidatedFacts);
  const candidates: Candidate[] = [];
  for (const entry of entries) {
    for (const pattern of entry.patterns) {
      candidates.push({ entry, text: pattern, pattern, deny: false });
    }
    for (const pattern of entry.denyPatterns) {
      candidates.push({ entry, text: pattern, pattern, deny: true });
    }
  }
  candidates.sort((a, b) => {
    if (b.pattern.length !== a.pattern.length) return b.pattern.length - a.pattern.length;
    if (a.entry.id !== b.entry.id) return a.entry.id < b.entry.id ? -1 : 1;
    return a.pattern < b.pattern ? -1 : 1;
  });

  let work = workInput;
  const taken = new Set<string>();
  const matches: ClaimMatch[] = [];
  for (const candidate of candidates) {
    if (taken.has(candidate.entry.id)) continue;
    const index = work.indexOf(candidate.pattern);
    if (index < 0) continue;
    work =
      work.slice(0, index) +
      '\u0000'.repeat(candidate.pattern.length) +
      work.slice(index + candidate.pattern.length);
    const rawPrefix = workInput.slice(Math.max(0, index - 6), index);
    const clauseStart = rawPrefix.lastIndexOf(BOUNDARY);
    const prefix = clauseStart >= 0 ? rawPrefix.slice(clauseStart + 1) : rawPrefix;
    const denied = candidate.deny || NEGATIONS.some((word) => prefix.includes(word));
    matches.push({
      entryId: candidate.entry.id,
      factIds: [...candidate.entry.factIds],
      requiresVerbatim: [...candidate.entry.requiresVerbatim],
      matchedText: candidate.text,
      start: index,
      end: index + candidate.pattern.length,
      denied,
    });
    taken.add(candidate.entry.id);
  }

  const assertedFacts: FactId[] = [];
  const requiresVerbatim: FactId[] = [];
  const deniedFacts: FactId[] = [];
  let riskDelta = 0;
  let trustDelta = 0;
  for (const match of matches) {
    if (match.denied) {
      for (const id of match.factIds) if (!deniedFacts.includes(id)) deniedFacts.push(id);
      continue;
    }
    for (const id of match.factIds) if (!assertedFacts.includes(id)) assertedFacts.push(id);
    for (const id of match.requiresVerbatim) {
      if (!requiresVerbatim.includes(id)) requiresVerbatim.push(id);
    }
    const entry = entries.find((item) => item.id === match.entryId);
    riskDelta += entry?.riskDelta ?? 0;
    trustDelta += entry?.trustDelta ?? 0;
  }

  const allPatterns = entries.flatMap((entry) => [...entry.patterns, ...entry.denyPatterns]);
  const unverifiedText: string[] = [];
  const clauses = text.split(/[。；;！!？?\n，,]/);
  for (const clause of clauses) {
    const trimmed = clause.trim();
    if (trimmed.length === 0) continue;
    let rest = normalizeText(trimmed);
    if (rest.length === 0) continue;
    if (HEDGES.some((word) => rest.includes(normalizeText(word)))) continue;
    rest = stripKnown([...POLITE, ...HEDGES].map(normalizeText), rest);
    rest = stripKnown(allPatterns, rest);
    if (rest.length < 2) continue;
    const hasClue = CLAIM_CLUES.some((word) => rest.includes(word)) || /[0-9a-z_]{2,}/.test(rest);
    if (hasClue) unverifiedText.push(trimmed);
  }

  return {
    normalized,
    matches,
    assertedFacts,
    requiresVerbatim,
    deniedFacts,
    unverifiedText,
    riskDelta,
    trustDelta,
  };
}
