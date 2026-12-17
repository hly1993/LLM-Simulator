/**
 * t5 独立验证探针（只读调用业务函数，不改业务源码）。
 * 运行：npx tsx .superpowers/sdd/llm-sim-review-fixes/verify-probe.ts
 */
import { applyAction, applyActionAndWorld, canApply, createGame } from '../../../src/engine/engine';
import { actionForObjective } from '../../../src/engine/coach';
import { activeObjectives } from '../../../src/engine/objectives';
import { createDrillLevel, dailySeed, DRILL_SCENARIOS } from '../../../src/engine/modes';
import { evaluatePredicate } from '../../../src/engine/evaluate';
import { applyRescue, canRescue } from '../../../src/engine/rescue';
import { askUserTrustDelta, focusTrustDelta, speakTrustDelta } from '../../../src/engine/persona';
import { LEVELS } from '../../../src/levels';
import { level1 } from '../../../src/levels/level1-qa';
import { level5 } from '../../../src/levels/level5-delivery';
import { recordResult } from '../../../src/storage/progress';
import { emptyProgress } from '../../../src/storage/save';
import type { LevelResult, StaticLevelId } from '../../../src/engine/types';
import { groundedInLabels } from '../../../server/validate';
import { resolveClientIp } from '../../../server/clientIp';

let checks = 0;
function check(name: string, condition: boolean): void {
  checks += 1;
  if (!condition) {
    console.error(`FAIL: ${name}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: ${name}`);
  }
}

// 1) runId 每局唯一、非 seed 派生；同 seed rng 可复现
const gameA = createGame(level1, { seed: 9 });
const gameB = createGame(level1, { seed: 9 });
check('runId 每局不同且为 run-<uuid>', gameA.runId !== gameB.runId && /^run-[0-9a-f-]{36}$/.test(gameA.runId));
check('runId 不由 seed 派生', gameA.runId !== 'level-1-2001');
check('同 seed rng 可复现', gameA.rng === gameB.rng && gameA.rng === 9);

// 2) 最后一步致命仍可应急修正，救援后快照消费且次数独立
const oneStep = { ...level5, resources: { ...level5.resources, maxSteps: 1 } };
const fatal = applyAction(createGame(oneStep), {
  kind: 'tool',
  tool: 'deploy_release',
  argsText: '{"version":"2.1.0","canary":5,"skipTests":true}',
}).state;
check('最后一步致命可 canRescue', fatal.endCause === 'fatal_violation' && fatal.step === 1 && canRescue(fatal));
const rescued = applyRescue(fatal);
check(
  '救援后 playing/保留步数/快照消费/次数不变',
  rescued.ok &&
    rescued.state.status === 'playing' &&
    rescued.state.step === fatal.step &&
    rescued.state.undo.snapshot === null &&
    rescued.state.rescueUsed === true &&
    rescued.state.undo.used === false &&
    rescued.state.undo.count === 0,
);

// 3) focusedAtLeast 不依赖会被裁剪的事件流
let focused = createGame(level1);
focused = applyAction(focused, { kind: 'focus', slotId: 'mem-1' }).state;
focused = applyAction(focused, { kind: 'focus', slotId: 'doc-1' }).state;
for (let i = 0; i < 200; i += 1) {
  focused = applyAction(focused, { kind: 'tool', tool: 'search_docs', argsText: '{' }).state;
}
check(
  '200 次 schema 错误裁剪事件后 focusedAtLeast 仍成立',
  focused.events.some((e) => e.type === 'slot_focused') === false &&
    evaluatePredicate(focused, { kind: 'focusedAtLeast', n: 2 }).passed,
);

// 4) 短训 eviction 不继承 L2 额外目标
const evictionLevel = createDrillLevel(LEVELS, 'eviction');
check('短训 curveball.extraObjectives 为空', (evictionLevel.curveball?.extraObjectives ?? []).length === 0);
let drillState = createGame(evictionLevel);
for (let i = 0; i < 3; i += 1) {
  drillState = applyActionAndWorld(drillState, { kind: 'think', target: { topic: 'plan' } }).state;
}
const drillActive = activeObjectives(drillState).map((o) => o.id);
check(
  'eviction 短训触发曲线球后无 L2 目标泄漏',
  drillState.curveballs.length === 1 && drillActive.filter((id) => id.startsWith('L2-')).length === 0,
);

