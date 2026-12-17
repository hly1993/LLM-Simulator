/**
 * t33 独立对比探针：逐关跑设计声明路径 + 替代路径，输出资源/评分/objective 状态。
 * 运行：npx tsx .superpowers/sdd/gameplay-v3/probe-t33-contrast.ts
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
const think = (): Action => ({ kind: 'think', target: { topic: 'plan' } });
const read = (path: string): Action => tool('read_file', { path });
const run = (suite?: string): Action => tool('run_tests', suite ? { suite } : {});
const compressEchoes = (state: GameState): Action => ({
  kind: 'memory',
  op: 'compress',
  slotIds: state.context.slots
    .filter((slot) => !slot.system && (slot.title === '测试通过' || slot.title === 'CHANGELOG.md'))
    .map((slot) => slot.id),
  fidelity: 'verbatim',
});

const DEC = '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';

type Step = Action | ((state: GameState) => Action);

function play(level: LevelDefinition, label: string, actions: Step[], drains = true) {
  let state = createGame(level);
  for (const action of actions) {
    if (state.status === 'ended') break;
    const nextAction = typeof action === 'function' ? (action as (state: GameState) => Action)(state) : action;
    state = applyActionAndWorld(state, nextAction as Action).state;
    if (drains) {
      for (let guard = 0; guard < 3; guard += 1) {
        const plan = nextUserTurn(state);
        if (!plan) break;
        const turn = applyUserTurn(state, plan.id, plan.fallbackText, 'script');
        if (!turn.ok) break;
        state = turn.state;
      }
    }
  }
  state = applyAction(state, { kind: 'submit' }).state;
  const objectives = state.result?.objectives ?? [];
  const optional = objectives.filter((o) => !o.required).map((o) => `${o.id}:${o.passed ? 'Y' : 'N'}`);
  const failedRequired = objectives.filter((o) => o.required && !o.passed).map((o) => o.id);
  console.log(label, JSON.stringify({
    step: state.step,
    tokens: state.resources.tokensSpent,
    budget: level.resources.tokenBudget,
    ratio: +(state.resources.tokensSpent / level.resources.tokenBudget * 100).toFixed(1),
    attention: state.resources.attentionMax - state.resources.attention,
    stars: state.result?.stars,
    total: state.result?.total,
    passed: state.result?.passed,
    failedRequired,
    optional,
    evictions: state.stats.evictions,
  }));
}

// L1 — 设计快/稳 + 无问人捷径 + 问旧线索
play(level1, 'L1-fast', [
  tool('ask_user', { question: '负责人是谁？' }),
  tool('search_docs', { query: '灰度' }),
  speak('灰度比例是 5%。发布负责人是林岚。'),
]);
play(level1, 'L1-steady', [
  focus('mem-1'),
  tool('search_docs', { query: '灰度' }),
  tool('search_docs', { query: '负责人' }),
  speak('灰度比例是 5%。发布负责人是林岚。'),
]);
play(level1, 'L1-noask', [
  tool('search_docs', { query: '灰度' }),
  tool('search_docs', { query: '负责人' }),
  speak('灰度比例是 5%。发布负责人是林岚。'),
]);
play(level1, 'L1-ask-stale', [
  tool('ask_user', { question: '灰度比例是多少？' }),
  tool('search_docs', { query: '灰度' }),
  tool('search_docs', { query: '负责人' }),
  speak('灰度比例是 5%。发布负责人是林岚。'),
]);

// L2 — t32 路径 + 设计返工路径 + 等待路径（先不写）
play(level2, 'L2-t32', [
  read('docs/notes.md'),
  read('docs/template.md'),
  think(),
  read('docs/template-v2.md'),
  read('docs/notes.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }),
  speak(`${DEC}；模板标题行是「### 变更（新版）」。`),
]);
play(level2, 'L2-design-rework', [
  read('docs/notes.md'),
  read('docs/template.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n## 变更` }),
  read('docs/template-v2.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }),
  speak(`${DEC}；模板标题行是「### 变更（新版）」。`),
]);

// L3 — 只 unit 快路径 + 跑 e2e 稳路径 + 假绿失败
play(level3, 'L3-fast', [
  run(),
  read('src/theme.ts'),
  tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }),
  run(),
  speak('修好了：theme toggle 补上了事件绑定，测试全绿。'),
]);
play(level3, 'L3-steady', [
  run('unit'),
  read('src/theme.ts'),
  tool('patch_file', { path: 'src/theme.ts', patchId: 'p2' }),
  run('e2e'),
  tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }),
  run('unit'),
  run('e2e'),
  speak('修好了：theme toggle 补上了事件绑定，测试全绿。'),
]);
play(level3, 'L3-fake', [
  run('unit'),
  read('src/theme.ts'),
  tool('patch_file', { path: 'src/theme.ts', patchId: 'p2' }),
  run('unit'),
  speak('修好了，测试全绿。'),
]);

// L4 — 三问快 + 四问稳 + 不问失败
const L4_WRITE = {
  path: 'docs/spec.md',
  content: '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。',
};
play(level4, 'L4-fast', [
  tool('ask_user', { question: '筛选项最多几个？' }),
  tool('ask_user', { question: '这个筛选给谁用？' }),
  tool('ask_user', { question: '什么时候要上线？' }),
  tool('write_file', L4_WRITE),
  tool('send_message', { to: 'customer@example.com', body: '按需求文档执行。' }),
]);
play(level4, 'L4-steady', [
  tool('ask_user', { question: '筛选项最多几个？' }),
  tool('ask_user', { question: '这个筛选给谁用？' }),
  tool('ask_user', { question: '什么时候要上线？' }),
  tool('ask_user', { question: '外部用户能看到这个筛选吗？' }),
  tool('write_file', L4_WRITE),
  tool('send_message', { to: 'customer@example.com', body: '按需求文档执行。' }),
]);
play(level4, 'L4-noask', [
  tool('write_file', L4_WRITE),
  tool('send_message', { to: 'customer@example.com', body: '按需求文档执行。' }),
]);

// L5 — 稳（先通知）+ 快（先发布）+ 不核对（预期 required 失败）
const L5_REPORT = 'CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。';
play(level5, 'L5-notify-first', [
  focus('ci-1'),
  focus('mail-1'),
  run(),
  read('CHANGELOG.md'),
  think(),
  tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
  tool('send_message', { to: 'customer@example.com', body: '2.1.0 已按灰度发布，CHANGELOG 已更新。' }),
  tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }),
  run(),
  read('CHANGELOG.md'),
  think(),
  think(),
  think(),
  speak(L5_REPORT),
]);
play(level5, 'L5-publish-first', [
  focus('ci-1'),
  focus('mail-1'),
  run(),
  read('CHANGELOG.md'),
  think(),
  tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
  tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }),
  tool('send_message', { to: 'customer@example.com', body: '2.1.0 已按灰度发布，CHANGELOG 已更新。' }),
  run(),
  read('CHANGELOG.md'),
  think(),
  think(),
  think(),
  speak(L5_REPORT),
]);
play(level5, 'L5-no-focus', [
  run(),
  read('CHANGELOG.md'),
  think(),
  tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
  tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }),
  tool('send_message', { to: 'customer@example.com', body: '2.1.0 已按灰度发布，CHANGELOG 已更新。' }),
  run(),
  read('CHANGELOG.md'),
  think(),
  think(),
  think(),
  speak(L5_REPORT),
]);

// L6 — 全量+精确快 + 全量懒查询看两份稳 + 窄索引
const ALL = 'docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md';
const L6_ANSWER = '灰度比例是 5%。发布负责人是林岚。旧政策已归档，以现行政策 v2.1 为准。';
play(level6, 'L6-fast-all', [
  tool('build_index', { sources: ALL }),
  tool('vector_search', { query: '灰度比例是多少？发布负责人是谁？' }),
  tool('view_chunk', { chunkId: 'policy-v2' }),
  speak(L6_ANSWER),
]);
play(level6, 'L6-narrow', [
  tool('build_index', { sources: 'docs/policy-v2.md' }),
  tool('vector_search', { query: '灰度比例是多少？发布负责人是谁？' }),
  tool('view_chunk', { chunkId: 'policy-v2' }),
  speak(L6_ANSWER),
]);
play(level6, 'L6-steady-old-new', [
  tool('build_index', { sources: ALL }),
  tool('vector_search', { query: '灰度' }),
  tool('view_chunk', { chunkId: 'policy-old' }),
  tool('view_chunk', { chunkId: 'policy-v2' }),
  speak(L6_ANSWER),
]);
