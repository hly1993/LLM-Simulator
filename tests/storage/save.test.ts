import { applyAction, createGame } from '../../src/engine/engine';
import { canUndo } from '../../src/engine/undo';
import { LEVELS } from '../../src/levels';
import {
  canPersistRun,
  defaultPrefs,
  emptyProgress,
  emptySave,
  isRunStateShape,
  loadSave,
  migrateSave,
  reviveRun,
  sanitizeProfile,
  saveGame,
  serializeRun,
  type SaveFile,
} from '../../src/storage/save';
import {
  SAVE_KEY,
  SAVE_MAX_BYTES,
  SAVE_REJECTED_KEY,
  SAVE_REJECTED_RUN_KEY,
  SAVE_V1_BACKUP_KEY,
  SAVE_VERSION,
} from '../../src/storage/keys';

const NOW = '2026-12-16T00:00:00.000Z';
const DEFAULT_PROFILE = { tokenWallet: 500, lastSatisfaction: null };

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

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function playingState() {
  return applyAction(createGame(LEVELS['level-1']), {
    kind: 'think',
    target: { topic: 'plan' },
  }).state;
}

function v3Save(): SaveFile {
  return {
    version: 3,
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
    profile: { tokenWallet: 640, lastSatisfaction: 72 },
  };
}

/** 旧 v2 存档（含旧契约 run，v2→v3 迁移时应丢弃 run）。 */
function v2Raw(): Record<string, unknown> {
  return {
    version: 2,
    savedAt: NOW,
    progress: {
      unlocked: ['level-1', 'level-2'],
      best: { 'level-1': { total: 88, stars: 2, steps: 4, tokens: 120, at: NOW } },
      sandbox: { best: 120, runs: 3 },
      seenIntro: true,
      seenConceptCards: ['level-1', 'level-2'],
      habit: { id: 'H1.collect-first', levelId: 'level-1', at: NOW },
      habitHistory: [{ habitId: 'H2.clarify-first', levelId: 'level-1', achieved: true, at: NOW }],
      migratedFromV1: false,
      badges: {},
      challenge: { expertBest: {}, drillBest: {}, drillRuns: {}, daily: [], dailyCompleted: 0 },
    },
    prefs: {
      sound: true,
      reduceMotion: true,
      detailMode: true,
      llmAssist: false,
      quickMode: true,
    },
    run: {
      runId: 'legacy-run',
      levelId: 'level-1',
      levelVersion: 1,
      savedAt: NOW,
      state: { schemaVersion: 2, old: true },
    },
  };
}

function rawV1(): Record<string, unknown> {
  return {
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
  };
}

