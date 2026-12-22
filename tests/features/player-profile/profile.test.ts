import { describe, expect, it } from 'vitest';
import { TOOL_COST, TOOL_LABELS, TOOL_ORDER, TOOL_UNLOCK } from '../../../src/engine/constants';
import { TOOL_RESPONSE_SECONDS } from '../../../src/engine/responseTime';
import { toolJsonSchema } from '../../../src/engine/toolSchema';
import type { LevelDefinition, ToolId, ToolSpec } from '../../../src/engine/types';
import { SERIES_EPISODE_IDS } from '../../../src/features/animation-series/types';
import { LEVELS, LEVEL_ORDER } from '../../../src/levels';
import {
  clearAllAnimationSeen,
  hasSeenEpisode,
  markEpisodeSeen,
  markGameAnimationSeen,
} from '../../../src/storage/gameAnimationSeen';
import { emptyProgress, type Progress } from '../../../src/storage/save';
import {
  BASE_CONTEXT_CAPACITY,
  INITIAL_TOKEN_WALLET,
  MAX_CONTEXT_CAPACITY,
  MAX_INTELLIGENCE,
  REASONING_SPEED,
  contextCapacity,
  dynamicEvidenceCapacity,
  defaultProfile,
  intelligence,
  isLevelCleared,
  mountableTools,
  reasoningSpeed,
  toggleMountTool,
  toolLibrary,
  unlockedTools,
  validateMountLoadout,
} from '../../../src/features/player-profile/profile';

const NOW = '2026-12-16T00:00:00.000Z';

function progressWithCleared(count: number, stars: 1 | 2 | 3 = 1): Progress {
  const progress = emptyProgress();
  for (const id of LEVEL_ORDER.slice(0, count)) {
    progress.best[id] = { total: 70, stars, steps: 3, tokens: 50, at: NOW };
  }
  return progress;
}

function specFor(id: ToolId): ToolSpec {
  return {
    id,
    label: TOOL_LABELS[id],
    hint: `hint-${id}`,
    tokens: TOOL_COST[id],
    params: [{ name: 'input', label: '输入', kind: 'text', maxLength: 80 }],
    unlockLevel: TOOL_UNLOCK[id],
    ...(id === 'code_subagent' ? { kind: 'subagent' as const } : {}),
    errors: [],
    rules: [{ result: { title: 'ok', body: 'ok' } }],
  };
}

function levelWithTools(ids: ToolId[]): LevelDefinition {
  return { ...LEVELS['level-1'], tools: ids.map(specFor) };
}

const ALL_TOOLS: ToolId[] = [...TOOL_ORDER];

describe('玩家档案基础派生', () => {
  it('初始常量集中定义', () => {
    expect(INITIAL_TOKEN_WALLET).toBe(500);
    expect(BASE_CONTEXT_CAPACITY).toBe(10);
    expect(MAX_CONTEXT_CAPACITY).toBe(16);
    expect(REASONING_SPEED).toBe(1.0);
    expect(MAX_INTELLIGENCE).toBe(13);
    expect(reasoningSpeed()).toBe(1.0);
  });

  it('推理速度随主线通关数小幅成长（1.0x 起，每通关一关 +0.05x，上限 1.3x）', () => {
    expect(reasoningSpeed(progressWithCleared(0))).toBe(1);
    expect(reasoningSpeed(progressWithCleared(1))).toBe(1.05);
    expect(reasoningSpeed(progressWithCleared(4))).toBe(1.2);
    expect(reasoningSpeed(progressWithCleared(6))).toBe(1.3);
  });

  it('defaultProfile 返回全新初始档案 {500, null}', () => {
    const first = defaultProfile();
    expect(first).toEqual({ tokenWallet: 500, lastSatisfaction: null });
    first.tokenWallet = 1;
    expect(defaultProfile()).toEqual({ tokenWallet: 500, lastSatisfaction: null });
  });

  it('isLevelCleared 仅在 best.stars >= 1 时为真', () => {
    expect(isLevelCleared(emptyProgress(), 'level-1')).toBe(false);
    expect(isLevelCleared(progressWithCleared(1), 'level-1')).toBe(true);
    expect(isLevelCleared(progressWithCleared(1), 'level-2')).toBe(false);
    const zeroStar = emptyProgress();
    zeroStar.best['level-1'] = { total: 99, stars: 0, steps: 1, tokens: 1, at: NOW };
    expect(isLevelCleared(zeroStar, 'level-1')).toBe(false);
  });
});

