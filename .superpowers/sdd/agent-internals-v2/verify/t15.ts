/**
 * t15 独立复验补充探针：F-05 旧存档兼容 + 探针/AC 测试严格性静态审计。
 * 运行：npx tsx .superpowers/sdd/agent-internals-v2/verify/t15.ts
 * 只 import 产品源码；不 import 产品测试实现（仅做源码文本断言）。
 */
import { readFileSync } from 'node:fs';
import { createGame, applyAction, applyActionAndWorld } from '../../../../src/engine/engine';
import { buildAutopsy } from '../../../../src/engine/autopsy';
import { serializeRun, reviveRun, migrateSave, loadSave } from '../../../../src/storage/save';
import type { GameState, LevelDefinition } from '../../../../src/engine/types';
import { LEVELS } from '../../../../src/levels/index';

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
function act(state: GameState, action: Parameters<typeof applyActionAndWorld>[1]): GameState {
  const result = applyActionAndWorld(state, action);
  if (!result.ok) throw new Error(`动作被拒: ${String(result.rejection)}`);
  return result.state;
}
function tool(toolId: string, args: Record<string, unknown>) {
  return { kind: 'tool' as const, tool: toolId as never, argsText: JSON.stringify(args) };
}
function speak(text: string) {
  return { kind: 'speak' as const, text };
}
function stripFactIds(snapshot: ReturnType<typeof serializeRun>): ReturnType<typeof serializeRun> {
  const clone = JSON.parse(JSON.stringify(snapshot)) as {
    state: { toolLog: Array<Record<string, unknown>> };
  };
  for (const record of clone.state.toolLog) delete record.factIds;
  return clone as unknown as ReturnType<typeof serializeRun>;
}
function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  } as Storage;
}

safe('F-05.newRecordFactIds', () => {
  let l2 = createGame(LEVELS['level-2']);
  l2 = act(l2, tool('read_file', { path: 'docs/template.md' }));
  const readRecord = l2.toolLog[l2.toolLog.length - 1]!;
  ck(
    'F-05.newRecordFactIds.readFile',
    Array.isArray(readRecord.factIds) &&
      readRecord.factIds.includes('doc.templateLine') &&
      readRecord.factIds.includes('format.template'),
    JSON.stringify(readRecord.factIds),
  );
  let l4 = createGame(LEVELS['level-4']);
  l4 = act(l4, tool('ask_user', { question: '什么时候要？' }));
  const askRecord = l4.toolLog[l4.toolLog.length - 1]!;
  ck(
    'F-05.newRecordFactIds.askOnlyDeadline',
    JSON.stringify(askRecord.factIds) === JSON.stringify(['req.deadline']),
    JSON.stringify(askRecord.factIds),
  );
});

safe('F-05.oldSaveL2ArgsMatch', () => {
  let l2 = createGame(LEVELS['level-2']);
  l2 = act(l2, tool('read_file', { path: 'docs/template.md' }));
  l2 = act(l2, tool('read_file', { path: 'docs/notes.md' }));
  l2 = act(l2, tool('read_file', { path: 'docs/template-v2.md' }));
  l2 = act(l2, speak('模板标题行是「## 变更」。'));
  const snapshot = stripFactIds(serializeRun(l2, '2026-01-01T00:00:00.000Z'));
  const migrated = migrateSave(
    { version: 2, savedAt: '2026-01-01T00:00:00.000Z', progress: {}, prefs: {}, run: snapshot },
    '2026-01-01T00:00:00.000Z',
  );
  ck('F-05.oldSave.migrateAccepts', migrated !== null && migrated.run !== null, `migrated=${migrated !== null}`);
  const storage = fakeStorage();
  storage.setItem('llm-agent-sim/save', JSON.stringify({ version: 2, savedAt: 'x', progress: {}, prefs: {}, run: snapshot }));
  const loaded = loadSave(storage);
  ck('F-05.oldSave.loadAccepts', loaded !== null && loaded.run !== null, `loaded=${loaded !== null}`);
  const revived = reviveRun(snapshot, LEVELS);
  ck('F-05.oldSave.reviveAccepts', revived !== null, `revived=${revived !== null}`);
  if (revived) {
    const item = buildAutopsy(revived).find((entry) => entry.factId === 'doc.templateLine');
    ck(
      'F-05.oldSave.argsAttribution',
      item !== undefined &&
        JSON.stringify(item.origin) === JSON.stringify({ kind: 'tool', tool: 'read_file', step: 1 }) &&
        item.evictedAtStep === 3 &&
        item.advice.includes('作废'),
      JSON.stringify(item),
    );
  }
});

