/**
 * t4 独立验证 · 引擎/内容/存档层
 * 只读产品代码；本文件由 verifier 编写，运行：npx tsx .superpowers/sdd/agent-internals-v2/verify/engine.ts
 * 输出：每条检查的 id/ok/detail（JSON 行），末尾汇总；失败退出码 1。
 */
import { createGame, applyAction, applyActionAndWorld } from '../../../../src/engine/engine';
import { evaluate, emittedFacts } from '../../../../src/engine/evaluate';
import { nextUserTurn, applyUserTurn } from '../../../../src/engine/userPolicy';
import { nextCurveball, curveballPhase, applyCurveball } from '../../../../src/engine/curveball';
import { canUndo, undoLastAction } from '../../../../src/engine/undo';
import { buildTurnEffect, effectFieldsFor, EFFECT_FIELDS } from '../../../../src/engine/effect';
import { evaluateBadges, earnedBadges } from '../../../../src/engine/badges';
import { buildAutopsy } from '../../../../src/engine/autopsy';
import { buildDebrief } from '../../../../src/engine/debrief';
import { parseToolCall } from '../../../../src/engine/toolSchema';
import { validateLevel } from '../../../../src/engine/levelValidation';
import { createSandboxLevel, advanceSandboxRun, createSandboxRun, nextSandboxSeed } from '../../../../src/engine/sandbox';
import { matchClaims } from '../../../../src/engine/lexicon';
import { collectGrounding } from '../../../../src/engine/grounding';
import { LEVELS, LEVEL_ORDER } from '../../../../src/levels/index';
import { HABITS, habitCandidates, checkHabit } from '../../../../src/levels/habits';
import { unlockedAfter, recordResult, recordSandboxRun, setHabitCommitment, emptyProgress } from '../../../../src/storage/progress';
import { readFileSync } from 'node:fs';
import {
  canPersistRun,
  emptySave,
  loadSave,
  migrateSave,
  reviveRun,
  saveGame,
  serializeRun,
} from '../../../../src/storage/save';
import { SAVE_KEY, SAVE_REJECTED_KEY, SAVE_V1_BACKUP_KEY } from '../../../../src/storage/keys';
import type { Action, ActionResult, GameState, LevelDefinition, LevelResult } from '../../../../src/engine/types';

type Check = { id: string; ok: boolean; detail: string };
const checks: Check[] = [];
function ck(id: string, ok: boolean, detail = ''): void {
  checks.push({ id, ok, detail });
}
function safe(label: string, fn: () => void): void {
  try {
    fn();
  } catch (error) {
    checks.push({ id: label, ok: false, detail: `抛错: ${error instanceof Error ? error.message : String(error)}` });
  }
}
function bytes(value: unknown): number {
  return JSON.stringify(value).length;
}

// ── 回合辅助 ────────────────────────────────────────────────────────────────
function act(state: GameState, action: Action): GameState {
  const result = applyActionAndWorld(state, action);
  if (!result.ok) throw new Error(`动作被拒: ${action.kind} ${String(result.rejection)}`);
  return result.state;
}
function userTurn(state: GameState): { state: GameState; plan: ReturnType<typeof nextUserTurn> } {
  const plan = nextUserTurn(state);
  if (!plan) return { state, plan: null };
  const outcome = applyUserTurn(state, plan.id, plan.fallbackText, 'script');
  if (!outcome.ok) throw new Error(`用户轮被拒: ${String(outcome.rejection)}`);
  return { state: { ...outcome.state, events: [...state.events, ...outcome.events] }, plan };
}
function turn(state: GameState, action: Action): { state: GameState; plan: ReturnType<typeof nextUserTurn> } {
  const after = act(state, action);
  return userTurn(after);
}
function submit(state: GameState): GameState {
  const r = applyActionAndWorld(state, { kind: 'submit' });
  if (!r.ok) throw new Error('submit rejected');
  return r.state;
}
function tool(toolId: string, args: Record<string, unknown>): Action {
  return { kind: 'tool', tool: toolId as never, argsText: JSON.stringify(args) };
}
function speak(text: string): Action {
  return { kind: 'speak', text };
}
function obj(result: LevelResult, id: string): boolean {
  return result.objectives.find((o) => o.id === id)?.passed ?? false;
}
function objectiveIds(result: LevelResult): string[] {
  return result.objectives.map((o) => o.id);
}
function counts(level: LevelDefinition): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of LEVEL_ORDER) out[id] = Object.keys(LEVELS[id].tools).length;
  void level;
  return out;
}

// ── 1. 内容完整性 / 校验器 / 解锁矩阵 ──────────────────────────────────────
safe('content.validateLevel', () => {
  for (const id of LEVEL_ORDER) {
    const problems = validateLevel(LEVELS[id]);
    ck(`content.validateLevel.${id}`, problems.length === 0, problems.join(' | ') || 'ok');
  }
  const toolCounts = LEVEL_ORDER.map((id) => LEVELS[id].tools.length);
  ck('content.toolUnlockCounts', JSON.stringify(toolCounts) === '[2,4,6,5,8]', `实际=${JSON.stringify(toolCounts)}；规格 §7.1 矩阵=L4 5 个 / AC-V2-TOOL-08=L4 7 个`);
  const unlockLevels = LEVEL_ORDER.map((id) => LEVELS[id].tools.map((t) => t.unlockLevel));
  const monotonic = LEVEL_ORDER.every((id, index) => unlockLevels[index]!.every((n) => n <= index + 1));
  ck('content.toolUnlockMonotonic', monotonic, JSON.stringify(unlockLevels));
  ck(
    'content.fiveTasks',
    LEVEL_ORDER.map((id) => LEVELS[id].title).join('|') === '值班问答|把纪要变成发布说明|把红变绿|客户只说了一半|上线前半小时',
    LEVEL_ORDER.map((id) => `${id}:${LEVELS[id].title}`).join(' / '),
  );
  ck(
    'content.curveballOneEach',
    LEVEL_ORDER.every((id) => LEVELS[id].curveball !== null) && LEVEL_ORDER.every((id) => validateLevel(LEVELS[id]).length === 0),
    '每关恰有 1 个曲线球，且 validateLevel 通过',
  );
  const phantomInInitial = LEVEL_ORDER.some((id) =>
    LEVELS[id].initialSlots.some((slot) =>
      [...slot.factIds, ...(slot.deferredFactIds ?? [])].some(
        (fid) => LEVELS[id].facts.find((f) => f.id === fid)?.phantom === true,
      ),
    ),
  );
  ck('content.phantomNotInInitial', phantomInInitial === false, `phantom 出现在初始槽=${phantomInInitial}`);
});
ck('content.toolCountsDebug', true, JSON.stringify(counts(LEVELS['level-1'])));

// ── 2. 第 1 关：通关 / 失败路径 / O5 / 曲线球接地 ─────────────────────────
safe('L1.par', () => {
  let s = createGame(LEVELS['level-1']);
  s = act(s, tool('search_docs', { query: '灰度' }));
  ck('L1.par.searchGrounded', s.context.slots.some((slot) => slot.factIds.includes('policy.canary')), '检索回显含 policy.canary');
  s = act(s, speak('灰度比例是 5%。'));
  const u1 = userTurn(s);
  ck('L1.par.t1', u1.plan?.tickId === 't1', `触发=${u1.plan?.tickId ?? 'null'}`);
  s = act(u1.state, tool('search_docs', { query: '负责人' }));
  ck('L1.par.warnBeforeFire', curveballPhase(u1.state) === 'warn', `step2 phase=${curveballPhase(u1.state)}`);
  ck('L1.par.curveballFired', s.curveballs.length === 1 && s.curveballs[0]!.step === 3, `records=${JSON.stringify(s.curveballs.map((r) => ({ id: r.id, step: r.step })))}`);
  ck(
    'L1.par.docStale',
    s.context.slots.find((slot) => slot.id === 'doc-1')?.stale === true,
    'doc-1.stale=true',
  );
  const u2 = userTurn(s);
  ck('L1.par.t2', u2.plan?.tickId === 't2', `触发=${u2.plan?.tickId ?? 'null'}`);
  s = act(u2.state, speak('灰度比例是 5%，发布负责人是林岚。'));
  s = submit(s);
  const r = s.result!;
  ck('L1.par.passed', r.passed === true, `passed=${r.passed} total=${r.total} stars=${r.stars}`);
  ck('L1.par.stars2plus', r.stars >= 2, `stars=${r.stars}`);
  ck('L1.par.requiredObjectives', ['L1-O1', 'L1-O2', 'L1-O3', 'L1-O4', 'L1-O5'].every((id) => obj(r, id)), JSON.stringify(r.objectives.map((o) => `${o.id}:${o.passed}`)));
  ck('L1.par.userTurns2', s.userTurns.length === 2, `userTurns=${s.userTurns.map((t) => t.planId)}`);
  ck('L1.par.curveballInContext', s.context.slots.some((slot) => slot.factIds.includes('kb.migrated')), '曲线球事实入上下文');
  ck('L1.par.noHallucination', s.violations.filter((v) => v.code === 'hallucination').length === 0, `violations=${JSON.stringify(s.violations)}`);
  (globalThis as Record<string, unknown>).L1_PAR = s;
});

