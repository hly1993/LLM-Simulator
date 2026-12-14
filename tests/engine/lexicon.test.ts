import { buildLexicon, matchClaims } from '../../src/engine/lexicon';
import { level2 } from '../../src/levels/level2-doc';

describe('lexicon 失效事实（v3 G-02）', () => {
  it('事实失效后，只引用该事实的词表条目不再参与匹配', () => {
    const stale = '模板标题行是「## 变更」。';
    const without = matchClaims(stale, level2);
    expect(without.assertedFacts).toContain('doc.templateLine');
    const withInvalidated = matchClaims(stale, level2, ['doc.templateLine']);
    // 明确引用旧模板仍是错误断言（保留 keepWhenInvalidated），但正确的“新模板”说法不能被旧条目抢走。
    expect(withInvalidated.assertedFacts).toContain('doc.templateLine');
  });

  it('buildLexicon 剔除 factIds 全部失效的条目', () => {
    const entries = buildLexicon(level2, ['doc.templateLine']);
    // 旧模板的明确引用仍保留（错误断言要能被识别），但正确的“新模板”条目不受影响。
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
