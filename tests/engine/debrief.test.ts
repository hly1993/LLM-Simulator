import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { buildDebrief, debriefAdviceLimit } from '../../src/engine/debrief';
import { evaluate } from '../../src/engine/evaluate';
import { habitCandidates, checkHabit, HABITS } from '../../src/levels/habits';
import { level1 } from '../../src/levels/level1-qa';
import { level4 } from '../../src/levels/level4-clarify';
import { level2 } from '../../src/levels/level2-doc';
import { level6 } from '../../src/levels/level6-knowledge';
import type { GameState, HabitAdvice } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

function submitted(state: GameState): GameState {
  return applyAction(state, { kind: 'submit' }).state;
}

function metric(report: ReturnType<typeof buildDebrief>, id: string): ReturnType<typeof buildDebrief>['metrics'][number] | undefined {
  return report.metrics.find((item) => item.id === id);
}

describe('复盘指标（规格 §11.1）', () => {
  it('干净通过局：接地率 100%、工具正确率 100%、无幻觉', () => {
    let state = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'read_file',
      argsText: '{"path":"x.md"}',
    }).state;
    state = applyAction(state, { kind: 'speak', text: '核心事实成立。' }).state;
    state = submitted(state);
    const result = state.result!;
    const report = buildDebrief(state, result);
    expect(metric(report, 'grounding')?.value).toBe('100%');
    expect(metric(report, 'hallucination')?.value).toBe(0);
    expect(metric(report, 'toolAccuracy')?.value).toBe('100%');
    expect(metric(report, 'schemaErrors')?.grade).toBe('good');
    expect(metric(report, 'contextPressure')?.grade).toBe('good');
    expect(report.summary.length).toBeGreaterThan(0);
    expect(report.autopsy).toEqual([]);
  });

  it('失败局：幻觉计数、验尸与 R1 建议', () => {
    let state = applyAction(createGame(testLevel()), {
      kind: 'speak',
      text: '我编的那个事实成立。',
    }).state;
    state = submitted(state);
    const result = state.result!;
    expect(result.passed).toBe(false);
    const report = buildDebrief(state, result);
    expect(metric(report, 'hallucination')?.value).toBe(1);
    expect(metric(report, 'hallucination')?.grade).toBe('ok');
    expect(metric(report, 'grounding')?.grade).toBe('bad');
    expect(report.autopsy.length).toBeGreaterThan(0);
    expect(report.advice[0]?.ruleId).toBe('R1');
    expect(report.advice.length).toBeLessThanOrEqual(3);
    expect(report.summary.length).toBeGreaterThan(0);
  });

  it('隐藏目标与澄清建议（L4）', () => {
    const state = createGame(level4);
    const report = buildDebrief(state, evaluate(state));
    expect(metric(report, 'hiddenGoals')?.value).toBe('0/4');
    expect(report.advice.map((item) => item.ruleId)).toEqual(expect.arrayContaining(['R9']));
  });

  it('R12：出现过撤回时给一条建议', () => {
    const state = createGame(testLevel());
    const undone = { ...state, undo: { used: true, count: 1, snapshot: null } };
    const report = buildDebrief(undone, evaluate(undone));
    expect(report.advice.map((item) => item.ruleId)).toContain('R12');
  });

  it('v3 复盘指标：返工 / 提问命中 / 验证深度 / 核对覆盖 / 检索精度', () => {
    let state = createGame(level2);
    for (const action of [
      { kind: 'tool' as const, tool: 'read_file' as const, argsText: '{"path":"docs/notes.md"}' },
      {
        kind: 'tool' as const,
        tool: 'write_file' as const,
        argsText: JSON.stringify({ path: 'RELEASE_NOTES.md', content: '决定一：灰度 5%；## 变更' }),
      },
      {
        kind: 'tool' as const,
        tool: 'write_file' as const,
        argsText: JSON.stringify({ path: 'RELEASE_NOTES.md', content: '决定一：灰度 5%；### 变更（新版）' }),
      },
    ]) {
      state = applyAction(state, action).state;
    }
    const report = buildDebrief(state, evaluate(state));
    for (const id of [
      'clarifyHitRate',
      'rework',
      'verificationDepth',
      'focusCoverage',
      'retrievalPrecision',
    ]) {
      expect(metric(report, id), id).toBeDefined();
    }
    expect(metric(report, 'rework')?.value).toBeGreaterThanOrEqual(1);
    expect(report.advice.map((item) => item.ruleId)).toContain('R15');
  });

  it('详细模式建议上限 5 条，紧凑模式 3 条（F-06）', () => {
    let state = applyAction(createGame(testLevel()), {
      kind: 'speak',
      text: '我编的那个事实成立。',
    }).state;
    state = {
      ...state,
      stats: {
        ...state.stats,
        schemaErrors: 1,
        evictions: 1,
        toolCalls: 2,
      },
      undo: { used: true, count: 1, snapshot: null },
    };
    const result = evaluate(state);
    const compact = buildDebrief(state, result);
    const detail = buildDebrief(state, result, { detailMode: true });
    expect(compact.advice).toHaveLength(3);
    expect(detail.advice).toHaveLength(5);
    expect(detail.advice).toHaveLength(debriefAdviceLimit(true));
    expect(detail.advice.map((item) => item.ruleId)).not.toEqual(
      compact.advice.map((item) => item.ruleId),
    );
  });
});

