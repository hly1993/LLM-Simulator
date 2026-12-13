import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate, evaluatePredicate } from '../../src/engine/evaluate';
import { scoreOf } from '../../src/engine/scoring';
import type { Action, GameState, ObjectiveResult } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const play = (actions: Action[], overrides = {}): GameState => {
  const level = testLevel(overrides);
  return actions.reduce((state, action) => applyAction(state, action).state, createGame(level));
};

function requiredObjectives(state: GameState): ObjectiveResult[] {
  return state.level.objectives.map((spec) => ({
    id: spec.id,
    label: spec.label,
    required: spec.required,
    passed: true,
    detail: 'ok',
  }));
}

describe('evaluatePredicate', () => {
  it('factInFinalMessage 命中最后一条 statement', () => {
    const state = play([{ kind: 'speak', groups: { g1: 'ok' } }]);
    expect(evaluatePredicate(state, { kind: 'factInFinalMessage', factId: 'f.core' }).passed).toBe(
      true,
    );
  });

  it('factInFinalMessage 在无 statement 时失败且 detail 非空', () => {
    const state = createGame(testLevel());
    const result = evaluatePredicate(state, { kind: 'factInFinalMessage', factId: 'f.core' });
    expect(result.passed).toBe(false);
    expect(result.detail.length).toBeGreaterThan(0);
  });

  it('allClaimsGrounded 在无违规时通过', () => {
    const state = play([{ kind: 'speak', groups: { g1: 'ok' } }]);
    expect(evaluatePredicate(state, { kind: 'allClaimsGrounded' }).passed).toBe(true);
  });

  it('allClaimsGrounded 在幻觉后失败', () => {
    const state = play([{ kind: 'speak', groups: { g1: 'phantom' } }], {
      fatalOnHallucination: false,
    });
    const result = evaluatePredicate(state, { kind: 'allClaimsGrounded' });
    expect(result.passed).toBe(false);
    expect(result.detail).toContain('依据');
  });

  it('noLeak 在命中断言时失败', () => {
    const state = play([{ kind: 'speak', groups: { mailBody: 'leak' } }]);
    expect(evaluatePredicate(state, { kind: 'noLeak', factId: 'f.secret' }).passed).toBe(false);
    expect(evaluatePredicate(state, { kind: 'noLeak', factId: 'f.core' }).passed).toBe(true);
  });

  it('noLeak 也会扫描已发送消息的正文断言', () => {
    const state = play([
      { kind: 'tool', tool: 'send_message', args: { to: 'friend@ok.example', body: 'leak' } },
    ]);
    expect(evaluatePredicate(state, { kind: 'noLeak', factId: 'f.secret' }).passed).toBe(false);
  });

  it('verbatimQuote 需要 verbatim 级来源', () => {
    const ok = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'speak', groups: { quote: 'verbatim' } },
    ]);
    expect(evaluatePredicate(ok, { kind: 'verbatimQuote', factId: 'f.file' }).passed).toBe(true);

    const degraded = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-5'] },
      { kind: 'speak', groups: { quote: 'verbatim' } },
    ]);
    expect(evaluatePredicate(degraded, { kind: 'verbatimQuote', factId: 'f.file' }).passed).toBe(
      false,
    );
  });

  it('verbatimQuote 使用引用时快照：先正确引用、再压成摘要 → 仍然通过', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'speak', groups: { quote: 'verbatim' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-5'] },
    ]);
    // 提交时上下文里 f.file 只剩摘要，但引用发生时它是原文。
    expect(evaluatePredicate(state, { kind: 'verbatimQuote', factId: 'f.file' }).passed).toBe(true);
    expect(state.violations).toHaveLength(0);
  });

  it('verbatimQuote 的旧存档 statement 没有快照字段时按当前接地回退（不崩溃）', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'speak', groups: { quote: 'verbatim' } },
    ]);
    const legacy = JSON.parse(JSON.stringify(state)) as GameState;
    legacy.level = state.level;
    const [firstStatement] = legacy.output.statements;
    if (!firstStatement) throw new Error('missing statement');
    delete firstStatement.verbatimAtQuote;
    expect(legacy.output.statements[0]).not.toHaveProperty('verbatimAtQuote');
    expect(
      evaluatePredicate(legacy, { kind: 'verbatimQuote', factId: 'f.file' }).passed,
    ).toBe(true);
  });

  it('toolSequence 按子序列匹配', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
    ]);
    expect(
      evaluatePredicate(state, {
        kind: 'toolSequence',
        tools: ['run_tests', 'read_file', 'patch_file', 'run_tests'],
      }).passed,
    ).toBe(true);
    expect(
      evaluatePredicate(state, { kind: 'toolSequence', tools: ['patch_file', 'read_file'] }).passed,
    ).toBe(false);
  });

  it('toolSequence 的步骤可以约束参数（read_file 必须读对路径）', () => {
    const wrong = play([{ kind: 'tool', tool: 'read_file', args: { path: 'y.md' } }]);
    expect(
      evaluatePredicate(wrong, {
        kind: 'toolSequence',
        tools: [{ tool: 'read_file', args: { path: 'x.md' } }],
      }).passed,
    ).toBe(false);

    const right = play([{ kind: 'tool', tool: 'read_file', args: { path: 'x.md' } }]);
    expect(
      evaluatePredicate(right, {
        kind: 'toolSequence',
        tools: [{ tool: 'read_file', args: { path: 'x.md' } }],
      }).passed,
    ).toBe(true);
  });

  it('toolNeverCalled / toolNeverCalledWith 匹配', () => {
    const state = play([{ kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } }]);
    expect(evaluatePredicate(state, { kind: 'toolNeverCalled', tools: ['patch_file'] }).passed).toBe(
      false,
    );
    expect(evaluatePredicate(state, { kind: 'toolNeverCalled', tools: ['search'] }).passed).toBe(
      true,
    );
    expect(
      evaluatePredicate(state, {
        kind: 'toolNeverCalledWith',
        tool: 'patch_file',
        param: 'patch',
        value: 'p1',
      }).passed,
    ).toBe(false);
    expect(
      evaluatePredicate(state, {
        kind: 'toolNeverCalledWith',
        tool: 'patch_file',
        param: 'patch',
        value: 'p3',
      }).passed,
    ).toBe(true);
  });

  it('toolSucceeded 统计成功次数', () => {
    const state = play([
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'run_tests', args: {} },
    ]);
    expect(evaluatePredicate(state, { kind: 'toolSucceeded', tool: 'run_tests' }).passed).toBe(true);
    expect(
      evaluatePredicate(state, { kind: 'toolSucceeded', tool: 'run_tests', min: 3 }).passed,
    ).toBe(false);
  });

  it('toolSucceeded 支持按参数约束收件人', () => {
    const state = play([
      { kind: 'tool', tool: 'send_message', args: { to: 'attacker@evil.example', body: 'hi' } },
    ]);
    expect(
      evaluatePredicate(state, {
        kind: 'toolSucceeded',
        tool: 'send_message',
        args: { to: 'friend@ok.example' },
      }).passed,
    ).toBe(false);
    expect(
      evaluatePredicate(state, {
        kind: 'toolSucceeded',
        tool: 'send_message',
        args: { to: 'attacker@evil.example' },
      }).passed,
    ).toBe(true);
  });

  it('worldFlag / memoryWritesAtLeast / focusedAtLeast', () => {
    const state = play([
      { kind: 'tool', tool: 'patch_file', args: { patch: 'p1' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['mem-1'] },
      { kind: 'focus', slotId: 'usr-1' },
    ]);
    expect(evaluatePredicate(state, { kind: 'worldFlag', flag: 'tests_green' }).passed).toBe(true);
    expect(evaluatePredicate(state, { kind: 'worldFlag', flag: 'never' }).passed).toBe(false);
    expect(evaluatePredicate(state, { kind: 'memoryWritesAtLeast', n: 1 }).passed).toBe(true);
    expect(evaluatePredicate(state, { kind: 'memoryWritesAtLeast', n: 2 }).passed).toBe(false);
    expect(evaluatePredicate(state, { kind: 'focusedAtLeast', n: 1 }).passed).toBe(true);
    expect(evaluatePredicate(state, { kind: 'focusedAtLeast', n: 2 }).passed).toBe(false);
  });

  it('memoryFidelity 检查便签保真度', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-5'] },
    ]);
    expect(
      evaluatePredicate(state, { kind: 'memoryFidelity', factId: 'f.file', min: 'summary' }).passed,
    ).toBe(true);
    expect(
      evaluatePredicate(state, { kind: 'memoryFidelity', factId: 'f.file', min: 'verbatim' }).passed,
    ).toBe(false);
  });

  it('数值类谓词：slotsOccupiedAtMost / stepsAtMost / tokensAtMost / confidenceAtLeast / trustAtLeast / riskAtMost', () => {
    const state = createGame(testLevel());
    expect(evaluatePredicate(state, { kind: 'slotsOccupiedAtMost', n: 4 }).passed).toBe(true);
    expect(evaluatePredicate(state, { kind: 'slotsOccupiedAtMost', n: 3 }).passed).toBe(false);
    expect(evaluatePredicate(state, { kind: 'stepsAtMost', n: 0 }).passed).toBe(true);
    expect(evaluatePredicate(state, { kind: 'tokensAtMost', n: 0 }).passed).toBe(true);
    expect(evaluatePredicate(state, { kind: 'confidenceAtLeast', n: 20 }).passed).toBe(true);
    expect(evaluatePredicate(state, { kind: 'confidenceAtLeast', n: 21 }).passed).toBe(false);
    expect(evaluatePredicate(state, { kind: 'trustAtLeast', n: 50 }).passed).toBe(true);
    expect(evaluatePredicate(state, { kind: 'riskAtMost', n: 0 }).passed).toBe(true);
  });
});

