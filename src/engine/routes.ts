import type { LevelDefinition, ObjectiveSpec } from './types';

export function routeObjectiveForLevel(level: LevelDefinition): ObjectiveSpec {
  return {
    id: `${level.id}-ROUTE`,
    label: '路线：高效交付或稳健核验',
    required: false,
    live: true,
    predicate: {
      kind: 'route',
      efficient: { kind: 'stepsAtMost', n: level.resources.parSteps },
      safe: { kind: 'focusedAtLeast', n: level.id === 'level-5' ? 3 : 2 },
    },
  };
}
