import { describe, it, expect } from 'vitest';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildTurnEffect } from '../../src/engine/effect';
import { level2 } from '../../src/levels/level2-doc';

describe('T6 审阅探针：效果窗断言接地的时序', () => {
  it('write 回显淘汰了来源槽时，已结算（无违规）的断言不应在效果窗显示「无依据」', () => {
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
    console.log('PROBE_SLOTS_BEFORE_WRITE', JSON.stringify(state.context.slots.map((s) => ({ id: s.id, step: s.createdStep, facts: s.factIds }))));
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
    console.log('PROBE_STATEMENT', JSON.stringify({
      asserted: statement?.assertedFacts,
      ungrounded: statement?.ungroundedFacts,
      violations: after.violations.length,
      slotsAfter: after.context.slots.map((s) => ({ id: s.id, step: s.createdStep, facts: s.factIds })),
    }));
    const effect = buildTurnEffect(before, after, { action: 'tool', detailMode: true });
    const rows = effect.output?.asserted ?? [];
    console.log('PROBE_EFFECT_ASSERTED', JSON.stringify(rows));
    console.log('PROBE_EFFECT_HEADLINE', JSON.stringify(effect.headline));
    console.log('PROBE_EFFECT_TIPS', JSON.stringify(effect.tips));
    expect(rows.length).toBeGreaterThan(0);
    for (const line of rows) {
      expect(line.ground, `事实 ${line.factId} 在结算时是有依据的，效果窗不该显示 none`).not.toBe('none');
    }
  });
});