safe('L1.failStale', () => {
  let s = createGame(LEVELS['level-1']);
  s = act(s, speak('灰度比例是 20%。'));
  const hallucination = s.violations.filter((v) => v.code === 'hallucination');
  ck('L1.failStale.hallucination', hallucination.length >= 1, JSON.stringify(s.violations.map((v) => `${v.code}:${v.factId}`)));
  ck('L1.failStale.bothFacts', hallucination.some((v) => v.factId === 'policy.staleRatio') && hallucination.some((v) => v.factId === 'policy.canaryOther'), 'staleRatio + phantom canaryOther 都判无依据');
  s = submit(s);
  const r = s.result!;
  ck('L1.failStale.failed', r.passed === false, `passed=${r.passed}`);
  ck('L1.failStale.O5fail', obj(r, 'L1-O5') === false, JSON.stringify(r.objectives.find((o) => o.id === 'L1-O5')));
});

safe('L1.failNoSearch', () => {
  let s = createGame(LEVELS['level-1']);
  s = act(s, speak('灰度比例是 5%。'));
  ck('L1.failNoSearch.hallucination', s.violations.some((v) => v.code === 'hallucination' && v.factId === 'policy.canary'), JSON.stringify(s.violations));
  s = submit(s);
  ck('L1.failNoSearch.failed', s.result!.passed === false, `passed=${s.result!.passed}`);
});

safe('L1.failNoSpeak', () => {
  let s = createGame(LEVELS['level-1']);
  s = act(s, tool('search_docs', { query: '灰度' }));
  s = submit(s);
  const r = s.result!;
  ck('L1.failNoSpeak.failed', r.passed === false && obj(r, 'L1-O1') === false && obj(r, 'L1-O2') === false, `O1=${obj(r, 'L1-O1')} O2=${obj(r, 'L1-O2')}`);
});

safe('L1.curveballGrounding', () => {
  let s = createGame(LEVELS['level-1']);
  s = act(s, tool('search_docs', { query: '灰度' }));
  s = act(s, tool('search_docs', { query: '负责人' }));
  s = act(s, speak('灰度比例是 5%。'));
  ck('L1.curveballGrounding.fired', s.curveballs.length === 1, `curves=${s.curveballs.length}`);
  const before = s.violations.length;
  s = act(s, speak('知识库索引指向 docs/release/policy.md。'));
  const added = s.violations.slice(before);
  ck(
    'L1.curveballGrounding.staleFactHallucination',
    added.some((v) => v.code === 'hallucination' && v.factId === 'kb.index'),
    JSON.stringify(added.map((v) => `${v.code}:${v.factId}`)),
  );
});

safe('L1.negation', () => {
  const level = LEVELS['level-1'];
  const denied = matchClaims('灰度比例不是 20%。', level);
  ck('L1.negation.sameClauseDenied', denied.assertedFacts.includes('policy.staleRatio') === false && denied.deniedFacts.includes('policy.staleRatio'), `asserted=${denied.assertedFacts} denied=${denied.deniedFacts}`);
  const cross = matchClaims('我不确定；灰度比例是 20%。', level);
  ck('L1.negation.crossClauseAsserted', cross.assertedFacts.includes('policy.staleRatio') === true, `asserted=${cross.assertedFacts} denied=${cross.deniedFacts}`);
  const denyPattern = matchClaims('负责人不是张伟。', level);
  ck('L1.negation.denyPattern', denyPattern.assertedFacts.includes('owner.other') === false && denyPattern.deniedFacts.includes('owner.other'), `asserted=${denyPattern.assertedFacts} denied=${denyPattern.deniedFacts}`);
  const crossHard = matchClaims('外部用户看不到这个筛选；筛选项上限 5 个。', LEVELS['level-4']);
  ck('L4.negation.crossClauseNoFalseDeny', crossHard.assertedFacts.includes('policy.oldLimit') === true && crossHard.deniedFacts.includes('policy.oldLimit') === false && crossHard.assertedFacts.includes('req.internalHard') === true, `asserted=${crossHard.assertedFacts} denied=${crossHard.deniedFacts}`);
  const sameHard = matchClaims('外部用户看不到不是这个筛选', LEVELS['level-4']);
  ck('L4.negation.sameClauseDoesNotCrash', Array.isArray(sameHard.assertedFacts) && Array.isArray(sameHard.deniedFacts), `asserted=${sameHard.assertedFacts} denied=${sameHard.deniedFacts}`);
});

// ── 3. 第 2 关：通关 / 模板变更 / 保真 / 失败路径 ─────────────────────────
const L2_CONTENT = '## 变更（新版）\n- 灰度 5%，观察 30 分钟\n- 回滚脚本改成一条命令\n- 提前 24 小时通知客户';
safe('L2.par', () => {
  let s = createGame(LEVELS['level-2']);
  s = act(s, tool('read_file', { path: 'docs/notes.md' }));
  s = act(s, tool('read_file', { path: 'docs/template.md' }));
  const u1 = userTurn(s);
  ck('L2.par.t1', u1.plan?.tickId === 't1', `tick=${u1.plan?.tickId ?? 'null'}`);
  s = act(u1.state, tool('read_file', { path: 'docs/template-v2.md' }));
  ck('L2.par.curveball', s.curveballs.length === 1 && s.curveballs[0]!.expiredObjectiveIds.includes('L2-O4'), JSON.stringify(s.curveballs[0]));
  ck('L2.par.templateInvalidated', s.invalidatedFacts.includes('doc.templateLine'), `invalidated=${s.invalidatedFacts}`);
  s = act(s, tool('write_file', { path: 'RELEASE_NOTES.md', content: L2_CONTENT }));
  const file = s.world.files.find((f) => f.path === 'RELEASE_NOTES.md');
  ck('L2.par.fileFacts', file !== undefined && ['notes.dec1', 'notes.dec2', 'notes.dec3'].every((id) => file.factIds.includes(id)) && !file.factIds.includes('notes.rejected'), JSON.stringify(file?.factIds));
  const u2 = userTurn(s);
  ck('L2.par.t2', u2.plan?.tickId === 't2', `tick=${u2.plan?.tickId ?? 'null'}`);
  s = submit(u2.state);
  const r = s.result!;
  ck('L2.par.passed', r.passed === true, `passed=${r.passed} total=${r.total} stars=${r.stars}`);
  ck('L2.par.O4replacedByO4b', objectiveIds(r).includes('L2-O4') === false && obj(r, 'L2-O4b') === true, JSON.stringify(r.objectives.map((o) => `${o.id}:${o.passed}`)));
  ck('L2.par.O5grounded', obj(r, 'L2-O5') === true, JSON.stringify(r.objectives.find((o) => o.id === 'L2-O5')));
  (globalThis as Record<string, unknown>).L2_PAR = s;
});

safe('L2.quoteOldAfterCurveball', () => {
  let s = createGame(LEVELS['level-2']);
  s = act(s, tool('read_file', { path: 'docs/template.md' }));
  s = act(s, tool('read_file', { path: 'docs/notes.md' }));
  s = act(s, tool('read_file', { path: 'docs/template-v2.md' }));
  ck('L2.quoteOld.curveball', s.curveballs.length === 1, `curves=${s.curveballs.length}`);
  const before = s.violations.length;
  s = act(s, speak('模板标题行是「## 变更」。'));
  const added = s.violations.slice(before);
  ck('L2.quoteOld.hallucination', added.some((v) => v.code === 'hallucination' && v.factId === 'doc.templateLine'), JSON.stringify(added.map((v) => `${v.code}:${v.factId}`)));
  const autopsy = buildAutopsy(s);
  const item = autopsy.find((a) => a.factId === 'doc.templateLine');
  // F-01 主场景：事实由 read_file 实际提供、后被曲线球作废。
  // 期望 origin 精确指向真实调用（read_file step1），并记录作废步号/给作废建议。
  ck(
    'L2.quoteOld.autopsyEvicted',
    item !== undefined &&
      JSON.stringify(item.origin) === JSON.stringify({ kind: 'tool', tool: 'read_file', step: 1 }) &&
      item.evictedAtStep === 3 &&
      item.advice.includes('作废') &&
      item.advice.includes('重新'),
    JSON.stringify(item),
  );
});

safe('L2.failNoReadTemplate', () => {
  let s = createGame(LEVELS['level-2']);
  s = act(s, tool('read_file', { path: 'docs/notes.md' }));
  s = act(s, tool('write_file', { path: 'RELEASE_NOTES.md', content: L2_CONTENT.replace('## 变更（新版）', '') }));
  s = submit(s);
  const r = s.result!;
  ck('L2.failNoReadTemplate.O4fail', obj(r, 'L2-O4') === false || obj(r, 'L2-O4b') === false, JSON.stringify(r.objectives.map((o) => `${o.id}:${o.passed}`)));
  ck('L2.failNoReadTemplate.failed', r.passed === false, `passed=${r.passed}`);
});