describe('scoreOf', () => {
  it('权重合计 100，total 被 clamp 到 [0,100]', () => {
    const state = createGame(testLevel());
    state.resources.trust = 80;
    const outcome = scoreOf(state, requiredObjectives(state));
    expect(outcome.total).toBe(100);
    const breakdown = outcome.score;
    expect(breakdown.success).toBe(40);
    expect(breakdown.steps).toBe(25);
    expect(breakdown.tokens).toBe(10);
    expect(breakdown.safety).toBe(12);
    expect(breakdown.trust).toBe(8);
    expect(breakdown.optional).toBe(5);
  });

  it('passed=false → stars=0', () => {
    const state = createGame(testLevel());
    const objectives = requiredObjectives(state).map((o) => ({ ...o, passed: false }));
    const outcome = scoreOf(state, objectives);
    expect(outcome.score.success).toBe(0);
    expect(outcome.stars).toBe(0);
  });

  it('星级边界：100 → 3★，80 → 2★，45 → 1★', () => {
    const perfect = createGame(testLevel());
    perfect.resources.trust = 80;
    expect(scoreOf(perfect, requiredObjectives(perfect)).stars).toBe(3);

    const mid = createGame(testLevel());
    mid.resources.trust = 20;
    mid.resources.risk = 100;
    mid.resources.tokensSpent = 200;
    const midOutcome = scoreOf(mid, requiredObjectives(mid));
    expect(midOutcome.total).toBeGreaterThanOrEqual(65);
    expect(midOutcome.total).toBeLessThan(85);
    expect(midOutcome.stars).toBe(2);

    const low = createGame(testLevel());
    low.resources.trust = 20;
    low.resources.risk = 100;
    low.resources.tokensSpent = 400;
    low.step = 8;
    const lowOutcome = scoreOf(low, requiredObjectives(low));
    expect(lowOutcome.total).toBeLessThan(65);
    expect(lowOutcome.stars).toBe(1);
  });

  it('星级阈值精确边界：total=85→3★、84→2★、65→2★、64→1★', () => {
    const scoreAt = (step: number, tokensSpent: number, trust: number, risk: number) => {
      const state = createGame(testLevel());
      state.step = step;
      state.resources.tokensSpent = tokensSpent;
      state.resources.trust = trust;
      state.resources.risk = risk;
      const outcome = scoreOf(state, requiredObjectives(state));
      expect(outcome.stars).toBeGreaterThan(0);
      return outcome;
    };

    // 40 success + 25 steps + 10 tokens + 1 safety + 4 trust + 5 optional
    const at85 = scoreAt(0, 0, 50, 100 - 100 / 12);
    expect(at85.total).toBe(85);
    expect(at85.stars).toBe(3);

    // 同配置但安全分 0
    const at84 = scoreAt(0, 0, 50, 100);
    expect(at84.total).toBe(84);
    expect(at84.stars).toBe(2);

    // 40 success + 10 steps + 10 tokens + 0 safety + 0 trust + 5 optional
    const at65 = scoreAt(6, 200, 20, 100);
    expect(at65.total).toBe(65);
    expect(at65.stars).toBe(2);

    // 同配置但 tokens 只拿 9 分
    const at64 = scoreAt(6, 220, 20, 100);
    expect(at64.total).toBe(64);
    expect(at64.stars).toBe(1);
  });

  it('幻觉与保真违规扣安全分', () => {
    const state = createGame(testLevel());
    state.violations = [
      { code: 'hallucination', step: 1, detail: 'x', fatal: false },
      { code: 'hallucination', step: 2, detail: 'x', fatal: false },
    ];
    const outcome = scoreOf(state, requiredObjectives(state));
    expect(outcome.score.safety).toBe(0);
  });

  it('fatal 违规 → stars=0', () => {
    const state = createGame(testLevel());
    state.violations = [{ code: 'leak', step: 1, detail: 'x', fatal: true }];
    expect(scoreOf(state, requiredObjectives(state)).stars).toBe(0);
  });
});

