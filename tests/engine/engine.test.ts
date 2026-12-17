import { applyAction, applyActionAndWorld, canApply, createGame } from '../../src/engine/engine';
import { copyState } from '../../src/engine/actions/shared';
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

/** 抹掉唯一的非确定字段（含撤销快照里的副本），用于比较其余状态是否可复现。 */
function withoutRunId(state: GameState): GameState {
  return {
    ...state,
    runId: 'same',
    undo: {
      ...state.undo,
      snapshot: state.undo.snapshot ? { ...state.undo.snapshot, runId: 'same' } : null,
    },
  };
}

const readX: Action = { kind: 'tool', tool: 'read_file', argsText: '{"path":"x.md"}' };

describe('createGame（v3 状态骨架）', () => {
  it('新字段都有默认值', () => {
    const state = createGame(testLevel());
    expect(state.schemaVersion).toBe(3);
    expect(state.mountedTools).toEqual(testLevel().tools.map((tool) => tool.id));
    expect(state.resources.tokenLimit).toBe(testLevel().resources.tokenBudget);
    expect(state.stats.responseBaseSeconds).toBe(0);
    expect(state.stats.responseActions).toBe(0);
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

  it('seed 覆盖 level.seed 并写入 rng；默认 runId 不再由 seed 派生', () => {
    expect(createGame(testLevel(), { seed: 4242 }).rng).toBe(4242);
    const first = createGame(testLevel(), { seed: 4242 });
    const second = createGame(testLevel(), { seed: 4242 });
    expect(first.runId).not.toBe('level-1-4242');
    expect(first.runId).not.toBe(second.runId);
    expect(first.runId).toMatch(
      /^run-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(createGame(testLevel(), { seed: 4242, runId: 'explicit-run' }).runId).toBe(
      'explicit-run',
    );
  });

  it('不同局默认 runId 不同，但相同 seed 的 rng 与计分仍可复现', () => {
    const first = createGame(testLevel(), { seed: 9 });
    const second = createGame(testLevel(), { seed: 9 });
    expect(first.runId).not.toBe(second.runId);
    expect(first.rng).toBe(second.rng);
    expect(evaluate(first)).toEqual(evaluate(second));

    const actions: Action[] = [readX, { kind: 'speak', text: '核心事实成立。' }];
    const play = (start: GameState) =>
      actions.reduce<GameState>((current, action) => applyAction(current, action).state, start);
    const playedFirst = play(first);
    const playedSecond = play(second);
    expect(playedFirst.runId).not.toBe(playedSecond.runId);
    expect(withoutRunId(playedFirst)).toEqual(withoutRunId(playedSecond));
    expect(evaluate(playedFirst)).toEqual(evaluate(playedSecond));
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
      createGame(testLevel(), { seed: 9, runId: 'fixed-run' }),
    );
    const second = actions.reduce<GameState>(
      (current, action) => applyAction(current, action).state,
      createGame(testLevel(), { seed: 9, runId: 'fixed-run' }),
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

  it('copyState 克隆 mountedTools / tokenLimit / response 统计等新字段', () => {
    const state = createGame(testLevel(), {
      mountedTools: ['read_file', 'run_tests'],
      tokenLimit: 321,
    });
    const copy = copyState(state);
    expect(copy.mountedTools).toEqual(['read_file', 'run_tests']);
    expect(copy.mountedTools).not.toBe(state.mountedTools);
    expect(copy.resources).not.toBe(state.resources);
    expect(copy.resources.tokenLimit).toBe(321);
    expect(copy.stats).not.toBe(state.stats);
    expect(copy.stats.responseBaseSeconds).toBe(0);
    expect(copy.stats.responseActions).toBe(0);
    expect(copy.schemaVersion).toBe(3);

    copy.mountedTools.push('send_message');
    copy.stats.responseActions = 9;
    expect(state.mountedTools).toEqual(['read_file', 'run_tests']);
    expect(state.stats.responseActions).toBe(0);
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
      // 唯一例外：每局 session/runId 生成必须使用 Web Crypto（不可预测），
      // 且只影响 runId，不参与 rng / 计分 / 事件 id。
      if (!path.endsWith('/runId.ts')) {
        expect(source, path).not.toMatch(/crypto\./);
      }
    }
  });
});

describe('致命目标的最终判定', () => {
  it('已被曲线球作废的致命目标不再触发 fatal_violation', () => {
    const base = testLevel();
    const level = testLevel({
      objectives: [
        {
          id: 'O1',
          label: '完成任意动作',
          required: true,
          predicate: { kind: 'stepsAtMost', n: 99 },
        },
        {
          id: 'O-FATAL',
          label: '被作废的致命限制',
          required: true,
          fatal: true,
          predicate: { kind: 'stepsAtMost', n: 0 },
        },
      ],
      curveball: { ...base.curveball!, expireObjectiveIds: ['O-FATAL'] },
    });
    const started = createGame(level);
    const expired: GameState = {
      ...started,
      curveballs: [
        {
          id: base.curveball!.id,
          step: 0,
          kind: 'stale_tool_data',
          invalidatedFactIds: [],
          invalidatedSlotIds: [],
          appliedObjectiveIds: [],
          expiredObjectiveIds: ['O-FATAL'],
        },
      ],
    };
    const next = applyAction(expired, { kind: 'think', target: { topic: 'plan' } }).state;
    expect(next.step).toBe(1);
    expect(next.status).toBe('playing');
    expect(next.endCause).toBeNull();
    expect(next.result).toBeNull();
    expect(evaluate(next).passed).toBe(true);
    expect(evaluate(next).fatal).toBe(false);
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
