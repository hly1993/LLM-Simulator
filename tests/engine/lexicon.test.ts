import { buildLexicon, matchClaims } from '../../src/engine/lexicon';
import { level2 } from '../../src/levels/level2-doc';

describe('lexicon 失效事实（v3 G-02）', () => {
  it('事实失效后仍参与匹配，由接地集合判定违规', () => {
    const stale = '模板标题行是「## 变更」。';
    const without = matchClaims(stale, level2);
    expect(without.assertedFacts).toContain('doc.templateLine');
    const withInvalidated = matchClaims(stale, level2, ['doc.templateLine']);
    // 明确引用旧模板仍是错误断言，正确的“新模板”说法不能被旧条目抢走。
    expect(withInvalidated.assertedFacts).toContain('doc.templateLine');
  });

  it('buildLexicon 保留失效事实条目', () => {
    const entries = buildLexicon(level2);
    // 旧模板的明确引用仍保留，正确的“新模板”条目也不受影响。
    expect(entries.some((entry) => entry.id === 'opt:template:quote')).toBe(true);
    expect(entries.some((entry) => entry.id === 'opt:template:quote2')).toBe(true);
  });

  it('引用新模板标题行的正确说法不产生旧事实断言（P-F）', () => {
    const report = matchClaims(
      '模板标题行是「### 变更（新版）」。',
      level2,
      ['doc.templateLine'],
    );
    expect(report.assertedFacts).toContain('doc.templateLine2');
    expect(report.assertedFacts).not.toContain('doc.templateLine');
  });
});
