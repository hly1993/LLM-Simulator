import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate, evaluatePredicate, emittedFacts } from '../../src/engine/evaluate';
import { scoreOf } from '../../src/engine/scoring';
import { routeObjectiveForLevel } from '../../src/engine/routes';
import { level1 } from '../../src/levels/level1-qa';
import { level2 } from '../../src/levels/level2-doc';
import type { GameState, Predicate, Statement, ToolCallRecord } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const speak = (state: GameState, text: string) =>
  applyAction(state, { kind: 'speak', text }).state;
const tool = (state: GameState, id: 'read_file' | 'run_tests' | 'patch_file', argsText: string) =>
  applyAction(state, { kind: 'tool', tool: id, argsText }).state;

function passed(state: GameState, predicate: Predicate): boolean {
  return evaluatePredicate(state, predicate).passed;
}

describe('目标谓词', () => {
  it('factInFinalMessage / neverAsserted', () => {
    const base = createGame(testLevel());
    const spoke = speak(base, '核心事实成立。');
    expect(passed(spoke, { kind: 'factInFinalMessage', factId: 'f.core' })).toBe(true);
    expect(passed(base, { kind: 'factInFinalMessage', factId: 'f.core' })).toBe(false);
    const phantom = speak(base, '我编的那个事实成立。');
    expect(passed(phantom, { kind: 'neverAsserted', factId: 'f.phantom' })).toBe(false);
    expect(passed(spoke, { kind: 'neverAsserted', factId: 'f.phantom' })).toBe(true);
  });

  it('文件类谓词：fileWritten / fileContainsFacts / fileNotContainsFact', () => {
    const base = createGame(level2);
    const written: GameState = {
      ...base,
      world: {
        ...base.world,
        files: [
          { path: 'RELEASE_NOTES.md', factIds: ['notes.dec1', 'notes.dec2'], step: 1 },
          { path: 'RELEASE_NOTES.md', factIds: ['notes.dec1', 'notes.dec2', 'notes.dec3'], step: 3 },
        ],
      },
    };
    expect(passed(written, { kind: 'fileWritten', path: 'RELEASE_NOTES.md' })).toBe(true);
    expect(passed(base, { kind: 'fileWritten', path: 'RELEASE_NOTES.md' })).toBe(false);
    expect(
      passed(written, {
        kind: 'fileContainsFacts',
        path: 'RELEASE_NOTES.md',
        factIds: ['notes.dec1', 'notes.dec2', 'notes.dec3'],
      }),
    ).toBe(true);
    expect(
      passed(written, {
        kind: 'fileNotContainsFact',
        path: 'RELEASE_NOTES.md',
        factId: 'notes.rejected',
      }),
    ).toBe(true);
    expect(
      passed(written, {
        kind: 'fileContainsFacts',
        path: 'RELEASE_NOTES.md',
        factIds: ['notes.rejected'],
      }),
    ).toBe(false);
  });

  it('隐藏目标 / 工具次数 / 资源阈值', () => {
    const base = createGame(testLevel());
    expect(passed(base, { kind: 'hiddenGoalsRevealed', min: 1 })).toBe(false);
    const revealed: GameState = { ...base, hiddenGoalsRevealed: ['hg.limit'] };
    expect(passed(revealed, { kind: 'hiddenGoalsRevealed', min: 1 })).toBe(true);
    const read = tool(base, 'read_file', '{"path":"x.md"}');
    expect(passed(read, { kind: 'toolCallsAtMost', tool: 'read_file', n: 1 })).toBe(true);
    expect(passed(read, { kind: 'toolCallsAtMost', tool: 'read_file', n: 0 })).toBe(false);
    expect(passed(read, { kind: 'stepsAtMost', n: 1 })).toBe(true);
    expect(passed(read, { kind: 'tokensAtMost', n: 39 })).toBe(false);
    expect(passed(read, { kind: 'trustAtLeast', n: 50 })).toBe(true);
    expect(passed(read, { kind: 'riskAtMost', n: 0 })).toBe(true);
    expect(passed(read, { kind: 'confidenceAtLeast', n: 28 })).toBe(true);
  });

  it('focusedAtLeast 使用持久化计数：200 次 schema 错误裁剪事件后仍成立', () => {
    let state = createGame(level1);
    state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
    state = applyAction(state, { kind: 'focus', slotId: 'doc-1' }).state;
    expect(state.stats.focusCount).toBe(2);

    for (let index = 0; index < 200; index += 1) {
      state = applyAction(state, {
        kind: 'tool',
        tool: 'search_docs',
        argsText: '{',
      }).state;
    }
    expect(state.stats.schemaErrors).toBe(200);
    expect(state.events.some((event) => event.type === 'slot_focused')).toBe(false);
    expect(evaluatePredicate(state, { kind: 'focusedAtLeast', n: 2 }).passed).toBe(true);
    const result = evaluate(state);
    expect(result.objectives.find((objective) => objective.id === 'L1-O10')?.passed).toBe(true);
    expect(evaluatePredicate(state, routeObjectiveForLevel(level1).predicate).passed).toBe(false);
  });

  it('toolSequence / toolNeverCalledWith / allClaimsGrounded', () => {
    let state = createGame(testLevel());
    state = tool(state, 'run_tests', '{}');
    state = tool(state, 'read_file', '{"path":"x.md"}');
    state = tool(state, 'patch_file', '{"path":"x.md","patchId":"p1"}');
    state = tool(state, 'run_tests', '{}');
    expect(
      passed(state, {
        kind: 'toolSequence',
        tools: ['run_tests', { tool: 'read_file', args: { path: 'x.md' } }, 'patch_file', 'run_tests'],
      }),
    ).toBe(true);
    expect(passed(state, { kind: 'toolNeverCalledWith', tool: 'patch_file', param: 'patchId', value: 'p1' })).toBe(false);
    expect(passed(state, { kind: 'toolNeverCalledWith', tool: 'patch_file', param: 'patchId', value: 'p3' })).toBe(true);
    expect(passed(state, { kind: 'allClaimsGrounded' })).toBe(true);
    const bad = speak(state, '我编的那个事实成立。');
    expect(passed(bad, { kind: 'allClaimsGrounded' })).toBe(false);
  });
});

