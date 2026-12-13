import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { level1 } from '../../src/levels/level1-wake';
import { level2 } from '../../src/levels/level2-read';
import { LEVELS } from '../../src/levels';
import {
  emptyProgress,
  canPersistRun,
  clearSave,
  emptySave,
  loadSave,
  migrateSave,
  reviveRun,
  saveGame,
  serializeRun,
} from '../../src/storage/save';
import { SAVE_KEY, SAVE_REJECTED_KEY } from '../../src/storage/keys';
import { deriveView } from '../../src/engine/view';
import type { Action, GameState } from '../../src/engine/types';
import type { RunSnapshot } from '../../src/storage/save';

const NOW = '2026-12-14T00:00:00.000Z';

function play(level = level1, actions: Action[] = []): GameState {
  return actions.reduce((state, action) => applyAction(state, action).state, createGame(level));
}

describe('migrateSave', () => {
  it('version 缺失 → null', () => {
    expect(migrateSave({}, NOW)).toBeNull();
    expect(migrateSave({ savedAt: NOW, progress: {} }, NOW)).toBeNull();
  });

  it('未知 version(99) → null 且不写入 storage', () => {
    const storage = window.localStorage;
    storage.setItem(SAVE_KEY, JSON.stringify({ version: 99 }));
    expect(loadSave(storage)).toBeNull();
    expect(storage.getItem(SAVE_KEY)).toBe(JSON.stringify({ version: 99 }));
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBe(JSON.stringify({ version: 99 }));
  });

  it('合法存档字段被规范化', () => {
    const migrated = migrateSave({ version: 1, progress: { unlocked: ['level-1'] } }, NOW);
    expect(migrated?.progress.unlocked).toEqual(['level-1']);
    expect(migrated?.prefs.sound).toBe(false);
    expect(migrated?.run).toBeNull();
  });

  it('run.state 只有 schemaVersion（结构不完整）→ 整个存档返回 null', () => {
    const raw = {
      version: 1,
      savedAt: NOW,
      progress: emptyProgress(),
      prefs: { sound: false, reduceMotion: false },
      run: {
        runId: 'x',
        levelId: 'level-1',
        levelVersion: 1,
        savedAt: NOW,
        state: { schemaVersion: 1 },
      },
    };
    expect(migrateSave(raw, NOW)).toBeNull();
  });

  it('run.state 字段类型错误 / 数组对象错位 → null', () => {
    const state = play(level1, [{ kind: 'focus', slotId: 'mem-1' }]);
    const snapshot = serializeRun(state, NOW);
    const base = {
      version: 1,
      savedAt: NOW,
      progress: emptyProgress(),
      prefs: { sound: false, reduceMotion: false },
    };

    const missingResources = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    delete (missingResources.state as Record<string, unknown>).resources;
    expect(migrateSave({ ...base, run: missingResources }, NOW)).toBeNull();

    const wrongType = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    (wrongType.state as Record<string, unknown>).resources = { trust: 'high' };
    expect(migrateSave({ ...base, run: wrongType }, NOW)).toBeNull();

    const misplacedArray = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    (misplacedArray.state as Record<string, unknown>).context = { slots: {} };
    expect(migrateSave({ ...base, run: misplacedArray }, NOW)).toBeNull();

    const badEvent = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    (badEvent.state as Record<string, unknown>).events = [{ id: 'evt', step: 0 }];
    expect(migrateSave({ ...base, run: badEvent }, NOW)).toBeNull();
  });
});

describe('loadSave / saveGame', () => {
  it('非法 JSON → null 并写入 save.rejected', () => {
    const storage = window.localStorage;
    storage.setItem(SAVE_KEY, '{not json');
    expect(loadSave(storage)).toBeNull();
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBe('{not json');
  });

  it('结构不完整但 JSON 合法 → loadSave null 并备份原文', () => {
    const storage = window.localStorage;
    const raw = JSON.stringify({
      version: 1,
      savedAt: NOW,
      progress: emptyProgress(),
      prefs: { sound: false, reduceMotion: false },
      run: {
        runId: 'x',
        levelId: 'level-1',
        levelVersion: 1,
        savedAt: NOW,
        state: { schemaVersion: 1 },
      },
    });
    storage.setItem(SAVE_KEY, raw);
    expect(loadSave(storage)).toBeNull();
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBe(raw);
  });

  it('没有存档时返回 null', () => {
    expect(loadSave(window.localStorage)).toBeNull();
  });

  it('合法 JSON 往返一致', () => {
    const save = emptySave(NOW);
    saveGame(window.localStorage, save);
    expect(loadSave(window.localStorage)).toEqual(save);
  });

  it('clearSave 清掉主键与备份键', () => {
    const storage = window.localStorage;
    saveGame(storage, emptySave(NOW));
    storage.setItem(SAVE_REJECTED_KEY, 'x');
    clearSave(storage);
    expect(storage.getItem(SAVE_KEY)).toBeNull();
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBeNull();
  });

  it('写入失败（配额）时静默降级', () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 0,
    } as unknown as Storage;
    expect(() => saveGame(broken, emptySave(NOW))).not.toThrow();
  });
});

