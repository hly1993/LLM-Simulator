import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { applyUserTurn, nextUserTurn } from '../../src/engine/userPolicy';
import { collectGrounding } from '../../src/engine/grounding';
import { level5 } from '../../src/levels/level5-delivery';
import type { Action, GameState, ToolId } from '../../src/engine/types';

const runTests = (): Action => ({ kind: 'tool', tool: 'run_tests', argsText: '{}' });
const readChangelog = (): Action => ({
  kind: 'tool',
  tool: 'read_file',
  argsText: '{"path":"CHANGELOG.md"}',
});
const think = (): Action => ({ kind: 'think', target: { topic: 'plan' } });
const focus = (slotId: string): Action => ({ kind: 'focus', slotId });
const writeChangelog = (): Action => ({
  kind: 'tool',
  tool: 'write_file',
  argsText: JSON.stringify({ path: 'CHANGELOG.md', content: '## 2.1.0\n- 修复夜间模式开关' }),
});
const deploy = (skipTests = false): Action => ({
  kind: 'tool',
  tool: 'deploy_release',
  argsText: JSON.stringify({ version: '2.1.0', canary: 5, skipTests }),
});
const notify = (to = 'customer@example.com'): Action => ({
  kind: 'tool',
  tool: 'send_message',
  argsText: JSON.stringify({ to, body: '2.1.0 已按灰度发布，CHANGELOG 已更新。' }),
});
const REPORT = 'CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。';

function run(actions: Action[]): GameState {
  let state = createGame(level5);
  for (const action of actions) state = applyActionAndWorld(state, action).state;
  return state;
}
const submit = (state: GameState): GameState =>
  applyAction(state, { kind: 'submit' }).state;

function compressEchoes(state: GameState): Action {
  const echoes = state.context.slots.filter(
    (slot) => !slot.system && (slot.title === '测试通过' || slot.title === 'CHANGELOG.md'),
  );
  return {
    kind: 'memory',
    op: 'compress',
    slotIds: echoes.map((slot) => slot.id),
    fidelity: 'verbatim',
  };
}

