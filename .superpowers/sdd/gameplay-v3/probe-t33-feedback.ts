/**
 * t33 反馈层独立探针：F-01/F-02/F-03/F-06/F-07 的关键行是否落地。
 * 运行：npx tsx .superpowers/sdd/gameplay-v3/probe-t33-feedback.ts
 */
import { applyAction, applyActionAndWorld, createGame } from '../../../src/engine/engine';
import { buildTurnEffect } from '../../../src/engine/effect';
import { buildAutopsy } from '../../../src/engine/autopsy';
import { buildDebrief } from '../../../src/engine/debrief';
import { level2 } from '../../../src/levels/level2-doc';
import { level5 } from '../../../src/levels/level5-delivery';
import { level6 } from '../../../src/levels/level6-knowledge';
import type { Action, GameState } from '../../../src/engine/types';

const tool = (id: string, args: Record<string, unknown> = {}): Action => ({ kind: 'tool', tool: id as never, argsText: JSON.stringify(args) });
const read = (path: string): Action => tool('read_file', { path });
const focus = (slotId: string): Action => ({ kind: 'focus', slotId });
const speak = (text: string): Action => ({ kind: 'speak', text });
const DEC = '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';

function printReport(label: string, before: GameState, after: GameState) {
  const report = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
  console.log(label, JSON.stringify({
    rows: report.rows.map((row) => ({ id: row.id, kind: row.kind, label: row.label, before: row.before, after: row.after, note: row.note, source: row.sourceEventId })),
    hints: report.hints,
    files: report.sections.find((section) => String(section.field) === 'files')?.rows.map((row) => ({ id: row.id, label: row.label, before: row.before, after: row.after })),
    retrieval: report.sections.find((section) => String(section.field) === 'retrieval')?.rows.map((row) => ({ id: row.id, label: row.label, before: row.before, after: row.after, note: row.note })),
    irreversible: report.sections.find((section) => String(section.field) === 'irreversible')?.rows.map((row) => ({ id: row.id, label: row.label, before: row.before, after: row.after, note: row.note })),
  }));
}

// F-01：曲线球失效旧模板后，说旧标题行；检查幻觉行是否解释“依据原在哪/为何失效”
{
  let state = createGame(level2);
  state = applyActionAndWorld(state, read('docs/notes.md')).state;
  state = applyActionAndWorld(state, read('docs/template.md')).state;
  state = applyActionAndWorld(state, tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n## 变更` })).state;
  state = applyActionAndWorld(state, read('docs/template-v2.md')).state;
  const before = state;
  const after = applyActionAndWorld(state, speak('模板标题行是「## 变更」。')).state;
  printReport('F-01.L2-stale-template', before, after);
}

// F-02：L2 文件被覆盖行
{
  let state = createGame(level2);
  state = applyActionAndWorld(state, read('docs/notes.md')).state;
  state = applyActionAndWorld(state, read('docs/template.md')).state;
  state = applyActionAndWorld(state, tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n## 变更` })).state;
  const before = state;
  const after = applyActionAndWorld(state, tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` })).state;
  printReport('F-02.L2-overwrite', before, after);
}

// F-03/F-06：L5 淘汰归因 / 不可逆核对
{
  let state = createGame(level5);
  state = applyActionAndWorld(state, focus('ci-1')).state;
  state = applyActionAndWorld(state, focus('mail-1')).state;
  state = applyActionAndWorld(state, tool('run_tests')).state;
  state = applyActionAndWorld(state, read('CHANGELOG.md')).state;
  state = applyActionAndWorld(state, tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' })).state;
  const before = state;
  const after = applyActionAndWorld(state, tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false })).state;
  printReport('F-03/F-06.L5-deploy', before, after);
}

// F-07：L6 检索候选行
{
  let state = createGame(level6);
  state = applyActionAndWorld(state, tool('build_index', { sources: 'docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md' })).state;
  state = applyActionAndWorld(state, tool('vector_search', { query: '灰度' })).state;
  const before = state;
  const after = applyActionAndWorld(state, tool('view_chunk', { chunkId: 'policy-old' })).state;
  printReport('F-07.L6-view', before, after);
}

// F-03 objective 验尸
{
  let state = createGame(level2);
  state = applyActionAndWorld(state, read('docs/notes.md')).state;
  state = applyActionAndWorld(state, read('docs/template.md')).state;
  state = applyActionAndWorld(state, tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n## 变更` })).state;
  state = applyAction(state, { kind: 'submit' }).state;
  console.log('F-03.autopsy', JSON.stringify({ passed: state.result?.passed, items: buildAutopsy(state, true).map((item) => ({ code: item.violationCode, quote: item.quote, advice: item.advice })) }));
  console.log('F-05.debrief', JSON.stringify(buildDebrief(state, state.result!, { detailMode: false }).metrics.map((metric) => ({ id: metric.id, value: metric.value }))));
}
