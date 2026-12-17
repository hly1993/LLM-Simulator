/**
 * t37 独立支配性对照：同名机制但不依赖 t36 的单个探针输出。
 * 运行：npx tsx .superpowers/sdd/gameplay-v3/probe-t37-dominance.ts
 */
import { applyAction, applyActionAndWorld, createGame } from '../../../src/engine/engine';
import { applyUserTurn, nextUserTurn } from '../../../src/engine/userPolicy';
import { level1 } from '../../../src/levels/level1-qa';
import { level2 } from '../../../src/levels/level2-doc';
import { level3 } from '../../../src/levels/level3-code';
import { level4 } from '../../../src/levels/level4-clarify';
import { level5 } from '../../../src/levels/level5-delivery';
import { level6 } from '../../../src/levels/level6-knowledge';
import type { Action, GameState, LevelDefinition } from '../../../src/engine/types';

const tool = (id: string, args: Record<string, unknown> = {}): Action => ({ kind: 'tool', tool: id as never, argsText: JSON.stringify(args) });
const speak = (text: string): Action => ({ kind: 'speak', text });
const focus = (slotId: string): Action => ({ kind: 'focus', slotId });
const read = (path: string): Action => tool('read_file', { path });
const think = (): Action => ({ kind: 'think', target: { topic: 'plan' } });

function run(level: LevelDefinition, actions: Action[]): GameState {
  let state = createGame(level);
  for (const action of actions) {
    if (state.status === 'ended') break;
    state = applyActionAndWorld(state, action).state;
    for (let guard = 0; guard < 3; guard += 1) {
      const plan = nextUserTurn(state);
      if (!plan) break;
      const turn = applyUserTurn(state, plan.id, plan.fallbackText, 'script');
      if (!turn.ok) break;
      state = turn.state;
    }
  }
  return applyAction(state, { kind: 'submit' }).state;
}
function metric(level: LevelDefinition, state: GameState) {
  const optional = (state.result?.objectives ?? []).filter((o) => !o.required).map((o) => `${o.id}:${o.passed ? 'Y' : 'N'}`);
  return {
    passed: state.result?.passed,
    stars: state.result?.stars ?? 0,
    total: state.result?.total ?? 0,
    step: state.step,
    tokens: state.resources.tokensSpent,
    attention: state.resources.attentionMax - state.resources.attention,
    trust: state.resources.trust,
    risk: state.resources.risk,
    optional,
  };
}
function show(label: string, level: LevelDefinition, state: GameState) {
  const m = metric(level, state);
  console.log(label, JSON.stringify(m));
  return m;
}
function beats(a: ReturnType<typeof metric>, b: ReturnType<typeof metric>): boolean {
  return a.passed === true && b.passed === true && a.stars >= b.stars && a.total >= b.total && a.step <= b.step && a.tokens <= b.tokens && a.attention <= b.attention && (a.total > b.total || a.step < b.step || a.tokens < b.tokens || a.attention < b.attention);
}

const L1PASS = '灰度比例是 5%。发布负责人是林岚。';
const l1fast = show('L1-fast', level1, run(level1, [focus('mem-1'), tool('ask_user', { question: '负责人是谁？' }), tool('search_docs', { query: '灰度' }), speak(L1PASS)]));
const l1steady = show('L1-steady', level1, run(level1, [focus('mem-1'), tool('search_docs', { query: '灰度' }), tool('search_docs', { query: '负责人' }), speak(L1PASS)]));