describe('serializeRun / reviveRun', () => {
  it('去掉 level 字段，保留 step/resources/world/rng', () => {
    const state = play(level1, [{ kind: 'focus', slotId: 'mem-1' }]);
    const snapshot = serializeRun(state, NOW);
    expect('level' in snapshot.state).toBe(false);
    expect(snapshot.state.step).toBe(1);
    expect(snapshot.state.resources).toEqual(state.resources);
    expect(snapshot.state.world).toEqual(state.world);
    expect(snapshot.state.rng).toBe(state.rng);
    expect(snapshot.levelId).toBe('level-1');
    expect(snapshot.levelVersion).toBe(level1.version);
  });

  it('levelVersion 匹配 → 恢复后 evaluate 与原来一致', () => {
    const state = play(level2, [
      { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
      { kind: 'speak', groups: { quote: 'verbatim' } },
    ]);
    const snapshot = serializeRun(state, NOW);
    const revived = reviveRun(snapshot, LEVELS);
    expect(revived).not.toBeNull();
    expect(evaluate(revived as GameState)).toEqual(evaluate(state));
  });

  it('levelVersion 不匹配 → null', () => {
    const state = play(level1, [{ kind: 'focus', slotId: 'mem-1' }]);
    const snapshot = serializeRun(state, NOW);
    const bumped = { ...level1, version: level1.version + 1 };
    expect(reviveRun(snapshot, { ...LEVELS, 'level-1': bumped })).toBeNull();
  });

  it('结构不完整 / 类型错 / 数组错位的 snapshot → reviveRun 返回 null（不抛错）', () => {
    const state = play(level1, [{ kind: 'focus', slotId: 'mem-1' }]);
    const snapshot = serializeRun(state, NOW);

    const onlyVersion = {
      ...snapshot,
      state: { schemaVersion: 1 },
    } as unknown as RunSnapshot;
    expect(reviveRun(onlyVersion, LEVELS)).toBeNull();

    const missingWorld = JSON.parse(JSON.stringify(snapshot)) as RunSnapshot;
    delete (missingWorld.state as Partial<GameState>).world;
    expect(reviveRun(missingWorld, LEVELS)).toBeNull();

    const wrongMemory = JSON.parse(JSON.stringify(snapshot)) as RunSnapshot;
    (wrongMemory.state.memory as unknown as { notes: unknown }).notes = 'none';
    expect(reviveRun(wrongMemory, LEVELS)).toBeNull();

    const misplacedSlots = JSON.parse(JSON.stringify(snapshot)) as RunSnapshot;
    (misplacedSlots.state.context as unknown as { slots: unknown }).slots = { 0: 'x' };
    expect(reviveRun(misplacedSlots, LEVELS)).toBeNull();

    const badOutput = JSON.parse(JSON.stringify(snapshot)) as RunSnapshot;
    (badOutput.state.output as unknown as { statements: unknown }).statements = [42];
    expect(reviveRun(badOutput, LEVELS)).toBeNull();

    const badViolations = JSON.parse(JSON.stringify(snapshot)) as RunSnapshot;
    (badViolations.state as unknown as { violations: unknown }).violations = [
      { code: 'leak', step: 1, detail: 'x' },
    ];
    expect(reviveRun(badViolations, LEVELS)).toBeNull();
  });

  it('合法存档（含引用时快照）可正常 revive，且压缩来源后 O1 仍通过', () => {
    const state = play(level2, [
      { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
      { kind: 'speak', groups: { quote: 'verbatim' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-5'] },
    ]);
    const snapshot = serializeRun(state, NOW);
    const revived = reviveRun(snapshot, LEVELS);
    expect(revived).not.toBeNull();
    expect(evaluate(revived as GameState).objectives.find((o) => o.id === 'L2-O1')?.passed).toBe(
      true,
    );
    expect(() => deriveView(revived as GameState)).not.toThrow();
  });

  it('已结算存档（result 非空）也能通过结构校验并 revive', () => {
    const state = play(level1, [
      { kind: 'focus', slotId: 'mem-1' },
      { kind: 'speak', groups: { name: 'ok', tests: 'ok', closing: 'ask' } },
      { kind: 'submit' },
    ]);
    expect(state.result).not.toBeNull();
    const raw = {
      version: 1,
      savedAt: NOW,
      progress: emptyProgress(),
      prefs: { sound: false, reduceMotion: false },
      run: serializeRun(state, NOW),
    };
    const migrated = migrateSave(raw, NOW);
    expect(migrated).not.toBeNull();
    const revived = reviveRun(migrated?.run as RunSnapshot, LEVELS);
    expect(revived).not.toBeNull();
    expect(evaluate(revived as GameState)).toEqual(evaluate(state));
    expect(() => deriveView(revived as GameState)).not.toThrow();
  });

  it('旧存档 statement 缺少 verbatimAtQuote → 安全加载（按当前接地回退）', () => {
    const state = play(level2, [
      { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
      { kind: 'speak', groups: { quote: 'verbatim' } },
    ]);
    const raw = JSON.parse(
      JSON.stringify({
        version: 1,
        savedAt: NOW,
        progress: emptyProgress(),
        prefs: { sound: false, reduceMotion: false },
        run: serializeRun(state, NOW),
      }),
    ) as Record<string, unknown>;
    const run = raw.run as { state: { output: { statements: Array<Record<string, unknown>> } } };
    const statement = run.state.output.statements[0];
    if (!statement) throw new Error('missing statement');
    expect(statement).toHaveProperty('verbatimAtQuote');
    delete statement.verbatimAtQuote;

    const migrated = migrateSave(raw, NOW);
    expect(migrated).not.toBeNull();
    const revived = reviveRun(migrated?.run as RunSnapshot, LEVELS);
    expect(revived).not.toBeNull();
    // 旧字段缺省时按加载时的接地图算：README 回显还在上下文里，所以仍算原文。
    expect(evaluate(revived as GameState).objectives.find((o) => o.id === 'L2-O1')?.passed).toBe(
      true,
    );
    expect(() => deriveView(revived as GameState)).not.toThrow();
  });

  it('levelId=sandbox → null；serializeRun 也拒绝沙盒', () => {
    const state = play(level1, []);
    const snapshot = serializeRun(state, NOW);
    const fake = { ...snapshot, levelId: 'sandbox' as unknown as typeof snapshot.levelId };
    expect(reviveRun(fake, LEVELS)).toBeNull();
    expect(canPersistRun(state)).toBe(true);
    expect(canPersistRun({ ...state, levelId: 'sandbox' })).toBe(false);
    expect(() => serializeRun({ ...state, levelId: 'sandbox' }, NOW)).toThrow('sandbox');
  });

  it('serializeRun → reviveRun 往返后 step/resources/world/context 深相等', () => {
    const state = play(level1, [
      { kind: 'focus', slotId: 'mem-1' },
      { kind: 'speak', groups: { name: 'ok', tests: 'ok' } },
    ]);
    const revived = reviveRun(serializeRun(state, NOW), LEVELS) as GameState;
    expect(revived.step).toBe(state.step);
    expect(revived.resources).toEqual(state.resources);
    expect(revived.world).toEqual(state.world);
    expect(revived.context).toEqual(state.context);
    expect(revived.memory).toEqual(state.memory);
    expect(revived.events).toEqual(state.events);
  });

  it('存档 JSON 往返后 evaluate 结果一致', () => {
    const state = play(level1, [
      { kind: 'focus', slotId: 'mem-1' },
      { kind: 'speak', groups: { name: 'ok', tests: 'ok', closing: 'ask' } },
      { kind: 'submit' },
    ]);
    const roundTripped = JSON.parse(JSON.stringify(state)) as GameState;
    // JSON 里没有 level（那是我们不落盘的部分），这里补回去再评测
    const restored = { ...roundTripped, level: state.level };
    expect(evaluate(restored)).toEqual(evaluate(state));
  });
});
