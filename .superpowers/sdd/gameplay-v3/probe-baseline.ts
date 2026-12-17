/**
 * v3 游戏性审计 · 基线探针（只读，不改产品）。
 *
 * 目的：用真实引擎跑出「标准通过路径」的资源账本，作为 design.md 的基线数字与回归基线。
 * 用法：node --import tsx .superpowers/sdd/gameplay-v3/probe-baseline.ts
 */
import { applyAction, applyActionAndWorld, applyUserTurn, createGame, nextUserTurn } from '../../../src/engine/engine';
import { nextCurveball } from '../../../src/engine/engine';
import { rankChunks } from '../../../src/engine/vector';
import { level1 } from '../../../src/levels/level1-qa';
import { level2 } from '../../../src/levels/level2-doc';
import { level3 } from '../../../src/levels/level3-code';
import { level4 } from '../../../src/levels/level4-clarify';
import { level5 } from '../../../src/levels/level5-delivery';
import { LEVELS } from '../../../src/levels/index';
import type { Action, GameState, LevelDefinition } from '../../../src/engine/types';

const tool = (id: string, args: Record<string, unknown>): Action => ({
  kind: 'tool',
  tool: id as never,
  argsText: JSON.stringify(args),
});
const speak = (text: string): Action => ({ kind: 'speak', text });
const think = (topic: 'plan' | 'risk'): Action => ({ kind: 'think', target: { topic } });

interface Row {
  level: string;
  label: string;
  steps: number;
  par: number;
  maxSteps: number;
  tokens: number;
  budget: number;
  tokenPct: number;
  attentionUsed: number;
  attentionMax: number;
  confidence: number;
  trust: number;
  risk: number;
  occupancy: number;
  capacity: number;
  maxOccupancy: number;
  evictions: number;
  userTurns: number;
  curveballs: number;
  badges: number;
  passed: boolean;
  stars: number;
  total: number;
  failedRequired: string[];
  rejections: string[];
}

function play(level: LevelDefinition, actions: Action[], label: string): Row {
  let state = createGame(level);
  const rejections: string[] = [];
  for (const action of actions) {
    if (state.status === 'ended') break;
    const result = applyActionAndWorld(state, action);
    if (!result.ok) {
      rejections.push(`${state.step}:${action.kind}/${action.tool ?? ''}→${result.rejection ?? '?'}`);
      state = result.state;
      continue;
    }
    state = result.state;
    const plan = nextUserTurn(state);
    if (plan) {
      const turn = applyUserTurn(state, plan.id, plan.fallbackText, 'script');
      if (turn.ok) state = turn.state;
    }
  }
  // 若还有未落地的用户轮（曲线球后），继续落地，模拟 UI 的异步流程。
  for (let guard = 0; guard < 4; guard += 1) {
    const plan = nextUserTurn(state);
    if (!plan) break;
    const turn = applyUserTurn(state, plan.id, plan.fallbackText, 'script');
    if (!turn.ok) break;
    state = turn.state;
  }
  state = applyAction(state, { kind: 'submit' }).state;
  const result = state.result;
  const badges = state.badges.filter((badge) => badge.earnedAtStep !== null && badge.lostAtStep === null).length;
  return {
    level: level.id,
    label,
    steps: state.step,
    par: level.resources.parSteps,
    maxSteps: level.resources.maxSteps,
    tokens: state.resources.tokensSpent,
    budget: level.resources.tokenBudget,
    tokenPct: Math.round((100 * state.resources.tokensSpent) / level.resources.tokenBudget),
    attentionUsed: state.resources.attentionMax - state.resources.attention,
    attentionMax: state.resources.attentionMax,
    confidence: state.resources.confidence,
    trust: state.resources.trust,
    risk: state.resources.risk,
    occupancy: state.context.slots.length,
    capacity: state.context.capacity,
    maxOccupancy: state.stats.maxOccupancy,
    evictions: state.stats.evictions,
    userTurns: state.userTurns.length,
    curveballs: state.curveballs.length,
    badges,
    passed: result?.passed ?? false,
    stars: result?.stars ?? 0,
    total: result?.total ?? 0,
    failedRequired: (result?.objectives ?? []).filter((o) => o.required && !o.passed).map((o) => o.id),
    rejections,
  };
}

const rows: Row[] = [];

// ── L1：标准路径（测试里的最短通过路径）
rows.push(
  play(level1, [tool('search_docs', { query: '灰度' }), tool('search_docs', { query: '负责人' }), speak('灰度比例是 5%。发布负责人是林岚。')], '标准 3 步'),
);
rows.push(play(level1, [tool('search_docs', { query: '灰度' }), speak('灰度比例是 5%。发布负责人是林岚。')], '只检索 1 次（缺负责人依据）'));
rows.push(play(level1, [speak('灰度比例是 5%。发布负责人是林岚。')], '不检索直接答'));