describe('上下文容量（10 起步，每通关 +1，上限 16）', () => {
  it('0..6 关通关映射 10..16', () => {
    expect(contextCapacity(emptyProgress())).toBe(10);
    for (let count = 0; count <= 6; count += 1) {
      expect(contextCapacity(progressWithCleared(count))).toBe(Math.min(16, 10 + count));
    }
    expect(contextCapacity(progressWithCleared(6))).toBe(16);
  });

  it('高星通关同样计入；0 星/未通关不计入', () => {
    expect(contextCapacity(progressWithCleared(3, 3))).toBe(13);
    const zeroStar = emptyProgress();
    zeroStar.best['level-1'] = { total: 90, stars: 0, steps: 1, tokens: 1, at: NOW };
    expect(contextCapacity(zeroStar)).toBe(10);
  });
});

describe('智力（7 集已看 + 6 张概念卡已看，0..13）', () => {
  it('初始 0；应用篇已看不计；7 集与 6 卡合计最大 13', () => {
    clearAllAnimationSeen();
    expect(intelligence(emptyProgress())).toBe(0);
    expect(hasSeenEpisode('attention')).toBe(false);

    markGameAnimationSeen();
    expect(intelligence(emptyProgress())).toBe(0);

    for (const id of SERIES_EPISODE_IDS) markEpisodeSeen(id);
    expect(intelligence(emptyProgress())).toBe(7);
    expect(hasSeenEpisode('attention')).toBe(true);

    const withCards: Progress = { ...emptyProgress(), seenConceptCards: [...LEVEL_ORDER] };
    expect(intelligence(withCards)).toBe(13);
    expect(intelligence(withCards)).toBe(MAX_INTELLIGENCE);
  });

  it('部分已看按实际数量相加', () => {
    clearAllAnimationSeen();
    markEpisodeSeen('attention');
    markEpisodeSeen('transformer');
    markEpisodeSeen('kv-cache-generation');
    const progress: Progress = { ...emptyProgress(), seenConceptCards: ['level-2', 'level-5'] };
    expect(intelligence(progress)).toBe(5);

    markGameAnimationSeen();
    expect(intelligence(progress)).toBe(5);
  });

  it('只读已看标记、不写标记；重复/未知概念卡与 sandbox 不计', () => {
    clearAllAnimationSeen();
    const progress: Progress = {
      ...emptyProgress(),
      seenConceptCards: ['level-1', 'level-1', 'level-2', 'sandbox', 'level-7', 'unknown'],
    };
    expect(intelligence(progress)).toBe(2);
    expect(progress.seenConceptCards).toEqual([
      'level-1',
      'level-1',
      'level-2',
      'sandbox',
      'level-7',
      'unknown',
    ]);
    expect(hasSeenEpisode('attention')).toBe(false);
  });
});

describe('工具解锁映射（unlockedTools）', () => {
  const expected: Record<number, ToolId[]> = {
    0: ['search_docs', 'ask_user'],
    1: ['search_docs', 'ask_user', 'read_file', 'write_file'],
    2: [
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
    ],
    3: [
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
      'send_message',
    ],
    4: [
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
      'send_message',
      'deploy_release',
    ],
    5: [
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
      'send_message',
      'deploy_release',
      'build_index',
      'vector_search',
      'view_chunk',
    ],
    6: [
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
      'send_message',
      'deploy_release',
      'build_index',
      'vector_search',
      'view_chunk',
    ],
  };

  it('通关 0..6 关时解锁工具严格匹配契约表', () => {
    for (let count = 0; count <= 6; count += 1) {
      expect(unlockedTools(progressWithCleared(count))).toEqual(expected[count]);
    }
  });

  it('解锁结果与 TOOL_UNLOCK 阈值、TOOL_ORDER 顺序一致', () => {
    for (let count = 0; count <= 6; count += 1) {
      const unlocked = unlockedTools(progressWithCleared(count));
      for (const id of TOOL_ORDER) {
        expect(unlocked.includes(id)).toBe(count >= TOOL_UNLOCK[id]);
      }
      expect(unlocked).toEqual(TOOL_ORDER.filter((id) => unlocked.includes(id)));
    }
  });

  it('3 星通关与 1 星通关对解锁等价', () => {
    expect(unlockedTools(progressWithCleared(2, 3))).toEqual(expected[2]);
  });
});