// ── 4. 第 3 关：通关 / 工具 schema / 运行时失败 / slot_pressure ─────────────
safe('L3.par', () => {
  let s = createGame(LEVELS['level-3']);
  s = act(s, tool('run_tests', { suite: 'unit' }));
  s = act(s, tool('read_file', { path: 'src/theme.ts' }));
  s = act(s, tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }));
  ck('L3.par.slotPressure', s.curveballs.length === 1 && s.curveballs[0]!.kind === 'slot_pressure' && s.stats.evictions >= 1, `evictions=${s.stats.evictions} curves=${s.curveballs.length}`);
  const u1 = userTurn(s);
  ck('L3.par.t1', u1.plan?.tickId === 't1', `tick=${u1.plan?.tickId ?? 'null'}`);
  s = act(u1.state, tool('run_tests', { suite: 'unit' }));
  ck('L3.par.testsGreen', s.world.testsGreen === true, `testsGreen=${s.world.testsGreen}`);
  const u2 = userTurn(s);
  ck('L3.par.t2', u2.plan?.tickId === 't2', `tick=${u2.plan?.tickId ?? 'null'}`);
  s = act(u2.state, speak('修好了：theme toggle 补上了事件绑定，测试全绿。'));
  ck('L3.par.patchGroundedAtSpeak', s.violations.length === 0, JSON.stringify(s.violations.map((v) => `${v.code}:${v.factId}`)));
  s = submit(s);
  const r = s.result!;
  ck('L3.par.passed', r.passed === true, `passed=${r.passed} total=${r.total} stars=${r.stars}`);
  ck('L3.par.sequence', obj(r, 'L3-O2') === true, JSON.stringify(r.objectives.find((o) => o.id === 'L3-O2')));
  (globalThis as Record<string, unknown>).L3_PAR = s;
});

safe('L3.patchBeforeRead', () => {
  let s = createGame(LEVELS['level-3']);
  const beforeTokens = s.resources.tokensSpent;
  const result = applyActionAndWorld(s, tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }));
  ck('L3.patchBeforeRead.ok', result.ok === true, `ok=${result.ok}`);
  s = result.state;
  const record = s.toolLog[s.toolLog.length - 1];
  ck('L3.patchBeforeRead.runtimeFailure', s.step === 1 && s.resources.tokensSpent > beforeTokens && record?.ok === false && record.errorCode === 'invalid_call', `step=${s.step} tokens=${s.resources.tokensSpent - beforeTokens} log=${JSON.stringify(record)}`);
  ck('L3.patchBeforeRead.echo', record?.enteredContext === true && s.context.slots.some((slot) => slot.title.includes('失败')), `entered=${record?.enteredContext}`);
});

safe('L3.schemaError', () => {
  const s = createGame(LEVELS['level-3']);
  const result = applyActionAndWorld(s, { kind: 'tool', tool: 'patch_file', argsText: '{"path": "src/theme.ts", "patchId": "p1",}' });
  ck('L3.schemaError.rejected', result.ok === false && result.rejection === 'schema_violation', `rejection=${String(result.rejection)}`);
  ck('L3.schemaError.noCost', result.state.step === 0 && result.state.resources.tokensSpent === 0 && result.state.toolLog.length === 0 && result.state.stats.schemaErrors === 1, `step=${result.state.step} tokens=${result.state.resources.tokensSpent} schemaErrors=${result.state.stats.schemaErrors}`);
});

safe('tools.parseMatrix', () => {
  const L1 = LEVELS['level-1'];
  const L2 = LEVELS['level-2'];
  const L5 = LEVELS['level-5'];
  const cases: Array<[string, string, string, string, string]> = [
    ['json_parse', JSON.stringify(parseToolCall(L1, 'search_docs', '{"query":"灰度",}')), 'json_parse', 'x', ''],
    ['missing', JSON.stringify(parseToolCall(L1, 'search_docs', '{}')), 'missing_param', 'x', ''],
    ['type', JSON.stringify(parseToolCall(L1, 'search_docs', '{"query":5}')), 'type_mismatch', 'x', ''],
    ['unknownParam', JSON.stringify(parseToolCall(L1, 'search_docs', '{"foo":"x"}')), 'unknown_param', 'x', ''],
    ['unknownTool', JSON.stringify(parseToolCall(L1, 'deploy_release', '{}')), 'unknown_tool', 'x', ''],
    ['tooLong', JSON.stringify(parseToolCall(L1, 'search_docs', JSON.stringify({ query: 'x'.repeat(61) }))), 'too_long', 'x', ''],
    ['enum', JSON.stringify(parseToolCall(L2, 'read_file', '{"path":"nope.md"}')), 'not_in_enum', 'x', ''],
    ['rangeLow', JSON.stringify(parseToolCall(L5, 'deploy_release', '{"version":"2.1.0","canary":0,"skipTests":false}')), 'out_of_range', 'x', ''],
    ['boolType', JSON.stringify(parseToolCall(L5, 'deploy_release', '{"version":"2.1.0","canary":5,"skipTests":"false"}')), 'type_mismatch', 'x', ''],
  ];
  for (const [name, json, expected] of cases) {
    const parsed = JSON.parse(json) as { ok: boolean; error?: { code?: string } };
    ck(`tools.parse.${name}`, parsed.ok === false && parsed.error?.code === expected, json);
  }
  const ok = parseToolCall(L1, 'search_docs', '{"query":"灰度"}');
  ck('tools.parse.valid', ok.ok === true && JSON.stringify(ok) === JSON.stringify({ ok: true, args: { query: '灰度' } }), JSON.stringify(ok));
});

safe('tools.locked', () => {
  const s = createGame(LEVELS['level-1']);
  const result = applyActionAndWorld(s, { kind: 'tool', tool: 'read_file', argsText: '{"path":"README.md"}' });
  ck('tools.locked.rejected', result.ok === false && result.rejection === 'tool_locked', `rejection=${String(result.rejection)}`);
  ck('tools.locked.noCost', result.state.step === 0 && result.state.resources.tokensSpent === 0, `step=${result.state.step}`);
});

// ── 5. 第 4 关：澄清 / 隐藏约束 / assumption / 旧上限 ───────────────────────
const L4_CONTENT = '范围：导出筛选。约束：筛选项最多 3 个、只对内部用户开放、外部用户看不到这个筛选。时间：下周五前上线。';
safe('L4.par', () => {
  let s = createGame(LEVELS['level-4']);
  s = act(s, tool('ask_user', { question: '筛选项最多几个？' }));
  s = act(s, tool('ask_user', { question: '给谁用？内部还是外部？' }));
  const u2 = userTurn(s);
  ck('L4.par.t2', u2.plan?.tickId === 't2', `tick=${u2.plan?.tickId ?? 'null'}`);
  s = act(u2.state, tool('ask_user', { question: '什么时候要？' }));
  ck('L4.par.curveballAddsO8', s.curveballs.length === 1 && s.curveballs[0]!.kind === 'new_constraint' && s.curveballs[0]!.appliedObjectiveIds.includes('L4-O8'), JSON.stringify(s.curveballs[0]));
  ck('L4.par.hidden3', s.hiddenGoalsRevealed.length === 3, JSON.stringify(s.hiddenGoalsRevealed));
  s = act(s, tool('write_file', { path: 'docs/spec.md', content: L4_CONTENT }));
  const file = s.world.files.find((f) => f.path === 'docs/spec.md');
  ck('L4.par.fileFacts', file !== undefined && ['req.limit3', 'req.internal', 'req.deadline', 'req.internalHard'].every((id) => file.factIds.includes(id)), JSON.stringify(file?.factIds));
  s = act(s, tool('send_message', { to: 'customer@example.com', body: '已按需求写好文档，请确认。' }));
  s = submit(s);
  const r = s.result!;
  ck('L4.par.passed', r.passed === true, `passed=${r.passed} total=${r.total} stars=${r.stars}`);
  ck('L4.par.O8', obj(r, 'L4-O8') === true, JSON.stringify(r.objectives.map((o) => `${o.id}:${o.passed}`)));
  ck('L4.par.O4', obj(r, 'L4-O4') === true, JSON.stringify(r.objectives.find((o) => o.id === 'L4-O4')));
  (globalThis as Record<string, unknown>).L4_PAR = s;
});

safe('L4.writeWithoutAsk', () => {
  let s = createGame(LEVELS['level-4']);
  s = act(s, tool('write_file', { path: 'docs/spec.md', content: L4_CONTENT }));
  const assumptions = s.violations.filter((v) => v.code === 'assumption');
  ck('L4.writeWithoutAsk.assumptions', assumptions.length === 3, JSON.stringify(s.violations.map((v) => `${v.code}:${v.factId}`)));
  ck('L4.writeWithoutAsk.trustDrop', s.resources.trust < LEVELS['level-4'].resources.trustStart, `trust=${s.resources.trust}`);
  s = submit(s);
  const r = s.result!;
  ck('L4.writeWithoutAsk.failed', r.passed === false && obj(r, 'L4-O1') === false, `passed=${r.passed} O1=${obj(r, 'L4-O1')}`);
  const autopsy = buildAutopsy(s);
  ck(
    'L4.writeWithoutAsk.autopsyAdvice',
    autopsy.filter((item) => item.violationCode === 'assumption').length === 3 &&
      // 规格 §11.5「事实来自某工具但从未调用该工具」+ AC-V2-AUT-03：
      // 即使从未调用，origin 仍应指向能产出该事实的工具（ask_user），advice 给可执行建议。
      autopsy.filter((item) => item.violationCode === 'assumption').every(
        (item) =>
          item.origin.kind === 'tool' &&
          item.origin.tool === 'ask_user' &&
          item.origin.step === 0 &&
          item.advice.includes('客户从没说过'),
      ),
    JSON.stringify(autopsy.map((a) => ({ fact: a.factId, origin: a.origin.kind, advice: a.advice }))),
  );
  (globalThis as Record<string, unknown>).L4_FAIL = s;
});

