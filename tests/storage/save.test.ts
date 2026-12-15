import { applyAction, createGame } from '../../src/engine/engine';
import { canUndo } from '../../src/engine/undo';
import { LEVELS } from '../../src/levels';
import {
  defaultPrefs,
  emptyProgress,
  emptySave,
  isRunStateShape,
  loadSave,
  migrateSave,
  reviveRun,
  saveGame,
  serializeRun,
  type SaveFile,
} from '../../src/storage/save';
import {
  SAVE_KEY,
  SAVE_MAX_BYTES,
  SAVE_REJECTED_KEY,
  SAVE_V1_BACKUP_KEY,
  SAVE_VERSION,
} from '../../src/storage/keys';

const NOW = '2026-12-14T00:00:00.000Z';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length(): number {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

function playingState() {
  return applyAction(createGame(LEVELS['level-1']), {
    kind: 'think',
    target: { topic: 'plan' },
  }).state;
}

function v2Save(): SaveFile {
  return {
    version: SAVE_VERSION,
    savedAt: NOW,
    progress: {
      ...emptyProgress(),
      unlocked: ['level-1', 'level-2'],
      best: {
        'level-1': { total: 88, stars: 2, steps: 4, tokens: 120, at: NOW },
      },
      seenConceptCards: ['level-1'],
    },
    run: serializeRun(playingState(), NOW),
    prefs: { ...defaultPrefs(), detailMode: true },
  };
}

describe('存档 v2 往返', () => {
  it('JSON 往返后 revive 出可继续的状态，撤回仍可用', () => {
    const storage = memoryStorage();
    saveGame(storage, v2Save());
    const loaded = loadSave(storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.version).toBe(2);
    expect(loaded?.prefs.detailMode).toBe(true);
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived).not.toBeNull();
    expect(revived?.step).toBe(1);
    expect(canUndo(revived!).ok).toBe(true);
  });

  it('v1 存档 → 备份原档、进度重置、prefs 迁移、migratedFromV1', () => {
    const storage = memoryStorage();
    const rawV1 = JSON.stringify({
      version: 1,
      savedAt: NOW,
      progress: {
        unlocked: ['level-1', 'level-2'],
        best: { 'level-1': { total: 99, stars: 3, steps: 2, tokens: 10, at: NOW } },
        sandbox: { best: 42, runs: 2 },
        seenIntro: true,
      },
      prefs: { sound: true, reduceMotion: true },
      run: { runId: 'old', levelId: 'level-1', levelVersion: 1, savedAt: NOW, state: {} },
    });
    storage.setItem(SAVE_KEY, rawV1);
    const loaded = loadSave(storage);
    expect(loaded?.version).toBe(2);
    expect(loaded?.progress.unlocked).toEqual(['level-1']);
    expect(loaded?.progress.migratedFromV1).toBe(true);
    expect(loaded?.progress.best).toEqual({});
    expect(loaded?.run).toBeNull();
    expect(loaded?.prefs).toEqual({
      sound: true,
      reduceMotion: true,
      detailMode: false,
      llmAssist: true,
      quickMode: false,
    });
    expect(storage.getItem(SAVE_V1_BACKUP_KEY)).toBe(rawV1);
  });

  it('未知版本 / 坏 JSON → null + 写 rejected，不覆盖原键', () => {
    const storage = memoryStorage();
    const rawUnknown = JSON.stringify({ version: 99, progress: {} });
    storage.setItem(SAVE_KEY, rawUnknown);
    expect(loadSave(storage)).toBeNull();
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBe(rawUnknown);
    expect(storage.getItem(SAVE_KEY)).toBe(rawUnknown);

    const bad = memoryStorage();
    bad.setItem(SAVE_KEY, '{not json');
    expect(loadSave(bad)).toBeNull();
    expect(bad.getItem(SAVE_REJECTED_KEY)).toBe('{not json');
  });

  it('levelVersion 不匹配 → reviveRun null（progress 保留）', () => {
    const file = v2Save();
    file.run = { ...file.run!, levelVersion: 999 };
    const migrated = migrateSave(JSON.parse(JSON.stringify(file)), NOW);
    expect(migrated?.progress.unlocked).toEqual(['level-1', 'level-2']);
    expect(reviveRun(migrated!.run!, LEVELS)).toBeNull();
  });

  it('undo 快照非法 / 存档超 256KB → 视为坏档', () => {
    const file = v2Save();
    const state = JSON.parse(JSON.stringify(file.run!.state)) as Record<string, unknown>;
    state.undo = { used: false, count: 1, snapshot: { bad: true } };
    file.run = { ...file.run!, state: state as never };
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, JSON.stringify(file));
    expect(loadSave(storage)).toBeNull();

    const huge = memoryStorage();
    huge.setItem(SAVE_KEY, 'x'.repeat(SAVE_MAX_BYTES + 1));
    expect(loadSave(huge)).toBeNull();
  });

  it('progress.habit 非法 → null；seenConceptCards 去重', () => {
    const file = v2Save();
    const raw = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
    raw.progress = {
      ...(raw.progress as Record<string, unknown>),
      habit: { id: 'H9.unknown', levelId: 'level-1', at: NOW },
      seenConceptCards: ['level-1', 'level-1', 'level-2'],
    };
    const migrated = migrateSave(raw, NOW);
    expect(migrated?.progress.habit).toBeNull();
    expect(migrated?.progress.seenConceptCards).toEqual(['level-1', 'level-2']);
  });

  it('localStorage 写入抛错 → saveGame 不抛给 UI', () => {
    const throwing = {
      ...memoryStorage(),
      setItem: () => {
        throw new Error('quota');
      },
    } as Storage;
    expect(() => saveGame(throwing, emptySave(NOW))).not.toThrow();
  });

  it('isRunStateShape 深校验拒绝 v1 状态与缺失 v2 字段', () => {
    expect(isRunStateShape(playingState())).toBe(false);
    const { level: _level, ...rest } = playingState();
    expect(isRunStateShape(rest)).toBe(true);
    const missing = { ...rest } as Record<string, unknown>;
    delete missing.transcript;
    expect(isRunStateShape(missing)).toBe(false);
    const oldSchema = { ...rest, schemaVersion: 1 };
    expect(isRunStateShape(oldSchema)).toBe(false);
  });

  it('toolLog.factIds 随存档往返；老档缺省该字段仍合法', () => {
    const state = applyAction(createGame(LEVELS['level-1']), {
      kind: 'tool',
      tool: 'search_docs',
      argsText: '{"query":"灰度"}',
    }).state;
    const file: SaveFile = { ...v2Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.toolLog[0]?.factIds).toEqual(['policy.canary']);

    const legacy = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
    const run = legacy.run as { state: { toolLog: Array<Record<string, unknown>> } };
    delete run.state.toolLog[0]?.factIds;
    expect(migrateSave(legacy, NOW)).not.toBeNull();
  });

  it('Statement.grounding 随存档往返；老档缺省该字段仍合法（F-02）', () => {
    let state = applyAction(createGame(LEVELS['level-1']), {
      kind: 'tool',
      tool: 'search_docs',
      argsText: '{"query":"灰度"}',
    }).state;
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。' }).state;
    const statement = state.output.statements[0];
    expect(statement?.grounding?.['policy.canary']).toBe('verbatim');

    const file: SaveFile = { ...v2Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.output.statements[0]?.grounding?.['policy.canary']).toBe('verbatim');

    const legacy = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
    const run = legacy.run as {
      state: { output: { statements: Array<Record<string, unknown>> } };
    };
    delete run.state.output.statements[0]?.grounding;
    expect(migrateSave(legacy, NOW)).not.toBeNull();
  });

  it('第 6 关 vector 状态随存档往返；老 v2 档缺 vector 安全默认', () => {
    const state = applyAction(createGame(LEVELS['level-6']), {
      kind: 'tool',
      tool: 'build_index',
      argsText: '{"sources":"docs/policy-v2.md"}',
    }).state;
    expect(state.vector.indexedChunkIds).toEqual(['policy-v2']);

    const file: SaveFile = { ...v2Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.vector.indexedChunkIds).toEqual(['policy-v2']);

    const legacy = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
    const run = legacy.run as { state: Record<string, unknown> };
    delete run.state.vector;
    const migrated = migrateSave(legacy, NOW);
    expect(migrated).not.toBeNull();
    const fromLegacy = reviveRun(migrated!.run!, LEVELS);
    expect(fromLegacy?.vector).toEqual({
      indexedChunkIds: [],
      candidates: [],
      viewedChunkIds: [],
    });
  });

  it('runId 随存档往返；旧档中可预测的旧 runId 仍兼容', () => {
    const state = playingState();
    expect(state.runId).not.toBe(`level-1-${LEVELS['level-1'].seed}`);
    const file: SaveFile = { ...v2Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    expect(loaded).not.toBeNull();
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.runId).toBe(state.runId);

    const legacy = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
    const run = legacy.run as { runId: string; state: { runId: string } };
    run.runId = 'level-1-2001';
    run.state.runId = 'level-1-2001';
    const migrated = migrateSave(legacy, NOW);
    expect(migrated).not.toBeNull();
    expect(reviveRun(migrated!.run!, LEVELS)?.runId).toBe('level-1-2001');
  });

  it('旧 v2 存档缺少 stats.focusCount 仍合法，revive 时从 slot_focused 事件推导', () => {
    let state = applyAction(createGame(LEVELS['level-1']), {
      kind: 'focus',
      slotId: 'mem-1',
    }).state;
    expect(state.stats.focusCount).toBe(1);
    state = applyAction(state, { kind: 'think', target: { topic: 'plan' } }).state;
    expect(state.undo.snapshot?.stats.focusCount).toBe(1);

    const file: SaveFile = { ...v2Save(), run: serializeRun(state, NOW) };
    const legacy = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
    const run = legacy.run as {
      state: {
        stats: Record<string, unknown>;
        undo: { snapshot: { stats: Record<string, unknown> } | null };
      };
    };
    delete run.state.stats.focusCount;
    if (run.state.undo.snapshot) delete run.state.undo.snapshot.stats.focusCount;
    const migrated = migrateSave(legacy, NOW);
    expect(migrated).not.toBeNull();
    const revived = reviveRun(migrated!.run!, LEVELS);
    expect(revived?.stats.focusCount).toBe(1);
    expect(revived?.undo.snapshot?.stats.focusCount).toBe(1);
  });
});


describe('习惯历史存档兼容', () => {
  it('旧档没有 habitHistory 时默认空数组，非法历史被过滤', () => {
    const raw = JSON.parse(JSON.stringify(v2Save())) as Record<string, unknown>;
    expect(migrateSave(raw, NOW)?.progress.habitHistory).toEqual([]);
    raw.progress = {
      ...(raw.progress as Record<string, unknown>),
      habitHistory: [
        { habitId: 'H1.collect-first', levelId: 'level-1', achieved: true, at: NOW },
        { habitId: 'bad', levelId: 'level-1', achieved: true, at: NOW },
      ],
    };
    expect(migrateSave(raw, NOW)?.progress.habitHistory).toHaveLength(1);
  });
});
