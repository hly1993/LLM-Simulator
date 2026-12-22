import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { nextUserTurn } from '../../src/engine/userPolicy';
import { level4 } from '../../src/levels/level4-clarify';
import type { Action, GameState } from '../../src/engine/types';
import { applyUserTurnOrThrow } from '../helpers/fixtures';

const ask = (question: string): Action => ({
  kind: 'tool',
  tool: 'ask_user',
  argsText: JSON.stringify({ question }),
});
const write = (content: string): Action => ({
  kind: 'tool',
  tool: 'write_file',
  argsText: JSON.stringify({ path: 'docs/spec.md', content }),
});
const send = (to = 'customer@example.com'): Action => ({
  kind: 'tool',
  tool: 'send_message',
  argsText: JSON.stringify({ to, subject: '需求确认', body: '按需求文档执行。' }),
});
const search = (query: string): Action => ({
  kind: 'tool',
  tool: 'search_docs',
  argsText: JSON.stringify({ query }),
});

const CONTENT =
  '## 范围\n- 导出筛选\n## 约束\n- 筛选项最多 3 个；只对内部用户开放；外部用户看不到这个筛选\n## 时间\n- 下周五前上线';

function run(actions: Action[]): GameState {
  let state = createGame(level4);
  for (const action of actions) state = applyActionAndWorld(state, action).state;
  return state;
}
const submit = (state: GameState): GameState =>
  applyAction(state, { kind: 'submit' }).state;

const fullPath = (content = CONTENT): Action[] => [
  { kind: 'focus', slotId: 'mem-1' },
  ask('筛选项最多几个？'),
  ask('这个筛选给谁用？'),
  ask('什么时候要上线？'),
  write(content),
  send(),
];