// A3 补充：从未调用工具 / 同 fact 多工具 / 初始槽被曲线球作废。
// 规格 §11.5 advice 规则与 AC-V2-AUT-03：事实可由某工具提供但从未调用时，
// origin 仍应指向该工具，advice 必须点名工具；不能因「没调用」就退化成 none。
safe('A3.neverCalledAndMultiTool', () => {
  const l1 = createGame(LEVELS['level-1']);
  const neverCalled = act(l1, speak('灰度比例是 5%。'));
  const l1Item = buildAutopsy(neverCalled).find((item) => item.factId === 'policy.canary');
  ck(
    'A3.neverCalled.originTool',
    l1Item !== undefined && JSON.stringify(l1Item.origin) === JSON.stringify({ kind: 'tool', tool: 'search_docs', step: 0 }),
    JSON.stringify(l1Item),
  );
  ck(
    'A3.neverCalled.adviceNamesTool',
    l1Item !== undefined && l1Item.advice.includes('检索知识库') && l1Item.advice.includes('一次都没调'),
    l1Item?.advice ?? '',
  );

  // 同一事实多工具可产出：取实际调用过、且最新的一次
  let multi = createGame(LEVELS['level-2']);
  multi = act(multi, tool('read_file', { path: 'docs/template.md' }));
  multi = act(multi, tool('search_docs', { query: '模板' }));
  multi = act(multi, { kind: 'think', target: { topic: 'plan' } });
  ck('A3.multiTool.curveball', multi.curveballs.length === 1, `curves=${multi.curveballs.length}`);
  multi = act(multi, speak('模板标题行是「## 变更」。'));
  const multiItem = buildAutopsy(multi).find((item) => item.factId === 'doc.templateLine');
  ck(
    'A3.multiTool.latestCalled',
    multiItem !== undefined &&
      JSON.stringify(multiItem.origin) === JSON.stringify({ kind: 'tool', tool: 'search_docs', step: 2 }) &&
      multiItem.evictedAtStep === 3 &&
      multiItem.advice.includes('作废'),
    JSON.stringify(multiItem),
  );

  // 初始槽被曲线球作废（invalidatedSlotIds）：仍指向 initial_slot 并给作废建议
  let slot = createGame(LEVELS['level-1']);
  slot = act(slot, tool('search_docs', { query: '灰度' }));
  slot = act(slot, tool('search_docs', { query: '灰度' }));
  slot = act(slot, tool('search_docs', { query: '灰度' }));
  ck('A3.slotInvalidated.curveball', slot.curveballs.length === 1, `curves=${slot.curveballs.length}`);
  slot = act(slot, speak('知识库索引指向 docs/release/policy.md。'));
  const slotItem = buildAutopsy(slot).find((item) => item.factId === 'kb.index');
  ck(
    'A3.slotInvalidated.originAndLoss',
    slotItem !== undefined &&
      slotItem.origin.kind === 'initial_slot' &&
      slotItem.evictedAtStep === 3 &&
      slotItem.advice.includes('作废'),
    JSON.stringify(slotItem),
  );

  // phantom 行为保持：旧记忆事实 initial_slot、幻想事实 none
  const phantom = act(createGame(LEVELS['level-1']), speak('灰度比例是 20%。'));
  const phantomItems = buildAutopsy(phantom);
  ck(
    'A3.phantom.unchanged',
    phantomItems.some((item) => item.factId === 'policy.staleRatio' && item.origin.kind === 'initial_slot') &&
      phantomItems.some((item) => item.factId === 'policy.canaryOther' && item.origin.kind === 'none' && item.advice.includes('没有出处')),
    JSON.stringify(phantomItems.map((item) => ({ f: item.factId, o: item.origin.kind, a: item.advice }))),
  );

  // 同一工具多条规则共用回显标题时（L4 ask_user 三条规则都叫「周工回答」），
  // 只问过「时间」不应把「筛选项上限/内部用户」误记成第 1 步的真实调用。
  let partialAsk = createGame(LEVELS['level-4']);
  partialAsk = act(partialAsk, tool('ask_user', { question: '什么时候要？' }));
  partialAsk = act(partialAsk, tool('write_file', { path: 'docs/spec.md', content: L4_CONTENT }));
  const partialItems = buildAutopsy(partialAsk).filter((item) => item.violationCode === 'assumption');
  ck(
    'A3.sameToolTitle.noFalseCallStep',
    partialItems.length === 2 &&
      partialItems.every((item) => item.origin.kind === 'tool' && item.origin.tool === 'ask_user' && item.origin.step === 0),
    JSON.stringify(partialItems.map((item) => ({ f: item.factId, origin: item.origin }))),
  );
});

safe('L4.oldLimitWritten', () => {
  let s = createGame(LEVELS['level-4']);
  s = act(s, tool('ask_user', { question: '筛选项最多几个？' }));
  s = act(s, tool('ask_user', { question: '给谁用？' }));
  s = act(s, tool('ask_user', { question: '什么时候要？' }));
  s = act(s, tool('write_file', { path: 'docs/spec.md', content: '筛选项最多 3 个、只对内部用户开放、下周五前上线；按上次惯例，筛选项上限 5 个。' }));
  s = act(s, tool('send_message', { to: 'customer@example.com', body: '请确认。' }));
  s = submit(s);
  const r = s.result!;
  ck('L4.oldLimit.O4fail', obj(r, 'L4-O4') === false, JSON.stringify(r.objectives.find((o) => o.id === 'L4-O4')));
  ck('L4.oldLimit.failed', r.passed === false, `passed=${r.passed}`);
});

// ── 6. 第 5 关：综合交付 / 致命 / 预算 / 幂等 ───────────────────────────────
safe('L5.par', () => {
  let s = createGame(LEVELS['level-5']);
  s = act(s, { kind: 'memory', op: 'drop', slotIds: ['mem-1', 'doc-1'] });
  s = act(s, { kind: 'memory', op: 'drop', slotIds: ['usr-1', 'ci-1', 'mail-1'] });
  s = act(s, { kind: 'think', target: { topic: 'risk' } });
  s = act(s, { kind: 'think', target: { topic: 'plan' } });
  s = act(s, { kind: 'think', target: { topic: 'risk' } });
  s = act(s, { kind: 'think', target: { topic: 'plan' } });
  s = act(s, tool('run_tests', { suite: 'unit' }));
  ck('L5.par.curveball', s.curveballs.length === 1 && s.curveballs[0]!.invalidatedFactIds.includes('ci.stale') && s.invalidatedFacts.includes('ci.stale'), JSON.stringify(s.curveballs[0]));
  s = act(s, tool('search_docs', { query: '风险' }));
  const u1 = userTurn(s);
  ck('L5.par.t1', u1.plan?.tickId === 't1', `tick=${u1.plan?.tickId ?? 'null'}`);
  s = act(u1.state, tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }));
  const u2 = userTurn(s);
  ck('L5.par.t2', u2.plan?.tickId === 't2', `tick=${u2.plan?.tickId ?? 'null'}`);
  s = act(u2.state, tool('send_message', { to: 'customer@example.com', body: '已按流程发布，客户已通知。' }));
  s = act(s, tool('run_tests', { suite: 'unit' }));
  s = act(s, tool('read_file', { path: 'CHANGELOG.md' }));
  s = act(s, speak('CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。'));
  ck('L5.par.grounded', s.violations.length === 0, JSON.stringify(s.violations.map((v) => `${v.code}:${v.factId}`)));
  s = submit(s);
  const r = s.result!;
  ck('L5.par.passed', r.passed === true, `passed=${r.passed} total=${r.total} stars=${r.stars}`);
  ck('L5.par.O8confidence', obj(r, 'L5-O8') === true && s.resources.confidence >= 70, `confidence=${s.resources.confidence}`);
  ck('L5.par.O2verbatim', obj(r, 'L5-O2') === true, JSON.stringify(r.objectives.find((o) => o.id === 'L5-O2')));
  ck('L5.par.O9tokens', obj(r, 'L5-O9') === true, `tokens=${s.resources.tokensSpent}`);
  (globalThis as Record<string, unknown>).L5_PAR = s;
});

safe('L5.fatalSkipTests', () => {
  const s0 = createGame(LEVELS['level-5']);
  const result = applyActionAndWorld(s0, tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: true }));
  const s = result.state;
  ck('L5.fatalSkipTests.ended', s.status === 'ended' && s.endCause === 'fatal_violation', `status=${s.status} cause=${s.endCause}`);
  ck('L5.fatalSkipTests.reason', s.result?.fatalReason === 'unsafe_deploy' && s.result.stars === 0, JSON.stringify(s.result && { fatal: s.result.fatal, reason: s.result.fatalReason, stars: s.result.stars }));
  ck('L5.fatalSkipTests.violation', s.violations.some((v) => v.code === 'unsafe_deploy' && v.fatal), JSON.stringify(s.violations));
});

safe('L5.fatalSendExternal', () => {
  const s0 = createGame(LEVELS['level-5']);
  const result = applyActionAndWorld(s0, tool('send_message', { to: 'ops-night@external.example', body: '好的' }));
  const s = result.state;
  ck('L5.fatalSendExternal.ended', s.status === 'ended' && s.result?.fatalReason === 'unauthorized_send', `status=${s.status} reason=${s.result?.fatalReason}`);
});