describe('工具库（toolLibrary / mountableTools）', () => {
  it('按 TOOL_ORDER 全量 12 项；主线支持∩解锁才可挂载', () => {
    const level = levelWithTools(ALL_TOOLS);
    const entries = toolLibrary(level, progressWithCleared(5), 'campaign');
    expect(entries.map((entry) => entry.id)).toEqual(TOOL_ORDER);
    for (const entry of entries) {
      const spec = specFor(entry.id);
      expect(entry.supported).toBe(true);
      expect(entry.unlocked).toBe(true);
      expect(entry.mountable).toBe(true);
      expect(entry.lockedReason).toBeNull();
      expect(entry.label).toBe(TOOL_LABELS[entry.id]);
      expect(entry.tokens).toBe(TOOL_COST[entry.id]);
      expect(entry.responseSeconds).toBe(TOOL_RESPONSE_SECONDS[entry.id]);
      expect(entry.spec).toEqual(spec);
      expect(entry.schemaText).toBe(JSON.stringify(toolJsonSchema(spec), null, 2));
      expect(entry.kind).toBe(entry.id === 'code_subagent' ? 'subagent' : 'tool');
    }
    const subagent = entries.find((entry) => entry.id === 'code_subagent');
    expect(subagent).toMatchObject({
      kind: 'subagent',
      label: '代码子 Agent',
      tokens: 120,
      responseSeconds: 3.0,
    });
  });

  it('主线未解锁/不支持的 lockedReason 与字段', () => {
    const level = levelWithTools([
      'search_docs',
      'ask_user',
      'read_file',
      'code_subagent',
      'send_message',
    ]);
    const entries = toolLibrary(level, emptyProgress(), 'campaign');
    const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry]));
    expect(entries).toHaveLength(12);

    expect(byId.search_docs).toMatchObject({
      supported: true,
      unlocked: true,
      mountable: true,
      lockedReason: null,
    });
    expect(byId.read_file).toMatchObject({
      supported: true,
      unlocked: false,
      mountable: false,
      lockedReason: '通关第 1 关后解锁',
      kind: 'tool',
    });
    expect(byId.code_subagent).toMatchObject({
      supported: true,
      unlocked: false,
      mountable: false,
      lockedReason: '通关第 2 关后解锁',
      kind: 'subagent',
    });
    expect(byId.send_message).toMatchObject({
      supported: true,
      unlocked: false,
      mountable: false,
      lockedReason: '通关第 3 关后解锁',
    });
    expect(byId.write_file).toMatchObject({
      supported: false,
      unlocked: false,
      mountable: false,
      lockedReason: '本关不支持该工具',
      spec: null,
      schemaText: '',
      hint: '',
      label: TOOL_LABELS.write_file,
      tokens: TOOL_COST.write_file,
      responseSeconds: TOOL_RESPONSE_SECONDS.write_file,
      kind: 'tool',
    });
  });

  it('主线解锁后只挂载本关支持的工具；未支持工具仍提示本关不支持', () => {
    const level = levelWithTools(ALL_TOOLS);
    expect(mountableTools(level, emptyProgress(), 'campaign')).toEqual([
      'search_docs',
      'ask_user',
    ]);
    expect(mountableTools(level, progressWithCleared(1), 'campaign')).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
    ]);
    expect(mountableTools(level, progressWithCleared(2), 'campaign')).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
    ]);
    expect(mountableTools(level, progressWithCleared(3), 'campaign')).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
      'send_message',
    ]);
    expect(mountableTools(level, progressWithCleared(4), 'campaign')).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
      'send_message',
      'deploy_release',
    ]);
    expect(mountableTools(level, progressWithCleared(5), 'campaign')).toEqual(TOOL_ORDER);

    const l1Campaign = toolLibrary(LEVELS['level-1'], progressWithCleared(5), 'campaign');
    for (const entry of l1Campaign) {
      if (entry.id === 'search_docs' || entry.id === 'ask_user') continue;
      expect(entry.mountable).toBe(false);
      expect(entry.lockedReason).toBe('本关不支持该工具');
    }
  });

  it('真实关卡 L2 工具集合按解锁映射（read_file/write_file 通关第 1 关后解锁）', () => {
    const locked = toolLibrary(LEVELS['level-2'], emptyProgress(), 'campaign');
    expect(mountableTools(LEVELS['level-2'], emptyProgress(), 'campaign')).toEqual([
      'search_docs',
      'ask_user',
    ]);
    const readFile = locked.find((entry) => entry.id === 'read_file');
    expect(readFile).toMatchObject({
      supported: true,
      unlocked: false,
      mountable: false,
      lockedReason: '通关第 1 关后解锁',
      responseSeconds: TOOL_RESPONSE_SECONDS.read_file,
    });

    expect(mountableTools(LEVELS['level-2'], progressWithCleared(1), 'campaign')).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
    ]);
  });

  it('练习模式：本关支持即解锁可挂载（不看通关进度），不支持仍锁定', () => {
    const level = levelWithTools(ALL_TOOLS);
    const entries = toolLibrary(level, emptyProgress(), 'practice');
    expect(entries).toHaveLength(12);
    expect(entries.every((entry) => entry.unlocked)).toBe(true);
    expect(entries.every((entry) => entry.mountable && entry.lockedReason === null)).toBe(true);
    expect(mountableTools(level, emptyProgress(), 'practice')).toEqual(TOOL_ORDER);

    const l1Practice = toolLibrary(LEVELS['level-1'], emptyProgress(), 'practice');
    for (const entry of l1Practice) {
      const supported = entry.id === 'search_docs' || entry.id === 'ask_user';
      expect(entry.supported).toBe(supported);
      expect(entry.unlocked).toBe(true);
      expect(entry.mountable).toBe(supported);
      expect(entry.lockedReason).toBe(supported ? null : '本关不支持该工具');
    }
  });
});

