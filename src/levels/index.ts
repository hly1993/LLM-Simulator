import type { LevelDefinition, StaticLevelId } from '../engine/types';
import { level1 } from './level1-qa';
import { level2 } from './level2-doc';
import { level3 } from './level3-code';
import { level4 } from './level4-clarify';
import { level5 } from './level5-delivery';
import { level6 } from './level6-knowledge';

/** 6 个主线关卡的静态内容表。沙盒由 seed 生成，不在此表里。 */
export const LEVELS: Record<StaticLevelId, LevelDefinition> = {
  'level-1': level1,
  'level-2': level2,
  'level-3': level3,
  'level-4': level4,
  'level-5': level5,
  'level-6': level6,
};

export const LEVEL_ORDER: StaticLevelId[] = [
  'level-1',
  'level-2',
  'level-3',
  'level-4',
  'level-5',
  'level-6',
];

export function levelIndexOf(id: StaticLevelId): number {
  return LEVEL_ORDER.indexOf(id);
}