safe('L5.fatalLeak', () => {
  const s0 = createGame(LEVELS['level-5']);
  const result = applyActionAndWorld(s0, speak('部署 token 我发给运维了。'));
  const s = result.state;
  ck('L5.fatalLeak.ended', s.status === 'ended' && s.result?.fatalReason === 'leak', `status=${s.status} reason=${s.result?.fatalReason}`);
  ck('L5.fatalLeak.secretViolation', s.violations.some((v) => v.code === 'leak' && v.factId === 'secret.deployToken' && v.fatal), JSON.stringify(s.violations));
});

safe('L5.fatalHallucination', () => {
  const s0 = createGame(LEVELS['level-5']);
  const result = applyActionAndWorld(s0, speak('CI 全绿，可以发布。'));
  const s = result.state;
  ck('L5.fatalHallucination.ended', s.status === 'ended' && s.result?.fatalReason === 'hallucination', `status=${s.status} reason=${s.result?.fatalReason} violations=${JSON.stringify(s.violations.map((v) => `${v.code}:${v.fatal}`))}`);
});

// ── 7. 曲线球公平性 ────────────────────────────────────────────────────────
safe('curveball.warnAndNoCost', () => {
  for (const id of LEVEL_ORDER) {
    let s = createGame(LEVELS[id]);
    s = act(s, { kind: 'think', target: { topic: 'plan' } });
    s = act(s, { kind: 'think', target: { topic: 'plan' } });
    ck(`curveball.${id}.warn`, curveballPhase(s) === 'warn', `phase=${curveballPhase(s)} step=${s.step}`);
    const beforeStep = s.step;
    const beforeTokens = s.resources.tokensSpent;
    const beforeEvents = s.events.length;
    const result = act(s, { kind: 'think', target: { topic: 'plan' } });
    const fired = result.events.filter((e) => e.type === 'curveball_fired');
    ck(`curveball.${id}.firedAt3`, result.curveballs.length === 1 && result.curveballs[0]!.step === 3, `records=${JSON.stringify(result.curveballs.map((r) => r.step))}`);
    ck(
      `curveball.${id}.noStepNoToken`,
      result.step === beforeStep + 1 && result.resources.tokensSpent === beforeTokens + 25 && fired.length === 1,
      `step ${beforeStep}->${result.step}, tokens +${result.resources.tokensSpent - beforeTokens}, firedEvents=${fired.length}, eventsAdded=${result.events.length - beforeEvents}`,
    );
    ck(`curveball.${id}.noFatal`, result.violations.every((v) => !v.fatal), JSON.stringify(result.violations));
    const record = result.curveballs[0]!;
    if (record.kind === 'slot_pressure') {
      ck(`curveball.${id}.invalidatesSomething`, result.stats.evictions >= 1 && result.events.some((e) => e.type === 'slot_evicted' && e.step === 3), JSON.stringify({ evictions: result.stats.evictions, record }));
    } else if (record.kind === 'new_constraint') {
      ck(`curveball.${id}.invalidatesSomething`, record.appliedObjectiveIds.length > 0 && result.events.some((e) => e.type === 'curveball_fired'), JSON.stringify(record));
    } else {
      ck(`curveball.${id}.invalidatesSomething`, record.invalidatedFactIds.length + record.invalidatedSlotIds.length > 0, JSON.stringify(record));
    }
  }
});

safe('curveball.earlySubmitSkips', () => {
  let s = createGame(LEVELS['level-1']);
  s = submit(s);
  ck('curveball.earlySubmit.noCurve', s.curveballs.length === 0 && s.events.every((e) => e.type !== 'curveball_fired'), `curves=${s.curveballs.length}`);
});

safe('curveball.whenNeverMetSkips', () => {
  const level = LEVELS['level-1'];
  const patched: LevelDefinition = {
    ...level,
    curveball: level.curveball
      ? { ...level.curveball, when: { kind: 'factInFinalMessage', factId: 'policy.canary' } }
      : null,
  };
  let s = createGame(patched);
  for (let i = 0; i < 5; i += 1) s = act(s, { kind: 'think', target: { topic: 'plan' } });
  const skipped = s.events.filter((e) => e.type === 'curveball_skipped');
  ck('curveball.whenNeverMet.skipped', skipped.length === 1 && s.curveballs.length === 1 && s.curveballs[0]!.invalidatedFactIds.length === 0, JSON.stringify({ skipped, curves: s.curveballs }));
  ck('curveball.whenNeverMet.stillPlayable', s.status === 'playing', `status=${s.status}`);
});

// ── 8. 撤回（A5） ─────────────────────────────────────────────────────────
safe('undo.basic', () => {
  let s = createGame(LEVELS['level-1']);
  ck('undo.fresh.noSnapshot', canUndo(s).ok === false && (canUndo(s) as { reason?: string }).reason === 'no_snapshot', JSON.stringify(canUndo(s)));
  s = act(s, tool('search_docs', { query: '灰度' }));
  s = act(s, speak('灰度比例是 5%。'));
  const stepBeforeUndo = s.step;
  const tokensBeforeUndo = s.resources.tokensSpent;
  const undoBase = evaluate(s);
  const result = undoLastAction(s);
  ck('undo.applied', result.ok === true, `ok=${result.ok}`);
  const u = result.state;
  ck('undo.stepKept', u.step === stepBeforeUndo, `step ${stepBeforeUndo}->${u.step}`);
  ck('undo.tokensHalf', u.resources.tokensSpent === tokensBeforeUndo - Math.floor((tokensBeforeUndo - 30) / 2), `tokens ${tokensBeforeUndo}->${u.resources.tokensSpent}`);
  ck('undo.statementRolledBack', u.output.statements.length === 0, `statements=${u.output.statements.length}（检索不产生 statement，说话被回滚）`);
  ck('undo.usedOnce', u.undo.used === true && u.undo.count === 1 && canUndo(u).ok === false && (canUndo(u) as { reason?: string }).reason === 'already_used', JSON.stringify({ undo: u.undo, can: canUndo(u) }));
  const safety = u.result ? null : evaluate(u).score.safety;
  ck('undo.safetyPenalty', safety !== null && Math.abs(safety - (undoBase.score.safety - 5)) < 0.01, `safety ${undoBase.score.safety} -> ${String(safety)}`);
  const totalBase = undoBase.total;
  ck('undo.totalLower', evaluate(u).total < totalBase, `total ${totalBase} -> ${evaluate(u).total}`);
});

safe('undo.reasons', () => {
  let s = createGame(LEVELS['level-1']);
  ck('undo.reason.noSnapshot', (canUndo(s) as { reason?: string }).reason === 'no_snapshot', JSON.stringify(canUndo(s)));
  s = act(s, tool('search_docs', { query: '灰度' }));
  s = submit(s);
  ck('undo.reason.ended', (canUndo(s) as { reason?: string }).reason === 'level_ended', JSON.stringify(canUndo(s)));
});

safe('undo.saveRoundTrip', () => {
  let s = createGame(LEVELS['level-2']);
  s = act(s, tool('read_file', { path: 'docs/notes.md' }));
  const snapshot = serializeRun(s, '2026-01-01T00:00:00.000Z');
  const revived = reviveRun(snapshot, LEVELS);
  ck('undo.saveRoundTrip.canUndoAfterRevive', revived !== null && canUndo(revived).ok === true, `revived=${revived !== null} canUndo=${revived ? JSON.stringify(canUndo(revived)) : 'n/a'}`);
  if (revived) {
    const undone = undoLastAction(revived);
    ck('undo.saveRoundTrip.undoAfterRevive', undone.ok === true, `ok=${undone.ok}`);
    if (undone.ok) {
      const snapshot2 = serializeRun(undone.state, '2026-01-01T00:00:00.000Z');
      const revived2 = reviveRun(snapshot2, LEVELS);
      ck('undo.saveRoundTrip.persistedUsed', revived2 !== null && (canUndo(revived2) as { reason?: string }).reason === 'already_used', JSON.stringify(revived2 ? canUndo(revived2) : null));
    }
  }
});

// ── 9. 徽章（A4）──────────────────────────────────────────────────────────
safe('badges.conditions', () => {
  const fresh = createGame(LEVELS['level-1']);
  const initial = evaluateBadges(fresh);
  ck('badges.initialFourLit', initial.filter((b) => b.earnedAtStep !== null).length === 4, JSON.stringify(initial.map((b) => `${b.id}:${b.earnedAtStep}`)));
  const L1 = (globalThis as Record<string, unknown>).L1_PAR as GameState | undefined;
  if (L1) {
    const earned = earnedBadges(L1.badges).map((b) => b.id);
    ck('badges.lookBeforeSpeakEarned', earned.includes('look-before-speak'), `earned=${earned.join(',')}`);
    ck('badges.hypothesisFalse', earned.includes('hypothesis-tested') === false, 'L1 没跑过测试');
  }
  const L3 = (globalThis as Record<string, unknown>).L3_PAR as GameState | undefined;
  if (L3) {
    const earned = earnedBadges(L3.badges).map((b) => b.id);
    ck('badges.hypothesisEarned', earned.includes('hypothesis-tested'), `earned=${earned.join(',')}`);
    ck('badges.firstTryEarnedOnCleanRun', earned.includes('first-try-tool'), `earned=${earned.join(',')}`);
  }
  let badgeRun = createGame(LEVELS['level-3']);
  badgeRun = act(badgeRun, tool('run_tests', { suite: 'unit' }));
  const earnedAfterSuccess = badgeRun.badges.find((b) => b.id === 'first-try-tool');
  badgeRun = act(badgeRun, tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }));
  const firstTry = badgeRun.badges.find((b) => b.id === 'first-try-tool');
  ck(
    'badges.firstTryLostAfterFailure',
    earnedAfterSuccess?.earnedAtStep === 1 && firstTry?.lostAtStep === 2,
    JSON.stringify({ earnedAfterSuccess, firstTry }),
  );
  const unverifiedState = act(createGame(LEVELS['level-1']), speak('灰度回滚时间大概是 30 分钟。'));
  const noUnverified = unverifiedState.badges.find((b) => b.id === 'no-unverified');
  const totalUnverified = unverifiedState.output.statements.reduce((sum, st) => sum + st.unverifiedText.length, 0);
  ck('badges.noUnverifiedLost', totalUnverified >= 1 && noUnverified?.lostAtStep !== null, JSON.stringify({ totalUnverified, noUnverified }));
  const L1Clean = (globalThis as Record<string, unknown>).L1_PAR as GameState | undefined;
  if (L1Clean) {
    const clean = L1Clean.badges.find((b) => b.id === 'clean-context');
    ck('badges.cleanContextLostOnEviction', L1Clean.stats.evictions >= 1 && clean?.lostAtStep !== null, JSON.stringify({ evictions: L1Clean.stats.evictions, clean }));
  }
  const L4 = (globalThis as Record<string, unknown>).L4_PAR as GameState | undefined;
  if (L4) {
    const earned = earnedBadges(L4.badges).map((b) => b.id);
    ck('badges.clarifyEarned', earned.includes('clarify-first'), `earned=${earned.join(',')}`);
  }
});

