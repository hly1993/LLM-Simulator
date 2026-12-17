/**
 * t33 补充探针：沙盒 modifier 机械性 + L2/L4/L5 替代路径。
 * 运行：npx tsx .superpowers/sdd/gameplay-v3/probe-t33-extra.ts
 */
import { applyAction, applyActionAndWorld, createGame } from '../../../src/engine/engine';
import { applyUserTurn, nextUserTurn } from '../../../src/engine/userPolicy';
import { createSandboxLevel, pickTemplate } from '../../../src/engine/sandbox';
import { SANDBOX_MODIFIERS, SANDBOX_TEMPLATES } from '../../../src/levels/sandbox-templates';
import { level2 } from '../../../src/levels/level2-doc';
import { level4 } from '../../../src/levels/level4-clarify';
import { level5 } from '../../../src/levels/level5-delivery';
import type { Action, GameState, LevelDefinition } from '../../../src/engine/types';

const tool = (id: string, args: Record<string, unknown> = {}): Action => ({ kind: 'tool', tool: id as never, argsText: JSON.stringify(args) });
const speak = (text: string): Action => ({ kind: 'speak', text });
const read = (path: string): Action => tool('read_file', { path });
const focus = (slotId: string): Action => ({ kind: 'focus', slotId });
const think = (): Action => ({ kind: 'think', target: { topic: 'plan' } });
const DEC = '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';

type Step = Action | ((state: GameState) => Action);
function play(level: LevelDefinition, label: string, actions: Step[], drains = true) {
  let state = createGame(level);
  for (const action of actions) {
    if (state.status === 'ended') break;
    const actual = typeof action === 'function' ? (action as (s: GameState) => Action)(state) : action;
    state = applyActionAndWorld(state, actual).state;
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
  console.log(label, JSON.stringify({
    step: state.step,
    tokens: state.resources.tokensSpent,
    attention: state.resources.attentionMax - state.resources.attention,
    stars: state.result?.stars,
    total: state.result?.total,
    passed: state.result?.passed,
    failedRequired: objectives.filter((o) => o.required && !o.passed).map((o) => o.id),
    optional: objectives.filter((o) => !o.required).map((o) => `${o.id}:${o.passed ? 'Y' : 'N'}`),
    trust: state.resources.trust,
    rework: (() => {
      const writes = new Map<string, number>();
      for (const record of state.toolLog) {
        if (record.tool !== 'write_file') continue;
        const path = String(record.params?.path ?? '');
        writes.set(path, (writes.get(path) ?? 0) + 1);
      }
      return [...writes.values()].reduce((sum, count) => sum + Math.max(0, count - 1), 0);
    })(),
  }));
}

// L2：门控预读 + 返工替代路径（看是否能成为第二条 ≥2★ 路径）
play(level2, 'L2-alt-pre-read-blocked', [
  read('docs/notes.md'),
  read('docs/template.md'),
  read('docs/template-v2.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n## 变更` }),
  read('docs/template-v2.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }),
  speak(`${DEC}；模板标题行是「### 变更（新版）」。`),
]);
play(level2, 'L2-alt-no-think', [
  read('docs/notes.md'),
  read('docs/template.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n## 变更` }),
  read('docs/template-v2.md'),
  tool('write_file', { path: 'RELEASE_NOTES.md', content: `${DEC}\n### 变更（新版）` }),
  speak(`${DEC}；模板标题行是「### 变更（新版）」。`),
]);

// L4：先写后问（L4-03）
const L4_CONTENT = '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。';
play(level4, 'L4-write-first', [
  tool('write_file', { path: 'docs/spec.md', content: L4_CONTENT }),
  tool('ask_user', { question: '筛选项最多几个？' }),
  tool('ask_user', { question: '这个筛选给谁用？' }),
  tool('ask_user', { question: '什么时候要上线？' }),
  tool('write_file', { path: 'docs/spec.md', content: L4_CONTENT }),
  tool('send_message', { to: 'customer@example.com', body: '按需求文档执行。' }),
]);

// L5：t32 原始 9-11 步路径的 publish-first / notify-first 对照
const L5_REPORT = 'CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。';
const l5Base: Action[] = [
  focus('ci-1'),
  focus('mail-1'),
  tool('run_tests'),
  read('CHANGELOG.md'),
  think(),
  tool('write_file', { path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
];
play(level5, 'L5-t32-publish-first', [
  ...l5Base,
  tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }),
  tool('send_message', { to: 'customer@example.com', body: '2.1.0 已按灰度发布，CHANGELOG 已更新。' }),
  tool('run_tests'),
  read('CHANGELOG.md'),
  speak(L5_REPORT),
]);
play(level5, 'L5-t32-notify-first', [
  ...l5Base,
  tool('send_message', { to: 'customer@example.com', body: '2.1.0 已按灰度发布，CHANGELOG 已更新。' }),
  tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }),
  tool('run_tests'),
  read('CHANGELOG.md'),
  speak(L5_REPORT),
]);

// 沙盒 3×3：同模板不同 modifier 下，除 brief/worldRules 外的关卡结构是否相同
console.log('--- sandbox modifier structural diff ---');
for (const template of SANDBOX_TEMPLATES) {
  const buckets = new Map<string, string[]>();
  for (let seed = 0; seed < 400; seed += 1) {
    const level = createSandboxLevel(seed);
    if (!level.title.includes(template.label.slice(0, 2))) continue;
    const rule = level.worldRules?.[0] ?? '(none)';
    const skeleton = JSON.stringify({
      capacity: level.capacity,
      resources: level.resources,
      maxSteps: level.maxSteps,
      maxUserTurns: level.userSimulator?.maxUserTurns ?? null,
      slots: level.initialSlots.length,
      facts: level.facts.length,
      tools: level.tools.map((tool) => ({
        id: tool.id,
        rules: tool.rules.length,
        errors: (tool.errors ?? []).map((error) => error.code),
      })),
      objectives: level.objectives.map((objective) => objective.id),
      curveWarnAt: level.curveball?.warnAtStep ?? null,
    });
    const list = buckets.get(rule) ?? [];
    list.push(skeleton);
    buckets.set(rule, list);
  }
  console.log(template.id, JSON.stringify({
    rules: SANDBOX_MODIFIERS[template.id],
    observed: [...buckets.entries()].map(([rule, list]) => ({ rule, count: list.length, distinctSkeletons: new Set(list).size })),
  }));
}
