import { applyAction, createGame } from '../../src/engine/engine';
import { activeObjectives } from '../../src/engine/objectives';
import { evaluatePredicate } from '../../src/engine/evaluate';
import { buildCoach } from '../../src/engine/coach';
import { routeObjectiveForLevel } from '../../src/engine/routes';
import { level1 } from '../../src/levels/level1-qa';
import { level5 } from '../../src/levels/level5-delivery';
import { buildPrepView } from '../../src/ui/workbench/adapter';
import {
  defaultProfile,
} from '../../src/features/player-profile/profile';
import { emptyProgress } from '../../src/storage/save';

describe('两难路线', () => {
  it('每关只有一个可选路线：需先达成全部必需目标，再高效或稳健任一达成', () => {
    const initial = createGame(level1);
    const route = routeObjectiveForLevel(level1);
    expect(route.required).toBe(false);
    expect(activeObjectives(initial).filter((objective) => objective.id === route.id)).toHaveLength(1);
    expect(evaluatePredicate(initial, route.predicate).passed).toBe(false);

    let efficient = applyAction(initial, { kind: 'focus', slotId: 'mem-1' }).state;
    for (const query of ['灰度', '负责人']) {
      efficient = applyAction(efficient, {
        kind: 'tool',
        tool: 'search_docs',
        argsText: JSON.stringify({ query }),
      }).state;
    }
    efficient = applyAction(efficient, {
      kind: 'speak',
      text: '灰度比例是 5%。发布负责人是林岚。',
    }).state;
    expect(evaluatePredicate(efficient, route.predicate).passed).toBe(true);
    expect(evaluatePredicate(efficient, route.predicate).detail).toContain('高效');

    let steady = applyAction(initial, { kind: 'focus', slotId: 'mem-1' }).state;
    steady = applyAction(steady, { kind: 'focus', slotId: 'doc-1' }).state;
    for (const query of ['灰度', '负责人']) {
      steady = applyAction(steady, {
        kind: 'tool',
        tool: 'search_docs',
        argsText: JSON.stringify({ query }),
      }).state;
    }
    steady = applyAction(steady, {
      kind: 'speak',
      text: '灰度比例是 5%。发布负责人是林岚。',
    }).state;
    expect(evaluatePredicate(steady, route.predicate).passed).toBe(true);
    expect(evaluatePredicate(steady, route.predicate).detail).toContain('稳健');
  });

  it('L5 稳健路线要求聚焦 3 次', () => {
    const route = routeObjectiveForLevel(level5);
    expect(route.predicate).toMatchObject({ kind: 'route', safe: { kind: 'focusedAtLeast', n: 3 } });
  });

  it('准备阶段目标清单与运行/结算目标一致（包含路线目标）', () => {
    const prep = buildPrepView({
      level: level1,
      progress: emptyProgress(),
      profile: defaultProfile(),
      mode: 'campaign',
      mountedTools: ['search_docs'],
      contextCapacity: 10,
      intelligence: 0,
      reasoningSpeed: 1,
    });
    const activeIds = activeObjectives(createGame(level1)).map((objective) => objective.id);
    expect(prep.objectives.map((objective) => objective.id)).toEqual(activeIds);
    expect(activeIds).toContain(routeObjectiveForLevel(level1).id);
  });
});

describe('回合行动教练', () => {
  it('无依据时推荐真实检索动作', () => {
    const before = createGame(level1);
    const after = applyAction(before, { kind: 'speak', text: '灰度比例是 20%。' }).state;
    const coach = buildCoach(before, after);
    expect(coach.label).toBe('重新检索');
    expect(coach.action).toMatchObject({ kind: 'tool', tool: 'search_docs' });
    expect(coach.reason).toContain('没有依据');
  });

  it('schema 错误只引导到工具页，不自动扣步', () => {
    const before = createGame(level1);
    const after = applyAction(before, { kind: 'tool', tool: 'search_docs', argsText: '{' }).state;
    const coach = buildCoach(before, after);
    expect(coach.action).toEqual({ kind: 'tab', tab: 'tool' });
    expect(coach.reason).toContain('schema');
  });
});
