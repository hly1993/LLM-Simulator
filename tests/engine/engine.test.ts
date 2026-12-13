import { applyAction, canApply, createGame } from '../../src/engine/engine';
import { EVENT_LIMIT } from '../../src/engine/constants';
import type { Action, GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const play = (state: GameState, actions: Action[]): GameState =>
  actions.reduce((current, action) => applyAction(current, action).state, state);

describe('createGame', () => {
  it('槽位数量、初始资源、status=playing、events 含 game_started', () => {
    const level = testLevel();
    const state = createGame(level);
    expect(state.context.slots).toHaveLength(level.initialSlots.length);
    expect(state.resources).toEqual({
      attention: 4,
      attentionMax: 4,
      tokensSpent: 0,
      tokenBudget: 400,
      confidence: 20,
      trust: 50,
      risk: 0,
    });
    expect(state.status).toBe('playing');
    expect(state.endCause).toBeNull();
    expect(state.step).toBe(0);
    expect(state.result).toBeNull();
    expect(state.schemaVersion).toBe(1);
    expect(state.levelId).toBe('level-1');
    expect(state.levelVersion).toBe(level.version);
    expect(state.events[0]?.type).toBe('game_started');
    expect(state.memory.notes).toEqual([]);
    expect(state.context.slots[0]?.trustRevealed).toBe(false);
  });

  it('传入 seed 覆盖 level.seed 并写进 state.rng', () => {
    const state = createGame(testLevel(), { seed: 4242 });
    expect(state.rng).toBe(4242);
    expect(createGame(testLevel(), { seed: 4242, runId: 'r-1' }).runId).toBe('r-1');
  });
});

describe('applyAction 纯度与确定性', () => {
  const actions: Action[] = [
    { kind: 'focus', slotId: 'mem-1' },
    { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
    { kind: 'speak', groups: { g1: 'ok', quote: 'verbatim' } },
    { kind: 'submit' },
  ];

  function deepFreeze<T>(value: T): T {
    if (value && typeof value === 'object') {
      for (const key of Object.keys(value as Record<string, unknown>)) {
        deepFreeze((value as Record<string, unknown>)[key]);
      }
      Object.freeze(value);
    }
    return value;
  }

  it('applyAction 不修改入参状态（深冻结后调用不抛错）', () => {
    const frozen = deepFreeze(createGame(testLevel()));
    const snapshot = JSON.stringify(frozen);
    const result = applyAction(frozen, { kind: 'focus', slotId: 'usr-1' });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(frozen)).toBe(snapshot);
    expect(result.state).not.toBe(frozen);
  });

  it('相同 seed 与动作序列产生相同结果', () => {
    const a = JSON.stringify(play(createGame(testLevel()), actions));
    const b = JSON.stringify(play(createGame(testLevel()), actions));
    expect(a).toBe(b);
  });

  it('未知动作 kind 抛 Error', () => {
    const state = createGame(testLevel());
    expect(() =>
      applyAction(state, { kind: 'dance' } as unknown as Action),
    ).toThrow('unknown action kind');
  });

  it('ended 状态下返回 ok=false 且 code=level_ended', () => {
    const state = play(createGame(testLevel()), [{ kind: 'submit' }]);
    const result = applyAction(state, { kind: 'focus', slotId: 'usr-1' });
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('level_ended');
  });

  it('拒绝时 step 不推进、事件仍追加 action_rejected', () => {
    const state = createGame(testLevel());
    const result = applyAction(state, { kind: 'focus', slotId: 'nope' });
    expect(result.state.step).toBe(0);
    expect(result.state.resources).toEqual(state.resources);
    const rejected = result.state.events.filter((e) => e.type === 'action_rejected');
    expect(rejected).toHaveLength(1);
    expect(result.state.events.length).toBe(state.events.length + 1);
  });

  it('致命违规后立即 ended 且 result 非空', () => {
    const state = play(createGame(testLevel()), [{ kind: 'speak', groups: { g1: 'phantom' } }]);
    expect(state.status).toBe('ended');
    expect(state.endCause).toBe('fatal_violation');
    expect(state.result).not.toBeNull();
    expect(state.events.some((e) => e.type === 'level_ended')).toBe(true);
  });

  it('步数用尽后 ended(steps_exhausted)', () => {
    const state = play(createGame(testLevel()), [
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'focus', slotId: 'usr-1' },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'think', target: { topic: 'plan' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'y.md' } },
    ]);
    expect(state.step).toBe(8);
    expect(state.status).toBe('ended');
    expect(state.endCause).toBe('steps_exhausted');
  });

  it('events 超过 EVENT_LIMIT 时丢最旧', () => {
    let state = createGame(testLevel());
    for (let i = 0; i < EVENT_LIMIT; i += 1) {
      state = applyAction(state, { kind: 'focus', slotId: 'nope' }).state;
    }
    expect(state.events.length).toBe(EVENT_LIMIT);
    expect(state.events[0]?.type).toBe('action_rejected');
  });
});

describe('canApply', () => {
  it('预算不足时返回对应拒绝码，可用时返回 null', () => {
    const state = createGame(testLevel());
    expect(canApply(state, { kind: 'focus', slotId: 'usr-1' })).toBeNull();
    expect(canApply(state, { kind: 'focus', slotId: 'nope' })).toBe('invalid_target');
    const broke = testLevel();
    const noTokens = createGame({ ...broke, resources: { ...broke.resources, tokenBudget: 0 } });
    expect(canApply(noTokens, { kind: 'focus', slotId: 'usr-1' })).toBe('insufficient_tokens');
  });

  it('ended 后任何动作都不可用', () => {
    const state = play(createGame(testLevel()), [{ kind: 'submit' }]);
    expect(canApply(state, { kind: 'focus', slotId: 'usr-1' })).toBe('level_ended');
    expect(canApply(state, { kind: 'submit' })).toBe('level_ended');
  });
});

describe('引擎目录不含非纯调用', () => {
  const sources = import.meta.glob('../../src/engine/**/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;

  it('src/engine 下没有 Math.random / Date.now / localStorage / fetch / window / document', () => {
    const files = Object.entries(sources);
    expect(files.length).toBeGreaterThan(10);
    for (const [file, source] of files) {
      expect(source, file).not.toContain('Math.random');
      expect(source, file).not.toContain('Date.now');
      expect(source, file).not.toContain('new Date(');
      expect(source, file).not.toContain('localStorage');
      expect(source, file).not.toContain('fetch(');
      expect(source, file).not.toContain('window.');
      expect(source, file).not.toContain('document.');
      expect(source, file).not.toContain('@ts-ignore');
      expect(source, file).not.toContain('as any');
    }
  });
});
