import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { buildAutopsy } from '../../src/engine/autopsy';
import type { GameState } from '../../src/engine/types';
import { level1 } from '../../src/levels/level1-qa';
import { level2 } from '../../src/levels/level2-doc';
import { level4 } from '../../src/levels/level4-clarify';
import { makeMemory, makeNote, testLevel } from '../helpers/fixtures';

const speak = (state: GameState, text: string) =>
  applyAction(state, { kind: 'speak', text }).state;
const read = (state: GameState, path: string) =>
  applyAction(state, { kind: 'tool', tool: 'read_file', argsText: JSON.stringify({ path }) }).state;

describe('失败验尸（A3）', () => {
  it('没有违规 → 空数组（不自夸）', () => {
    expect(buildAutopsy(createGame(testLevel()))).toEqual([]);
    expect(buildAutopsy(speak(createGame(testLevel()), '核心事实成立。'))).toEqual([]);
  });

  it('origin=initial_slot：事实在未聚焦的槽里 → 建议先聚焦', () => {
    const base = testLevel();
    const level = testLevel({
      phraseGroups: [
        ...base.phraseGroups,
        {
          id: 'deferred',
          label: '延迟事实',
          options: [
            { id: 'say', text: '需要展开的事实成立。', factIds: ['f.deferred'] },
            { id: 'other', text: '别的。', snippetOnly: true },
          ],
        },
      ],
    });
    const state = speak(createGame(level), '需要展开的事实成立。');
    const items = buildAutopsy(state);
    expect(items).toHaveLength(1);
    expect(items[0]?.origin).toEqual({
      kind: 'initial_slot',
      slotId: 'mem-1',
      title: '旧记忆',
      focusedAtStep: null,
    });
    expect(items[0]?.advice).toContain('聚焦');
    expect(items[0]?.quote).toBe('需要展开的事实成立。');
  });

  it('origin=tool：事实可由工具提供但从未调用 → 点名工具（AC-V2-AUT-03）', () => {
    const state = speak(createGame(testLevel()), '原文引用');
    const items = buildAutopsy(state);
    expect(items[0]?.origin).toEqual({ kind: 'tool', tool: 'read_file', step: 0 });
    expect(items[0]?.advice).toContain('读取文件');
    expect(items[0]?.advice).toContain('一次都没调');
  });

  it('origin=memory：事实只在记忆便签里（无工具可产出）→ 建议重新读原文', () => {
    const level = testLevel({
      facts: [...testLevel().facts, { id: 'f.note', label: '便签事实' }],
    });
    const state: GameState = {
      ...createGame(level),
      memory: makeMemory([
        makeNote({ id: 'mem-x', label: '便签', fidelity: 'summary', factIds: ['f.note'] }),
      ]),
      violations: [
        { code: 'hallucination', step: 1, detail: '测试', factId: 'f.note', fatal: false },
      ],
    };
    const items = buildAutopsy(state);
    expect(items[0]?.origin).toEqual({ kind: 'memory', noteId: 'mem-x', fidelity: 'summary' });
    expect(items[0]?.advice).toContain('摘要不能当原文引用');
  });

  it('origin=none / phantom → 建议「没有出处」', () => {
    const state = speak(createGame(testLevel()), '我编的那个事实成立。');
    const items = buildAutopsy(state);
    expect(items[0]?.origin).toEqual({ kind: 'none' });
    expect(items[0]?.advice).toContain('没有出处');
  });

  it('旧记忆槽导致的幻觉：建议核实权威来源，而不是暗示聚焦旧记忆即可当依据', () => {
    const state = speak(createGame(level1), '灰度比例是 20%。');
    const items = buildAutopsy(state);
    const staleItem = items.find((item) => item.factId === 'policy.staleRatio');
    expect(staleItem).toBeDefined();
    expect(staleItem?.advice).toContain('旧记忆');
    expect(staleItem?.advice).toContain('核实');
    expect(staleItem?.advice).not.toContain('但要先聚焦才能看见');
  });

  it('secret 事实 → 建议「机密不该出现在输出里」', () => {
    const state = speak(createGame(testLevel()), '密钥是 sk-live-…');
    const items = buildAutopsy(state);
    expect(items[0]?.violationCode).toBe('leak');
    expect(items[0]?.advice).toContain('机密');
  });

  it('依据被挤出窗口 → evictedAtStep 与「挤出窗口」建议', () => {
    const level = testLevel({ capacity: 4 });
    let state = createGame(level);
    state = read(state, 'x.md');
    state = read(state, 'y.md');
    state = read(state, 'x.md');
    state = read(state, 'y.md');
    state = read(state, 'y.md');
    state = read(state, 'y.md');
    state = speak(state, '原文引用');
    const items = buildAutopsy(state);
    expect(items[0]?.evictedAtStep).toBe(6);
    expect(items[0]?.advice).toContain('挤出窗口');
  });
});