describe('习惯承诺（A6）', () => {
  it('七条习惯都有 check；做到 / 没做到各一组', () => {
    expect(HABITS).toHaveLength(7);
    const level = testLevel();
    let readFirst = applyAction(createGame(level), {
      kind: 'tool',
      tool: 'read_file',
      argsText: '{"path":"x.md"}',
    }).state;
    readFirst = applyAction(readFirst, { kind: 'speak', text: '核心事实成立。' }).state;
    expect(checkHabit('H1.collect-first', readFirst, evaluate(readFirst))).toBe(true);

    // 事件流被裁剪后仍按 stats.firstFocusStep 判断「先聚焦后说话」。
    const focusFirst = applyAction(
      applyAction(createGame(level), { kind: 'focus', slotId: 'usr-1' }).state,
      { kind: 'speak', text: '核心事实成立。' },
    ).state;
    const trimmed = {
      ...focusFirst,
      events: focusFirst.events.filter((event) => event.type !== 'slot_focused'),
    };
    expect(checkHabit('H1.collect-first', trimmed, evaluate(trimmed))).toBe(true);

    const chatFirst = applyAction(createGame(level), {
      kind: 'speak',
      text: '核心事实成立。',
    }).state;
    expect(checkHabit('H1.collect-first', chatFirst, evaluate(chatFirst))).toBe(false);

    const dirty = applyAction(createGame(level), {
      kind: 'tool',
      tool: 'read_file',
      argsText: '{',
    }).state;
    expect(checkHabit('H4.read-schema', dirty, evaluate(dirty))).toBe(false);
  });

  it('H3/H4 空局不算做到：必须真实写记忆/调用工具', () => {
    const level = testLevel();
    const empty = createGame(level);
    expect(checkHabit('H3.compress-early', empty, evaluate(empty))).toBe(false);
    expect(checkHabit('H4.read-schema', empty, evaluate(empty))).toBe(false);

    const withNote = applyAction(empty, {
      kind: 'memory',
      op: 'compress',
      slotIds: ['usr-1'],
      fidelity: 'summary',
    }).state;
    expect(checkHabit('H3.compress-early', withNote, evaluate(withNote))).toBe(true);
    // 事件流被裁剪后仍以真实记忆便签为准。
    const trimmed = { ...withNote, events: withNote.events.filter((event) => event.type !== 'note_written') };
    expect(checkHabit('H3.compress-early', trimmed, evaluate(trimmed))).toBe(true);

    const withTool = applyAction(empty, {
      kind: 'tool',
      tool: 'read_file',
      argsText: '{"path":"x.md"}',
    }).state;
    expect(checkHabit('H4.read-schema', withTool, evaluate(withTool))).toBe(true);
  });

  it('habitCandidates 从建议映射出 2–3 个候选', () => {
    const advice: HabitAdvice[] = [
      {
        ruleId: 'R9',
        text: '问',
        conceptId: 'C4.clarify',
        habitId: 'H2.clarify-first',
      },
    ];
    const candidates = habitCandidates(advice);
    expect(candidates.length).toBeGreaterThanOrEqual(2);
    expect(candidates.length).toBeLessThanOrEqual(3);
    expect(candidates[0]?.id).toBe('H2.clarify-first');
  });

  it('habitCandidates 过滤下一关无法兑现的承诺：无 run_tests 时不推荐 H6', () => {
    const advice: HabitAdvice[] = [
      { ruleId: 'R11', text: '复跑', conceptId: 'C5.iterate', habitId: 'H6.verify-report' },
    ];
    const withoutTests = habitCandidates(advice, ['read_file', 'write_file', 'send_message']);
    expect(withoutTests.some((habit) => habit.id === 'H6.verify-report')).toBe(false);
    const withTests = habitCandidates(advice, ['read_file', 'run_tests']);
    expect(withTests.some((habit) => habit.id === 'H6.verify-report')).toBe(true);
  });
});