describe('存档 v3 基础与往返', () => {
  it('emptySave 初始化 v3、profile 初始 {500, null} 与默认进度/prefs', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(emptySave(NOW)).toEqual({
      version: 3,
      savedAt: NOW,
      progress: emptyProgress(),
      run: null,
      prefs: defaultPrefs(),
      profile: { tokenWallet: 500, lastSatisfaction: null },
    });
  });

  it('JSON 往返后 profile/prefs/progress 保留，revive 出可继续的状态且撤回仍可用', () => {
    const storage = memoryStorage();
    saveGame(storage, v3Save());
    const loaded = loadSave(storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.version).toBe(3);
    expect(loaded?.prefs.detailMode).toBe(true);
    expect(loaded?.profile).toEqual({ tokenWallet: 640, lastSatisfaction: 72 });
    expect(loaded?.progress.best['level-1']).toMatchObject({ total: 88, stars: 2 });
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived).not.toBeNull();
    expect(revived?.step).toBe(1);
    expect(canUndo(revived!).ok).toBe(true);
  });

  it('profile 边界值（0 / 100 / 小数）随存档往返保留', () => {
    for (const profile of [
      { tokenWallet: 0, lastSatisfaction: 0 },
      { tokenWallet: 1234.5, lastSatisfaction: 100 },
      { tokenWallet: 499.99, lastSatisfaction: 99.5 },
    ]) {
      const storage = memoryStorage();
      saveGame(storage, { ...v3Save(), profile });
      expect(loadSave(storage)?.profile).toEqual(profile);
    }
  });

  it('run 新字段（schemaVersion 3/mountedTools/tokenLimit/context.capacity/response stats）往返一致', () => {
    const initial = createGame(LEVELS['level-1'], {
      mountedTools: ['search_docs'],
      tokenLimit: 321,
      contextCapacity: 7,
    });
    expect(initial.schemaVersion).toBe(3);
    expect(initial.mountedTools).toEqual(['search_docs']);
    expect(initial.resources.tokenLimit).toBe(321);
    expect(initial.context.capacity).toBe(7);
    expect(initial.stats.responseBaseSeconds).toBe(0);
    expect(initial.stats.responseActions).toBe(0);

    const state = applyAction(initial, { kind: 'think', target: { topic: 'plan' } }).state;
    expect(state.stats.responseBaseSeconds).toBe(0.9);
    expect(state.stats.responseActions).toBe(1);

    const file: SaveFile = { ...v3Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    expect(loaded).not.toBeNull();
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived).not.toBeNull();
    expect(revived!.schemaVersion).toBe(3);
    expect(revived!.mountedTools).toEqual(['search_docs']);
    expect(revived!.resources.tokenLimit).toBe(321);
    expect(revived!.context.capacity).toBe(7);
    expect(revived!.stats.responseBaseSeconds).toBe(0.9);
    expect(revived!.stats.responseActions).toBe(1);
    expect(revived!.mountedTools).not.toBe(state.mountedTools);
    expect(revived!.undo.snapshot?.mountedTools).toEqual(['search_docs']);
    expect(revived!.undo.snapshot?.resources.tokenLimit).toBe(321);
    expect(revived!.undo.snapshot?.stats.responseBaseSeconds).toBe(0);
    expect(revived!.undo.snapshot?.stats.responseActions).toBe(0);
    expect(canUndo(revived!).ok).toBe(true);
  });

  it('createGame 默认挂载全部本关工具、tokenLimit = 建议预算', () => {
    const state = createGame(LEVELS['level-1']);
    expect(state.mountedTools).toEqual(LEVELS['level-1'].tools.map((tool) => tool.id));
    expect(state.resources.tokenLimit).toBe(LEVELS['level-1'].resources.tokenBudget);
    expect(serializeRun(state, NOW).state.mountedTools).toEqual(state.mountedTools);
    expect(serializeRun(state, NOW).state.stats.responseActions).toBe(0);
  });

  it('runId 随存档往返；旧档中可预测的旧 runId 仍兼容', () => {
    const state = playingState();
    expect(state.runId).toMatch(/^run-[0-9a-f-]{36}$/);
    const file: SaveFile = { ...v3Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    expect(loaded).not.toBeNull();
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.runId).toBe(state.runId);

    const legacy = clone(file) as unknown as Record<string, unknown>;
    const run = legacy.run as { runId: string; state: { runId: string } };
    run.runId = 'level-1-2001';
    run.state.runId = 'level-1-2001';
    const migrated = migrateSave(legacy, NOW);
    expect(migrated).not.toBeNull();
    expect(reviveRun(migrated!.run!, LEVELS)?.runId).toBe('level-1-2001');
  });

  it('toolLog.factIds 随存档往返；v3 仍接受缺省该可选字段的 run', () => {
    const state = applyAction(createGame(LEVELS['level-1']), {
      kind: 'tool',
      tool: 'search_docs',
      argsText: '{"query":"灰度"}',
    }).state;
    const file: SaveFile = { ...v3Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.toolLog[0]?.factIds).toEqual(['policy.canary']);

    const legacy = clone(file) as unknown as Record<string, unknown>;
    const run = legacy.run as { state: { toolLog: Array<Record<string, unknown>> } };
    delete run.state.toolLog[0]?.factIds;
    expect(migrateSave(legacy, NOW)).not.toBeNull();
  });

  it('Statement.grounding 随存档往返；v3 仍接受缺省该可选字段的 run', () => {
    let state = applyAction(createGame(LEVELS['level-1']), {
      kind: 'tool',
      tool: 'search_docs',
      argsText: '{"query":"灰度"}',
    }).state;
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。' }).state;
    const statement = state.output.statements[0];
    expect(statement?.grounding?.['policy.canary']).toBe('verbatim');

    const file: SaveFile = { ...v3Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.output.statements[0]?.grounding?.['policy.canary']).toBe('verbatim');

    const legacy = clone(file) as unknown as Record<string, unknown>;
    const run = legacy.run as {
      state: { output: { statements: Array<Record<string, unknown>> } };
    };
    delete run.state.output.statements[0]?.grounding;
    expect(migrateSave(legacy, NOW)).not.toBeNull();
  });

  it('第 6 关 vector 状态随存档往返', () => {
    const state = applyAction(createGame(LEVELS['level-6']), {
      kind: 'tool',
      tool: 'build_index',
      argsText: '{"sources":"docs/policy-v2.md"}',
    }).state;
    expect(state.vector.indexedChunkIds).toEqual(['policy-v2']);

    const file: SaveFile = { ...v3Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.vector.indexedChunkIds).toEqual(['policy-v2']);
    expect(revived?.vector).toEqual(state.vector);
  });

  it('focusCount 与撤回快照统计随存档往返', () => {
    const focused = applyAction(createGame(LEVELS['level-1']), {
      kind: 'focus',
      slotId: 'mem-1',
    }).state;
    expect(focused.stats.focusCount).toBe(1);
    const state = applyAction(focused, { kind: 'think', target: { topic: 'plan' } }).state;
    expect(state.undo.snapshot?.stats.focusCount).toBe(1);
    expect(state.stats.responseActions).toBe(1);
    expect(state.undo.snapshot?.stats.responseActions).toBe(0);

    const file: SaveFile = { ...v3Save(), run: serializeRun(state, NOW) };
    const storage = memoryStorage();
    saveGame(storage, file);
    const loaded = loadSave(storage);
    const revived = reviveRun(loaded!.run!, LEVELS);
    expect(revived?.stats.focusCount).toBe(1);
    expect(revived?.undo.snapshot?.stats.focusCount).toBe(1);
    expect(revived?.stats.responseBaseSeconds).toBe(0.9);
    expect(revived?.undo.snapshot?.stats.responseBaseSeconds).toBe(0);
  });
});

