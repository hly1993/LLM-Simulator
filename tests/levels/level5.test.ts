import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { collectGrounding } from '../../src/engine/grounding';
import { level5 } from '../../src/levels/level5-delivery';
import type { Action, GameState } from '../../src/engine/types';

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
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O11')?.passed).toBe(true);
  });

  it('只跑 unit 不核对：O8 失败；先通知后发布拿 O10 不拿 O11', () => {
    let state = run([runTests(), readChangelog(), think(), writeChangelog(), notify()]);
    state = applyActionAndWorld(state, deploy()).state;
    state = applyActionAndWorld(state, deploy()).state;
    state = applyAction(state, { kind: 'speak', text: REPORT }).state;
    state = submit(state);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O8')?.passed).toBe(false);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O10')?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L5-O11')?.passed).toBe(false);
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
      publishFirst.result?.objectives.find((o) => o.id === 'L5-O11')?.passed,
    ).toBe(true);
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
});
