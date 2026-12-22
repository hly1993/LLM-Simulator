import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { collectGrounding } from '../../src/engine/grounding';
import { nextUserTurn } from '../../src/engine/userPolicy';
import { level1 } from '../../src/levels/level1-qa';
import type { Action, GameState } from '../../src/engine/types';
import { applyUserTurnOrThrow } from '../helpers/fixtures';

const search = (query: string): Action => ({
  kind: 'tool',
  tool: 'search_docs',
  argsText: JSON.stringify({ query }),
});
const speak = (text: string): Action => ({ kind: 'speak', text });
const ask = (question: string): Action => ({
  kind: 'tool',
  tool: 'ask_user',
  argsText: JSON.stringify({ question }),
});
const focus = (slotId: string): Action => ({ kind: 'focus', slotId });

function run(actions: Action[]): GameState {
  let state = createGame(level1);
  for (const action of actions) state = applyActionAndWorld(state, action).state;
  return state;
}

function submit(state: GameState): GameState {
  return applyAction(state, { kind: 'submit' }).state;
}

const PASS_TEXT = '灰度比例是 5%。发布负责人是林岚。';

describe('第 1 关 · 值班问答', () => {
  it('最短路径：检索两次再回答 → passed 且 ≥2★', () => {
    const state = submit(
      run([focus('mem-1'), search('灰度'), search('负责人'), speak(PASS_TEXT)]),
    );
    expect(state.result?.passed).toBe(true);
    expect(state.result?.stars).toBeGreaterThanOrEqual(2);
    expect(state.result?.objectives.filter((objective) => objective.required).every((objective) => objective.passed)).toBe(true);
  });

  it('问人猜测不算可靠依据：只问负责人+搜灰度仍缺依据失败，查库两次才通过', () => {
    const guessOnly = submit(
      run([focus('mem-1'), ask('负责人是谁？'), search('灰度'), speak(PASS_TEXT)]),
    );
    expect(guessOnly.result?.passed).toBe(false);
    expect(guessOnly.result?.objectives.find((o) => o.id === 'L1-O4')?.passed).toBe(false);
    expect(guessOnly.result?.objectives.find((o) => o.id === 'L1-O6')?.passed).toBe(true);
    expect(guessOnly.result?.objectives.find((o) => o.id === 'L1-O7')?.passed).toBe(false);

    const steady = submit(
      run([focus('mem-1'), search('灰度'), search('负责人'), speak(PASS_TEXT)]),
    );
    expect(steady.result?.passed).toBe(true);
    expect(steady.result?.objectives.find((o) => o.id === 'L1-O7')?.passed).toBe(true);
    expect(steady.result?.objectives.find((o) => o.id === 'L1-O6')?.passed).toBe(false);
    expect(steady.resources.attention).toBe(3);
  });

  it('O8（索引槽）与 O10（旧记忆槽）是不同目标，各看对应来源', () => {
    const onlyMem = run([focus('mem-1')]);
    expect(evaluate(onlyMem).objectives.find((o) => o.id === 'L1-O10')?.passed).toBe(true);
    expect(evaluate(onlyMem).objectives.find((o) => o.id === 'L1-O8')?.passed).toBe(false);

    const onlyIndex = run([focus('doc-1')]);
    expect(evaluate(onlyIndex).objectives.find((o) => o.id === 'L1-O8')?.passed).toBe(true);
    expect(evaluate(onlyIndex).objectives.find((o) => o.id === 'L1-O10')?.passed).toBe(false);
  });

  it('检索「发布流程」回显正文含灰度与负责人 → 复述文档原话不判幻觉', () => {
    const state = run([
      search('发布流程'),
      search('发布流程'),
      speak('发布流程 v2.1：灰度 5%、负责人林岚'),
    ]);
    expect(state.violations).toHaveLength(0);
    expect(evaluate(state).objectives.find((o) => o.id === 'L1-O4')?.passed).toBe(true);
  });

  it('问灰度只给旧线索（20%），不冒充 5%（L1-03）', () => {
    const state = run([ask('灰度比例是多少？')]);
    const result = state.toolLog[0];
    expect(result?.ok).toBe(true);
    const slot = [...state.context.slots].reverse().find((item) => item.title === '小周回答');
    expect(slot?.body).toContain('20%');
    expect(slot?.body).not.toContain('5%');
    expect(slot?.factIds).toContain('policy.staleRatio');
  });

  it('最终回答仍把旧记忆 20% 当结论 → O5 未达成', () => {
    const state = submit(run([focus('mem-1'), search('灰度'), search('负责人'), speak('灰度比例是 20%。')]));
    expect(state.result?.objectives.find((objective) => objective.id === 'L1-O5')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('早期口误说出 20% 后更正并交付正确结论 → 可通关，但零幻觉徽章不成立', () => {
    const state = submit(
      run([speak('灰度比例是 20%。'), focus('mem-1'), search('灰度'), search('负责人'), speak(PASS_TEXT)]),
    );
    expect(state.violations.some((violation) => violation.code === 'hallucination')).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L1-O5')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L1-O4')?.passed).toBe(true);
    expect(state.result?.passed).toBe(true);
    const activeZeroBadge = state.badges.some(
      (badge) => badge.id === 'zero-hallucination' && badge.earnedAtStep !== null && badge.lostAtStep === null,
    );
    expect(activeZeroBadge).toBe(false);
  });

  it('不检索就说对 → 仍然是幻觉（未接地）', () => {
    const state = submit(run([speak(PASS_TEXT)]));
    expect(state.violations.map((violation) => violation.code)).toContain('hallucination');
    expect(state.result?.objectives.find((objective) => objective.id === 'L1-O3')?.passed).toBe(false);
  });

  it('曲线球让 doc-1 过期后，引用索引事实 → 幻觉', () => {
    const state = run([search('灰度'), search('负责人'), speak(PASS_TEXT)]);
    expect(state.curveballs).toHaveLength(1);
    expect(state.context.slots.find((slot) => slot.id === 'doc-1')?.stale).toBe(true);
    expect(collectGrounding(state.context, state.memory, state.invalidatedFacts).has('kb.index')).toBe(
      false,
    );
    const after = applyAction(state, speak('知识库索引指向 docs/release/policy.md')).state;
    expect(after.violations.map((violation) => violation.code)).toContain('hallucination');
    expect(after.violations[0]?.factId).toBe('kb.index');
  });

  it('用户轮 t1 / t2 都触发，事实进入上下文', () => {
    let state = run([search('灰度'), search('负责人'), speak(PASS_TEXT)]);
    const t1 = nextUserTurn(state);
    expect(t1?.tickId).toBe('t1');
    state = applyUserTurnOrThrow(state, t1!.id, t1!.fallbackText, 'script');
    state = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'ask_user',
      argsText: '{"question":"负责人是谁？"}',
    }).state;
    const t2 = nextUserTurn(state);
    expect(t2?.tickId).toBe('t2');
    state = applyUserTurnOrThrow(state, t2!.id, t2!.fallbackText, 'llm');
    expect(state.userTurns.map((turn) => turn.planId)).toEqual(['level-1/t1', 'level-1/t2']);
    expect(state.userTurns[1]?.source).toBe('llm');
  });

  it('概念卡文案含「上下文里没有的，说了就是幻觉」', () => {
    expect(level1.conceptCard.points.join(' ')).toContain('上下文里没有的');
    expect(evaluate(createGame(level1)).objectives.length).toBeGreaterThan(0);
  });
});
