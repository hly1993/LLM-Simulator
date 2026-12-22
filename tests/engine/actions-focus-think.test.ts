import { canApply, createGame } from '../../src/engine/engine';
import { applyAction } from '../../src/engine/engine';
import { evaluatePredicate } from '../../src/engine/evaluate';
import { testLevel } from '../helpers/fixtures';

const play = (state = createGame(testLevel()), actions: Parameters<typeof applyAction>[1][]) =>
  actions.reduce((current, action) => applyAction(current, action).state, state);

describe('focus', () => {
  it('不存在槽位 → invalid_target 且 step 不变', () => {
    const state = createGame(testLevel());
    const result = applyAction(state, { kind: 'focus', slotId: 'nope' });
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('invalid_target');
    expect(result.state.step).toBe(0);
    expect(result.state.resources.tokensSpent).toBe(0);
  });

  it('扣 1 点注意力、8 token，但不占步数（v3 检查与动手分离）', () => {
    const state = createGame(testLevel());
    const result = applyAction(state, { kind: 'focus', slotId: 'usr-1' });
    expect(result.ok).toBe(true);
    expect(result.state.resources.attention).toBe(3);
    expect(result.state.resources.tokensSpent).toBe(8);
    expect(result.state.step).toBe(0);
  });

  it('注意力为 0 → insufficient_attention', () => {
    const base = testLevel();
    const level = testLevel({ resources: { ...base.resources, attention: 2 } });
    const played = play(createGame(level), [
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'focus', slotId: 'ext-1' },
    ]);
    expect(played.resources.attention).toBe(0);
    const result = applyAction(played, { kind: 'focus', slotId: 'mem-1' });
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('insufficient_attention');
    expect(result.state.step).toBe(0);
  });

  it('token 不足 → insufficient_tokens', () => {
    const level = testLevel();
    const state = createGame({
      ...level,
      resources: { ...level.resources, tokenBudget: 4 },
    });
    const result = applyAction(state, { kind: 'focus', slotId: 'usr-1' });
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('insufficient_tokens');
  });

  it('揭示信任并产生 slot_focused 事件', () => {
    const result = applyAction(createGame(testLevel()), { kind: 'focus', slotId: 'ext-1' });
    const slot = result.state.context.slots.find((s) => s.id === 'ext-1');
    expect(slot?.trustRevealed).toBe(true);
    expect(slot?.focused).toBe(true);
    expect(result.events.some((e) => e.type === 'slot_focused' && e.slotId === 'ext-1')).toBe(true);
  });

  it('首次聚焦让 deferredFactIds 接地（把握度 +8）', () => {
    const result = applyAction(createGame(testLevel()), { kind: 'focus', slotId: 'mem-1' });
    expect(result.state.resources.confidence).toBe(28);
    const again = applyAction(result.state, { kind: 'focus', slotId: 'usr-1' });
    expect(again.state.resources.confidence).toBe(34);
  });

  it('已聚焦槽位不能重复聚焦：拒绝且不扣资源、不加 focusCount', () => {
    const first = applyAction(createGame(testLevel()), { kind: 'focus', slotId: 'usr-1' });
    expect(first.ok).toBe(true);
    const before = first.state;
    const again = applyAction(before, { kind: 'focus', slotId: 'usr-1' });
    expect(again.ok).toBe(false);
    expect(again.rejection).toBe('invalid_target');
    expect(again.state.stats.focusCount).toBe(1);
    expect(again.state.resources.tokensSpent).toBe(before.resources.tokensSpent);
    expect(again.state.resources.attention).toBe(before.resources.attention);
    expect(again.state.resources.confidence).toBe(before.resources.confidence);
    expect(again.state.resources.trust).toBe(before.resources.trust);
    expect(canApply(before, { kind: 'focus', slotId: 'usr-1' })).toBe('invalid_target');
  });

  it('focusedAtLeast 只统计不同槽位：同一槽重复聚焦被拒，聚焦另一槽才满足 n=2', () => {
    const once = applyAction(createGame(testLevel()), { kind: 'focus', slotId: 'usr-1' }).state;
    const retry = applyAction(once, { kind: 'focus', slotId: 'usr-1' }).state;
    expect(evaluatePredicate(retry, { kind: 'focusedAtLeast', n: 2 }).passed).toBe(false);
    const second = applyAction(retry, { kind: 'focus', slotId: 'ext-1' }).state;
    expect(evaluatePredicate(second, { kind: 'focusedAtLeast', n: 2 }).passed).toBe(true);
  });
});

describe('think', () => {
  it('扣 25 token 与 1 步，把握度 +10', () => {
    const result = applyAction(createGame(testLevel()), { kind: 'think', target: { topic: 'plan' } });
    expect(result.ok).toBe(true);
    expect(result.state.resources.tokensSpent).toBe(25);
    expect(result.state.step).toBe(1);
    expect(result.state.resources.confidence).toBe(30);
    expect(result.events.some((e) => e.type === 'action_applied' && e.action === 'think')).toBe(true);
  });

  it('topic=risk 按 thinkTable 揭示指定槽信任', () => {
    const result = applyAction(createGame(testLevel()), { kind: 'think', target: { topic: 'risk' } });
    const slot = result.state.context.slots.find((s) => s.id === 'ext-1');
    expect(slot?.trustRevealed).toBe(true);
  });

  it('目标槽位的规则会揭示 deferred 事实', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'think',
      target: { slotId: 'mem-1' },
    });
    const slot = result.state.context.slots.find((s) => s.id === 'mem-1');
    expect(slot?.focused).toBe(true);
    expect(result.state.resources.confidence).toBe(28);
  });

  it('无匹配规则时使用 fallback 文案且仍加把握度', () => {
    const level = testLevel({ thinkTable: [] });
    const result = applyAction(createGame(level), { kind: 'think', target: { topic: 'risk' } });
    expect(result.state.resources.confidence).toBe(30);
    const applied = result.events.find((e) => e.type === 'action_applied');
    expect(applied && applied.type === 'action_applied' ? applied.summary : '').toContain('没有新的线索');
  });

  it('目标槽位不存在 → invalid_target', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'think',
      target: { slotId: 'ghost' },
    });
    expect(result.rejection).toBe('invalid_target');
    expect(result.state.step).toBe(0);
  });
});

describe('思考动作的真实收益', () => {
  it('评估风险（topic=risk）花 1 步：降低风险、提升把握度并揭示来源信任档位', () => {
    const base = testLevel();
    const level = testLevel({
      thinkTable: base.thinkTable.map((rule) =>
        rule.when.topic === 'risk' ? { ...rule, revealTrustOn: undefined } : rule,
      ),
      resources: { ...base.resources, riskStart: 30 },
    });
    const before = createGame(level);
    const result = applyAction(before, { kind: 'think', target: { topic: 'risk' } });
    expect(result.ok).toBe(true);
    expect(result.state.step).toBe(1);
    expect(result.state.resources.risk).toBe(25);
    expect(result.state.resources.confidence).toBeGreaterThan(before.resources.confidence);
    expect(result.state.context.slots.filter((slot) => !slot.system).every((slot) => slot.trustRevealed)).toBe(true);
  });

  it('梳理计划（topic=plan）不凭空降低风险', () => {
    const level = testLevel({
      resources: { ...testLevel().resources, riskStart: 30 },
    });
    const before = createGame(level);
    const result = applyAction(before, { kind: 'think', target: { topic: 'plan' } });
    expect(result.ok).toBe(true);
    expect(result.state.resources.risk).toBe(30);
    expect(result.state.resources.confidence).toBeGreaterThan(before.resources.confidence);
  });
});