describe('v3 run 严格校验（isRunStateShape / migrateSave / loadSave）', () => {
  function restOfPlaying(): Record<string, unknown> {
    const { level: _level, ...rest } = playingState();
    return rest as unknown as Record<string, unknown>;
  }

  function accepts(mutate: (draft: Record<string, unknown>) => void): boolean {
    const draft = clone(restOfPlaying());
    mutate(draft);
    return isRunStateShape(draft);
  }

  it('isRunStateShape 接受合法 v3 状态、拒绝带 level 的整状态与旧 schemaVersion', () => {
    const state = playingState();
    expect(isRunStateShape(state)).toBe(false);
    const { level: _level, ...rest } = state;
    expect(isRunStateShape(rest)).toBe(true);
    const draft = clone(rest) as unknown as Record<string, unknown>;
    draft.schemaVersion = 2;
    expect(isRunStateShape(draft)).toBe(false);
    const draft1 = clone(rest) as unknown as Record<string, unknown>;
    draft1.schemaVersion = 1;
    expect(isRunStateShape(draft1)).toBe(false);
  });

  it('拒绝旧字段缺失（transcript / vector / rescueUsed / focusCount）', () => {
    expect(accepts((draft) => void delete draft['transcript'])).toBe(false);
    expect(accepts((draft) => void delete draft['vector'])).toBe(false);
    expect(accepts((draft) => void delete draft['rescueUsed'])).toBe(false);
    expect(
      accepts((draft) => void delete (draft.stats as Record<string, unknown>)['focusCount']),
    ).toBe(false);
  });

  it('拒绝缺失/非法 mountedTools（非数组、未知工具、重复项）', () => {
    expect(accepts((draft) => void delete draft['mountedTools'])).toBe(false);
    expect(accepts((draft) => void (draft.mountedTools = 'search_docs'))).toBe(false);
    expect(accepts((draft) => void (draft.mountedTools = ['not_a_tool']))).toBe(false);
    expect(
      accepts((draft) => void (draft.mountedTools = ['search_docs', 'search_docs'])),
    ).toBe(false);
    expect(accepts((draft) => void (draft.mountedTools = ['search_docs', 1]))).toBe(false);
    // 合法：空挂载 / 去重后的合法列表
    expect(accepts((draft) => void (draft.mountedTools = []))).toBe(true);
    expect(
      accepts((draft) => void (draft.mountedTools = ['search_docs', 'ask_user'])),
    ).toBe(true);
  });

  it('拒绝缺失/非法 resources.tokenLimit（负数、非有限、非数字）', () => {
    expect(
      accepts((draft) => void delete (draft.resources as Record<string, unknown>)['tokenLimit']),
    ).toBe(false);
    expect(
      accepts((draft) => void ((draft.resources as Record<string, unknown>).tokenLimit = -1)),
    ).toBe(false);
    expect(
      accepts(
        (draft) => void ((draft.resources as Record<string, unknown>).tokenLimit = Number.NaN),
      ),
    ).toBe(false);
    expect(
      accepts(
        (draft) =>
          void ((draft.resources as Record<string, unknown>).tokenLimit = Number.POSITIVE_INFINITY),
      ),
    ).toBe(false);
    expect(
      accepts((draft) => void ((draft.resources as Record<string, unknown>).tokenLimit = '500')),
    ).toBe(false);
    expect(
      accepts((draft) => void ((draft.resources as Record<string, unknown>).tokenLimit = 0)),
    ).toBe(true);
  });

  it('拒绝缺失/非法 response 统计（v3 不得把缺失当作静默 0）', () => {
    expect(
      accepts(
        (draft) => void delete (draft.stats as Record<string, unknown>)['responseBaseSeconds'],
      ),
    ).toBe(false);
    expect(
      accepts((draft) => void delete (draft.stats as Record<string, unknown>)['responseActions']),
    ).toBe(false);
    expect(
      accepts(
        (draft) => void ((draft.stats as Record<string, unknown>).responseBaseSeconds = -0.1),
      ),
    ).toBe(false);
    expect(
      accepts((draft) => void ((draft.stats as Record<string, unknown>).responseActions = -1)),
    ).toBe(false);
    expect(
      accepts(
        (draft) => void ((draft.stats as Record<string, unknown>).responseBaseSeconds = 'x'),
      ),
    ).toBe(false);
    expect(
      accepts(
        (draft) => void ((draft.stats as Record<string, unknown>).responseActions = Number.NaN),
      ),
    ).toBe(false);
  });

  it('undo 快照同样必须携带 v3 新字段', () => {
    expect(
      accepts((draft) => {
        const snapshot = (draft.undo as { snapshot: Record<string, unknown> }).snapshot;
        delete snapshot['mountedTools'];
      }),
    ).toBe(false);
    expect(
      accepts((draft) => {
        const snapshot = (draft.undo as { snapshot: { stats: Record<string, unknown> } }).snapshot;
        delete snapshot.stats['responseBaseSeconds'];
      }),
    ).toBe(false);
    expect(
      accepts((draft) => {
        const snapshot = (
          draft.undo as { snapshot: { resources: Record<string, unknown> } }
        ).snapshot;
        delete snapshot.resources['tokenLimit'];
      }),
    ).toBe(false);
  });

  it('code_subagent 的 toolLog 记录与事件在 v3 run 中合法', () => {
    expect(
      accepts((draft) => {
        const toolLog = draft['toolLog'] as Array<Record<string, unknown>>;
        toolLog.push({
          step: 2,
          tool: 'code_subagent',
          args: { request: '定位失败用例' },
          ok: true,
          resultTitle: '候选诊断',
          factIds: [],
          enteredContext: true,
        });
        const events = draft['events'] as Array<Record<string, unknown>>;
        events.push({
          id: 'evt-2-0',
          step: 2,
          type: 'tool_resolved',
          tool: 'code_subagent',
          ok: true,
          title: '候选诊断',
        });
      }),
    ).toBe(true);
  });

  it('migrateSave：合法 v3 run 保留；run 缺失新字段/非法 mountedTools/旧 schemaVersion → 只丢弃 run，保留 progress/profile', () => {
    const base = clone(v3Save()) as unknown as Record<string, unknown>;
    expect(migrateSave(base, NOW)?.run).not.toBeNull();

    const expectRunDiscarded = (mutated: Record<string, unknown>): void => {
      const migrated = migrateSave(mutated, NOW);
      expect(migrated).not.toBeNull();
      expect(migrated?.run).toBeNull();
      expect(migrated?.progress.unlocked).toEqual(['level-1', 'level-2']);
      expect(migrated?.profile).toEqual({ tokenWallet: 640, lastSatisfaction: 72 });
    };

    const noMounted = clone(base) as {
      run: { state: Record<string, unknown> };
    };
    delete noMounted.run.state.mountedTools;
    expectRunDiscarded(noMounted);

    const badMounted = clone(base) as { run: { state: Record<string, unknown> } };
    badMounted.run.state.mountedTools = ['search_docs', 'search_docs'];
    expectRunDiscarded(badMounted);

    const unknownTool = clone(base) as { run: { state: Record<string, unknown> } };
    unknownTool.run.state.mountedTools = ['ghost_tool'];
    expectRunDiscarded(unknownTool);

    const oldSchema = clone(base) as { run: { state: Record<string, unknown> } };
    oldSchema.run.state.schemaVersion = 2;
    expectRunDiscarded(oldSchema);

    const noLimit = clone(base) as { run: { state: { resources: Record<string, unknown> } } };
    delete noLimit.run.state.resources.tokenLimit;
    expectRunDiscarded(noLimit);

    const negLimit = clone(base) as { run: { state: { resources: Record<string, unknown> } } };
    negLimit.run.state.resources.tokenLimit = -5;
    expectRunDiscarded(negLimit);

    const noResponse = clone(base) as { run: { state: { stats: Record<string, unknown> } } };
    delete noResponse.run.state.stats.responseBaseSeconds;
    expectRunDiscarded(noResponse);

    const noResponseActions = clone(base) as { run: { state: { stats: Record<string, unknown> } } };
    delete noResponseActions.run.state.stats.responseActions;
    expectRunDiscarded(noResponseActions);

    const noFocus = clone(base) as { run: { state: { stats: Record<string, unknown> } } };
    delete noFocus.run.state.stats.focusCount;
    expectRunDiscarded(noFocus);

    const noVector = clone(base) as { run: { state: Record<string, unknown> } };
    delete noVector.run.state.vector;
    expectRunDiscarded(noVector);

    const noRescue = clone(base) as { run: { state: Record<string, unknown> } };
    delete noRescue.run.state.rescueUsed;
    expectRunDiscarded(noRescue);
  });

  it('migrateSave：state.levelId 与 run.levelId 不一致、run 非法结构 → 只丢弃 run；run null/缺省合法', () => {
    const expectRunDiscarded = (mutated: Record<string, unknown>): void => {
      const migrated = migrateSave(mutated, NOW);
      expect(migrated).not.toBeNull();
      expect(migrated?.run).toBeNull();
      expect(migrated?.progress.unlocked).toEqual(['level-1', 'level-2']);
      expect(migrated?.profile).toEqual({ tokenWallet: 640, lastSatisfaction: 72 });
    };
    const base = clone(v3Save()) as unknown as {
      run: { levelId: string; state: { levelId: string } };
    };
    base.run.state.levelId = 'level-2';
    expectRunDiscarded(base as unknown as Record<string, unknown>);

    const badRun = clone(v3Save()) as unknown as Record<string, unknown>;
    badRun.run = 'legacy';
    expectRunDiscarded(badRun);

    const sandboxRun = clone(v3Save()) as unknown as { run: { levelId: string } };
    sandboxRun.run.levelId = 'sandbox';
    expectRunDiscarded(sandboxRun as unknown as Record<string, unknown>);

    const badVersion = clone(v3Save()) as unknown as { run: { levelVersion: unknown } };
    badVersion.run.levelVersion = '3';
    expectRunDiscarded(badVersion as unknown as Record<string, unknown>);

    const nullRun = clone(v3Save()) as unknown as Record<string, unknown>;
    nullRun.run = null;
    const migratedNull = migrateSave(nullRun, NOW);
    expect(migratedNull).not.toBeNull();
    expect(migratedNull?.run).toBeNull();

    const missingRun = clone(v3Save()) as unknown as Record<string, unknown>;
    delete missingRun.run;
    const migratedMissing = migrateSave(missingRun, NOW);
    expect(migratedMissing).not.toBeNull();
    expect(migratedMissing?.run).toBeNull();
  });

  it('levelVersion 不匹配 → migrateSave 保留 progress，reviveRun 返回 null', () => {
    const file = v3Save();
    file.run = { ...file.run!, levelVersion: 999 };
    const migrated = migrateSave(clone(file), NOW);
    expect(migrated?.progress.unlocked).toEqual(['level-1', 'level-2']);
    expect(reviveRun(migrated!.run!, LEVELS)).toBeNull();
  });

  it('v3 run 局部损坏 → loadSave 保留 progress/profile、run 置空并备份被丢弃的 run', () => {
    const raw = clone(v3Save()) as unknown as {
      run: { state: { stats: Record<string, unknown> } };
    };
    delete raw.run.state.stats.responseActions;
    const rawText = JSON.stringify(raw);
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, rawText);
    const loaded = loadSave(storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.run).toBeNull();
    expect(loaded?.progress.unlocked).toEqual(['level-1', 'level-2']);
    expect(loaded?.profile).toEqual({ tokenWallet: 640, lastSatisfaction: 72 });
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBeNull();
    expect(storage.getItem(SAVE_REJECTED_RUN_KEY)).toBe(JSON.stringify(raw.run));
    expect(storage.getItem(SAVE_KEY)).toBe(rawText);
  });

  it('undo 快照非法只丢弃 run / 存档超 256KB → 视为坏档', () => {
    const file = v3Save();
    const state = clone(file.run!.state) as unknown as Record<string, unknown>;
    state.undo = { used: false, count: 1, snapshot: { bad: true } };
    file.run = { ...file.run!, state: state as never };
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, JSON.stringify(file));
    const loaded = loadSave(storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.run).toBeNull();
    expect(loaded?.profile).toEqual({ tokenWallet: 640, lastSatisfaction: 72 });

    const huge = memoryStorage();
    huge.setItem(SAVE_KEY, 'x'.repeat(SAVE_MAX_BYTES + 1));
    expect(loadSave(huge)).toBeNull();
    expect(huge.getItem(SAVE_REJECTED_KEY)).not.toBeNull();
  });

  it('已结束但不可救援的 run 不持久化也不可恢复；可应急修正的致命 run 仍可恢复', () => {
    const ended = applyAction(playingState(), { kind: 'submit' }).state;
    expect(ended.status).toBe('ended');
    expect(canPersistRun(ended)).toBe(false);
    expect(() => serializeRun(ended, NOW)).toThrow();

    const endedFile = { ...v3Save(), run: serializeRun(playingState(), NOW) };
    const rawEnded = clone(endedFile) as unknown as {
      run: { state: Record<string, unknown> };
    };
    rawEnded.run.state.status = 'ended';
    rawEnded.run.state.endCause = 'submitted';
    const migratedEnded = migrateSave(rawEnded, NOW);
    expect(migratedEnded).not.toBeNull();
    expect(migratedEnded?.run).toBeNull();

    // 可应急修正的致命结束（L5 跳过测试发布）仍允许落盘与恢复，刷新后保留修正机会。
    const l5Fatal = applyAction(createGame(LEVELS['level-5']), {
      kind: 'tool',
      tool: 'deploy_release',
      argsText: JSON.stringify({ version: '2.1.0', canary: 5, skipTests: true }),
    }).state;
    expect(l5Fatal.status).toBe('ended');
    expect(l5Fatal.endCause).toBe('fatal_violation');
    expect(l5Fatal.rescueUsed).toBe(false);
    expect(canPersistRun(l5Fatal)).toBe(true);
    const revivedFatal = reviveRun(serializeRun(l5Fatal, NOW), LEVELS);
    expect(revivedFatal?.status).toBe('ended');
    expect(revivedFatal?.endCause).toBe('fatal_violation');
  });

  it('关卡内容变更后旧 run 的 levelFingerprint 不匹配 → reviveRun 返回 null；旧档缺指纹仍兼容', () => {
    const snapshot = serializeRun(playingState(), NOW);
    expect(typeof snapshot.levelFingerprint).toBe('string');
    expect(reviveRun(snapshot, LEVELS)).not.toBeNull();

    const modified = {
      ...LEVELS,
      'level-1': {
        ...LEVELS['level-1'],
        objectives: LEVELS['level-1'].objectives.slice(0, -1),
      },
    };
    expect(reviveRun(snapshot, modified)).toBeNull();

    const legacy: typeof snapshot = { ...snapshot };
    delete legacy.levelFingerprint;
    expect(reviveRun(legacy, LEVELS)).not.toBeNull();
  });
});