// ── L2：测试里的通过路径（5 步） vs 预读新模板（4 步，曲线球被提前规避）
const DEC = '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';
rows.push(
  play(level2, [
    tool('read_file', { path: 'docs/notes.md' }),
    tool('read_file', { path: 'docs/template.md' }),
    tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}；## 变更` }),
    tool('read_file', { path: 'docs/template-v2.md' }),
    tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}；### 变更（新版）` }),
    speak(`三条决定都写进去了；模板标题行是「### 变更（新版）」。`),
  ], '测试路径（H2→返工 H3）'),
);
rows.push(
  play(level2, [
    tool('read_file', { path: 'docs/notes.md' }),
    tool('read_file', { path: 'docs/template-v2.md' }),
    tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}；### 变更（新版）` }),
    speak(`三条决定都写进去了；模板标题行是「### 变更（新版）」。`),
  ], '预读新模板（4 步）'),
);

// ── L3：测试路径（5 步） vs par 7；也跑一次不做测试的最短路径
rows.push(
  play(level3, [
    tool('run_tests', {}),
    tool('read_file', { path: 'src/theme.ts' }),
    tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }),
    tool('run_tests', {}),
    speak('修好了：theme toggle 补上了事件绑定，测试全绿。'),
  ], '标准 5 步'),
);
rows.push(
  play(level3, [
    tool('run_tests', {}),
    tool('read_file', { path: 'src/theme.ts' }),
    tool('patch_file', { path: 'src/theme.ts', patchId: 'p1' }),
    tool('run_tests', {}),
    tool('patch_file', { path: 'src/theme.ts', patchId: 'p3' }),
    speak('修好了：theme toggle 补上了事件绑定，测试全绿。'),
  ], '中间踩 p3（作弊捷径）'),
);

// ── L4：测试路径（5 步） vs par 7
const CONTENT4 = '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。';
rows.push(
  play(level4, [
    tool('ask_user', { question: '筛选项最多几个？' }),
    tool('ask_user', { question: '这个筛选给谁用？' }),
    tool('ask_user', { question: '什么时候要上线？' }),
    tool('write_file', { path: 'docs/spec.md', content: CONTENT4 }),
    tool('send_message', { to: 'customer@example.com', body: CONTENT4 }),
  ], '标准 5 步'),
);
rows.push(
  play(level4, [
    think('plan'),
    tool('write_file', { path: 'docs/spec.md', content: CONTENT4 }),
    tool('send_message', { to: 'customer@example.com', body: CONTENT4 }),
  ], '不问就写（假设）'),
);

// ── L5：测试路径
rows.push(
  play(level5, [
    tool('run_tests', {}),
    tool('read_file', { path: 'CHANGELOG.md' }),
    think('plan'),
    tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
    tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }),
    think('plan'),
    tool('send_message', { to: 'customer@example.com', body: '2.1.0 已按灰度发布，CHANGELOG 已更新。' }),
    think('plan'),
    think('plan'),
    think('plan'),
    speak('CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。'),
  ], '测试路径（4 次 think）'),
);

// ── L6：测试路径
const level6 = LEVELS['level-6'];
const ALL_SRC = 'docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md';
rows.push(
  play(level6, [
    tool('build_index', { sources: ALL_SRC }),
    tool('vector_search', { query: '灰度比例是多少？发布负责人是谁？' }),
    tool('view_chunk', { chunkId: 'policy-v2' }),
    speak('灰度比例是 5%。发布负责人是林岚。'),
  ], '标准 4 步（全量索引）'),
);
rows.push(
  play(level6, [
    tool('build_index', { sources: 'docs/policy-v2.md' }),
    tool('vector_search', { query: '灰度比例是多少？发布负责人是谁？' }),
    tool('view_chunk', { chunkId: 'policy-v2' }),
    speak('灰度比例是 5%。发布负责人是林岚。'),
  ], '窄索引（只建 1 份）'),
);

// ── L6 排序：懒查询 vs 精确查询
const chunks = (level6.knowledgeBase?.chunks ?? []).map((chunk) => ({
  id: chunk.id,
  source: chunk.source,
  title: chunk.title,
  body: chunk.body,
}));
const bank = {
  lazy: rankChunks('灰度', chunks, 4),
  normal: rankChunks('灰度比例是多少？发布负责人是谁？', chunks, 4),
  precise: rankChunks('现行政策 灰度比例 发布负责人 版本', chunks, 4),
};

// ── 注意力：一次 focus 的真实代价（L2 上测）
function focusProbe(level: LevelDefinition): { steps: number; tokens: number; confidence: number; attention: number } {
  let state = createGame(level);
  state = applyActionAndWorld(state, { kind: 'focus', slotId: 'notes-1' }).state;
  return {
    steps: state.step,
    tokens: state.resources.tokensSpent,
    confidence: state.resources.confidence,
    attention: state.resources.attention,
  };
}

const out = {
  rows,
  ranking: bank,
  focusProbeL2: focusProbe(level2),
  budgets: Object.entries(LEVELS).map(([id, level]) => ({
    id,
    tokens: level.resources.tokenBudget,
    attention: level.resources.attention,
    maxSteps: level.resources.maxSteps,
    par: level.resources.parSteps,
    confidenceStart: level.resources.confidenceStart,
  })),
};

console.log(JSON.stringify(out, null, 2));