safe('F-05.oldSaveL4NoFalseStep', () => {
  let l4 = createGame(LEVELS['level-4']);
  l4 = act(l4, tool('ask_user', { question: '什么时候要？' }));
  l4 = act(l4, tool('write_file', { path: 'docs/spec.md', content: '范围：导出筛选。约束：筛选项最多 3 个、只对内部用户开放、外部用户看不到这个筛选。时间：下周五前上线。' }));
  const snapshot = stripFactIds(serializeRun(l4, '2026-01-01T00:00:00.000Z'));
  const revived = reviveRun(snapshot, LEVELS);
  ck('F-05.oldSaveL4.revive', revived !== null, `revived=${revived !== null}`);
  if (revived) {
    const assumptions = buildAutopsy(revived).filter((entry) => entry.violationCode === 'assumption');
    ck(
      'F-05.oldSaveL4.stepZero',
      assumptions.length === 2 &&
        assumptions.every(
          (entry) =>
            entry.origin.kind === 'tool' &&
            entry.origin.tool === 'ask_user' &&
            entry.origin.step === 0 &&
            entry.advice.includes('客户从没说过'),
        ),
      JSON.stringify(assumptions.map((entry) => ({ f: entry.factId, origin: entry.origin, advice: entry.advice }))),
    );
  }
});

safe('F-05.oldSaveWorldConditionNoFakeStep', () => {
  let l3 = createGame(LEVELS['level-3']);
  l3 = act(l3, tool('run_tests', { suite: 'unit' })); // 1 失败
  l3 = act(l3, tool('read_file', { path: 'src/theme.ts' })); // 2
  l3 = act(l3, tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' })); // 3 曲线球
  l3 = act(l3, tool('run_tests', { suite: 'unit' })); // 4 绿
  const greenRecord = l3.toolLog.find((record) => record.ok && record.step === 4)!;
  const snapshot = stripFactIds(serializeRun(l3, '2026-01-01T00:00:00.000Z'));
  const revived = reviveRun(snapshot, LEVELS);
  ck('F-05.worldCondition.revive', revived !== null, `revived=${revived !== null}`);
  if (revived) {
    // 移除承载 tests.green 的回显槽，再断言它 → 产生 hallucination，用于检查归因
    const state: GameState = {
      ...revived,
      context: {
        ...revived.context,
        slots: revived.context.slots.filter((slot) => !slot.factIds.includes('tests.green')),
      },
    };
    const after = applyAction(state, speak('测试全绿。')).state;
    const item = buildAutopsy(after).find((entry) => entry.factId === 'tests.green');
    ck(
      'F-05.worldCondition.stepZero',
      item !== undefined &&
        item.origin.kind === 'tool' &&
        item.origin.tool === 'run_tests' &&
        item.origin.step === 0,
      JSON.stringify(item),
    );
    ck(
      'F-05.worldCondition.recordHadFactIds',
      greenRecord.factIds !== undefined && greenRecord.factIds.includes('tests.green'),
      `原记录 factIds=${JSON.stringify(greenRecord.factIds)}（strip 前）`,
    );
  }
});

safe('F-05.newSaveRoundTrip', () => {
  let l2 = createGame(LEVELS['level-2']);
  l2 = act(l2, tool('read_file', { path: 'docs/template.md' }));
  const snapshot = serializeRun(l2, '2026-01-01T00:00:00.000Z');
  const restored = JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
  const facts = restored.state.toolLog[0]?.factIds;
  ck(
    'F-05.newSave.factIdsPersisted',
    Array.isArray(facts) && facts.includes('doc.templateLine'),
    JSON.stringify(facts),
  );
  const revived = reviveRun(restored, LEVELS);
  ck('F-05.newSave.revive', revived !== null, `revived=${revived !== null}`);
});

safe('probe.strictnessStatic', () => {
  const engineSource = readFileSync(new URL('./engine.ts', import.meta.url), 'utf8');
  const l4Block = engineSource.slice(
    engineSource.indexOf("'L4.writeWithoutAsk.autopsyAdvice'"),
    engineSource.indexOf("'L4.oldLimitWritten'"),
  );
  ck(
    'probe.L4strict',
    l4Block.includes("item.origin.kind === 'tool'") &&
      l4Block.includes("item.origin.tool === 'ask_user'") &&
      l4Block.includes('item.origin.step === 0') &&
      !l4Block.includes("=== 'none' ||"),
    l4Block.slice(0, 400),
  );
  ck(
    'probe.neverCalledPresent',
    engineSource.includes("'A3.neverCalled.originTool'") && engineSource.includes("'A3.neverCalled.adviceNamesTool'"),
    'never-called probes present',
  );
  ck(
    'probe.sameToolTitlePresent',
    engineSource.includes("'A3.sameToolTitle.noFalseCallStep'"),
    'same-tool multi-rule probe present',
  );
  const testSource = readFileSync(new URL('../../../../tests/engine/autopsy.test.ts', import.meta.url), 'utf8');
  ck(
    'probe.acTestRestored',
    testSource.includes('AC-V2-AUT-03') &&
      testSource.includes("{ kind: 'tool', tool: 'read_file', step: 0 }") &&
      testSource.includes('F-05') &&
      !testSource.includes('从未调用任何可产出工具'),
    'AC-V2-AUT-03 tool origin restored; F-05 tests present',
  );
});

for (const check of checks) console.log(`${check.ok ? 'PASS' : 'FAIL'}\t${check.id}\t${check.detail}`);
const failed = checks.filter((check) => !check.ok);
console.log('---');
console.log(JSON.stringify({ total: checks.length, failed: failed.length, failedIds: failed.map((check) => check.id) }, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
