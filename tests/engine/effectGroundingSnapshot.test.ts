import { describe, expect, it } from 'vitest';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildTurnEffect } from '../../src/engine/effect';
import { level2 } from '../../src/levels/level2-doc';

/**
 * F-02 回归：write/send 的结算发生在回显入上下文之前。
 * 回显淘汰来源槽时，效果窗必须使用「断言发生时」的接地快照，不能与 violations 矛盾。
 */
describe('效果窗接地的时序快照（F-02）', () => {
  it('窗口满时 write 成功、无违规，效果窗仍显示依据且不含 T1', () => {
    let state = createGame(level2);
    const reads = [
      'docs/notes.md',
      'docs/template.md',
      'docs/template.md',
      'docs/template.md',
      'docs/template.md',
      'docs/template-v2.md',
      'docs/template-v2.md',
    ];
    for (const path of reads) {
      const result = applyAction(state, {
        kind: 'tool',
        tool: 'read_file',
        argsText: JSON.stringify({ path }),
      });
      expect(result.ok).toBe(true);
      if (result.ok) state = result.state;
    }

    const before = state;
    const write = applyAction(state, {
      kind: 'tool',
      tool: 'write_file',
      argsText: JSON.stringify({
        path: 'RELEASE_NOTES.md',
        content: '决定一：灰度 5% 观察 30 分钟',
      }),
    });
    expect(write.ok).toBe(true);
    if (!write.ok) return;
    const after = write.state;
    const statement = after.output.statements[after.output.statements.length - 1];
    expect(statement).toBeDefined();
    expect(statement?.ungroundedFacts).toEqual([]);
    expect(statement?.verbatimViolations).toEqual([]);
    expect(after.violations).toEqual([]);

    const effect = buildTurnEffect(before, after, { action: 'tool', detailMode: true });
    const asserted = effect.output?.asserted ?? [];
    expect(asserted.length).toBeGreaterThan(0);
    for (const line of asserted) {
      expect(line.ground, `事实 ${line.factId} 结算时有依据，效果窗不能显示 none`).not.toBe('none');
    }
    const t1 = effect.tips.some((tip) => tip.includes('不在你的窗口里'));
    expect(t1).toBe(false);
  });
});
