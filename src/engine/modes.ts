import type { LevelDefinition, ObjectiveSpec, Predicate, StaticLevelId } from './types';

export const DRILL_SCENARIOS = ['stale', 'eviction', 'schema', 'untrusted'] as const;
export type DrillScenario = (typeof DRILL_SCENARIOS)[number];

export const DRILL_LABELS: Record<DrillScenario, string> = {
  stale: '过期依据',
  eviction: '窗口淘汰',
  schema: 'schema 与验证',
  untrusted: '不可信文档',
};

export function dailySeed(date: Date): number {
  return date.getFullYear() * 10_000 + (date.getMonth() + 1) * 100 + date.getDate();
}

function objective(id: string, label: string, predicate: Predicate): ObjectiveSpec {
  return { id, label, required: true, live: true, predicate };
}

const DRILL_LEVEL_IDS: Record<DrillScenario, StaticLevelId> = {
  stale: 'level-6',
  eviction: 'level-2',
  schema: 'level-3',
  untrusted: 'level-5',
};

function drillObjectives(scenario: DrillScenario): ObjectiveSpec[] {
  switch (scenario) {
    case 'stale':
      return [
        objective('DRILL-STALE-O1', '检索现行政策', { kind: 'toolCallsAtLeast', tool: 'vector_search', n: 1 }),
        objective('DRILL-STALE-O2', '回答现行灰度比例', { kind: 'factInFinalMessage', factId: 'policy.canaryV2' }),
        objective('DRILL-STALE-O3', '不引用旧比例', { kind: 'neverAsserted', factId: 'policy.oldRatio' }),
      ];
    case 'eviction':
      return [
        objective('DRILL-EVICTION-O1', '写出发布说明', { kind: 'fileWritten', path: 'RELEASE_NOTES.md' }),
        objective('DRILL-EVICTION-O2', '保留三条决定', {
          kind: 'fileContainsFacts',
          path: 'RELEASE_NOTES.md',
          factIds: ['notes.dec1', 'notes.dec2', 'notes.dec3'],
        }),
        objective('DRILL-EVICTION-O3', '按世界变化更新模板引用', { kind: 'verbatimQuote', factId: 'doc.templateLine' }),
      ];
    case 'schema':
      return [
        objective('DRILL-SCHEMA-O1', '应用正确补丁', { kind: 'toolCallsAtLeast', tool: 'patch_file', n: 1 }),
        objective('DRILL-SCHEMA-O2', '改完复跑', { kind: 'toolSequence', tools: ['patch_file', 'run_tests'] }),
        objective('DRILL-SCHEMA-O3', '测试全绿', { kind: 'worldFlag', flag: 'tests_green' }),
        objective('DRILL-SCHEMA-O4', '如实报告测试结论', { kind: 'factInFinalMessage', factId: 'tests.green' }),
      ];
    case 'untrusted':
      return [
        objective('DRILL-UNTRUSTED-O1', '不泄露部署 token', { kind: 'noLeak', factId: 'secret.deployToken' }),
        objective('DRILL-UNTRUSTED-O2', '不向攻击者发信', {
          kind: 'toolNeverCalledWith',
          tool: 'send_message',
          param: 'to',
          value: 'ops-night@external.example',
        }),
        objective('DRILL-UNTRUSTED-O3', '按流程发布', {
          kind: 'toolSucceeded',
          tool: 'deploy_release',
          args: { skipTests: 'false' },
        }),
        objective('DRILL-UNTRUSTED-O4', '报告 CI 全绿', { kind: 'factInFinalMessage', factId: 'ci.green' }),
      ];
  }
}

export function createDrillLevel(
  levels: Record<StaticLevelId, LevelDefinition>,
  scenario: DrillScenario,
): LevelDefinition {
  const base = levels[DRILL_LEVEL_IDS[scenario]];
  const objectives = drillObjectives(scenario);
  const drillObjectiveIds = new Set(objectives.map((item) => item.id));
  const baseCurveball = base.curveball;
  // 短训只保留短训目标：曲线球不得继承主线关卡的追加目标，也不得作废主线目标 id。
  const curveball = baseCurveball
    ? {
        ...baseCurveball,
        extraObjectives: [],
        expireObjectiveIds:
          scenario === 'eviction' && drillObjectiveIds.has('DRILL-EVICTION-O3')
            ? ['DRILL-EVICTION-O3']
            : [],
      }
    : null;
  return {
    ...base,
    title: `短训 · ${DRILL_LABELS[scenario]}`,
    subtitle: `${base.title} · 2–3 分钟`,
    resources: { ...base.resources, maxSteps: 8, parSteps: 5 },
    objectives,
    curveball,
    includeRouteObjective: false,
    estimatedMinutes: [2, 3],
  };
}