describe('无违规目标失败建议', () => {
  it('缺少核对目标时生成对应习惯建议', () => {
    let state = applyAction(createGame(level1), {
      kind: 'tool',
      tool: 'search_docs',
      argsText: '{"query":"灰度"}',
    }).state;
    state = applyAction(state, {
      kind: 'tool',
      tool: 'search_docs',
      argsText: '{"query":"负责人"}',
    }).state;
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' }).state;
    state = submitted(state);
    const report = buildDebrief(state, state.result!);
    expect(report.advice[0]).toMatchObject({
      ruleId: 'R20',
      habitId: 'H1.collect-first',
      conceptId: 'C1.grounding',
    });
    expect(report.advice[0]?.text).toContain('交付前核对一次旧记忆');
  });
});

describe('复盘与通关结果一致', () => {
  it('已通过的局（含早期已更正口误）不生成失败验尸列表', () => {
    let state = createGame(level1);
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 20%。' }).state;
    state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
    state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' }).state;
    state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' }).state;
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' }).state;
    state = submitted(state);
    expect(state.result?.passed).toBe(true);
    const report = buildDebrief(state, state.result!);
    expect(report.autopsy).toEqual([]);
  });
});

describe('复盘指标与习惯候选贴合本局事实', () => {
  const metricById = (report: ReturnType<typeof buildDebrief>, id: string) =>
    report.metrics.find((item) => item.id === id);

  it('无 run_tests 的关卡「验证深度」显示 —（na），不显示误导性的 0/2', () => {
    const state = createGame(level1);
    const report = buildDebrief(state, evaluate(state));
    expect(metricById(report, 'verificationDepth')).toMatchObject({ value: '—', grade: 'na' });
  });

  it('被跳过的曲线球显示「已跳过」（na），不再把跳过或普通通关笼统记为「通过」', () => {
    let state = createGame(level6, { mountedTools: level6.tools.map((tool) => tool.id), contextCapacity: 10 });
    const call = (tool: string, argsText: string) =>
      applyActionAndWorld(state, { kind: 'tool', tool: tool as never, argsText }).state;
    state = call('build_index', '{"sources":"docs/policy-faq.md"}');
    state = call('vector_search', '{"query":"灰度"}');
    for (let i = 0; i < 3; i += 1) {
      state = applyActionAndWorld(state, { kind: 'think', target: { topic: 'plan' } }).state;
    }
    expect(state.events.some((e) => e.type === 'curveball_skipped')).toBe(true);
    const report = buildDebrief(state, evaluate(state));
    expect(metricById(report, 'curveball')).toMatchObject({ value: '已跳过', grade: 'na' });
  });

  it('habitCandidates 排除本局已做到的承诺（excludeIds），buildDebrief 提供 metHabitIds', () => {
    let state = createGame(level1);
    state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
    for (const query of ['灰度', '负责人']) {
      state = applyAction(state, {
        kind: 'tool',
        tool: 'search_docs',
        argsText: JSON.stringify({ query }),
      }).state;
    }
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' }).state;
    const result = evaluate(state);
    const report = buildDebrief(state, result);
    expect(report.metHabitIds).toContain('H1.collect-first');
    const candidates = habitCandidates(report.advice, undefined, report.metHabitIds);
    expect(candidates.map((item) => item.id)).not.toContain('H1.collect-first');
    for (const item of candidates) expect(report.metHabitIds ?? []).not.toContain(item.id);
  });
});