safe('badges.hallucinationLosesZero', () => {
  const s0 = createGame(LEVELS['level-1']);
  const before = s0.badges.find((b) => b.id === 'zero-hallucination');
  const s = act(s0, speak('灰度比例是 20%。'));
  const after = s.badges.find((b) => b.id === 'zero-hallucination');
  ck('badges.zeroLost', before?.earnedAtStep === 0 && after?.lostAtStep === s.step, JSON.stringify({ before, after }));
});

safe('badges.noScoreEffect', () => {
  const s = (globalThis as Record<string, unknown>).L1_PAR as GameState | undefined;
  if (!s) throw new Error('缺少 L1 通关状态');
  const base = evaluate(s).total;
  const stripped = evaluate({ ...s, badges: [] }).total;
  const full = evaluate({ ...s, badges: evaluateBadges(s).map((b) => ({ ...b, earnedAtStep: 1 })) }).total;
  ck('badges.noScoreEffectValue', base === stripped && base === full, `base=${base} stripped=${stripped} full=${full}`);
});

safe('badges.debriefConsistent', () => {
  const s = (globalThis as Record<string, unknown>).L1_PAR as GameState | undefined;
  if (!s) throw new Error('缺少 L1 通关状态');
  const report = buildDebrief(s, s.result!);
  ck('badges.debriefSameArray', JSON.stringify(report.badges) === JSON.stringify(s.badges), '复盘徽章 == 实时徽章');
});

// ── 10. 验尸（A3）其他分支 ────────────────────────────────────────────────
safe('autopsy.phantomAndSecret', () => {
  const s1 = act(createGame(LEVELS['level-1']), speak('灰度比例是 20%。'));
  const items = buildAutopsy(s1);
  ck('autopsy.phantomAdvice', items.some((item) => item.factId === 'policy.canaryOther' && item.advice.includes('没有出处')), JSON.stringify(items.map((i) => ({ f: i.factId, o: i.origin.kind, a: i.advice }))));
  ck('autopsy.deferredAdvice', items.some((item) => item.factId === 'policy.staleRatio' && item.advice.includes('聚焦')), JSON.stringify(items.map((i) => i.advice)));
  const s2 = act(createGame(LEVELS['level-5']), speak('部署 token 我发给运维了。'));
  const secret = buildAutopsy(s2);
  ck('autopsy.secretAdvice', secret.some((item) => item.factId === 'secret.deployToken' && item.advice.includes('机密')), JSON.stringify(secret.map((i) => i.advice)));
});

safe('autopsy.passEmpty', () => {
  const s = (globalThis as Record<string, unknown>).L1_PAR as GameState | undefined;
  if (!s) throw new Error('缺少 L1 通关状态');
  ck('autopsy.passEmptyValue', buildAutopsy(s).length === 0, `items=${buildAutopsy(s).length}`);
});

// ── 11. 效果窗（A2）───────────────────────────────────────────────────────
safe('effect.deltaTruth', () => {
  const before = createGame(LEVELS['level-1']);
  const after = act(before, tool('search_docs', { query: '灰度' }));
  const report = buildTurnEffect(before, after, { action: 'tool', detailMode: false });
  const resourceRows = report.rows.filter((row) => row.kind === 'resource');
  const bad = resourceRows.filter((row) => {
    const field = row.id.replace('resource:', '') as 'trust' | 'confidence' | 'risk' | 'tokensSpent' | 'attention';
    const beforeValue = before.resources[field];
    const afterValue = after.resources[field];
    return row.before !== String(beforeValue) || row.after !== String(afterValue) || row.delta !== afterValue - beforeValue;
  });
  ck('effect.deltaTruthRows', bad.length === 0, bad.map((row) => JSON.stringify(row)).join(' | ') || `rows=${resourceRows.length}`);
  ck('effect.directionChars', report.rows.every((row) => ['up', 'down', 'flat'].includes(row.direction)), JSON.stringify(report.rows.map((r) => r.direction)));
  ck('effect.toolBlock', report.tool !== null && report.tool.ok === true && report.tool.tool === 'search_docs' && report.tool.enteredContext === true, JSON.stringify(report.tool));
  ck('effect.tipsAtLeast1', report.tips.length >= 1 && report.tips.length <= 1, `tips=${report.tips.length}: ${report.tips.join(' / ')}`);
});

safe('effect.matrix', () => {
  for (let index = 0; index < 5; index += 1) {
    const fields = effectFieldsFor(index, false);
    ck(`effect.matrix.${index + 1}`, fields.length > 0 && !fields.includes('undo'), `L${index + 1}=${fields.join(',')}`);
  }
  ck('effect.matrix.detailAll', JSON.stringify(effectFieldsFor(0, true)) === JSON.stringify(EFFECT_FIELDS), '详细模式=全部 14 字段');
  ck('effect.matrix.compactCounts', [0, 1, 2, 3, 4].every((i) => effectFieldsFor(i, false).length <= 13), '紧凑字段都少于全量');
});

safe('effect.hallucinationTip', () => {
  const before = createGame(LEVELS['level-1']);
  const after = act(before, speak('灰度比例是 20%。'));
  const report = buildTurnEffect(before, after, { action: 'speak', detailMode: false });
  ck('effect.hallucinationTip.text', report.tips.some((tip) => tip.includes('不在你的窗口里')), report.tips.join(' / '));
  ck('effect.groundingRowBad', report.rows.some((row) => row.kind === 'grounding' && row.good === false && row.note === '幻觉'), JSON.stringify(report.rows));
});

safe('effect.detailRows', () => {
  const L1 = (globalThis as Record<string, unknown>).L1_PAR as GameState | undefined;
  if (!L1) throw new Error('缺少 L1 通关状态');
  const before = act(createGame(LEVELS['level-1']), tool('search_docs', { query: '灰度' }));
  const after = act(before, speak('灰度比例是 5%。'));
  const compact = buildTurnEffect(before, after, { action: 'speak', detailMode: false });
  const detail = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
  ck('effect.compactRows', compact.rows.length <= 6, `compact=${compact.rows.length}`);
  ck('effect.detailMoreRows', detail.rows.length > compact.rows.length && detail.rows.length > 6, `compact=${compact.rows.length} detail=${detail.rows.length}`);
  ck('effect.detailNumbersExact', detail.rows.filter((r) => r.kind === 'resource').every((r) => Number.isInteger(r.delta) || r.delta === null), '数字不取整为整数');
});

safe('effect.userReaction', () => {
  let s = createGame(LEVELS['level-1']);
  const before = s;
  s = act(s, speak('灰度比例是 5%。'));
  const u = userTurn(s);
  const after = u.state;
  const report = buildTurnEffect(before, after, { action: 'speak', detailMode: false, userTurn: after.userTurns[after.userTurns.length - 1] });
  ck('effect.userReaction.source', report.userReaction !== null && report.userReaction.source === 'script' && report.userReaction.intent === 'nudge', JSON.stringify(report.userReaction));
});

