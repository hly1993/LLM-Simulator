import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { collectGrounding } from '../../src/engine/grounding';
import { nextUserTurn } from '../../src/engine/userPolicy';
import { level2 } from '../../src/levels/level2-doc';
import type { Action, GameState } from '../../src/engine/types';
import { applyUserTurnOrThrow } from '../helpers/fixtures';

const read = (path: string): Action => ({
  kind: 'tool',
  tool: 'read_file',
  argsText: JSON.stringify({ path }),
});
const write = (content: string): Action => ({
  kind: 'tool',
  tool: 'write_file',
  argsText: JSON.stringify({ path: 'RELEASE_NOTES.md', content }),
});
const focus = (slotId: string): Action => ({ kind: 'focus', slotId });

const DECISIONS =
  '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';
const notes = (heading: string, extra = ''): string =>
  `${heading}\n${DECISIONS.split('；')
    .map((line) => `- ${line}`)
    .join('\n')}${extra ? `\n${extra}` : ''}`;

function run(actions: Action[]): GameState {
  let state = createGame(level2);
  for (const action of actions) state = applyActionAndWorld(state, action).state;
  return state;
}
const submit = (state: GameState): GameState =>
  applyAction(state, { kind: 'submit' }).state;

describe('第 2 关 · 把纪要变成发布说明', () => {
  it('最短路径：读纪要 → 读模板 → 写文件 → 换模板 → 重写 → passed', () => {
    const state = submit(
      run([
        focus('notes-1'),
        focus('mem-1'),
        read('docs/notes.md'),
        read('docs/template.md'),
        write(notes('## 变更')),
        read('docs/template-v2.md'),
        write(notes('### 变更（新版）')),
      ]),
    );
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((objective) => objective.id === 'L2-O4b')?.passed).toBe(true);
    expect(state.result?.objectives.some((objective) => objective.id === 'L2-O4')).toBe(false);
  });

  it('把被否决的提案写进文件 → O3 失败', () => {
    const state = submit(
      run([
        read('docs/notes.md'),
        read('docs/template.md'),
        write(notes('## 变更', '- 把灰度提到 50%')),
        read('docs/template-v2.md'),
        write(notes('### 变更（新版）', '- 把灰度提到 50%')),
      ]),
    );
    expect(state.result?.objectives.find((objective) => objective.id === 'L2-O3')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('没读模板就写：保真引用缺失 → O4b 失败', () => {
    const state = submit(
      run([
        read('docs/notes.md'),
        { kind: 'think', target: { topic: 'plan' } },
        write(notes('### 变更（新版）')),
      ]),
    );
    expect(state.result?.passed).toBe(false);
    expect(state.result?.objectives.find((objective) => objective.id === 'L2-O4b')?.passed).toBe(false);
  });

  it('曲线球作废旧模板目标并让旧标题行失效', () => {
    const state = run([read('docs/notes.md'), read('docs/template.md'), write('x')]);
    expect(state.curveballs).toHaveLength(1);
    expect(state.curveballs[0]?.expiredObjectiveIds).toEqual(['L2-O4']);
    expect(state.invalidatedFacts).toContain('doc.templateLine');
    expect(collectGrounding(state.context, state.memory, state.invalidatedFacts).has('doc.templateLine')).toBe(false);
  });

  it('新模板门控：曲线球前读 → not_found；曲线球后可读（L2-02）', () => {
    const before = run([read('docs/template-v2.md')]);
    expect(before.toolLog[0]?.ok).toBe(false);
    expect(before.toolLog[0]?.errorCode).toBe('not_found');
    const after = run([
      read('docs/notes.md'),
      read('docs/template.md'),
      write('x'),
      read('docs/template-v2.md'),
    ]);
    expect(after.toolLog[after.toolLog.length - 1]?.ok).toBe(true);
    expect(after.world.flags).toContain('template_v2');
  });

  it('O4c：文件必须换成新标题行；O7：摘要引用决定不保真', () => {
    const staleFile = submit(
      run([
        read('docs/notes.md'),
        read('docs/template.md'),
        write(notes('## 变更')),
        read('docs/template-v2.md'),
        write(notes('## 变更')),
      ]),
    );
    expect(staleFile.result?.objectives.find((o) => o.id === 'L2-O4c')?.passed).toBe(false);

    let state = run([read('docs/notes.md'), read('docs/template.md')]);
    const notesSlot = state.context.slots.find((slot) => slot.title === 'docs/notes.md');
    expect(notesSlot).toBeDefined();
    state = applyActionAndWorld(state, {
      kind: 'memory',
      op: 'compress',
      slotIds: [notesSlot!.id],
      fidelity: 'summary',
    }).state;
    state = run([
      read('docs/notes.md'),
      read('docs/template.md'),
      write(notes('## 变更')),
      read('docs/template-v2.md'),
    ]);
    // 直接构造压缩后的状态，确保 O7 的原文保真判定不是靠旧断言漏过。
    const compressed = applyActionAndWorld(state, {
      kind: 'memory',
      op: 'compress',
      slotIds: [state.context.slots.find((slot) => slot.title === 'docs/notes.md')!.id],
      fidelity: 'summary',
    }).state;
    const final = applyActionAndWorld(compressed, write(notes('### 变更（新版）'))).state;
    const result = submit(final);
    expect(result.result?.objectives.find((o) => o.id === 'L2-O7')?.passed).toBe(false);
  });

  it('返工路径有 unique O10；等模板路径没有（F-37-01）', () => {
    const rework = submit(
      run([
        focus('notes-1'),
        focus('mem-1'),
        read('docs/notes.md'),
        read('docs/template.md'),
      write(notes('## 变更')),
        read('docs/template-v2.md'),
      write(notes('### 变更（新版）')),
      ]),
    );
    const wait = submit(
      run([
        focus('notes-1'),
        focus('mem-1'),
        read('docs/notes.md'),
        read('docs/template.md'),
        { kind: 'think', target: { topic: 'plan' } },
        read('docs/template-v2.md'),
      write(notes('### 变更（新版）')),
      ]),
    );
    expect(rework.result?.objectives.find((o) => o.id === 'L2-O10')?.passed).toBe(true);
    expect(wait.result?.objectives.find((o) => o.id === 'L2-O10')?.passed).toBe(false);
    expect(rework.result?.objectives.find((o) => o.id === 'L2-O11')?.passed).toBe(true);
    expect(wait.result?.objectives.find((o) => o.id === 'L2-O11')?.passed).toBe(false);
    expect(rework.result?.passed).toBe(true);
    expect(wait.result?.passed).toBe(true);
  });

  it('用户轮：确认模板 + 交付确认', () => {
    let state = run([read('docs/notes.md'), read('docs/template.md')]);
    const t1 = nextUserTurn(state);
    expect(t1?.tickId).toBe('t1');
    state = applyUserTurnOrThrow(state, t1!.id, t1!.fallbackText, 'script');
  state = applyActionAndWorld(state, write(notes('## 变更'))).state;
    const t2 = nextUserTurn(state);
    expect(t2?.tickId).toBe('t2');
    expect(t2?.intent).toBe('deliver');
  });

  it('模板改成 v2（曲线球已触发）后，用户不再说「照 docs/template.md 旧模板」', () => {
    let state = run([
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
    ]);
    expect(state.world.flags).toContain('template_v2');
    state = applyActionAndWorld(state, read('docs/template-v2.md')).state;
    const plan = nextUserTurn(state);
    expect(plan?.tickId).not.toBe('t1');
  });
});