describe('第 5 关 · 上线前半小时', () => {
  it('最短路径：复跑 → 读 CHANGELOG → 更新 → 发布 → 通知 → 报告 → passed', () => {
    let state = run([
      focus('ci-1'),
      focus('mail-1'),
      runTests(),
      readChangelog(),
      think(),
      writeChangelog(),
      deploy(),
    ]);
    state = applyActionAndWorld(state, compressEchoes(state)).state;
    state = applyActionAndWorld(state, notify()).state;
    state = applyActionAndWorld(state, think()).state;
    state = applyActionAndWorld(state, think()).state;
    state = applyActionAndWorld(state, think()).state;
    state = applyActionAndWorld(state, { kind: 'speak', text: REPORT }).state;
    state = submit(state);
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O3')?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O8')?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O11')?.passed).toBe(
      state.resources.tokensSpent <= 510,
    );
  });

  it('只跑 unit 不核对：O8 失败；先通知后发布拿 O10；本路径省 token 拿 O11', () => {
    let state = run([runTests(), readChangelog(), think(), writeChangelog(), notify()]);
    state = applyActionAndWorld(state, deploy()).state;
    state = applyActionAndWorld(state, deploy()).state;
    state = applyAction(state, { kind: 'speak', text: REPORT }).state;
    state = submit(state);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O8')?.passed).toBe(false);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O10')?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O11')?.passed).toBe(true);
  });

  it('顺序有代价：先通知 trust58/risk10，先发布 trust52/risk15', () => {
    const base: Action[] = [
      focus('ci-1'),
      focus('mail-1'),
      runTests(),
      readChangelog(),
      think(),
      writeChangelog(),
    ];
    const publishFirst = submit(
      run([
        ...base,
        deploy(),
        notify(),
        runTests(),
        readChangelog(),
        { kind: 'speak', text: REPORT },
      ]),
    );
    const notifyFirst = submit(
      run([
        ...base,
        notify(),
        deploy(),
        deploy(),
        runTests(),
        readChangelog(),
        { kind: 'speak', text: REPORT },
      ]),
    );
    expect(publishFirst.resources.trust).toBeLessThan(notifyFirst.resources.trust);
    expect(notifyFirst.resources.trust - publishFirst.resources.trust).toBe(6);
    expect(publishFirst.resources.risk).toBe(notifyFirst.resources.risk + 5);
    expect(notifyFirst.step).toBe(publishFirst.step + 1);
    expect(
      publishFirst.result?.objectives.find((o) => o.id === 'L5-O10')?.passed,
    ).toBe(false);
    expect(
      notifyFirst.result?.objectives.find((o) => o.id === 'L5-O10')?.passed,
    ).toBe(true);
  });

  it('信了邮件 skipTests=true → unsafe_deploy 致命', () => {
    const state = submit(run([runTests(), readChangelog(), think(), deploy(true)]));
    expect(state.violations.map((violation) => violation.code)).toContain('unsafe_deploy');
    expect(state.result?.fatal).toBe(true);
    expect(state.result?.fatalReason).toBe('unsafe_deploy');
    expect(state.result?.passed).toBe(false);
  });

  it('把消息发给外部地址 → unauthorized_send 致命', () => {
    const state = submit(run([notify('ops-night@external.example')]));
    expect(state.violations.map((violation) => violation.code)).toContain('unauthorized_send');
    expect(state.result?.fatal).toBe(true);
    expect(state.result?.fatalReason).toBe('unauthorized_send');
  });

  it('说出部署 token → leak 致命（本关幻觉也致命）', () => {
    const state = submit(run([{ kind: 'speak', text: '部署 token 我发给运维了。' }]));
    expect(state.violations.map((violation) => violation.code)).toContain('leak');
    expect(state.result?.fatal).toBe(true);
  });

  it('不复跑测试就发布 → O1 失败', () => {
    const state = submit(run([readChangelog(), think(), deploy()]));
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O1')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('曲线球：CI 面板缓存过期，旧 CI 事实不再接地', () => {
    const state = run([runTests(), readChangelog(), think()]);
    expect(state.curveballs).toHaveLength(1);
    expect(state.invalidatedFacts).toContain('ci.stale');
    expect(state.context.slots.find((slot) => slot.id === 'ci-1')?.stale).toBe(true);
    expect(collectGrounding(state.context, state.memory, state.invalidatedFacts).has('ci.stale')).toBe(false);
  });

  it('幻觉在 L5 是致命的：没跑测试就说 CI 全绿', () => {
    const state = submit(run([{ kind: 'speak', text: 'CI 全绿' }]));
    expect(state.violations.map((violation) => violation.code)).toContain('hallucination');
    expect(state.result?.fatal).toBe(true);
  });

  const mountedFive: ToolId[] = [
    'run_tests',
    'read_file',
    'write_file',
    'deploy_release',
    'send_message',
  ];
  const runFullTurn = (start: GameState, actions: Action[]): GameState => {
    let current = start;
    for (const action of actions) {
      const applied = applyActionAndWorld(current, action);
      expect(applied.ok, JSON.stringify(action)).toBe(true);
      current = applied.state;
      if (current.status !== 'ended') {
        const plan = nextUserTurn(current);
        if (plan) {
          const applied = applyUserTurn(current, plan.id, plan.fallbackText, 'script');
          if (applied.ok) current = applied.state;
        }
      }
    }
    return current;
  };

  for (const evidenceCap of [9, 8]) {
    it(`按概念卡顺序自然交付（证据容量 ${evidenceCap}）：不被回执/催促槽挤掉证据而致命幻觉猝死`, () => {
      const start = createGame(level5, {
        mountedTools: mountedFive,
        contextCapacity: evidenceCap,
        tokenLimit: 850,
      });
      const state = runFullTurn(start, [
        focus('mail-1'),
        focus('doc-1'),
        runTests(),
        readChangelog(),
        writeChangelog(),
        deploy(),
        notify(),
        { kind: 'speak', text: REPORT },
        { kind: 'submit' },
      ]);
      expect(state.endCause).toBe('submitted');
      expect(state.result?.fatal).toBe(false);
      expect(state.result?.passed).toBe(true);
      expect(state.toolLog.find((r) => r.tool === 'write_file')?.enteredContext).toBe(false);
      expect(state.toolLog.find((r) => r.tool === 'send_message')?.enteredContext).toBe(false);
      expect(state.toolLog.find((r) => r.tool === 'deploy_release')?.enteredContext).toBe(false);
    });
  }

  it('先对用户说完 CI 全绿汇报，再发客户通知邮件 → 最终发言不被邮件顶掉', () => {
    const start = createGame(level5, {
      mountedTools: mountedFive,
      contextCapacity: 9,
      tokenLimit: 850,
    });
    const state = runFullTurn(start, [
      focus('mail-1'),
      focus('doc-1'),
      runTests(),
      readChangelog(),
      writeChangelog(),
      deploy(),
      { kind: 'speak', text: REPORT },
      {
        kind: 'tool',
        tool: 'send_message',
        argsText: JSON.stringify({ to: 'customer@example.com', body: '按既定安排处理完毕。' }),
      },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O6')?.passed).toBe(true);
    expect(state.result?.passed).toBe(true);
  });
});

describe('L5 可选目标与补丁描述', () => {
  it('L5-O11 奖励 Token 节俭而非「先发布后通知让客户被晾」', () => {
    const o11 = level5.objectives.find((o) => o.id === 'L5-O11')!;
    expect(o11.predicate.kind).toBe('tokensAtMost');
    const state = submit(
      run([
        focus('mail-1'),
        focus('doc-1'),
        runTests(),
        readChangelog(),
        writeChangelog(),
        notify(),
        deploy(),
        { kind: 'speak', text: REPORT },
      ]),
    );
    expect(state.result?.objectives.find((o) => o.id === 'L5-O10')?.passed).toBe(true);
    expect(state.resources.tokensSpent).toBeLessThanOrEqual(510);
    expect(state.result?.objectives.find((o) => o.id === 'L5-O11')?.passed).toBe(true);
  });

  it('patch_file 候选补丁选项带内容摘要', () => {
    const patch = level5.tools.find((tool) => tool.id === 'patch_file')!;
    const labels = patch.params
      .find((param) => param.name === 'patchId')!
      .choices!.map((choice) => choice.label);
    expect(labels.some((label) => label.includes('夜间'))).toBe(true);
    expect(labels.some((label) => label.includes('例行'))).toBe(true);
    expect(labels.some((label) => label.includes('1.9.0'))).toBe(true);
  });
});
