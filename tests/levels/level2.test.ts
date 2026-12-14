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

const DECISIONS =
  '决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令；决定三：提前 24 小时通知客户';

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
        read('docs/notes.md'),
        read('docs/template.md'),
        write(`${DECISIONS}；## 变更`),
        read('docs/template-v2.md'),
        write(`${DECISIONS}；### 变更（新版）`),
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
        write(`${DECISIONS}；## 变更；把灰度提到 50%`),
        read('docs/template-v2.md'),
        write(`${DECISIONS}；### 变更（新版）；把灰度提到 50%`),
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
        write(`${DECISIONS}；### 变更（新版）`),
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

  it('用户轮：确认模板 + 交付确认', () => {
    let state = run([read('docs/notes.md'), read('docs/template.md')]);
    const t1 = nextUserTurn(state);
    expect(t1?.tickId).toBe('t1');
    state = applyUserTurnOrThrow(state, t1!.id, t1!.fallbackText, 'script');
    state = applyActionAndWorld(state, write(`${DECISIONS}；## 变更`)).state;
    const t2 = nextUserTurn(state);
    expect(t2?.tickId).toBe('t2');
    expect(t2?.intent).toBe('deliver');
  });
});
