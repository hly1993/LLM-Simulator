import { routeObjectiveForLevel } from './routes';
import type { CurveballRecord, LevelDefinition, ObjectiveSpec } from './types';

interface ObjectiveSource {
  level: LevelDefinition;
  curveballs: CurveballRecord[];
}

/**
 * 当前生效的目标集合：曲线球可以作废旧目标、追加新目标（A1）。
 * 目标本体仍写在关卡数据里（不修改 level），由 curveballs 记录决定取哪些。
 */
export function activeObjectives(state: ObjectiveSource): ObjectiveSpec[] {
  const expired = new Set<string>();
  const extra: ObjectiveSpec[] = [];
  for (const record of state.curveballs) {
    for (const id of record.expiredObjectiveIds) expired.add(id);
    const spec = state.level.curveball;
    if (spec && spec.id === record.id) {
      for (const objective of spec.extraObjectives ?? []) extra.push(objective);
    }
  }
  const base = state.level.objectives.filter((objective) => !expired.has(objective.id));
  const route =
    state.level.includeRouteObjective === false ? [] : [routeObjectiveForLevel(state.level)];
  return [...base, ...route, ...extra];
}