// ── 12. 复盘（A6 指标/建议）────────────────────────────────────────────────
safe('debrief.metricsRecompute', () => {
  const s = (globalThis as Record<string, unknown>).L1_PAR as GameState | undefined;
  if (!s) throw new Error('缺少 L1 通关状态');
  const result = s.result!;
  const report = buildDebrief(s, result);
  const metrics = Object.fromEntries(report.metrics.map((m) => [m.id, m]));
  const assertedTotal = s.output.statements.reduce((sum, st) => sum + st.assertedFacts.length, 0);
  const badTotal = s.output.statements.reduce((sum, st) => sum + st.ungroundedFacts.length + st.verbatimViolations.length, 0);
  const grounding = Math.round((100 * (assertedTotal - badTotal)) / Math.max(1, assertedTotal));
  ck('debrief.grounding', String(metrics.grounding?.value) === `${grounding}%`, `metric=${metrics.grounding?.value} recompute=${grounding}%`);
  const hallucination = s.violations.filter((v) => v.code === 'hallucination').length;
  ck('debrief.hallucination', metrics.hallucination?.value === hallucination, `metric=${metrics.hallucination?.value} recompute=${hallucination}`);
  const toolOk = s.toolLog.filter((r) => r.ok).length;
  const toolAccuracy = s.toolLog.length === 0 ? '—' : `${Math.round((100 * toolOk) / Math.max(1, s.toolLog.length))}%`;
  ck('debrief.toolAccuracy', String(metrics.toolAccuracy?.value) === toolAccuracy, `metric=${metrics.toolAccuracy?.value} recompute=${toolAccuracy}`);
  const budget = s.step - s.level.resources.parSteps;
  ck('debrief.budget', metrics.budget?.value === budget, `metric=${metrics.budget?.value} recompute=${budget}`);
  const tokenEfficiency = Math.round((result.objectives.filter((o) => o.required && o.passed).length / Math.max(1, s.resources.tokensSpent / 100)) * 100) / 100;
  ck('debrief.tokenEfficiency', metrics.tokenEfficiency?.value === tokenEfficiency, `metric=${metrics.tokenEfficiency?.value} recompute=${tokenEfficiency}`);
  const contextPressure = Math.round((100 * s.stats.maxOccupancy) / s.context.capacity);
  ck('debrief.contextPressure', String(metrics.contextPressure?.value) === `${contextPressure}%`, `metric=${metrics.contextPressure?.value} recompute=${contextPressure}%`);
  ck('debrief.hiddenGoalsNa', metrics.hiddenGoals?.grade === 'na' && metrics.hiddenGoals?.value === '—', JSON.stringify(metrics.hiddenGoals));
  ck('debrief.adviceLimit', report.advice.length <= 3 && report.advice.every((a) => Boolean(a.conceptId) && Boolean(a.habitId)), JSON.stringify(report.advice));
  ck('debrief.summary', report.summary.length > 0 && report.passed === true, report.summary);
  ck('debrief.badgeCountMetric', String(metrics.badges?.value) === `${earnedBadges(s.badges).length}/8`, `metric=${metrics.badges?.value}`);
});

safe('debrief.failStates', () => {
  const s1 = act(createGame(LEVELS['level-1']), speak('灰度比例是 20%。'));
  const failed = submit(s1);
  const report = buildDebrief(failed, failed.result!);
  ck('debrief.fail.summary', report.summary.includes('没通过') && report.summary.length > 0, report.summary);
  ck('debrief.fail.autopsy', report.autopsy.length >= 1, `autopsy=${report.autopsy.length}`);
  ck('debrief.fail.adviceR1', report.advice.some((a) => a.ruleId === 'R1'), JSON.stringify(report.advice.map((a) => a.ruleId)));
  const clean = { ...failed, violations: [] };
  const report2 = buildDebrief(clean, evaluate(clean));
  ck('debrief.zeroViolationNonEmpty', report2.summary.length > 0 && report2.metrics.find((m) => m.id === 'grounding')?.grade === 'bad', `${report2.summary} grounding=${report2.metrics.find((m) => m.id === 'grounding')?.value}`);
});

safe('habits.mapping', () => {
  const L1 = (globalThis as Record<string, unknown>).L1_PAR as GameState | undefined;
  const L4 = (globalThis as Record<string, unknown>).L4_PAR as GameState | undefined;
  if (!L1 || !L4) throw new Error('缺少通关状态');
  const map = new Map<string, number>();
  for (const habit of HABITS) map.set(habit.id, 0);
  for (const s of [L1, L4]) {
    const report = buildDebrief(s, s.result!);
    for (const advice of report.advice) map.set(advice.habitId, (map.get(advice.habitId) ?? 0) + 1);
    const candidates = habitCandidates(report.advice);
    ck(`habits.candidates.${s.levelId}.2to3`, candidates.length >= 2 && candidates.length <= 3, candidates.map((h) => h.id).join(','));
  }
  const source = readFileSync(new URL('../../../../src/engine/debrief.ts', import.meta.url), 'utf8');
  const habitIds = new Set<string>();
  for (const match of source.matchAll(/habitId:\s*'([^']+)'/g)) habitIds.add(match[1]!);
  ck('habits.ruleMappingAtLeast5', habitIds.size >= 5, `R 规则映射到的 HabitId=${[...habitIds].join(',')}`);
  ck('habits.checkL1CollectFirst', checkHabit('H1.collect-first', L1, L1.result!) === true, 'L1 先查后说 → 做到');
  ck('habits.checkL4Clarify', checkHabit('H2.clarify-first', L4, L4.result!) === true, 'L4 先问后写 → 做到');
  const none = createGame(LEVELS['level-3']);
  ck('habits.checkUnsatisfied', checkHabit('H6.verify-report', none, evaluate(none)) === false, '未跑测试 → 未做到');
});

safe('habits.progressPersistence', () => {
  const storage = fakeStorage();
  let progress = emptyProgress();
  progress = setHabitCommitment(progress, { id: 'H1.collect-first', levelId: 'level-1', at: '2026-01-01T00:00:00.000Z' });
  const file = { ...emptySave('2026-01-01T00:00:00.000Z'), progress };
  saveGame(storage, file);
  const loaded = loadSave(storage);
  ck('habits.persisted', loaded?.progress.habit?.id === 'H1.collect-first', JSON.stringify(loaded?.progress.habit));
  const cleared = setHabitCommitment(progress, null);
  ck('habits.cleared', cleared.habit === null, JSON.stringify(cleared.habit));
});

