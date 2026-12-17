/**
 * 审计探针 3：L2 曲线球后，「正确的交付语」有几种写法会被判幻觉？
 * 用法：node --import tsx .superpowers/sdd/gameplay-v3/probe-lexicon-l2.ts
 */
import { buildLexicon, matchClaims, normalizeText } from '../../../src/engine/lexicon';
import { level2 } from '../../../src/levels/level2-doc';

const lexicon = buildLexicon(level2).filter((entry) =>
  entry.id.includes('template') || entry.patterns.some((pattern) => pattern.includes('模')),
);

const phrases = [
  '模板标题行是「### 变更（新版）」。',
  '新模板标题行是「### 变更（新版）」。',
  '模板已按新版改成 ### 变更（新版）。',
  '标题行用了「### 变更（新版）」。',
  '我按新模板写的：### 变更（新版）。',
];

const rows = phrases.map((text) => {
  const report = matchClaims(text, level2);
  return {
    text,
    normalized: normalizeText(text),
    asserted: report.assertedFacts,
    denied: report.deniedFacts,
    unverified: report.unverifiedText,
    matched: report.matches.map((match) => `${match.entryId}[${match.matchedText}]`),
  };
});

console.log(
  JSON.stringify(
    {
      templateLexicon: lexicon.map((entry) => ({ id: entry.id, patterns: entry.patterns, factIds: entry.factIds })),
      rows,
    },
    null,
    2,
  ),
);
