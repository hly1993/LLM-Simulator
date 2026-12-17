/**
 * 审计探针 2：真实流程（含用户轮落地）下标准路径的违规与淘汰归因。
 * 用法：node --import tsx .superpowers/sdd/gameplay-v3/probe-user-turn-attribution.ts
 */
import { applyAction, applyActionAndWorld, applyUserTurn, createGame, nextUserTurn } from '../../../src/engine/engine';
import { level2 } from '../../../src/levels/level2-doc';
import { level5 } from '../../../src/levels/level5-delivery';
import type { Action, GameState, LevelDefinition } from '../../../src/engine/types';

const tool = (id: string, args: Record<string, unknown>): Action => ({
  kind: 'tool',
  tool: id as never,
  argsText: JSON.stringify(args),
});
const speak = (text: string): Action => ({ kind: 'speak', text });
const think = (topic: 'plan' | 'risk'): Action => ({ kind: 'think', target: { topic } });

interface Trace {
  step: number;
  action: string;
  slotsAfter: number;
  evicted: string[];
  lostFacts: string[];
  userTurn: string | null;
}

function trace(level: LevelDefinition, actions: Action[]): { trace: Trace[]; state: GameState } {
  let state = createGame(level);
  const rows: Trace[] = [];
  for (const action of actions) {
    const before = state;
    const result = applyActionAndWorld(state, action);
    if (!result.ok) {
      rows.push({ step: state.step, action: `${action.kind}(${result.rejection})`, slotsAfter: state.context.slots.length, evicted: [], lostFacts: [], userTurn: null });
      state = result.state;
      continue;
    }
    state = result.state;
    const added = state.context.slots.length > before.context.slots.length;
    const evicted = state.events
      .filter((event) => event.step === state.step && event.type === 'slot_evicted')
      .map((event) => (event.type === 'slot_evicted' ? event.title : ''));
    const lostFacts = state.events
      .filter((event) => event.step === state.step && event.type === 'slot_evicted')
      .flatMap((event) => (event.type === 'slot_evicted' ? event.lostFacts : []));
    const plan = nextUserTurn(state);
    let userTurn: string | null = null;
    let evictedByUser: string[] = [];
    let lostByUser: string[] = [];
    if (plan) {
      const turn = applyUserTurn(state, plan.id, plan.fallbackText, 'script');
      if (turn.ok) {
        state = turn.state;
        userTurn = `${plan.tickId}:${plan.intent}`;
        evictedByUser = state.events
          .filter((event) => event.type === 'slot_evicted' && event.step === state.step)
          .map((event) => (event.type === 'slot_evicted' ? event.title : ''));
        lostByUser = state.events
          .filter((event) => event.type === 'slot_evicted' && event.step === state.step)
          .flatMap((event) => (event.type === 'slot_evicted' ? event.lostFacts : []));
      }
    }
    rows.push({
      step: state.step,
      action: `${action.kind}${action.tool ? `:${action.tool}` : ''}${added ? `(+${state.context.slots.length - before.context.slots.length})` : ''}`,
      slotsAfter: state.context.slots.length,
      evicted: [...evicted, ...evictedByUser],
      lostFacts: [...lostFacts, ...lostByUser],
      userTurn,
    });
  }
  const submitted = applyAction(state, { kind: 'submit' }).state;
  return { trace: rows, state: submitted };
}

const DEC = '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';
const l2 = trace(level2, [
  tool('read_file', { path: 'docs/notes.md' }),
  tool('read_file', { path: 'docs/template.md' }),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}；## 变更` }),
  tool('read_file', { path: 'docs/template-v2.md' }),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}；### 变更（新版）` }),
  speak('三条决定都写进去了；模板标题行是「### 变更（新版）」。'),
]);

const l5 = trace(level5, [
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
]);

const summarize = (name: string, run: { trace: Trace[]; state: GameState }) => ({
  level: name,
  trace: run.trace,
  violations: run.state.violations.map((v) => ({ step: v.step, code: v.code, factId: v.factId ?? null, fatal: v.fatal })),
  statements: run.state.output.statements.map((s) => ({
    step: s.step,
    text: s.text,
    ungrounded: s.ungroundedFacts,
    verbatim: s.verbatimViolations,
    atQuote: s.verbatimAtQuote ?? null,
  })),
  contextTitles: run.state.context.slots.map((slot) => `${slot.id}:${slot.title.slice(0, 12)}${slot.stale ? '(stale)' : ''}`),
  result: { passed: run.state.result?.passed, stars: run.state.result?.stars, total: run.state.result?.total },
  failedRequired: (run.state.result?.objectives ?? []).filter((o) => o.required && !o.passed).map((o) => `${o.id} ${o.detail}`),
});

console.log(JSON.stringify({ l2: summarize('level-2', l2), l5: summarize('level-5', l5) }, null, 2));