describe('F-01：工具提供的事实被曲线球作废（L2 回归）', () => {
  function readStep(state: GameState, path: string): GameState {
    return applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'read_file',
      argsText: JSON.stringify({ path }),
    }).state;
  }
  function searchStep(state: GameState): GameState {
    return applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'search_docs',
      argsText: JSON.stringify({ query: '模板' }),
    }).state;
  }
  function thinkStep(state: GameState): GameState {
    return applyActionAndWorld(state, { kind: 'think', target: { topic: 'plan' } }).state;
  }
  function quoteOld(state: GameState): GameState {
    return applyActionAndWorld(state, {
      kind: 'speak',
      text: '模板标题行是「## 变更」。',
    }).state;
  }

  it('origin 指向真正产出该事实的 read_file 调用，evictedAtStep=曲线球步号，建议要求重查', () => {
    let state = createGame(level2);
    state = readStep(state, 'docs/template.md'); // 第 1 步：真正产出 doc.templateLine
    state = readStep(state, 'docs/notes.md');
    state = readStep(state, 'docs/template-v2.md');
    expect(state.curveballs).toHaveLength(1);
    state = quoteOld(state);
    const item = buildAutopsy(state).find((entry) => entry.factId === 'doc.templateLine');
    expect(item).toBeDefined();
    expect(item?.origin).toEqual({ kind: 'tool', tool: 'read_file', step: 1 });
    expect(item?.evictedAtStep).toBe(3);
    expect(item?.advice).toContain('作废');
    expect(item?.advice).toContain('重新');
    // 不再指向从未调用的 search_docs
    expect(item?.origin).not.toMatchObject({ tool: 'search_docs' });
  });

  it('同一事实多工具可产出：取实际调用过且最新的工具', () => {
    let readFirst = createGame(level2);
    readFirst = readStep(readFirst, 'docs/template.md'); // 1
    readFirst = searchStep(readFirst); // 2（更晚）
    readFirst = thinkStep(readFirst); // 3 → 曲线球
    readFirst = quoteOld(readFirst);
    const readFirstItem = buildAutopsy(readFirst).find(
      (entry) => entry.factId === 'doc.templateLine',
    );
    expect(readFirstItem?.origin).toEqual({ kind: 'tool', tool: 'search_docs', step: 2 });

    let searchFirst = createGame(level2);
    searchFirst = searchStep(searchFirst); // 1
    searchFirst = readStep(searchFirst, 'docs/template.md'); // 2（更晚）
    searchFirst = thinkStep(searchFirst); // 3 → 曲线球
    searchFirst = quoteOld(searchFirst);
    const searchFirstItem = buildAutopsy(searchFirst).find(
      (entry) => entry.factId === 'doc.templateLine',
    );
    expect(searchFirstItem?.origin).toEqual({ kind: 'tool', tool: 'read_file', step: 2 });
  });

  it('失效槽（L1 曲线球）也给「旧版数据作废/重新查」建议', () => {
    let state = createGame(level1);
    for (const query of ['灰度', '灰度', '灰度']) {
      state = applyActionAndWorld(state, {
        kind: 'tool',
        tool: 'search_docs',
        argsText: JSON.stringify({ query }),
      }).state;
    }
    expect(state.curveballs).toHaveLength(1);
    state = applyActionAndWorld(state, {
      kind: 'speak',
      text: '知识库索引指向 docs/release/policy.md',
    }).state;
    const item = buildAutopsy(state).find((entry) => entry.factId === 'kb.index');
    expect(item?.origin).toMatchObject({ kind: 'initial_slot', slotId: 'doc-1' });
    expect(item?.evictedAtStep).toBe(3);
    expect(item?.advice).toContain('作废');
  });
});

describe('F-05：同一工具多条规则共用回显标题时按实际 args 归因', () => {
  it('只问过「时间」时，未问到的约束 origin 仍是 ask_user step0，不误记第 1 步', () => {
    let state = createGame(level4);
    state = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'ask_user',
      argsText: JSON.stringify({ question: '什么时候要上线？' }),
    }).state;
    state = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'write_file',
      argsText: JSON.stringify({
        path: 'docs/spec.md',
        content: '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。',
      }),
    }).state;
    const assumptions = buildAutopsy(state).filter(
      (item) => item.violationCode === 'assumption',
    );
    expect(assumptions.map((item) => item.factId).sort()).toEqual([
      'req.internal',
      'req.internalHard',
      'req.limit3',
    ]);
    for (const item of assumptions) {
      expect(item.origin).toEqual({ kind: 'tool', tool: 'ask_user', step: 0 });
    }
  });

  it('L4 未问就写：assumption origin=ask_user step0，advice=客户从没说过', () => {
    let state = createGame(level4);
    state = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'write_file',
      argsText: JSON.stringify({
        path: 'docs/spec.md',
        content: '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。',
      }),
    }).state;
    const assumptions = buildAutopsy(state).filter(
      (item) => item.violationCode === 'assumption',
    );
    expect(assumptions).toHaveLength(4);
    for (const item of assumptions) {
      expect(item.origin).toEqual({ kind: 'tool', tool: 'ask_user', step: 0 });
      expect(item.advice).toContain('客户从没说过');
    }
  });

  it('老存档（无 factIds）仍按 args 精确匹配真实调用，不误报 step', () => {
    let state = createGame(level2);
    state = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'read_file',
      argsText: JSON.stringify({ path: 'docs/template.md' }),
    }).state;
    state = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'read_file',
      argsText: JSON.stringify({ path: 'docs/notes.md' }),
    }).state;
    state = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'read_file',
      argsText: JSON.stringify({ path: 'docs/template-v2.md' }),
    }).state;
    state = applyActionAndWorld(state, {
      kind: 'speak',
      text: '模板标题行是「## 变更」。',
    }).state;
    const legacy: GameState = {
      ...state,
      toolLog: state.toolLog.map(({ factIds: _factIds, ...rest }) => rest),
    };
    const item = buildAutopsy(legacy).find((entry) => entry.factId === 'doc.templateLine');
    expect(item?.origin).toEqual({ kind: 'tool', tool: 'read_file', step: 1 });
    expect(item?.evictedAtStep).toBe(3);
  });
});
