import { applyAction, applyActionAndWorld, canApply, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import type { Action, GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

const readX: Action = { kind: 'tool', tool: 'read_file', argsText: '{"path":"x.md"}' };

describe('createGame（v2 状态骨架）', () => {
  it('新字段都有默认值', () => {
    const state = createGame(testLevel());
    expect(state.schemaVersion).toBe(2);
    expect(state.transcript.length).toBe(1);
    expect(state.transcript[0]?.role).toBe('user');
    expect(state.userTurns).toEqual([]);
    expect(state.hiddenGoalsRevealed).toEqual([]);
    expect(state.invalidatedFacts).toEqual([]);
    expect(state.curveballs).toEqual([]);
    expect(state.badges).toHaveLength(8);
    expect(state.stats.maxOccupancy).toBe(state.context.slots.length);
    expect(state.undo).toEqual({ used: false, count: 0, snapshot: null });
  });

  it('seed 覆盖 level.seed 且写进 runId', () => {
    expect(createGame(testLevel(), { seed: 4242 }).rng).toBe(4242);
    expect(createGame(testLevel(), { seed: 4242 }).runId).toBe('level-1-4242');
  });
});

describe('applyAction 纯度', () => {
  it('不修改入参（深冻结也不抛错）', () => {
    const state = deepFreeze(createGame(testLevel()));
    const before = JSON.stringify(state);
    const result = applyAction(state, readX);
    expect(result.ok).toBe(true);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('相同 seed 与动作序列结果相同（可复现）', () => {
    const actions: Action[] = [readX, { kind: 'speak', text: '核心事实成立。' }];
    const first = actions.reduce<GameState>(
      (current, action) => applyAction(current, action).state,
      createGame(testLevel(), { seed: 9 }),
    );
    const second = actions.reduce<GameState>(
      (current, action) => applyAction(current, action).state,
      createGame(testLevel(), { seed: 9 }),
    );
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(evaluate(first)).toEqual(evaluate(second));
  });

  it('成功动作会记录 undo 快照；被拒绝的动作不推进步数', () => {
    const state = createGame(testLevel());
    const afterRead = applyAction(state, readX).state;
    expect(afterRead.undo.snapshot).not.toBeNull();
    expect(afterRead.undo.snapshot?.step).toBe(0);

    const rejected = applyAction(afterRead, { kind: 'tool', tool: 'read_file', argsText: '{' });
    expect(rejected.ok).toBe(false);
    expect(rejected.state.step).toBe(afterRead.step);
    expect(rejected.state.stats.schemaErrors).toBe(1);
  });

  it('canApply 与 applyAction 使用同一套校验', () => {
    const state = createGame(testLevel());
    expect(canApply(state, readX)).toBeNull();
    expect(canApply(state, { kind: 'tool', tool: 'read_file', argsText: '{}' })).toBe(
      'schema_violation',
    );
  });

  it('引擎目录不含非纯调用', () => {
    const sources = import.meta.glob('../../src/engine/**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const paths = Object.keys(sources);
    expect(paths.length).toBeGreaterThan(10);
    for (const path of paths) {
      const source = sources[path] ?? '';
      expect(source, path).not.toMatch(/Math\.random/);
      expect(source, path).not.toMatch(/Date\.now/);
      expect(source, path).not.toMatch(/new Date\(/);
      expect(source, path).not.toMatch(/localStorage/);
      expect(source, path).not.toMatch(/[^.\w]fetch\(/);
      expect(source, path).not.toMatch(/crypto\./);
    }
  });
});

describe('applyActionAndWorld：动作 + 曲线球', () => {
  it('第 3 步后自动触发一次曲线球，事件与记录齐全', () => {
    let state = createGame(testLevel());
    const think: Action = { kind: 'think', target: { topic: 'plan' } };
    state = applyActionAndWorld(state, think).state;
    state = applyActionAndWorld(state, think).state;
    expect(state.curveballs).toHaveLength(0);
    state = applyActionAndWorld(state, think).state;
    expect(state.curveballs).toHaveLength(1);
    expect(state.events.some((event) => event.type === 'curveball_fired')).toBe(true);
    // 曲线球不计步、不扣 token
    expect(state.step).toBe(3);
    const again = applyActionAndWorld(state, think).state;
    expect(again.curveballs).toHaveLength(1);
  });
});