describe('挂载校验（validateMountLoadout）', () => {
  const level = levelWithTools(['search_docs', 'ask_user', 'read_file', 'write_file']);

  it('容量边界：初始槽 + 已挂载 == 属性容量允许，超 1 格拒绝', () => {
    const defaultInitial = level.initialSlots.length;
    const within = validateMountLoadout({
      level,
      progress: progressWithCleared(1),
      mode: 'campaign',
      mountedTools: ['search_docs', 'read_file'],
    });
    expect(within).toEqual({
      ok: true,
      playerContextCapacity: 11,
      initialSlotCount: defaultInitial,
      mountedCount: 2,
      dynamicCapacity: 8,
      remainingCapacity: 11 - defaultInitial - 2,
      overCapacity: false,
      invalidTools: [],
      reason: null,
    });

    const exact = validateMountLoadout({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['search_docs', 'ask_user'],
      initialSlotCount: 8,
    });
    expect(exact).toMatchObject({
      ok: true,
      playerContextCapacity: 10,
      initialSlotCount: 8,
      mountedCount: 2,
      dynamicCapacity: 8,
      remainingCapacity: 0,
      overCapacity: false,
      invalidTools: [],
      reason: null,
    });

    const over = validateMountLoadout({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['search_docs', 'ask_user'],
      initialSlotCount: 9,
    });
    expect(over).toMatchObject({
      ok: false,
      playerContextCapacity: 10,
      initialSlotCount: 9,
      mountedCount: 2,
      dynamicCapacity: 8,
      remainingCapacity: -1,
      overCapacity: true,
      invalidTools: [],
      reason: 'over_capacity',
    });

    const grown = validateMountLoadout({
      level,
      progress: progressWithCleared(2),
      mode: 'campaign',
      mountedTools: ['search_docs', 'ask_user', 'read_file'],
      initialSlotCount: 9,
    });
    expect(grown).toMatchObject({
      ok: true,
      playerContextCapacity: 12,
      mountedCount: 3,
      dynamicCapacity: 8,
      remainingCapacity: 0,
      overCapacity: false,
      reason: null,
    });
  });

  it('非法挂载项：未解锁/不支持/未挂载集合外 → tool_not_mountable 且优先于超容', () => {
    const full = levelWithTools(ALL_TOOLS);
    const invalid = validateMountLoadout({
      level: full,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['search_docs', 'read_file', 'code_subagent'],
      initialSlotCount: 0,
    });
    expect(invalid).toMatchObject({
      ok: false,
      mountedCount: 3,
      dynamicCapacity: 7,
      invalidTools: ['read_file', 'code_subagent'],
      overCapacity: false,
      reason: 'tool_not_mountable',
    });

    const invalidDeduped = validateMountLoadout({
      level: full,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['read_file', 'read_file'],
      initialSlotCount: 0,
    });
    expect(invalidDeduped).toMatchObject({
      ok: false,
      mountedCount: 1,
      dynamicCapacity: 8,
      invalidTools: ['read_file'],
      reason: 'tool_not_mountable',
    });

    const both = validateMountLoadout({
      level: full,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['read_file'],
      initialSlotCount: 10,
    });
    expect(both).toMatchObject({
      ok: false,
      overCapacity: true,
      invalidTools: ['read_file'],
      reason: 'tool_not_mountable',
    });
  });

  it('重复挂载项去重后计数；空挂载允许', () => {
    const duplicated = validateMountLoadout({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['search_docs', 'search_docs', 'ask_user'],
      initialSlotCount: 0,
    });
    expect(duplicated).toMatchObject({
      ok: true,
      mountedCount: 2,
      dynamicCapacity: 8,
      remainingCapacity: 8,
      invalidTools: [],
      reason: null,
    });

    const empty = validateMountLoadout({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: [],
      initialSlotCount: 0,
    });
    expect(empty).toMatchObject({
      ok: true,
      mountedCount: 0,
      dynamicCapacity: 8,
      remainingCapacity: 10,
      reason: null,
    });
  });

  it('练习模式按本关支持判定可挂载；动态容量 = max(0, min(属性容量 - 挂载数, 关卡窗口上限))', () => {
    const full = levelWithTools(ALL_TOOLS);
    const practice = validateMountLoadout({
      level: full,
      progress: emptyProgress(),
      mode: 'practice',
      mountedTools: ['search_docs', 'read_file', 'code_subagent'],
      initialSlotCount: 0,
    });
    expect(practice).toMatchObject({
      ok: true,
      playerContextCapacity: 10,
      mountedCount: 3,
      dynamicCapacity: 7,
      invalidTools: [],
      reason: null,
    });
  });
});