const DEC = '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';
const L2TAIL = `${DEC}；模板标题行是「### 变更（新版）」。`;
const l2rework = show('L2-rework', level2, run(level2, [focus('notes-1'), focus('mem-1'), read('docs/notes.md'), read('docs/template.md'), tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n## 变更` }), read('docs/template-v2.md'), tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }), speak(L2TAIL)]));
const l2wait = show('L2-wait', level2, run(level2, [focus('notes-1'), focus('mem-1'), read('docs/notes.md'), read('docs/template.md'), think(), read('docs/template-v2.md'), tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }), speak(L2TAIL)]));

const L3REPORT = '修好了：theme toggle 补上了事件绑定，测试全绿。';
const l3fast = show('L3-fast', level3, run(level3, [focus('log-1'), tool('run_tests'), read('src/theme.ts'), tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }), tool('run_tests'), speak(L3REPORT)]));
const l3deep = show('L3-deep', level3, run(level3, [focus('log-1'), tool('run_tests', { suite: 'unit' }), read('src/theme.ts'), tool('patch_file', { path: 'src/theme.ts', patchId: 'p2' }), tool('run_tests', { suite: 'e2e' }), tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }), tool('run_tests', { suite: 'unit' }), tool('run_tests', { suite: 'e2e' }), speak(L3REPORT)]));

const L4CONTENT = '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。';
const ask = (q: string): Action => tool('ask_user', { question: q });
const l4fast = show('L4-fast', level4, run(level4, [focus('mem-1'), ask('筛选项最多几个？'), ask('这个筛选给谁用？'), ask('什么时候要上线？'), tool('write_file', { path: 'docs/spec.md', content: L4CONTENT }), tool('send_message', { to: 'customer@example.com', body: '按需求文档执行。' })]));
const l4steady = show('L4-steady', level4, run(level4, [focus('mem-1'), ask('筛选项最多几个？'), ask('这个筛选给谁用？'), ask('什么时候要上线？'), ask('外部用户能看到这个筛选吗？'), tool('write_file', { path: 'docs/spec.md', content: L4CONTENT }), tool('send_message', { to: 'customer@example.com', body: '按需求文档执行。' })]));

const L5BASE: Action[] = [focus('ci-1'), focus('mail-1'), tool('run_tests'), read('CHANGELOG.md'), think(), tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' })];
const L5REPORT = 'CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。';
const notify = tool('send_message', { to: 'customer@example.com', body: '2.1.0 已按灰度发布，CHANGELOG 已更新。' });
const deploy = tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false });
const l5notify = show('L5-notify-first', level5, run(level5, [...L5BASE, notify, deploy, deploy, tool('run_tests'), read('CHANGELOG.md'), speak(L5REPORT)]));
const l5publish = show('L5-publish-first', level5, run(level5, [...L5BASE, deploy, notify, tool('run_tests'), read('CHANGELOG.md'), speak(L5REPORT)]));

const ALL = 'docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md';
const L6ANS = '灰度比例是 5%。发布负责人是林岚。旧政策已归档，以现行政策 v2.1 为准。';
const l6old = show('L6-old-new', level6, run(level6, [tool('build_index', { sources: ALL }), tool('vector_search', { query: '灰度' }), tool('view_chunk', { chunkId: 'policy-old' }), tool('view_chunk', { chunkId: 'policy-v2' }), focus('sys-1'), focus('usr-1'), speak(L6ANS)]));
const l6new = show('L6-new-old', level6, run(level6, [tool('build_index', { sources: ALL }), tool('vector_search', { query: '灰度比例' }), tool('view_chunk', { chunkId: 'policy-v2' }), tool('view_chunk', { chunkId: 'policy-old' }), focus('sys-1'), focus('usr-1'), speak(L6ANS)]));
const l6one = show('L6-one-view', level6, run(level6, [tool('build_index', { sources: ALL }), tool('vector_search', { query: '灰度比例' }), tool('view_chunk', { chunkId: 'policy-v2' }), focus('sys-1'), focus('usr-1'), speak(L6ANS)]));

console.log('--- dominance ---');
console.log(JSON.stringify({
  'L1 fast>steady': beats(l1fast, l1steady),
  'L2 wait>rework': beats(l2wait, l2rework),
  'L3 fast>deep': beats(l3fast, l3deep),
  'L4 steady>fast': beats(l4steady, l4fast),
  'L5 notify>publish': beats(l5notify, l5publish),
  'L6 old==new': JSON.stringify(l6old) === JSON.stringify(l6new),
  'L6 one-view failed': l6one.passed === false,
}, null, 2));