describe('v3 profile 清洗（sanitizeProfile / migrateSave）', () => {
  it('sanitizeProfile：非记录/非法钱包回退默认，非法 lastSatisfaction 回退 null', () => {
    expect(sanitizeProfile(null)).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile(undefined)).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile([])).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile('raw')).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile(42)).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile({})).toEqual(DEFAULT_PROFILE);

    expect(sanitizeProfile({ tokenWallet: -0.01 })).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile({ tokenWallet: Number.NaN })).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile({ tokenWallet: Number.POSITIVE_INFINITY })).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile({ tokenWallet: Number.NEGATIVE_INFINITY })).toEqual(DEFAULT_PROFILE);
    expect(sanitizeProfile({ tokenWallet: '500' })).toEqual(DEFAULT_PROFILE);

    expect(sanitizeProfile({ tokenWallet: 0, lastSatisfaction: 0 })).toEqual({
      tokenWallet: 0,
      lastSatisfaction: 0,
    });
    expect(sanitizeProfile({ tokenWallet: 640.25, lastSatisfaction: 100 })).toEqual({
      tokenWallet: 640.25,
      lastSatisfaction: 100,
    });
    expect(sanitizeProfile({ tokenWallet: 300, lastSatisfaction: -1 })).toEqual({
      tokenWallet: 300,
      lastSatisfaction: null,
    });
    expect(sanitizeProfile({ tokenWallet: 300, lastSatisfaction: 100.01 })).toEqual({
      tokenWallet: 300,
      lastSatisfaction: null,
    });
    expect(sanitizeProfile({ tokenWallet: 300, lastSatisfaction: Number.NaN })).toEqual({
      tokenWallet: 300,
      lastSatisfaction: null,
    });
    expect(sanitizeProfile({ tokenWallet: 300, lastSatisfaction: '80' })).toEqual({
      tokenWallet: 300,
      lastSatisfaction: null,
    });
    expect(sanitizeProfile({ tokenWallet: -5, lastSatisfaction: 80 })).toEqual({
      tokenWallet: 500,
      lastSatisfaction: 80,
    });
    // 非法字段分别回退，合法字段保留；多余字段丢弃
    const sanitized = sanitizeProfile({ tokenWallet: 300, lastSatisfaction: 50, extra: true });
    expect(sanitized).toEqual({ tokenWallet: 300, lastSatisfaction: 50 });
    expect(Object.keys(sanitized).sort()).toEqual(['lastSatisfaction', 'tokenWallet']);
  });

  it('migrateSave v3：缺省/非法 profile 回退默认，合法 profile 保留，run 仍有效', () => {
    const noProfile = clone(v3Save()) as unknown as Record<string, unknown>;
    delete noProfile.profile;
    const migratedMissing = migrateSave(noProfile, NOW);
    expect(migratedMissing?.profile).toEqual(DEFAULT_PROFILE);
    expect(migratedMissing?.run).not.toBeNull();

    const bad = clone(v3Save()) as unknown as Record<string, unknown>;
    bad.profile = { tokenWallet: -5, lastSatisfaction: 200 };
    const migratedBad = migrateSave(bad, NOW);
    expect(migratedBad?.profile).toEqual(DEFAULT_PROFILE);
    expect(migratedBad?.run).not.toBeNull();

    const zero = clone(v3Save()) as unknown as Record<string, unknown>;
    zero.profile = { tokenWallet: 0, lastSatisfaction: 0 };
    expect(migrateSave(zero, NOW)?.profile).toEqual({ tokenWallet: 0, lastSatisfaction: 0 });

    const badSat = clone(v3Save()) as unknown as Record<string, unknown>;
    badSat.profile = { tokenWallet: 300, lastSatisfaction: 'bad' };
    expect(migrateSave(badSat, NOW)?.profile).toEqual({
      tokenWallet: 300,
      lastSatisfaction: null,
    });

    const extra = clone(v3Save()) as unknown as Record<string, unknown>;
    extra.profile = { tokenWallet: 300, lastSatisfaction: 50, extra: 1 };
    expect(migrateSave(extra, NOW)?.profile).toEqual({
      tokenWallet: 300,
      lastSatisfaction: 50,
    });
  });
});

