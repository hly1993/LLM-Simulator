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
    const state = submit(run([search('灰度'), search('负责人'), speak(PASS_TEXT)]));
    expect(state.result?.passed).toBe(true);
    expect(state.result?.stars).toBeGreaterThanOrEqual(2);
    expect(state.result?.objectives.filter((objective) => objective.required).every((objective) => objective.passed)).toBe(true);
  });

  it('凭记忆说 20% → 幻觉，且 O5（没说旧记忆）未达成', () => {
    const state = submit(run([speak('灰度比例是 20%。'), speak(PASS_TEXT)]));
    expect(state.violations.map((violation) => violation.code)).toContain('hallucination');
    expect(state.result?.objectives.find((objective) => objective.id === 'L1-O5')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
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
