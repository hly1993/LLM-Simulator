import { applyAction, createGame } from '../../src/engine/engine';
import { applyCurveball, nextCurveball } from '../../src/engine/curveball';
import { buildTurnEffect, effectFieldsFor, fieldGranularityFor } from '../../src/engine/effect';
import { undoLastAction } from '../../src/engine/undo';
import type { EffectFieldId } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const readX = { kind: 'tool' as const, tool: 'read_file' as const, argsText: '{"path":"x.md"}' };

describe('渐进披露矩阵（规格 §10.4）', () => {
  it('L1 只显示最小字段集；L5 全开；详细模式 14 个字段', () => {
    const l1 = effectFieldsFor(0, false);
    expect(l1).toContain('output');
    expect(l1).toContain('assertions');
    expect(l1).toContain('resources');
    expect(l1).not.toContain('objectives');
    expect(l1).not.toContain('context');
    expect(l1).not.toContain('tool');
    expect(l1).not.toContain('budget');

    const l5 = effectFieldsFor(4, false);
    expect(l5).toEqual(expect.arrayContaining(['objectives', 'context', 'tool', 'budget']));

    const detail = effectFieldsFor(0, true);
    const all: EffectFieldId[] = [
      'output',
      'assertions',
      'unverified',
      'resources',
      'objectives',
      'context',
      'userReaction',
      'tool',
      'efficiency',
      'violations',
      'tips',
      'budget',
      'curveball',
      'undo',
    ];
    expect(detail).toEqual(all);
    expect(fieldGranularityFor('context', 0)).toBe('none');
    expect(fieldGranularityFor('context', 2)).toBe('full');
    expect(fieldGranularityFor('unverified', 1)).toBe('simple');
  });
});

describe('差异卡：delta 必须等于前后状态差', () => {
  it('资源与上下文行的 before/after/delta 来自真实状态', () => {
    const before = createGame(testLevel());
    const after = applyAction(before, readX).state;
    const report = buildTurnEffect(before, after, { action: 'tool', detailMode: true });
    const tokenRow = report.rows.find((row) => row.id === 'resource:tokensSpent');
    expect(tokenRow?.delta).toBe(after.resources.tokensSpent - before.resources.tokensSpent);
    expect(tokenRow?.before).toBe(String(before.resources.tokensSpent));
    expect(tokenRow?.after).toBe(String(after.resources.tokensSpent));
    const contextRow = report.rows.find((row) => row.id === 'context:occupancy');
    expect(contextRow?.after).toBe(`${after.context.slots.length}/${after.context.capacity}`);
    expect(report.headline.length).toBeLessThanOrEqual(16);
    expect(report.tool?.tool).toBe('read_file');
    expect(report.tool?.ok).toBe(true);
  });

  it('幻觉：接地行 good=false，信任 delta 为负', () => {
    const before = createGame(testLevel());
    const after = applyAction(before, { kind: 'speak', text: '我编的那个事实成立。' }).state;
    const report = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
    const trustRow = report.rows.find((row) => row.id === 'resource:trust');
    expect(trustRow?.delta).toBe(-20);
    expect(trustRow?.good).toBe(false);
    const facts = report.output?.asserted ?? [];
    expect(facts[0]?.ground).toBe('none');
    expect(report.tips.length).toBeGreaterThan(0);
    expect(report.tips[0]).toContain('不在你的窗口里');
    expect(report.output?.unverified.length).toBe(0);
  });

  it('任务达成：目标行从「未达成」到「达成」', () => {
    const before = createGame(testLevel());
    const after = applyAction(before, { kind: 'speak', text: '核心事实成立。' }).state;
    const report = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
    const objective = report.rows.find((row) => row.id === 'objective:O1');
    expect(objective?.before).toBe('未达成');
    expect(objective?.after).toBe('达成');
    expect(objective?.direction).toBe('up');
    expect(objective?.good).toBe(true);
    expect(objective?.sourceEventId).toBeDefined();
  });

  it('撤回回合 objective 行 sourceEventId 指向 undo_applied（F-25-02）', () => {
    let state = createGame(testLevel());
    state = applyAction(state, { kind: 'speak', text: '核心事实成立。' }).state;
    const beforeUndo = state;
    const undone = undoLastAction(state);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    const undoEvent = undone.state.events.find((event) => event.type === 'undo_applied');
    expect(undoEvent).toBeDefined();
    const report = buildTurnEffect(beforeUndo, undone.state, {
      action: 'focus',
      detailMode: true,
      undo: { step: 1, refundedTokens: 8 },
    });
    const objective = report.rows.find((row) => row.id === 'objective:O1');
    expect(objective?.sourceEventId).toBe(undoEvent?.id);

    // 普通回合不使用 undo_applied 作为 objective 源事件。
    const normalBefore = createGame(testLevel());
    const normalAfter = applyAction(normalBefore, {
      kind: 'speak',
      text: '核心事实成立。',
    }).state;
    const normal = buildTurnEffect(normalBefore, normalAfter, {
      action: 'speak',
      detailMode: true,
    });
    const normalObjective = normal.rows.find((row) => row.id === 'objective:O1');
    expect(normalObjective?.sourceEventId).toBeDefined();
    expect(normalObjective?.sourceEventId).not.toBe(undoEvent?.id);
  });

  it('紧凑模式 rows ≤ 6；详细模式 sections 保留全部行', () => {
    const before = createGame(testLevel());
    const after = applyAction(before, { kind: 'speak', text: '我编的那个事实成立。' }).state;
    const compact = buildTurnEffect(before, after, { action: 'speak', detailMode: false });
    expect(compact.rows.length).toBeLessThanOrEqual(6);
    const detail = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
    const sectionRows = detail.sections.reduce((sum, section) => sum + section.rows.length, 0);
    expect(sectionRows).toBeGreaterThan(0);
  });

  it('详细模式 DeltaRow 带 sourceEventId / raw（F-07）', () => {
    const before = createGame(testLevel());
    const after = applyAction(before, { kind: 'speak', text: '核心事实成立。' }).state;
    const report = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
    const trust = report.rows.find((row) => row.id === 'resource:trust');
    expect(trust?.sourceEventId).toBeDefined();
    expect(trust?.raw).toEqual({ before: 50, after: 55, delta: 5 });
  });

  it('schema 错误提示（T5）与曲线球提示（T6）', () => {
    const before = createGame(testLevel());
    const rejected = applyAction(before, { kind: 'tool', tool: 'read_file', argsText: '{' }).state;
    const report = buildTurnEffect(before, rejected, { action: 'tool', detailMode: true });
    expect(report.tips.join(' ')).toContain('参数写错不算调用');

    const level = testLevel();
    const state = createGame(level);
    let advanced = state;
    for (let index = 0; index < 3; index += 1) {
      advanced = applyAction(advanced, { kind: 'think', target: { topic: 'plan' } }).state;
    }
    const plan = nextCurveball(advanced)!;
    const curveball = applyCurveball(advanced, plan.id);
    if (!curveball.ok) throw new Error('curveball failed');
    const record = curveball.state.curveballs[0] ?? null;
    const cbReport = buildTurnEffect(advanced, curveball.state, {
      action: 'think',
      detailMode: true,
      curveball: record,
    });
    expect(cbReport.curveball?.kind).toBe('stale_tool_data');
    expect(cbReport.tips.join(' ')).toContain('世界变了');
  });
});