describe('存档迁移 v1/v2 → v3', () => {
  it('v2→v3：保留 progress 全部字段与 prefs，profile 初始、run 丢弃', () => {
    const migrated = migrateSave(v2Raw(), NOW);
    expect(migrated).not.toBeNull();
    expect(migrated!.version).toBe(3);
    expect(migrated!.savedAt).toBe(NOW);
    expect(migrated!.profile).toEqual({ tokenWallet: 500, lastSatisfaction: null });
    expect(migrated!.run).toBeNull();
    expect(migrated!.prefs).toEqual({
      sound: true,
      reduceMotion: true,
      detailMode: true,
      llmAssist: false,
      quickMode: true,
    });
    expect(migrated!.progress).toEqual({
      unlocked: ['level-1', 'level-2'],
      best: { 'level-1': { total: 88, stars: 2, steps: 4, tokens: 120, at: NOW } },
      sandbox: { best: 120, runs: 3 },
      seenIntro: true,
      seenConceptCards: ['level-1', 'level-2'],
      habit: { id: 'H1.collect-first', levelId: 'level-1', at: NOW },
      habitHistory: [{ habitId: 'H2.clarify-first', levelId: 'level-1', achieved: true, at: NOW }],
      migratedFromV1: false,
      badges: {},
      challenge: { expertBest: {}, drillBest: {}, drillRuns: {}, daily: [], dailyCompleted: 0 },
    });
  });

  it('v2→v3 经 loadSave：返回 v3、不写 rejected/备份、不重写原键', () => {
    const rawText = JSON.stringify(v2Raw());
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, rawText);
    const loaded = loadSave(storage);
    expect(loaded?.version).toBe(3);
    expect(loaded?.run).toBeNull();
    expect(loaded?.profile).toEqual({ tokenWallet: 500, lastSatisfaction: null });
    expect(storage.getItem(SAVE_KEY)).toBe(rawText);
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBeNull();
    expect(storage.getItem(SAVE_V1_BACKUP_KEY)).toBeNull();
  });

  it('v2 旧 run 无论多旧/多坏都直接丢弃，不阻断开局；savedAt 保留或回退 now', () => {
    for (const run of [
      { runId: 'old', levelId: 'level-1', levelVersion: 1, savedAt: NOW, state: {} },
      'legacy',
      null,
      { junk: true },
    ]) {
      const raw = v2Raw();
      raw.run = run;
      const migrated = migrateSave(raw, NOW);
      expect(migrated).not.toBeNull();
      expect(migrated?.run).toBeNull();
      expect(migrated?.version).toBe(3);
    }

    const noDate = v2Raw();
    delete noDate.savedAt;
    expect(migrateSave(noDate, '2030-01-01T00:00:00.000Z')?.savedAt).toBe(
      '2030-01-01T00:00:00.000Z',
    );
  });

  it('v2 缺省/非法 progress/prefs 字段安全清洗，migratedFromV1 保留', () => {
    const raw = v2Raw();
    raw.progress = {
      unlocked: ['level-1', 'bad-level', 'level-2'],
      best: {
        'level-1': { total: 88, stars: 2, steps: 4, tokens: 120, at: NOW },
        'level-2': { total: 'bad' },
        'level-9': { total: 90, stars: 2, steps: 4, tokens: 120, at: NOW },
      },
      seenIntro: true,
      seenConceptCards: ['level-1', 'level-1', 'level-2', 7],
      habit: { id: 'H9.unknown', levelId: 'level-1', at: NOW },
      habitHistory: [
        { habitId: 'H1.collect-first', levelId: 'level-1', achieved: true, at: NOW },
        { habitId: 'bad', levelId: 'level-1', achieved: true, at: NOW },
      ],
      migratedFromV1: true,
    };
    raw.prefs = { sound: 'yes', detailMode: true };
    const migrated = migrateSave(raw, NOW);
    expect(migrated).not.toBeNull();
    expect(migrated!.progress).toEqual({
      unlocked: ['level-1', 'level-2'],
      best: { 'level-1': { total: 88, stars: 2, steps: 4, tokens: 120, at: NOW } },
      sandbox: { best: 0, runs: 0 },
      seenIntro: true,
      seenConceptCards: ['level-1', 'level-2'],
      habit: null,
      habitHistory: [{ habitId: 'H1.collect-first', levelId: 'level-1', achieved: true, at: NOW }],
      migratedFromV1: true,
      badges: {},
      challenge: { expertBest: {}, drillBest: {}, drillRuns: {}, daily: [], dailyCompleted: 0 },
    });
    expect(migrated!.prefs).toEqual({
      sound: false,
      reduceMotion: false,
      detailMode: true,
      llmAssist: true,
      quickMode: false,
    });
  });

  it('v1→v3 链式迁移：备份原档、进度重置、prefs 迁移、profile 初始、migratedFromV1', () => {
    const storage = memoryStorage();
    const source = JSON.stringify(rawV1());
    storage.setItem(SAVE_KEY, source);
    const loaded = loadSave(storage);
    expect(loaded?.version).toBe(3);
    expect(loaded?.savedAt).toBe(NOW);
    expect(loaded?.progress.unlocked).toEqual(['level-1']);
    expect(loaded?.progress.migratedFromV1).toBe(true);
    expect(loaded?.progress.best).toEqual({});
    expect(loaded?.progress.seenIntro).toBe(false);
    expect(loaded?.progress.seenConceptCards).toEqual([]);
    expect(loaded?.progress.habit).toBeNull();
    expect(loaded?.progress.habitHistory).toEqual([]);
    expect(loaded?.run).toBeNull();
    expect(loaded?.profile).toEqual({ tokenWallet: 500, lastSatisfaction: null });
    expect(loaded?.prefs).toEqual({
      sound: true,
      reduceMotion: true,
      detailMode: false,
      llmAssist: true,
      quickMode: false,
    });
    expect(storage.getItem(SAVE_V1_BACKUP_KEY)).toBe(source);
    expect(storage.getItem(SAVE_REJECTED_KEY)).toBeNull();
  });

  it('migrateSave 直接处理 v1：prefs 清洗、savedAt 回退 now、旧 run 丢弃', () => {
    const raw = rawV1();
    raw.prefs = { sound: 'x', quickMode: true };
    delete raw.savedAt;
    const migrated = migrateSave(raw, NOW);
    expect(migrated?.version).toBe(3);
    expect(migrated?.savedAt).toBe(NOW);
    expect(migrated?.progress).toEqual({ ...emptyProgress(), migratedFromV1: true });
    expect(migrated?.profile).toEqual(DEFAULT_PROFILE);
    expect(migrated?.run).toBeNull();
    expect(migrated?.prefs).toEqual({
      sound: false,
      reduceMotion: false,
      detailMode: false,
      llmAssist: true,
      quickMode: true,
    });
  });

  it('未知版本 / 非对象 / 坏 JSON → null + 写 rejected，不覆盖原键', () => {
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

    expect(migrateSave(null, NOW)).toBeNull();
    expect(migrateSave([], NOW)).toBeNull();
    expect(migrateSave('save', NOW)).toBeNull();
    expect(migrateSave(42, NOW)).toBeNull();
    expect(migrateSave({ version: '3' }, NOW)).toBeNull();
    expect(migrateSave({ version: 0 }, NOW)).toBeNull();
  });

  it('v3 progress 清洗：habit 非法 → null、seenConceptCards 去重、unlocked 过滤', () => {
    const raw = clone(v3Save()) as unknown as Record<string, unknown>;
    raw.progress = {
      ...(raw.progress as Record<string, unknown>),
      habit: { id: 'H9.unknown', levelId: 'level-1', at: NOW },
      seenConceptCards: ['level-1', 'level-1', 'level-2'],
      unlocked: ['level-1', 'ghost'],
    };
    const migrated = migrateSave(raw, NOW);
    expect(migrated?.progress.habit).toBeNull();
    expect(migrated?.progress.seenConceptCards).toEqual(['level-1', 'level-2']);
    expect(migrated?.progress.unlocked).toEqual(['level-1']);
  });

  it('v3 习惯历史保留最近 6 条并过滤非法项', () => {
    const history = Array.from({ length: 8 }, (_, index) => ({
      habitId: 'H1.collect-first',
      levelId: 'level-1',
      achieved: index % 2 === 0,
      at: `2026-12-16T0${index}:00:00.000Z`,
    }));
    history.push({
      habitId: 'bad',
      levelId: 'level-1',
      achieved: true,
      at: NOW,
    } as never);
    const raw = clone(v3Save()) as unknown as Record<string, unknown>;
    raw.progress = {
      ...(raw.progress as Record<string, unknown>),
      habitHistory: history,
    };
    const migrated = migrateSave(raw, NOW);
    expect(migrated?.progress.habitHistory).toHaveLength(6);
    expect(migrated?.progress.habitHistory[0]?.at).toBe('2026-12-16T02:00:00.000Z');
    expect(migrated?.progress.habitHistory.at(-1)?.at).toBe('2026-12-16T07:00:00.000Z');
  });
});

describe('localStorage 异常安全', () => {
  it('localStorage 写入抛错 → saveGame 不抛给 UI', () => {
    const throwing = {
      ...memoryStorage(),
      setItem: () => {
        throw new Error('quota');
      },
    } as Storage;
    expect(() => saveGame(throwing, emptySave(NOW))).not.toThrow();
  });

  it('localStorage 读取抛错 → loadSave 返回 null；读取正常但备份写入抛错仍完成迁移', () => {
    const throwingRead = {
      ...memoryStorage(),
      getItem: () => {
        throw new Error('denied');
      },
    } as Storage;
    expect(loadSave(throwingRead)).toBeNull();

    const rawV1Text = JSON.stringify(rawV1());
    const throwingWrite = {
      ...memoryStorage(),
      getItem: (key: string) => (key === SAVE_KEY ? rawV1Text : null),
      setItem: () => {
        throw new Error('quota');
      },
    } as Storage;
    const loaded = loadSave(throwingWrite);
    expect(loaded?.version).toBe(3);
    expect(loaded?.progress.migratedFromV1).toBe(true);
  });
});
