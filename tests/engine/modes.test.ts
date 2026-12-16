import { applyActionAndWorld, createGame } from '../../src/engine/engine';
import { validateLevel } from '../../src/engine/levelValidation';
import { createDrillLevel, dailySeed, DRILL_SCENARIOS } from '../../src/engine/modes';
import { activeObjectives } from '../../src/engine/objectives';
import { LEVELS } from '../../src/levels';
import { level5 } from '../../src/levels/level5-delivery';

describe('每日与专家模式', () => {
  it('同一天 seed 确定，日期变化 seed 变化', () => {
    expect(dailySeed(new Date('2026-12-14T23:30:00'))).toBe(20261214);
    expect(dailySeed(new Date('2026-12-15T00:30:00'))).not.toBe(dailySeed(new Date('2026-12-14T23:30:00')));
  });

  it('专家模式不再压到 6 格（沿用玩家属性容量）且禁用撤回', () => {
    const state = createGame(level5, { expert: true });
    expect(state.context.capacity).toBe(level5.capacity);
    expect(state.context.capacity).not.toBe(6);
    expect(state.context.slots.length).toBeLessThanOrEqual(level5.capacity);
    expect(state.context.slots.length).toBeGreaterThan(6);
    expect(state.undo.used).toBe(true);
  });
});

describe('短局训练', () => {
  it.each(DRILL_SCENARIOS)('%s 有可完成目标和 2–3 分钟预算', (scenario) => {
    const level = createDrillLevel(LEVELS, scenario);
    expect(level.estimatedMinutes).toEqual([2, 3]);
    expect(level.resources.maxSteps).toBeGreaterThanOrEqual(5);
    expect(level.objectives.some((objective) => objective.required)).toBe(true);
    expect(validateLevel(level)).toEqual([]);
  });

  it('过期依据训练要求识别旧比例且不作废新依据', () => {
    const level = createDrillLevel(LEVELS, 'stale');
    expect(level.id).toBe('level-6');
    expect(level.objectives.map((objective) => objective.predicate.kind)).toContain('neverAsserted');
    expect(level.objectives.map((objective) => objective.predicate.kind)).toContain('factInFinalMessage');
  });

  it('eviction 短训不继承 L2 的额外目标，曲线球触发后只保留短训目标与路线', () => {
    const level = createDrillLevel(LEVELS, 'eviction');
    expect(level.curveball?.extraObjectives ?? []).toEqual([]);
    expect(level.curveball?.expireObjectiveIds).toEqual(['DRILL-EVICTION-O3']);
    expect(level.objectives.map((objective) => objective.id)).not.toContain('L2-O4b');
    expect(level.objectives.map((objective) => objective.id)).not.toContain('L2-O4c');

    let state = createGame(level);
    const think = { kind: 'think' as const, target: { topic: 'plan' as const } };
    for (let index = 0; index < 3; index += 1) {
      state = applyActionAndWorld(state, think).state;
    }
    expect(state.curveballs).toHaveLength(1);

    const active = activeObjectives(state).map((objective) => objective.id);
    expect(active).toEqual(
      expect.arrayContaining(['DRILL-EVICTION-O1', 'DRILL-EVICTION-O2', 'level-2-ROUTE']),
    );
    expect(active).not.toContain('DRILL-EVICTION-O3');
    expect(active.filter((id) => id.startsWith('L2-'))).toEqual([]);
    expect(active.filter((id) => id.startsWith('DRILL-'))).toEqual([
      'DRILL-EVICTION-O1',
      'DRILL-EVICTION-O2',
    ]);
  });
});