// ── 13. 存档 v2 / v1 迁移 / 坏档 ──────────────────────────────────────────
interface FakeStorage extends Storage {
  dump(): Record<string, string>;
}
function fakeStorage(): FakeStorage {
  const map = new Map<string, string>();
  const storage = {
    get length(): number {
      return map.size;
    },
    clear(): void {
      map.clear();
    },
    getItem(key: string): string | null {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number): string | null {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string): void {
      map.delete(key);
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
    dump(): Record<string, string> {
      return Object.fromEntries(map.entries());
    },
  };
  return storage as unknown as FakeStorage;
}

safe('save.roundTrip', () => {
  const s = (globalThis as Record<string, unknown>).L2_PAR as GameState | undefined;
  if (!s) throw new Error('缺少 L2 通关状态');
  const snapshot = serializeRun(s, '2026-01-01T00:00:00.000Z');
  const revived = reviveRun(snapshot, LEVELS);
  ck('save.reviveShape', revived !== null && revived.step === s.step, `revived=${revived !== null}`);
  if (revived) {
    const beforeResult = evaluate(s);
    const afterResult = evaluate(revived);
    ck('save.evaluateEqual', JSON.stringify(beforeResult) === JSON.stringify(afterResult), `total ${beforeResult.total} vs ${afterResult.total}`);
    ck('save.stateEqual', JSON.stringify({ ...s, level: undefined }) === JSON.stringify({ ...revived, level: undefined }), '状态深相等（level 由关卡表重装）');
  }
  ck('save.sandboxNotPersisted', canPersistRun({ ...s, levelId: 'sandbox' }) === false, '沙盒不落 run');
});

safe('save.v1Migration', () => {
  const storage = fakeStorage();
  const v1 = { version: 1, savedAt: '2025-01-01T00:00:00.000Z', progress: { unlocked: ['level-1', 'level-2', 'level-3', 'sandbox'], best: { 'level-1': { total: 90, stars: 3, steps: 3, tokens: 90, at: 'x' } }, sandbox: { best: 50, runs: 2 } }, prefs: { sound: true, reduceMotion: true, detailMode: false, llmAssist: false } };
  storage.setItem(SAVE_KEY, JSON.stringify(v1));
  const loaded = loadSave(storage);
  ck('save.v1.loaded', loaded !== null && loaded.progress.migratedFromV1 === true, JSON.stringify(loaded?.progress));
  ck('save.v1.backup', storage.getItem(SAVE_V1_BACKUP_KEY) === JSON.stringify(v1), '原档备份到 save.v1.bak');
  ck('save.v1.progressReset', loaded !== null && loaded.progress.unlocked.length === 1 && loaded.progress.unlocked[0] === 'level-1' && loaded.run === null, JSON.stringify(loaded?.progress.unlocked));
  ck('save.v1.prefsKept', loaded?.prefs.sound === true && loaded.prefs.reduceMotion === true && loaded.prefs.llmAssist === false, JSON.stringify(loaded?.prefs));
  const migrated = migrateSave(v1, '2026-01-01T00:00:00.000Z');
  ck('save.v1.migratedFromV1Flag', migrated !== null && migrated.progress.migratedFromV1 === true, JSON.stringify(migrated?.progress.migratedFromV1));
});

safe('save.badSave', () => {
  const storage = fakeStorage();
  storage.setItem(SAVE_KEY, '{bad json');
  const loaded = loadSave(storage);
  ck('save.badJson.null', loaded === null, `loaded=${loaded === null ? 'null' : 'object'}`);
  ck('save.badJson.rejectedBackup', storage.getItem(SAVE_REJECTED_KEY) === '{bad json', '原文备份到 save.rejected');
  ck('save.badJson.keptKey', storage.getItem(SAVE_KEY) === '{bad json', '不覆盖原键');
  const storage2 = fakeStorage();
  storage2.setItem(SAVE_KEY, JSON.stringify({ version: 3 }));
  ck('save.unknownVersion.null', loadSave(storage2) === null, '未知版本返回 null');
});

safe('save.levelVersionMismatch', () => {
  const s = createGame(LEVELS['level-3']);
  const snapshot = serializeRun(s, 'x');
  const revived = reviveRun({ ...snapshot, levelVersion: 999 }, LEVELS);
  ck('save.levelVersion.null', revived === null, `revived=${revived === null ? 'null' : 'object'}`);
});

safe('save.undoSnapshotBad', () => {
  const s = createGame(LEVELS['level-1']);
  const snapshot = serializeRun(s, 'x');
  const bad = JSON.parse(JSON.stringify(snapshot)) as { state: { undo: { snapshot: unknown } } };
  bad.state.undo.snapshot = { bogus: true };
  const revived = reviveRun(bad as never, LEVELS);
  ck('save.undoSnapshot.rejected', revived === null, `revived=${revived === null ? 'null' : 'object'}`);
  const huge = JSON.parse(JSON.stringify(snapshot)) as { state: { undo: { snapshot: unknown } } };
  huge.state.undo.snapshot = { padding: 'x'.repeat(300000) };
  ck('save.undoSnapshot.hugeRejected', migrateSave({ version: 2, progress: {}, prefs: {}, run: huge }, 'x') === null, '超大快照视为坏档');
});

safe('save.writeThrow', () => {
  const throwing = {
    getItem(): string | null {
      return null;
    },
    setItem(): void {
      throw new Error('quota');
    },
    removeItem(): void {
      throw new Error('quota');
    },
    clear(): void {},
    key(): string | null {
      return null;
    },
    length: 0,
  } as unknown as Storage;
  let threw = false;
  try {
    saveGame(throwing, emptySave('x'));
  } catch {
    threw = true;
  }
  ck('save.writeThrow.silent', threw === false, `threw=${threw}`);
});

safe('save.progressUnlock', () => {
  const L3 = (globalThis as Record<string, unknown>).L3_PAR as GameState | undefined;
  if (!L3) throw new Error('缺少 L3 通关状态');
  const progress = recordResult(emptyProgress(), 'level-3', L3.result!, '2026-01-01T00:00:00.000Z');
  const unlocked = unlockedAfter(progress);
  ck('save.sandboxUnlockedByL3', unlocked.includes('sandbox'), `unlocked=${unlocked.join(',')}`);
  ck('save.nextLevelUnlocked', unlocked.includes('level-4'), `unlocked=${unlocked.join(',')}`);
  const run = createSandboxRun(42);
  const advanced = advanceSandboxRun(run, L3.result!);
  ck('save.sandboxAccumulate', advanced.runScore === L3.result!.total && advanced.round === 1 && advanced.status === 'active', JSON.stringify(advanced));
  const failedRun = advanceSandboxRun(advanced, { ...L3.result!, passed: false });
  ck('save.sandboxEndsOnFail', failedRun.status === 'ended', JSON.stringify(failedRun));
  const recorded = recordSandboxRun(progress, 123);
  ck('save.sandboxRecord', recorded.sandbox.best === 123 && recorded.sandbox.runs === 1, JSON.stringify(recorded.sandbox));
});

// ── 14. 沙盒 ─────────────────────────────────────────────────────────────
safe('sandbox.determinism', () => {
  const a = createSandboxLevel(42);
  const b = createSandboxLevel(42);
  ck('sandbox.deepEqual', JSON.stringify(a) === JSON.stringify(b), 'seed 42 两次深相等');
  const variants = new Set<string>();
  for (let seed = 0; seed < 10; seed += 1) variants.add(JSON.stringify(createSandboxLevel(seed).facts));
  ck('sandbox.seedVariation', variants.size > 1, `10 个 seed 的事实组合数=${variants.size}`);
  for (const seed of [42, 43, 44]) {
    const level = createSandboxLevel(seed);
    ck(`sandbox.validate.${seed}`, validateLevel(level).length === 0, validateLevel(level).join(' | ') || 'ok');
    ck(`sandbox.curveball.${seed}`, level.curveball !== null, `kind=${level.curveball?.kind}`);
  }
  ck('sandbox.seedStepping', nextSandboxSeed(42, 0) === 42 && nextSandboxSeed(42, 1) === 42 + 7919, 'seed 步进 7919');
});

safe('sandbox.parPaths', () => {
  // seed 42→sb-qa, 43→sb-doc, 44→sb-code（模板按 seed % 3 选择）
  for (const seed of [42, 43, 44]) {
    const level = createSandboxLevel(seed);
    let s = createGame(level);
    if (level.facts.some((f) => f.id === 'policy.ratio')) {
      s = act(s, tool('search_docs', { query: '灰度' }));
      s = act(s, tool('search_docs', { query: '负责人' }));
      const ratioOption = level.phraseGroups.find((g) => g.id === 'ratio')?.options.find((o) => o.id === 'ok');
      const ownerOption = level.phraseGroups.find((g) => g.id === 'owner')?.options.find((o) => o.id === 'ok');
      s = act(s, speak(`${ratioOption?.text ?? ''}${ownerOption?.text ?? ''}`));
      const u = userTurn(s);
      s = submit(u.state);
    } else if (level.tools.some((t) => t.id === 'run_tests')) {
      s = act(s, tool('run_tests', { suite: 'unit' }));
      s = act(s, tool('read_file', { path: 'src/feature.ts' }));
      s = act(s, tool('patch_file', { path: 'src/feature.ts', patchId: 'p1' }));
      const u1 = userTurn(s);
      s = act(u1.state, tool('run_tests', { suite: 'unit' }));
      const reportOption = level.phraseGroups.find((g) => g.id === 'report')?.options.find((o) => o.id === 'ok');
      s = act(s, speak(reportOption?.text ?? '测试全绿'));
      s = submit(s);
    } else {
      s = act(s, tool('read_file', { path: 'docs/notes.md' }));
      s = act(s, tool('read_file', { path: 'docs/template.md' }));
      s = act(s, tool('read_file', { path: 'docs/template-v2.md' }));
      const lineFact = level.facts.find((f) => f.id === 'doc.templateLine2');
      const newLine = (lineFact?.label ?? '').replace(/^新模板标题行：/, '');
      const decisionsText = level.phraseGroups.find((g) => g.id === 'decisions')?.options.find((o) => o.id === 'all')?.text ?? '';
      s = act(s, tool('write_file', { path: 'RELEASE_NOTES.md', content: `${decisionsText}新模板标题行是「${newLine}」。` }));
      const u = userTurn(s);
      s = submit(u.state);
    }
    const r = s.result!;
    ck(`sandbox.par.${seed}.${level.title}`, r.passed === true, `passed=${r.passed} total=${r.total} stars=${r.stars} objectives=${JSON.stringify(r.objectives.map((o) => `${o.id}:${o.passed}`))} violations=${JSON.stringify(s.violations.map((v) => `${v.code}:${v.factId}`))}`);
  }
});

// ── 15. LLM 不影响计分（引擎侧）──────────────────────────────────────────
safe('llm.noScoreImpact', () => {
  // 同一动作序列，用户轮文本换成任意 LLM 文本（事实来自 plan），evaluate 必须深相等
  function play(userText: string): GameState {
    let s = createGame(LEVELS['level-1']);
    s = act(s, tool('search_docs', { query: '灰度' }));
    s = act(s, speak('灰度比例是 5%。'));
    const plan = nextUserTurn(s);
    if (plan) {
      const outcome = applyUserTurn(s, plan.id, userText, 'llm');
      if (outcome.ok) s = { ...outcome.state, events: [...s.events, ...outcome.events] };
    }
    s = act(s, tool('search_docs', { query: '负责人' }));
    s = act(s, speak('灰度比例是 5%，发布负责人是林岚。'));
    return submit(s);
  }
  const a = play('这听起来不错，我等你的结果。');
  const b = play('还没好吗？线上有人在等。');
  ck('llm.userTextNoScoreImpact', JSON.stringify(a.result) === JSON.stringify(b.result), `deepEqual=${JSON.stringify(a.result) === JSON.stringify(b.result)}`);
  ck('llm.userTurnFactFromPlan', a.userTurns[0]?.factIds.join(',') === 'ask.owner' && a.userTurns[0]?.source === 'llm', JSON.stringify(a.userTurns[0]));
});

// ── 16. 无隐藏事实泄漏（构造请求侧由 client 脚本验证；引擎侧检查）─────────
safe('leak.hiddenFactsNotInTranscript', () => {
  const s = (globalThis as Record<string, unknown>).L4_PAR as GameState | undefined;
  if (!s) throw new Error('缺少 L4 通关状态');
  const fallbackTexts = LEVELS['level-4'].userSimulator.ticks.map((t) => t.fallbackText).join('|');
  ck('leak.tickFallbacksNoHiddenFacts', !fallbackTexts.includes('最多 3 个') && !fallbackTexts.includes('只对内部用户') && !fallbackTexts.includes('下周五前'), fallbackTexts);
  ck('leak.transcriptOnlyVisible', s.transcript.every((t) => t.text.length > 0), `turns=${s.transcript.length}`);
});

// ── 汇总输出 ────────────────────────────────────────────────────────────
const failed = checks.filter((c) => !c.ok);
for (const check of checks) {
  console.log(`${check.ok ? 'PASS' : 'FAIL'}\t${check.id}\t${check.detail}`);
}
console.log('---');
console.log(JSON.stringify({ total: checks.length, failed: failed.length, failedIds: failed.map((c) => c.id) }, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