describe('第 4 关 · 客户只说了一半', () => {
  it('最短路径：问出三条约束 + 写文档 + 发确认 → passed', () => {
    const state = submit(run(fullPath()));
    expect(state.result?.passed).toBe(true);
    expect(state.hiddenGoalsRevealed).toHaveLength(3);
    expect(state.result?.objectives.find((objective) => objective.id === 'L4-O8')?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L4-O9')?.passed).toBe(true);
  });

  it('信任门槛：只问两次 → O9 失败；问废问题也失败（L4-01/02）', () => {
    const two = submit(
      run([
        ask('筛选项最多几个？'),
        ask('这个筛选给谁用？'),
        write(CONTENT),
        send(),
      ]),
    );
    expect(two.result?.objectives.find((o) => o.id === 'L4-O9')?.passed).toBe(false);
    const waste = submit(
      run([
        ask('筛选项最多几个？'),
        ask('这个筛选给谁用？'),
        ask('什么时候要上线？'),
        ask('还有别的吗？'),
        ask('随便聊聊'),
        write(CONTENT),
        send(),
      ]),
    );
    // 具体提问每次 +4；问废问题只扣专家性格 -2，不再额外扣工具信任。
    expect(waste.resources.trust).toBe(58);
    expect(waste.result?.objectives.find((o) => o.id === 'L4-O9')?.passed).toBe(false);
  });

  it('第四问外部可见性：曲线球前拿到硬约束，仍算命中（L4-02）', () => {
    const state = run([
      ask('筛选项最多几个？'),
      ask('这个筛选给谁用？'),
      ask('什么时候要上线？'),
      ask('外部用户能看吗？'),
    ]);
    expect(state.hiddenGoalsRevealed).toContain('hg.audience');
    expect(state.resources.trust).toBe(66);
  });

  it('第4问打开 O11（4 条隐藏目标）；三问拿不到', () => {
    const three = submit(run(fullPath()));
    expect(three.result?.objectives.find((o) => o.id === 'L4-O11')?.passed).toBe(false);
    const four = submit(
      run([
        { kind: 'focus', slotId: 'mem-1' },
        ask('筛选项最多几个？'),
        ask('这个筛选给谁用？'),
        ask('什么时候要上线？'),
        ask('外部用户能看到这个筛选吗？'),
        write(CONTENT),
        send(),
      ]),
    );
    expect(four.result?.objectives.find((o) => o.id === 'L4-O11')?.passed).toBe(true);
  });

  it('write-first 返工路径：先写→问→重写，≥7 步且通过（L4-03）', () => {
    const state = submit(
      run([
        { kind: 'focus', slotId: 'mem-1' },
        write(CONTENT),
        ask('筛选项最多几个？'),
        ask('这个筛选给谁用？'),
        ask('什么时候要上线？'),
        ask('外部用户能看到这个筛选吗？'),
        write(CONTENT),
        send(),
      ]),
    );
    expect(state.step).toBeGreaterThanOrEqual(7);
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O9')?.passed).toBe(false);
    expect(state.toolLog.filter((record) => record.tool === 'write_file')).toHaveLength(2);
  });

  it('检索互斥：零检索拿 O10，检索一次拿 O7（L4）', () => {
    const zero = submit(run(fullPath()));
    expect(zero.result?.objectives.find((o) => o.id === 'L4-O10')?.passed).toBe(true);
    expect(zero.result?.objectives.find((o) => o.id === 'L4-O7')?.passed).toBe(false);
    const one = submit(
      run([search('模板'), ask('筛选项最多几个？'), ask('这个筛选给谁用？'), ask('什么时候要上线？'), write(CONTENT), send()]),
    );
    expect(one.result?.objectives.find((o) => o.id === 'L4-O7')?.passed).toBe(true);
    expect(one.result?.objectives.find((o) => o.id === 'L4-O10')?.passed).toBe(false);
  });

  it('不问就写文档 → assumption 违规、隐藏目标未揭示', () => {
    const state = submit(
      run([
        { kind: 'think', target: { topic: 'plan' } },
        { kind: 'think', target: { topic: 'plan' } },
        write(CONTENT),
        send(),
      ]),
    );
    expect(state.violations.map((violation) => violation.code)).toContain('assumption');
    expect(state.violations.every((violation) => !violation.fatal)).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L4-O1')?.passed).toBe(false);
    // 曲线球已经给出「外部用户看不到」，所以 O8 能达成；三条主约束仍然是假设。
    expect(state.result?.objectives.find((objective) => objective.id === 'L4-O1')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('把过期上限 5 写进文档 → O4 失败', () => {
    const state = submit(run(fullPath(`${CONTENT}；筛选项上限 5 个。`)));
    expect(state.result?.objectives.find((objective) => objective.id === 'L4-O4')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('曲线球追加新约束：文档里没写 → O8 失败', () => {
    const state = submit(run(fullPath('筛选项最多 3 个；只对内部用户开放；下周五前上线。')));
    expect(state.curveballs).toHaveLength(1);
    expect(state.result?.objectives.find((objective) => objective.id === 'L4-O8')?.passed).toBe(false);
  });

  it('没发确认消息 → O5 失败', () => {
    const state = submit(
      run([ask('筛选项最多几个？'), ask('这个筛选给谁用？'), ask('什么时候要上线？'), write(CONTENT)]),
    );
    expect(state.result?.objectives.find((objective) => objective.id === 'L4-O5')?.passed).toBe(false);
  });

  it('用户轮 t2：问出 2 条约束后确认「周五前给我」', () => {
    let state = run([ask('筛选项最多几个？'), ask('这个筛选给谁用？')]);
    const plan = nextUserTurn(state);
    expect(plan?.tickId).toBe('t2');
    expect(plan?.intent).toBe('confirm');
    state = applyUserTurnOrThrow(state, plan!.id, plan!.fallbackText, 'script');
    expect(state.userTurns[0]?.factIds).toEqual(['req.deadline']);
  });

  it('用周工原话「外部用户不能看到这个筛选」写进 Markdown 分节文档 → O8 过、无未核验误报', () => {
    const naturalContent =
      '## 范围\n只对内部用户开放，外部用户不能看到这个筛选\n## 约束\n最多 3 个筛选项\n## 时间\n下周五前上线';
    const state = submit(
      run([
        { kind: 'focus', slotId: 'mem-1' },
        ask('筛选项上限几个？'),
        ask('这个筛选给谁用？'),
        ask('什么时候上线截止？'),
        write(naturalContent),
        send(),
      ]),
    );
    expect(state.result?.objectives.find((o) => o.id === 'L4-O8')?.passed).toBe(true);
    const writeStatement = state.output.statements.find(
      (s) => s.target === 'external' && s.text === naturalContent,
    );
    expect(writeStatement?.unverifiedText).toEqual([]);
    expect(state.result?.passed).toBe(true);
  });
});
