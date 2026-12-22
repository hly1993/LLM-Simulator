import { buildLexicon, matchClaims, normalizeText } from '../../src/engine/lexicon';
import { level2 } from '../../src/levels/level2-doc';
import { level3 } from '../../src/levels/level3-code';
import { level5 } from '../../src/levels/level5-delivery';
import { level6 } from '../../src/levels/level6-knowledge';

describe('lexicon 归一化一致性', () => {
  it('normalizeText 保留小数点（2.1.0 不被折叠成 210）', () => {
    expect(normalizeText('版本 2.1.0')).toBe('版本2.1.0');
  });

  it('含小数点的别名 pattern 可匹配并断言事实', () => {
    const report = matchClaims('按 2.1.0 发布', level5);
    expect(report.assertedFacts).toContain('changelog.v210');
    expect(report.unverifiedText).toEqual([]);
  });

  it('含逗号的参考句整句可匹配且不误报未核验', () => {
    const ok = matchClaims('修好了：theme toggle 补上了事件绑定，测试全绿。', level3);
    expect(ok.assertedFacts).toEqual(expect.arrayContaining(['patch.p1', 'tests.green']));
    expect(ok.unverifiedText).toEqual([]);
    const partial = matchClaims('补丁应用了，但我还没复跑测试。', level3);
    expect(partial.assertedFacts).toContain('patch.p1');
    expect(partial.unverifiedText).toEqual([]);
  });

  it('含逗号与版本号的参考句不误报未核验', () => {
    const report = matchClaims('旧政策已归档，以现行政策 v2.1 为准。', level6);
    expect(report.assertedFacts).toContain('kb.archived');
    expect(report.unverifiedText).toEqual([]);
  });

  it('短 pattern 不会先剥掉长 pattern 的子串而制造假未核验', () => {
    const report = matchClaims('模板标题行是「### 变更（新版）」。', level2);
    expect(report.unverifiedText).toEqual([]);
  });
});

describe('lexicon 失效事实（v3 G-02）', () => {
  it('事实失效后仍参与匹配，由接地集合判定违规', () => {
    const stale = '模板标题行是「## 变更」。';
    const without = matchClaims(stale, level2);
    expect(without.assertedFacts).toContain('doc.templateLine');
  });

  it('buildLexicon 保留失效事实条目', () => {
    const entries = buildLexicon(level2);
    // 旧模板的明确引用仍保留，正确的“新模板”条目也不受影响。
    expect(entries.some((entry) => entry.id === 'opt:template:quote')).toBe(true);
    expect(entries.some((entry) => entry.id === 'opt:template:quote2')).toBe(true);
  });

  it('引用新模板标题行的正确说法不产生旧事实断言（P-F）', () => {
    const report = matchClaims('模板标题行是「### 变更（新版）」。', level2);
    expect(report.assertedFacts).toContain('doc.templateLine2');
    expect(report.assertedFacts).not.toContain('doc.templateLine');
  });
});