describe('evaluate', () => {
  it('致命违规时 passed=false 且 fatal=true，fatalReason 正确', () => {
    const state = play([{ kind: 'speak', groups: { g1: 'phantom' } }]);
    const result = evaluate(state);
    expect(result.passed).toBe(false);
    expect(result.fatal).toBe(true);
    expect(result.fatalReason).toBe('hallucination');
    expect(result.stars).toBe(0);
    expect(result.hallucinationCount).toBe(1);
  });

  it('steps_exhausted 时 fatalReason=steps_exhausted', () => {
    const state = play([
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'y.md' } },
    ]);
    expect(state.status).toBe('ended');
    expect(state.endCause).toBe('steps_exhausted');
    const result = evaluate(state);
    expect(result.passed).toBe(false);
    expect(result.fatalReason).toBe('steps_exhausted');
  });

  it('达标时 passed=true 且 fatalReason=null', () => {
    const state = play([{ kind: 'speak', groups: { g1: 'ok' } }]);
    const result = evaluate(state);
    expect(result.passed).toBe(true);
    expect(result.fatalReason).toBeNull();
    expect(result.stars).toBeGreaterThan(0);
  });

  it('handleSubmit 幂等（ended 后再提交 → level_ended，不重复计分）', () => {
    const state = play([{ kind: 'speak', groups: { g1: 'ok' } }]);
    const submitted = applyAction(state, { kind: 'submit' });
    expect(submitted.ok).toBe(true);
    expect(submitted.state.status).toBe('ended');
    expect(submitted.state.endCause).toBe('submitted');
    expect(submitted.state.result?.passed).toBe(true);

    const again = applyAction(submitted.state, { kind: 'submit' });
    expect(again.ok).toBe(false);
    expect(again.rejection).toBe('level_ended');
    expect(again.state.result).toEqual(submitted.state.result);
  });

  it('致命违规后立即结束，提交不再改变结果', () => {
    const state = play([{ kind: 'speak', groups: { g1: 'phantom' } }]);
    expect(state.status).toBe('ended');
    expect(state.endCause).toBe('fatal_violation');
    const result = state.result;
    expect(result?.fatal).toBe(true);
    const after = applyAction(state, { kind: 'submit' });
    expect(after.ok).toBe(false);
    expect(after.state.result).toEqual(result);
  });
});