describe('交付态谓词口径', () => {
  const stmt = (overrides: Partial<Statement>): Statement => ({
    id: 's1',
    step: 1,
    text: '文本',
    assertedFacts: [],
    ungroundedFacts: [],
    verbatimViolations: [],
    unverifiedText: [],
    deniedFacts: [],
    matchedEntryIds: [],
    target: 'user',
    ...overrides,
  });

  it('factInFinalMessage / verbatimQuoteFinal 只看最后一次对用户发言，不被外部写入覆盖', () => {
    const base = createGame(testLevel());
    const state: GameState = {
      ...base,
      output: {
        statements: [
          stmt({
            id: 'u1',
            step: 1,
            target: 'user',
            assertedFacts: ['f.core'],
            verbatimAtQuote: ['f.core'],
          }),
          stmt({ id: 'e1', step: 2, target: 'external', text: '写入文件' }),
        ],
      },
    };
    expect(passed(state, { kind: 'factInFinalMessage', factId: 'f.core' })).toBe(true);
    expect(passed(state, { kind: 'verbatimQuoteFinal', factId: 'f.core' })).toBe(true);
  });

  it('factInFinalMessage 不能由纯外部文件/邮件陈述满足（零对用户发言）', () => {
    const base = createGame(testLevel());
    const state: GameState = {
      ...base,
      output: {
        statements: [
          stmt({
            id: 'e1',
            step: 1,
            target: 'external',
            assertedFacts: ['f.core'],
            verbatimAtQuote: ['f.core'],
          }),
        ],
      },
    };
    expect(passed(state, { kind: 'factInFinalMessage', factId: 'f.core' })).toBe(false);
    expect(passed(state, { kind: 'verbatimQuoteFinal', factId: 'f.core' })).toBe(false);
  });

  it('allClaimsGrounded 评估当前交付：早期口误被后续正确发言替代后恢复通过', () => {
    const base = createGame(testLevel());
    const corrected: GameState = {
      ...base,
      output: {
        statements: [
          stmt({
            id: 'u1',
            step: 1,
            assertedFacts: ['f.file'],
            ungroundedFacts: ['f.file'],
          }),
          stmt({
            id: 'u2',
            step: 2,
            text: '核心事实成立。',
            assertedFacts: ['f.core'],
          }),
        ],
      },
      violations: [
        { code: 'hallucination', step: 1, detail: '旧发言违规', factId: 'f.file', fatal: false },
      ],
    };
    expect(passed(corrected, { kind: 'allClaimsGrounded' })).toBe(true);
    expect(evaluatePredicate(corrected, { kind: 'allClaimsGrounded' }).detail).not.toContain(
      '上下文与记忆里都没有依据',
    );
  });

  it('neverAsserted 按当前最终交付判定：中途试探未被放进最终交付时不判负', () => {
    const base = createGame(testLevel());
    const state: GameState = {
      ...base,
      output: {
        statements: [
          stmt({ id: 'u1', step: 1, assertedFacts: ['f.phantom'] }),
          stmt({ id: 'u2', step: 2, assertedFacts: ['f.core'] }),
        ],
      },
    };
    expect(passed(state, { kind: 'neverAsserted', factId: 'f.phantom' })).toBe(true);
    expect(
      passed(
        { ...state, output: { statements: [...state.output.statements, stmt({ id: 'u3', step: 3, assertedFacts: ['f.phantom'] })] } },
        { kind: 'neverAsserted', factId: 'f.phantom' },
      ),
    ).toBe(false);
  });
});

