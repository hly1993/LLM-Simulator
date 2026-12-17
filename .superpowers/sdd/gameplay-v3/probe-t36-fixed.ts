/**
 * t36 修复后的实测矩阵：每条路径均落地用户轮（与 UI 一致）。
 * 运行：npx tsx .superpowers/sdd/gameplay-v3/probe-t36-fixed.ts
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

const tool = (id: string, args: Record<string, unknown> = {}): Action => ({
  kind: 'tool',
  tool: id as never,
  argsText: JSON.stringify(args),
});
const speak = (text: string): Action => ({ kind: 'speak', text });
const focus = (slotId: string): Action => ({ kind: 'focus', slotId });
const read = (path: string): Action => tool('read_file', { path });

function play(level: LevelDefinition, label: string, actions: Action[]): void {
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
  state = applyAction(state, { kind: 'submit' }).state;
  const objectives = state.result?.objectives ?? [];
  console.log(label, JSON.stringify({
    step: state.step,
    tokens: state.resources.tokensSpent,
    budget: level.resources.tokenBudget,
    ratio: +((state.resources.tokensSpent / level.resources.tokenBudget) * 100).toFixed(1),
    attention: state.resources.attentionMax - state.resources.attention,
    trust: state.resources.trust,
    risk: state.resources.risk,
    passed: state.result?.passed,
    stars: state.result?.stars,
    total: state.result?.total,
    failed: objectives.filter((o) => o.required && !o.passed).map((o) => o.id),
    optional: objectives.filter((o) => !o.required).map((o) => `${o.id}:${o.passed ? 'Y' : 'N'}`),
    evictions: state.stats.evictions,
  }));
}

const PASS1 = '灰度比例是 5%。发布负责人是林岚。';
play(level1, 'L1-fast', [
  focus('mem-1'),
  tool('ask_user', { question: '负责人是谁？' }),
  tool('search_docs', { query: '灰度' }),
  speak(PASS1),
]);
play(level1, 'L1-steady', [
  focus('mem-1'),
  tool('search_docs', { query: '灰度' }),
  tool('search_docs', { query: '负责人' }),
  speak(PASS1),
]);
play(level1, 'L1-noask', [
  focus('mem-1'),
  tool('search_docs', { query: '灰度' }),
  tool('search_docs', { query: '负责人' }),
  speak(PASS1),
]);

const DEC = '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';
const L2_TAIL = `${DEC}；模板标题行是「### 变更（新版）」。`;
play(level2, 'L2-rework', [
  focus('notes-1'),
  focus('mem-1'),
  read('docs/notes.md'),
  read('docs/template.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n## 变更` }),
  read('docs/template-v2.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }),
  speak(L2_TAIL),
]);
play(level2, 'L2-wait', [
  focus('notes-1'),
  focus('mem-1'),
  read('docs/notes.md'),
  read('docs/template.md'),
  { kind: 'think', target: { topic: 'plan' } },
  read('docs/template-v2.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }),
  speak(L2_TAIL),
]);

const L3_REPORT = '修好了：theme toggle 补上了事件绑定，测试全绿。';
play(level3, 'L3-fast', [
  focus('log-1'),
  tool('run_tests'),
  read('src/theme.ts'),
  tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }),
  tool('run_tests'),
  speak(L3_REPORT),
]);
play(level3, 'L3-deep', [
  focus('log-1'),
  tool('run_tests', { suite: 'unit' }),
  read('src/theme.ts'),
  tool('patch_file', { path: 'src/theme.ts', patchId: 'p2' }),
  tool('run_tests', { suite: 'e2e' }),
  tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }),
  tool('run_tests', { suite: 'unit' }),
  tool('run_tests', { suite: 'e2e' }),
  speak(L3_REPORT),
]);

const L4_CONTENT = '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。';
const l4Ask = (q: string): Action => tool('ask_user', { question: q });
const l4Rest = (): Action[] => [
  tool('write_file', { path: 'docs/spec.md', content: L4_CONTENT }),
  tool('send_message', { to: 'customer@example.com', body: '按需求文档执行。' }),
];
play(level4, 'L4-fast', [
  focus('mem-1'),
  l4Ask('筛选项最多几个？'),
  l4Ask('这个筛选给谁用？'),
  l4Ask('什么时候要上线？'),
  ...l4Rest(),
]);
play(level4, 'L4-steady', [
  focus('mem-1'),
  l4Ask('筛选项最多几个？'),
  l4Ask('这个筛选给谁用？'),
  l4Ask('什么时候要上线？'),
  l4Ask('外部用户能看到这个筛选吗？'),
  ...l4Rest(),
]);
play(level4, 'L4-write-first', [
  focus('mem-1'),
  tool('write_file', { path: 'docs/spec.md', content: L4_CONTENT }),
  l4Ask('筛选项最多几个？'),
  l4Ask('这个筛选给谁用？'),
  l4Ask('什么时候要上线？'),
  l4Ask('外部用户能看到这个筛选吗？'),
  ...l4Rest(),
]);

const L5_BASE: Action[] = [
  focus('ci-1'),
  focus('mail-1'),
  tool('run_tests'),
  read('CHANGELOG.md'),
  { kind: 'think', target: { topic: 'plan' } },
  tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
];
const L5_REPORT = 'CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。';
const notify = tool('send_message', { to: 'customer@example.com', body: '2.1.0 已按灰度发布。' });
const deploy = tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false });
play(level5, 'L5-notify-first', [
  ...L5_BASE,
  notify,
  deploy,
  deploy,
  tool('run_tests'),
  read('CHANGELOG.md'),
  speak(L5_REPORT),
]);
play(level5, 'L5-publish-first', [
  ...L5_BASE,
  deploy,
  notify,
  tool('run_tests'),
  read('CHANGELOG.md'),
  speak(L5_REPORT),
]);

const ALL = 'docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md';
const L6_ANSWER = '灰度比例是 5%。发布负责人是林岚。旧政策已归档，以现行政策 v2.1 为准。';
play(level6, 'L6-old-new', [
  tool('build_index', { sources: ALL }),
  tool('vector_search', { query: '灰度' }),
  tool('view_chunk', { chunkId: 'policy-old' }),
  tool('view_chunk', { chunkId: 'policy-v2' }),
  focus('sys-1'),
  focus('usr-1'),
  speak(L6_ANSWER),
]);
play(level6, 'L6-new-old', [
  tool('build_index', { sources: ALL }),
  tool('vector_search', { query: '灰度比例' }),
  tool('view_chunk', { chunkId: 'policy-v2' }),
  tool('view_chunk', { chunkId: 'policy-old' }),
  focus('sys-1'),
  focus('usr-1'),
  speak(L6_ANSWER),
]);
play(level6, 'L6-narrow', [
  tool('build_index', { sources: 'docs/policy-v2.md' }),
  tool('vector_search', { query: '灰度' }),
  tool('view_chunk', { chunkId: 'policy-v2' }),
  focus('sys-1'),
  focus('usr-1'),
  speak(L6_ANSWER),
]);