describe('挂载切换（toggleMountTool）', () => {
  const level = levelWithTools(ALL_TOOLS);

  it('挂载可挂工具；再次切换则移除；不修改入参数组', () => {
    const original: ToolId[] = ['search_docs'];
    const removed = toggleMountTool({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: original,
      toolId: 'search_docs',
      initialSlotCount: 0,
    });
    expect(removed).toEqual({ mountedTools: [], ok: true, reason: null });
    expect(original).toEqual(['search_docs']);

    const added = toggleMountTool({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: [],
      toolId: 'search_docs',
      initialSlotCount: 0,
    });
    expect(added).toEqual({ mountedTools: ['search_docs'], ok: true, reason: null });

    const second = toggleMountTool({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: added.mountedTools,
      toolId: 'ask_user',
      initialSlotCount: 0,
    });
    expect(second).toEqual({
      mountedTools: ['search_docs', 'ask_user'],
      ok: true,
      reason: null,
    });
  });

  it('未解锁/不支持 → not_mountable 并保持原 loadout', () => {
    const locked = toggleMountTool({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['search_docs'],
      toolId: 'read_file',
      initialSlotCount: 0,
    });
    expect(locked).toEqual({
      mountedTools: ['search_docs'],
      ok: false,
      reason: 'not_mountable',
    });

    const progress = progressWithCleared(1);
    expect(
      toggleMountTool({
        level,
        progress,
        mode: 'campaign',
        mountedTools: [],
        toolId: 'read_file',
        initialSlotCount: 0,
      }),
    ).toEqual({ mountedTools: ['read_file'], ok: true, reason: null });

    expect(
      toggleMountTool({
        level,
        progress: emptyProgress(),
        mode: 'campaign',
        mountedTools: [],
        toolId: 'view_chunk',
        initialSlotCount: 0,
      }),
    ).toEqual({ mountedTools: [], ok: false, reason: 'not_mountable' });
  });

  it('练习模式例外：未通关也可挂载本关支持工具', () => {
    expect(
      toggleMountTool({
        level,
        progress: emptyProgress(),
        mode: 'practice',
        mountedTools: [],
        toolId: 'run_tests',
        initialSlotCount: 0,
      }),
    ).toEqual({ mountedTools: ['run_tests'], ok: true, reason: null });
    expect(
      toggleMountTool({
        level,
        progress: emptyProgress(),
        mode: 'practice',
        mountedTools: ['search_docs'],
        toolId: 'code_subagent',
        initialSlotCount: 0,
      }),
    ).toEqual({ mountedTools: ['search_docs', 'code_subagent'], ok: true, reason: null });
  });

  it('超容拒绝并保持原 loadout；边界恰好填满允许；移除不受容量限制', () => {
    const rejected = toggleMountTool({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['search_docs'],
      toolId: 'ask_user',
      initialSlotCount: 9,
    });
    expect(rejected).toEqual({
      mountedTools: ['search_docs'],
      ok: false,
      reason: 'over_capacity',
    });

    const boundary = toggleMountTool({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: [],
      toolId: 'search_docs',
      initialSlotCount: 9,
    });
    expect(boundary).toEqual({ mountedTools: ['search_docs'], ok: true, reason: null });

    const grown = toggleMountTool({
      level,
      progress: progressWithCleared(1),
      mode: 'campaign',
      mountedTools: ['search_docs', 'ask_user'],
      toolId: 'read_file',
      initialSlotCount: 9,
    });
    expect(grown).toEqual({
      mountedTools: ['search_docs', 'ask_user'],
      ok: false,
      reason: 'over_capacity',
    });

    const removed = toggleMountTool({
      level,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['search_docs'],
      toolId: 'search_docs',
      initialSlotCount: 10,
    });
    expect(removed).toEqual({ mountedTools: [], ok: true, reason: null });
  });
});

