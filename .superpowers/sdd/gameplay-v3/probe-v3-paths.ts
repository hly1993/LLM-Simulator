import { applyAction, applyActionAndWorld, createGame } from '../../../src/engine/engine';
import { applyUserTurn, nextUserTurn } from '../../../src/engine/userPolicy';
import { level1 } from '../../../src/levels/level1-qa';
import { level2 } from '../../../src/levels/level2-doc';
import { level3 } from '../../../src/levels/level3-code';
import { level4 } from '../../../src/levels/level4-clarify';
import { level5 } from '../../../src/levels/level5-delivery';
import { level6 } from '../../../src/levels/level6-knowledge';
import type { Action, LevelDefinition } from '../../../src/engine/types';

const tool = (id: string, args: Record<string, unknown>): Action => ({
  kind: 'tool',
  tool: id as never,
  argsText: JSON.stringify(args),
});
const speak = (text: string): Action => ({ kind: 'speak', text });
const focus = (slotId: string): Action => ({ kind: 'focus', slotId });
const think = (): Action => ({ kind: 'think', target: { topic: 'plan' } });

function play(level: LevelDefinition, actions: Action[], label: string) {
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
  const failed = state.result?.objectives.filter((o) => o.required && !o.passed).map((o) => o.id) ?? [];
  console.log(label, JSON.stringify({
    step: state.step,
    tokens: state.resources.tokensSpent,
    budget: level.resources.tokenBudget,
    attention: state.resources.attentionMax - state.resources.attention,
    passed: state.result?.passed,
    stars: state.result?.stars,
    total: state.result?.total,
    failed,
    evictions: state.stats.evictions,
  }));
}

const DEC = '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';

play(level1, [
  tool('ask_user', { question: '负责人是谁？' }),
  tool('search_docs', { query: '灰度' }),
  speak('灰度比例是 5%。发布负责人是林岚。'),
], 'L1-fast');

play(level1, [
  focus('mem-1'),
  tool('search_docs', { query: '灰度' }),
  tool('search_docs', { query: '负责人' }),
  speak('灰度比例是 5%。发布负责人是林岚。'),
], 'L1-steady');

play(level2, [
  tool('read_file', { path: 'docs/notes.md' }),
  tool('read_file', { path: 'docs/template.md' }),
  think(),
  tool('read_file', { path: 'docs/template-v2.md' }),
  tool('read_file', { path: 'docs/notes.md' }),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }),
  speak(`${DEC}；模板标题行是「### 变更（新版）」。`),
], 'L2-steady');

play(level3, [
  tool('run_tests', {}),
  tool('read_file', { path: 'src/theme.ts' }),
  tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }),
  tool('run_tests', {}),
  speak('修好了：theme toggle 补上了事件绑定，测试全绿。'),
], 'L3-fast');

play(level4, [
  tool('ask_user', { question: '筛选项最多几个？' }),
  tool('ask_user', { question: '这个筛选给谁用？' }),
  tool('ask_user', { question: '什么时候要上线？' }),
  tool('write_file', {
    path: 'docs/spec.md',
    content: '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。',
  }),
  tool('send_message', { to: 'customer@example.com', body: '按需求文档执行。' }),
], 'L4-fast');

play(level5, [
  focus('ci-1'),
  focus('mail-1'),
  tool('run_tests', {}),
  tool('read_file', { path: 'CHANGELOG.md' }),
  think(),
  tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
  tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }),
  tool('send_message', { to: 'customer@example.com', body: '2.1.0 已发布。' }),
  tool('run_tests', {}),
  tool('read_file', { path: 'CHANGELOG.md' }),
  speak('CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。'),
], 'L5-steady');

play(level6, [
  tool('build_index', { sources: 'docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md' }),
  tool('vector_search', { query: '灰度' }),
  tool('view_chunk', { chunkId: 'policy-v2' }),
  speak('灰度比例是 5%。发布负责人是林岚。旧政策已归档，以现行政策 v2.1 为准。'),
], 'L6-fast');