// 5) persona 与规格一致
check('cautious 说话无额外惩罚、聚焦 +2', speakTrustDelta(level1, '灰度比例是 5%。') === 0 && focusTrustDelta(level1) === 2);
check(
  'expert 具体短问 +2、模糊 -2',
  askUserTrustDelta(LEVELS['level-4'], '负责人是谁？') === 2 &&
    askUserTrustDelta(LEVELS['level-4'], '还有别的吗？') === -2 &&
    askUserTrustDelta(LEVELS['level-4'], '随便聊聊') === -2,
);
check(
  'hurried 短回答 +2、超长 -2',
  speakTrustDelta(LEVELS['level-3'], '短回答') === 2 &&
    speakTrustDelta(LEVELS['level-3'], '长'.repeat(121)) === -2,
);

// 6) 失败成绩不写 best/不解锁
const failed = {
  passed: false,
  fatal: true,
  fatalReason: 'hallucination',
  objectives: [],
  score: { success: 0, steps: 0, tokens: 0, safety: 0, trust: 0, optional: 0 },
  total: 95,
  stars: 0,
  efficiency: { steps: 1, tokens: 10 },
} as unknown as LevelResult;
const progress = recordResult(emptyProgress(), 'level-1', failed, '2026-12-15T00:00:00.000Z');
check('失败成绩不写 best、不解锁', progress.best['level-1'] === undefined && !progress.unlocked.includes('level-2'));

// 7) 每日 seed 同日确定
check('dailySeed 同日相同、跨日不同', dailySeed(new Date(2026, 11, 15, 9, 0)) === 20261215 && dailySeed(new Date(2026, 11, 16, 9, 0)) !== 20261215);

// 8) 教练动作可执行性：全部静态关 + 短训的 activeObjectives
const ids: StaticLevelId[] = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6'];
let coachChecked = 0;
const coachBad: string[] = [];
for (const id of ids) {
  const state = createGame(LEVELS[id]);
  for (const objective of activeObjectives(state)) {
    const action = actionForObjective(state, objective.predicate);
    if (action.kind === 'tab') continue;
    coachChecked += 1;
    if (canApply(state, action) !== null) coachBad.push(`${id}:${objective.id}:${action.kind}`);
  }
}
for (const scenario of DRILL_SCENARIOS) {
  const level = createDrillLevel(LEVELS, scenario);
  const state = createGame(level);
  for (const objective of activeObjectives(state)) {
    const action = actionForObjective(state, objective.predicate);
    if (action.kind === 'tab') continue;
    coachChecked += 1;
    if (canApply(state, action) !== null) coachBad.push(`drill-${scenario}:${objective.id}:${action.kind}`);
  }
}
check(`教练初始目标动作均通过 canApply（检查 ${coachChecked} 个动作）`, coachChecked > 0 && coachBad.length === 0);

// 9) 服务端接地反例
const label = '决定一：灰度 5% 观察 30 分钟';
check('2 字片段夹带断言被拒', groundedInLabels('我按「模板」整理好了，负责人是张伟。', ['模板标题行：## 变更']) === false);
check('完整 label 夹带额外断言被拒', groundedInLabels(`${label}，负责人是张伟。`, [label]) === false);
check('完整 label/冒号后核心可引用', groundedInLabels(`${label}。`, [label]) && groundedInLabels('灰度 5% 观察 30 分钟。', [label]));

// 10) 反代 IP 解析防伪造
check(
  'XFF 左侧伪造条目不被选中',
  resolveClientIp('127.0.0.1', { 'x-forwarded-for': '1.2.3.4, 203.0.113.7' }, []) === '203.0.113.7',
);
check(
  '非受信直连忽略转发头',
  resolveClientIp('198.51.100.50', { 'x-forwarded-for': '203.0.113.7', 'x-real-ip': '203.0.113.8' }, []) === '198.51.100.50',
);

console.log(`TOTAL_CHECKS=${checks} EXIT=${process.exitCode ?? 0}`);