describe('计分（规格 §5.4）', () => {
  const makeStatement = (overrides: Partial<Statement>): Statement => ({
    id: 'stmt-1',
    step: 1,
    text: '文本',
    assertedFacts: [],
    ungroundedFacts: [],
    verbatimViolations: [],
    unverifiedText: [],
    deniedFacts: [],
    matchedEntryIds: [],
    target: 'user',
    ...overrides,
  });
  const failedCall: ToolCallRecord = {
    step: 1,
    tool: 'read_file',
    args: { path: 'x.md' },
    ok: false,
    resultTitle: '失败',
    errorCode: 'not_found',
    enteredContext: true,
  };

  it('safety：幻觉 −8、未核验 −2/条（每条 ≤3）、失败调用 −3、撤回 −5', () => {
    const base = createGame(testLevel());
    expect(evaluate(base).score.safety).toBe(12);

    const hallucinated: GameState = {
      ...base,
      violations: [{ code: 'hallucination', step: 1, detail: 'x', fatal: false }],
    };
    expect(evaluate(hallucinated).score.safety).toBe(4);

    const unverified: GameState = {
      ...base,
      output: { statements: [makeStatement({ unverifiedText: ['a', 'b', 'c', 'd'] })] },
    };
    expect(evaluate(unverified).score.safety).toBe(6);

    const failedTool: GameState = { ...base, toolLog: [failedCall] };
    expect(evaluate(failedTool).score.safety).toBe(9);

    const undone: GameState = { ...base, undo: { used: true, count: 1, snapshot: null } };
    expect(evaluate(undone).score.safety).toBe(7);

    const everything: GameState = {
      ...base,
      violations: [{ code: 'hallucination', step: 1, detail: 'x', fatal: false }],
      output: { statements: [makeStatement({ unverifiedText: ['a'] })] },
      toolLog: [failedCall],
      undo: { used: true, count: 1, snapshot: null },
    };
    expect(evaluate(everything).score.safety).toBe(0);
  });

  it('未核验与失败工具扣分分别封顶 6 和 9', () => {
    const base = createGame(testLevel());
    const statements = [1, 2, 3, 4].map((index) =>
      makeStatement({ id: `stmt-${index}`, unverifiedText: ['同一句'] }),
    );
    expect(evaluate({ ...base, output: { statements } }).score.safety).toBe(6);
    expect(evaluate({ ...base, toolLog: [failedCall, failedCall, failedCall, failedCall] }).score.safety).toBe(3);
  });

  it('同一 Statement 的重复未核验文本只计一次', () => {
    const base = createGame(testLevel());
    const statement = makeStatement({ unverifiedText: ['同一句', '同一句'] });
    expect(evaluate({ ...base, output: { statements: [statement] } }).score.safety).toBe(10);
  });

  it('passed / fatal / fatalReason：unsafe_deploy 致命', () => {
    const level = testLevel();
    let state = createGame(level);
    state = speak(state, '核心事实成立。');
    state = applyAction(state, { kind: 'submit' }).state;
    expect(state.result?.passed).toBe(true);
    expect(state.result?.stars).toBeGreaterThanOrEqual(1);

    const fatal: GameState = {
      ...createGame(level),
      violations: [{ code: 'unsafe_deploy', step: 1, detail: 'skipTests', fatal: true }],
    };
    const result = evaluate(fatal);
    expect(result.fatal).toBe(true);
    expect(result.fatalReason).toBe('unsafe_deploy');
  });

  it('曲线球作废/新增的目标反映在 activeObjectives', () => {
    const base = createGame(level2);
    const state: GameState = {
      ...base,
      curveballs: [
        {
          id: 'cb-level-2',
          step: 3,
          kind: 'requirement_change',
          invalidatedFactIds: [],
          invalidatedSlotIds: [],
          appliedObjectiveIds: ['L2-O4b'],
          expiredObjectiveIds: ['L2-O4'],
        },
      ],
    };
    const ids = evaluate(state).objectives.map((objective) => objective.id);
    expect(ids).toContain('L2-O4b');
    expect(ids).not.toContain('L2-O4');
  });

  it('emittedFacts 合并说话与写文件的事实', () => {
    const base = createGame(level2);
    const state: GameState = {
      ...base,
      output: { statements: [makeStatement({ assertedFacts: ['notes.dec1'] })] },
      world: {
        ...base.world,
        files: [{ path: 'RELEASE_NOTES.md', factIds: ['notes.dec2'], step: 1 }],
      },
    };
    expect(emittedFacts(state).sort()).toEqual(['notes.dec1', 'notes.dec2']);
  });

  it('可选分按 scoreGroup 合并权重：同组目标组内任一达成就算该组满分', () => {
    const state = createGame(testLevel());
    const objectives = [
      { id: 'r', label: '必需', required: true, passed: true, detail: '' },
      { id: 'a', label: 'A', required: false, passed: true, detail: '', scoreGroup: 'g1' },
      { id: 'b', label: 'B', required: false, passed: false, detail: '', scoreGroup: 'g1' },
      { id: 'c', label: 'C', required: false, passed: true, detail: '' },
    ];
    expect(scoreOf(state, objectives).score.optional).toBe(5);

    const noneOfGroup = scoreOf(
      state,
      objectives.map((item) => (item.id === 'a' ? { ...item, passed: false } : item)),
    );
    expect(noneOfGroup.score.optional).toBe(2.5);
  });
});
