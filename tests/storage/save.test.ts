import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { level1 } from '../../src/levels/level1-wake';
import { level2 } from '../../src/levels/level2-read';
import { LEVELS } from '../../src/levels';
import {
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
import type { Action, GameState } from '../../src/engine/types';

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
});

describe('loadSave / saveGame', () => {
  it('非法 JSON → null 并写入 save.rejected', () => {
    const storage = window.localStorage;
    storage.setItem(SAVE_KEY, '{not json');
    expect(loadSave(storage)).toBeNull();
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBe('{not json');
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