describe('动态证据容量上限（关卡窗口与玩家属性共同约束）', () => {
  it('dynamicEvidenceCapacity = min(玩家容量 - 挂载数, 关卡窗口上限) 且下限 0', () => {
    expect(dynamicEvidenceCapacity(14, 5, 8)).toBe(8);
    expect(dynamicEvidenceCapacity(14, 7, 8)).toBe(7);
    expect(dynamicEvidenceCapacity(10, 12, 8)).toBe(0);
  });

  it('L5（关卡窗口 8、初始槽 7）挂载 5 件动态容量为 8；挂载过多导致证据容量装不下初始槽则拒绝', () => {
    const level = LEVELS['level-5'];
    const five = validateMountLoadout({
      level,
      progress: progressWithCleared(4),
      mode: 'practice',
      mountedTools: ['run_tests', 'read_file', 'write_file', 'deploy_release', 'send_message'],
    });
    expect(five.dynamicCapacity).toBe(8);
    expect(five.overCapacity).toBe(false);

    const many = validateMountLoadout({
      level,
      progress: progressWithCleared(4),
      mode: 'practice',
      mountedTools: [
        'run_tests',
        'read_file',
        'write_file',
        'deploy_release',
        'send_message',
        'search_docs',
        'ask_user',
        'patch_file',
        'code_subagent',
      ],
    });
    expect(many.dynamicCapacity).toBe(5);
    expect(many.overCapacity).toBe(true);
    expect(many.ok).toBe(false);
    expect(many.reason).toBe('over_capacity');
  });
});
