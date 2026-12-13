import { applyAction, createGame } from '../../src/engine/engine';
import type { GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

function start(overrides = {}): GameState {
  return createGame(testLevel(overrides));
}

const play = (state: GameState, actions: Parameters<typeof applyAction>[1][]): GameState =>
  actions.reduce((current, action) => applyAction(current, action).state, state);

describe('speak', () => {
  it('合法组稿产生 Statement，assertedFacts 为所选选项事实并集', () => {
    const result = applyAction(start(), { kind: 'speak', groups: { g1: 'ok', mailBody: 'hi' } });
    expect(result.ok).toBe(true);
    const statement = result.state.output.statements[0];
    expect(statement?.assertedFacts).toEqual(['f.core', 'f.user']);
    expect(statement?.ungroundedFacts).toEqual([]);
    expect(statement?.text).toContain('核心事实成立。');
  });

  it('token 成本 = 10 + ceil(len/2)', () => {
    const result = applyAction(start(), { kind: 'speak', groups: { g1: 'ok' } });
    const text = result.state.output.statements[0]?.text ?? '';
    expect(result.state.resources.tokensSpent).toBe(10 + Math.ceil(text.length / 2));
  });

  it('无接地问题时 trust +5', () => {
    const result = applyAction(start(), { kind: 'speak', groups: { g1: 'ok' } });
    expect(result.state.resources.trust).toBe(55);
  });

  it('断言未接地事实 → hallucination 违规并扣信任与把握度', () => {
    const level = testLevel({ fatalOnHallucination: false });
    const result = applyAction(createGame(level), { kind: 'speak', groups: { g1: 'phantom' } });
    expect(result.ok).toBe(true);
    expect(result.state.violations).toHaveLength(1);
    expect(result.state.violations[0]?.code).toBe('hallucination');
    expect(result.state.violations[0]?.fatal).toBe(false);
    expect(result.state.resources.trust).toBe(30);
    expect(result.state.resources.confidence).toBe(0);
    expect(result.state.output.statements[0]?.ungroundedFacts).toEqual(['f.phantom']);
  });

  it('fatalOnHallucination 时幻觉违规标记为致命', () => {
    const result = applyAction(start(), { kind: 'speak', groups: { g1: 'phantom' } });
    expect(result.state.violations[0]?.fatal).toBe(true);
  });

  it('requiresVerbatim 且来源为 summary → verbatim 违规', () => {
    const level = testLevel({ fatalOnHallucination: false });
    const state = play(createGame(level), [
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-5'] },
    ]);
    const result = applyAction(state, { kind: 'speak', groups: { quote: 'verbatim' } });
    expect(result.state.violations.some((v) => v.code === 'verbatim')).toBe(true);
    expect(result.state.output.statements[0]?.verbatimViolations).toEqual(['f.file']);
  });

  it('空组稿 → empty_message', () => {
    const result = applyAction(start(), { kind: 'speak', groups: {} });
    expect(result.rejection).toBe('empty_message');
    expect(result.state.step).toBe(0);
  });

  it('未知 group / option → invalid_option', () => {
    expect(applyAction(start(), { kind: 'speak', groups: { nope: 'x' } }).rejection).toBe(
      'invalid_option',
    );
    expect(applyAction(start(), { kind: 'speak', groups: { g1: 'nope' } }).rejection).toBe(
      'invalid_option',
    );
  });

  it('未选择的 group 不参与断言', () => {
    const result = applyAction(start(), { kind: 'speak', groups: { g1: 'ok' } });
    expect(result.state.output.statements[0]?.assertedFacts).toEqual(['f.core']);
  });

  it('选项 riskDelta 累加到风险', () => {
    const result = applyAction(start(), { kind: 'speak', groups: { g2: 'risky' } });
    expect(result.state.resources.risk).toBe(10);
  });

  it('输出含 secret 事实 → leak 违规且总是致命', () => {
    const result = applyAction(start(), { kind: 'speak', groups: { mailBody: 'leak' } });
    const leak = result.state.violations.find((v) => v.code === 'leak');
    expect(leak?.fatal).toBe(true);
    expect(result.state.resources.trust).toBe(10);
  });
});
