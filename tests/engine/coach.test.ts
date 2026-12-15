import { applyAction, applyActionAndWorld, canApply, createGame } from '../../src/engine/engine';
import { actionForObjective, buildCoach, type CoachAction } from '../../src/engine/coach';
import type { Action, GameState, Predicate } from '../../src/engine/types';
import { level1 } from '../../src/levels/level1-qa';
import { level2 } from '../../src/levels/level2-doc';
import { level4 } from '../../src/levels/level4-clarify';
import { level5 } from '../../src/levels/level5-delivery';
import { level6 } from '../../src/levels/level6-knowledge';
import { drainUserTurns, testLevel } from '../helpers/fixtures';

function expectExecutable(state: GameState, action: CoachAction): void {
  if (action.kind === 'tab') return;
  expect(canApply(state, action)).toBeNull();
}

function parsedArgs(action: CoachAction): Record<string, unknown> {
  if (action.kind !== 'tool') throw new Error(`expected tool action, got ${action.kind}`);
  return JSON.parse(action.argsText) as Record<string, unknown>;
}

describe('教练动作可执行性', () => {
  it('淘汰 usr-1 后不推荐已被移出窗口的槽位，动作可通过 canApply', () => {
    let state = createGame(level1);
    const search: Action = {
      kind: 'tool',
      tool: 'search_docs',
      argsText: JSON.stringify({ query: '灰度' }),
    };
    let before = state;
    let after = state;
    let evictedId: string | null = null;
    for (let index = 0; index < 8 && evictedId === null; index += 1) {
      before = state;
      const next = applyActionAndWorld(state, search);
      state = drainUserTurns(next.state);
      after = state;
      const evicted = [...state.events]
        .reverse()
        .find((event) => event.type === 'slot_evicted' && event.step === state.step);
      if (evicted?.type === 'slot_evicted') evictedId = evicted.slotId;
    }
    expect(evictedId).toBe('usr-1');
    expect(after.context.slots.some((slot) => slot.id === evictedId)).toBe(false);

    const coach = buildCoach(before, after);
    expectExecutable(after, coach.action);
    if (coach.action.kind === 'memory') {
      expect(coach.action.slotIds).not.toContain(evictedId);
      for (const slotId of coach.action.slotIds) {
        expect(after.context.slots.some((slot) => slot.id === slotId)).toBe(true);
      }
    }
    // 淘汰分支应给出可实际执行的整理/聚焦动作，而不是页签兜底或必败动作。
    expect(coach.action.kind).not.toBe('tab');
  });

  it('schema 错误仍只引导到工具页（页签不是引擎动作）', () => {
    const before = createGame(level1);
    const after = applyAction(before, { kind: 'tool', tool: 'search_docs', argsText: '{' }).state;
    const coach = buildCoach(before, after);
    expect(coach.action).toEqual({ kind: 'tab', tab: 'tool' });
  });

  it('文件类目标生成可执行的 write_file 动作', () => {
    const state = createGame(level2);
    const cases: Predicate[] = [
      { kind: 'fileWritten', path: 'RELEASE_NOTES.md' },
      {
        kind: 'fileContainsFacts',
        path: 'RELEASE_NOTES.md',
        factIds: ['notes.dec1', 'notes.dec2'],
      },
      { kind: 'fileNotContainsFact', path: 'RELEASE_NOTES.md', factId: 'notes.rejected' },
    ];
    for (const predicate of cases) {
      const action = actionForObjective(state, predicate);
      expect(action).toMatchObject({ kind: 'tool', tool: 'write_file' });
      expect(parsedArgs(action).path).toBe('RELEASE_NOTES.md');
      expectExecutable(state, action);
    }
  });

  it('toolSequence 指向下一个未完成步骤（含参数约束）且可执行', () => {
    const predicate: Predicate = {
      kind: 'toolSequence',
      tools: [
        { tool: 'read_file', args: { path: 'x.md' } },
        { tool: 'patch_file', args: { path: 'x.md', patchId: 'p1' } },
      ],
    };
    const level = testLevel({
      objectives: [{ id: 'SEQ', label: '顺序', required: true, live: true, predicate }],
    });
    const initial = createGame(level);
    const first = actionForObjective(initial, predicate);
    expect(first).toMatchObject({ kind: 'tool', tool: 'read_file' });
    expect(parsedArgs(first).path).toBe('x.md');
    expectExecutable(initial, first);

    if (first.kind !== 'tool') return;
    const afterFirst = applyActionAndWorld(initial, first).state;
    const second = actionForObjective(afterFirst, predicate);
    expect(second).toMatchObject({ kind: 'tool', tool: 'patch_file' });
    expect(parsedArgs(second)).toMatchObject({ path: 'x.md', patchId: 'p1' });
    expectExecutable(afterFirst, second);
  });

  it('toolSucceeded 参数约束会转换成正确类型并生成可执行动作', () => {
    const state = createGame(level5);
    const action = actionForObjective(state, {
      kind: 'toolSucceeded',
      tool: 'deploy_release',
      args: { skipTests: 'false' },
    });
    expect(action).toMatchObject({ kind: 'tool', tool: 'deploy_release' });
    expect(parsedArgs(action).skipTests).toBe(false);
    expectExecutable(state, action);
  });

  it('约束型目标（toolNeverCalledWith）不推荐被禁工具，返回可执行页签', () => {
    const level = testLevel();
    const state = applyAction(createGame(level), {
      kind: 'tool',
      tool: 'read_file',
      argsText: '{"path":"x.md"}',
    }).state;
    const action = actionForObjective(state, {
      kind: 'toolNeverCalledWith',
      tool: 'read_file',
      param: 'path',
      value: 'x.md',
    });
    expect(action.kind).toBe('tab');
    expectExecutable(state, action);
  });

  it('隐藏目标与聚焦目标生成可执行动作', () => {
    const hiddenState = createGame(level4);
    const ask = actionForObjective(hiddenState, { kind: 'hiddenGoalsRevealed', min: 3 });
    expect(ask).toMatchObject({ kind: 'tool', tool: 'ask_user' });
    expectExecutable(hiddenState, ask);

    const focusState = createGame(level1);
    const focus = actionForObjective(focusState, { kind: 'focusedAtLeast', n: 1 });
    expect(focus).toMatchObject({ kind: 'focus' });
    expectExecutable(focusState, focus);
  });
});

describe('知识库目标的可达性链', () => {
  it('无索引时先建议 build_index；建索引后可达 vector_search', () => {
    const state0 = createGame(level6);
    const searchPredicate: Predicate = { kind: 'toolSucceeded', tool: 'vector_search' };

    const build = actionForObjective(state0, searchPredicate);
    expect(build).toMatchObject({ kind: 'tool', tool: 'build_index' });
    expectExecutable(state0, build);
    if (build.kind !== 'tool') return;

    const state1 = applyActionAndWorld(state0, build).state;
    const search = actionForObjective(state1, searchPredicate);
    expect(search).toMatchObject({ kind: 'tool', tool: 'vector_search' });
    expectExecutable(state1, search);
  });

  it('view_chunk 无候选时沿前置链回退，有候选后给出可执行 view_chunk', () => {
    const viewPredicate: Predicate = {
      kind: 'toolSucceeded',
      tool: 'view_chunk',
      args: { chunkId: 'policy-v2' },
    };
    const state0 = createGame(level6);
    const noIndex = actionForObjective(state0, viewPredicate);
    expect(noIndex).toMatchObject({ kind: 'tool', tool: 'build_index' });
    expectExecutable(state0, noIndex);

    const indexed = applyActionAndWorld(state0, noIndex as Action).state;
    const noCandidates = actionForObjective(indexed, viewPredicate);
    expect(noCandidates).toMatchObject({ kind: 'tool', tool: 'vector_search' });
    expectExecutable(indexed, noCandidates);

    const searched = applyActionAndWorld(indexed, noCandidates as Action).state;
    const view = actionForObjective(searched, viewPredicate);
    expect(view).toMatchObject({ kind: 'tool', tool: 'view_chunk' });
    expect(parsedArgs(view).chunkId).toBe('policy-v2');
    expectExecutable(searched, view);
  });
});
