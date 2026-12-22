import { describe, expect, it } from 'vitest';
import { applyAction, createGame } from '../../src/engine/engine';
import { applyCurveball, nextCurveball } from '../../src/engine/curveball';
import { createSandboxLevel } from '../../src/engine/sandbox';
import type {
  Action,
  GameState,
  LevelDefinition,
  LevelResult,
  ToolId,
} from '../../src/engine/types';
import {
  contextCapacity,
  defaultProfile,
  intelligence,
  type PlayerProfile,
} from '../../src/features/player-profile/profile';
import { computeSatisfactionFromState } from '../../src/features/player-profile/satisfaction';
import { SETTLEMENT_STATUS, settleCampaignClear } from '../../src/features/player-profile/settlement';
import { LEVELS, LEVEL_ORDER } from '../../src/levels';
import { emptyProgress, emptySave, type Progress } from '../../src/storage/save';
import { fixtureLevel, fixtureTools } from './fixtures';
import {
  buildPlayerAttributes,
  buildPrepView,
  buildSettlementView,
  buildToolLibraryView,
  deriveFileCards,
  missionCodeOf,
  prepInitialSlotViews,
  toSatisfactionBreakdownView,
} from '../../src/ui/workbench/adapter';

function playWithCurveball(state: GameState, actions: Action[]): GameState {
  let current = state;
  for (const action of actions) {
    const result = applyAction(current, action);
    if (!result.ok) throw new Error(`rejected: ${action.kind} ${result.rejection ?? ''}`);
    current = result.state;
    const plan = nextCurveball(current);
    if (plan) {
      const outcome = applyCurveball(current, plan.id);
      if (outcome.ok) current = outcome.state;
    }
  }
  return current;
}

function progressWithCleared(count: number): Progress {
  const best: Progress['best'] = {};
  for (const id of LEVEL_ORDER.slice(0, count)) {
    best[id] = { total: 80, stars: 2, steps: 4, tokens: 100, at: '2026-12-16T00:00:00.000Z' };
  }
  return { ...emptyProgress(), best };
}

const L1_WIN_ACTIONS: Action[] = [
  { kind: 'focus', slotId: 'mem-1' },
  { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' },
  { kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' },
  { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' },
  { kind: 'submit' },
];

function l1WonState(): GameState {
  const start = createGame(LEVELS['level-1'], {
    mountedTools: ['search_docs', 'ask_user'],
    tokenLimit: 500,
    contextCapacity: 8,
  });
  return playWithCurveball(start, L1_WIN_ACTIONS);
}

function l1WonResult(): LevelResult {
  const result = l1WonState().result;
  if (!result) throw new Error('expected result');
  return result;
}

describe('workbench adapter：missionCodeOf / prep 初始槽', () => {
  it('任务代号：主线 OP-01..06，沙盒 OP-SBX', () => {
    expect(missionCodeOf(LEVELS['level-1'])).toBe('OP-01');
    expect(missionCodeOf(LEVELS['level-3'])).toBe('OP-03');
    expect(missionCodeOf(LEVELS['level-6'])).toBe('OP-06');
    expect(missionCodeOf(createSandboxLevel(0))).toBe('OP-SBX');
  });

  it('prepInitialSlotViews 只给安全预览：body=null、trust=unknown、不泄漏事实标签', () => {
    const slots = prepInitialSlotViews(LEVELS['level-2']);
    expect(slots).toHaveLength(LEVELS['level-2'].initialSlots.length);
    for (const slot of slots) {
      expect(slot.body).toBeNull();
      expect(slot.trust).toBe('unknown');
      expect(slot.focused).toBe(false);
      expect(slot.from).toBeNull();
      expect(slot.factLabels).toEqual([]);
    }
    expect(slots[0]?.title).toBe(LEVELS['level-2'].initialSlots[0]?.title);
  });
});

describe('workbench adapter：文件卡派生（无正文泄漏）', () => {
  const level2 = LEVELS['level-2'];
  const playerTools: ToolId[] = ['search_docs', 'ask_user', 'read_file', 'write_file'];

  it('准备阶段：未读文件不可读取、资料不可聚焦、槽位知识源提示聚焦查看，且无正文键', () => {
    const cards = deriveFileCards({
      level: level2,
      progress: progressWithCleared(1),
      mode: 'campaign',
      state: null,
      mountedTools: [],
      phase: 'prep',
    });
    const notes = cards.find((card) => card.id === 'l2-notes');
    expect(notes).toBeDefined();
    expect(notes?.status).toBe('unread');
    expect(notes?.statusLabel).toBe('未读');
    expect(notes?.action).toEqual({
      kind: 'read_file',
      toolId: 'read_file',
      argsText: JSON.stringify({ path: 'docs/notes.md' }),
    });
    expect(notes?.enabled).toBe(false);
    expect(notes?.disabledReason).toBe('准备阶段不可读取');

    const slotCard = cards.find((card) => card.id === 'l2-slot-notes');
    expect(slotCard?.status).toBe('unread');
    expect(slotCard?.action).toEqual({ kind: 'focus_slot', slotId: 'notes-1' });
    expect(slotCard?.enabled).toBe(false);
    expect(slotCard?.disabledReason).toBe('准备阶段不可聚焦');

    const l1Cards = deriveFileCards({
      level: LEVELS['level-1'],
      progress: emptyProgress(),
      mode: 'campaign',
      state: null,
      mountedTools: [],
      phase: 'prep',
    });
    const policy = l1Cards.find((card) => card.id === 'l1-policy');
    expect(policy?.kind).toBe('knowledge');
    expect(policy?.status).toBe('unread');
    expect(policy?.action).toEqual({ kind: 'focus_slot', slotId: 'doc-1' });
    expect(policy?.enabled).toBe(false);
    expect(policy?.note).toContain('聚焦');
    expect(policy?.note).not.toContain('build_index');

    for (const card of [...cards, ...l1Cards]) {
      expect(Object.keys(card)).not.toContain('body');
      expect(Object.keys(card)).not.toContain('preview');
      expect(Object.keys(card)).not.toContain('factIds');
    }
  });

  it('运行阶段：未挂载 read_file 禁用并说明；挂载后可读取；已读定位回显槽；被挤出显示已不在上下文', () => {
    const base = createGame(level2, { mountedTools: [] });
    const withoutMount = deriveFileCards({
      level: level2,
      progress: progressWithCleared(1),
      mode: 'campaign',
      state: base,
      mountedTools: [],
      phase: 'playing',
    });
    const notesUnmounted = withoutMount.find((card) => card.id === 'l2-notes');
    expect(notesUnmounted?.status).toBe('unread');
    expect(notesUnmounted?.enabled).toBe(false);
    expect(notesUnmounted?.disabledReason).toBe('需要先挂载 read_file');

    const mountedState = createGame(level2, { mountedTools: playerTools });
    const readState = applyAction(mountedState, {
      kind: 'tool',
      tool: 'read_file',
      argsText: JSON.stringify({ path: 'docs/notes.md' }),
    }).state;
    const echoSlot = readState.context.slots.find(
      (slot) => slot.source === 'tool' && slot.title === readState.toolLog.at(-1)?.resultTitle,
    );
    expect(echoSlot).toBeDefined();
    const readCards = deriveFileCards({
      level: level2,
      progress: progressWithCleared(1),
      mode: 'campaign',
      state: readState,
      mountedTools: playerTools,
      phase: 'playing',
    });
    const notesRead = readCards.find((card) => card.id === 'l2-notes');
    expect(notesRead?.status).toBe('read');
    expect(notesRead?.statusLabel).toBe('已读');
    expect(notesRead?.action).toEqual({ kind: 'locate_slot', slotId: echoSlot!.id });
    expect(notesRead?.enabled).toBe(true);
    const template = readCards.find((card) => card.id === 'l2-template');
    expect(template?.status).toBe('unread');
    expect(template?.enabled).toBe(true);
    expect(template?.disabledReason).toBeNull();

    const evictedState: GameState = {
      ...readState,
      context: {
        ...readState.context,
        slots: readState.context.slots.filter((slot) => slot.id !== echoSlot!.id),
      },
    };
    const evictedCards = deriveFileCards({
      level: level2,
      progress: progressWithCleared(1),
      mode: 'campaign',
      state: evictedState,
      mountedTools: playerTools,
      phase: 'playing',
    });
    const notesEvicted = evictedCards.find((card) => card.id === 'l2-notes');
    expect(notesEvicted?.status).toBe('evicted');
    expect(notesEvicted?.statusLabel).toBe('已读 · 内容已不在上下文');
    expect(notesEvicted?.action).toEqual({ kind: 'none' });
    expect(notesEvicted?.enabled).toBe(false);
    // 文件区不泄漏正文：卡片序列化文本不含正文内容
    const serialized = JSON.stringify(evictedCards);
    const echoBody = echoSlot?.body ?? '';
    expect(echoBody.length).toBeGreaterThan(0);
    expect(serialized).not.toContain(echoBody.slice(0, 12));
  });

  it('已写交付物显示「已写」且不再提供读取/定位动作', () => {
    const start = createGame(level2, { mountedTools: playerTools });
    const written = applyAction(start, {
      kind: 'tool',
      tool: 'write_file',
      argsText: JSON.stringify({ path: 'RELEASE_NOTES.md', content: '决定一：灰度 5%' }),
    }).state;
    expect(written.world.files.some((file) => file.path === 'RELEASE_NOTES.md')).toBe(true);
    const cards = deriveFileCards({
      level: level2,
      progress: progressWithCleared(1),
      mode: 'campaign',
      state: written,
      mountedTools: playerTools,
      phase: 'playing',
    });
    const release = cards.find((card) => card.id === 'l2-release');
    expect(release?.status).toBe('written');
    expect(release?.statusLabel).toBe('已写');
    expect(release?.action).toEqual({ kind: 'none' });
    expect(release?.enabled).toBe(false);
  });

  it('知识源按 build_index/view_chunk 状态显示未读/已索引/已查看，不提供读取按钮', () => {
    const level6 = LEVELS['level-6'];
    const chunkId = level6.knowledgeBase?.chunks.find(
      (chunk) => chunk.source === 'docs/policy-v2.md',
    )?.id;
    expect(chunkId).toBeDefined();
    const base = createGame(level6, {
      mountedTools: ['build_index', 'vector_search', 'view_chunk'],
    });
    const prepCards = deriveFileCards({
      level: level6,
      progress: progressWithCleared(5),
      mode: 'practice',
      state: null,
      mountedTools: [],
      phase: 'prep',
    });
    const prepPolicy = prepCards.find((card) => card.id === 'l6-policy-v2');
    expect(prepPolicy?.status).toBe('unread');
    expect(prepPolicy?.action).toEqual({ kind: 'none' });
    expect(prepPolicy?.note).toContain('build_index');

    const indexedState: GameState = {
      ...base,
      vector: { indexedChunkIds: [chunkId!], candidates: [], viewedChunkIds: [] },
    };
    const indexedCards = deriveFileCards({
      level: level6,
      progress: progressWithCleared(5),
      mode: 'practice',
      state: indexedState,
      mountedTools: ['build_index', 'vector_search', 'view_chunk'],
      phase: 'playing',
    });
    expect(indexedCards.find((card) => card.id === 'l6-policy-v2')?.status).toBe('indexed');
    expect(indexedCards.find((card) => card.id === 'l6-policy-v2')?.statusLabel).toBe('已索引');
    expect(indexedCards.find((card) => card.id === 'l6-policy-old')?.status).toBe('unread');

    const viewedState: GameState = {
      ...indexedState,
      vector: {
        indexedChunkIds: [chunkId!],
        candidates: [],
        viewedChunkIds: [chunkId!],
      },
    };
    const viewedCards = deriveFileCards({
      level: level6,
      progress: progressWithCleared(5),
      mode: 'practice',
      state: viewedState,
      mountedTools: ['build_index', 'vector_search', 'view_chunk'],
      phase: 'playing',
    });
    const viewed = viewedCards.find((card) => card.id === 'l6-policy-v2');
    expect(viewed?.status).toBe('viewed');
    expect(viewed?.statusLabel).toBe('已查看');
    expect(viewed?.action).toEqual({ kind: 'none' });
    expect(viewed?.enabled).toBe(false);
    // 知识源正文不进入文件卡：chunk body 文本不出现在卡片中
    const chunk = level6.knowledgeBase?.chunks.find((item) => item.id === chunkId);
    if (chunk?.body) {
      expect(JSON.stringify(viewedCards)).not.toContain(chunk.body.slice(0, 16));
    }
  });

  it('资料槽按已聚焦/未读/已不在上下文显示，聚焦动作带上 slotId', () => {
    const level1 = LEVELS['level-1'];
    const start = createGame(level1, { mountedTools: ['search_docs', 'ask_user'] });
    const focused = applyAction(start, { kind: 'focus', slotId: 'mem-1' }).state;
    const cards = deriveFileCards({
      level: level1,
      progress: emptyProgress(),
      mode: 'campaign',
      state: focused,
      mountedTools: ['search_docs', 'ask_user'],
      phase: 'playing',
    });
    const mem = cards.find((card) => card.id === 'l1-mem');
    expect(mem?.status).toBe('focused');
    expect(mem?.statusLabel).toBe('已聚焦');
    expect(mem?.action).toEqual({ kind: 'focus_slot', slotId: 'mem-1' });
    expect(mem?.enabled).toBe(true);

    const evicted = deriveFileCards({
      level: level1,
      progress: emptyProgress(),
      mode: 'campaign',
      state: { ...focused, context: { ...focused.context, slots: focused.context.slots.filter((slot) => slot.id !== 'mem-1') } },
      mountedTools: ['search_docs', 'ask_user'],
      phase: 'playing',
    });
    const memEvicted = evicted.find((card) => card.id === 'l1-mem');
    expect(memEvicted?.status).toBe('evicted');
    expect(memEvicted?.statusLabel).toBe('已不在上下文');
    expect(memEvicted?.action).toEqual({ kind: 'none' });
  });
});

describe('workbench adapter：工具库与玩家属性', () => {
  it('工具库：主线=支持∩解锁（锁定原因）、练习=本关支持；包含子 Agent 条目', () => {
    const level3 = LEVELS['level-3'];
    const campaign = buildToolLibraryView({
      level: level3,
      progress: emptyProgress(),
      mode: 'campaign',
      mountedTools: ['search_docs'],
    });
    expect(campaign).toHaveLength(12);
    expect(campaign.find((entry) => entry.id === 'search_docs')).toMatchObject({
      supported: true,
      unlocked: true,
      mountable: true,
      mounted: true,
      lockedReason: null,
    });
    expect(campaign.find((entry) => entry.id === 'read_file')).toMatchObject({
      supported: true,
      unlocked: false,
      mountable: false,
      lockedReason: '通关第 1 关后解锁',
    });
    expect(campaign.find((entry) => entry.id === 'code_subagent')).toMatchObject({
      supported: true,
      mountable: false,
      kind: 'subagent',
      tokens: 120,
      responseSeconds: 3,
      lockedReason: '通关第 2 关后解锁',
    });
    expect(campaign.find((entry) => entry.id === 'build_index')).toMatchObject({
      supported: false,
      mountable: false,
      lockedReason: '本关不支持该工具',
    });

    const practice = buildToolLibraryView({
      level: level3,
      progress: emptyProgress(),
      mode: 'practice',
      mountedTools: ['read_file', 'code_subagent'],
    });
    expect(practice.find((entry) => entry.id === 'read_file')).toMatchObject({
      mountable: true,
      mounted: true,
      lockedReason: null,
    });
    expect(practice.find((entry) => entry.id === 'patch_file')).toMatchObject({
      mountable: true,
      mounted: false,
      lockedReason: null,
    });
    expect(practice.filter((entry) => entry.supported)).toHaveLength(7);
    expect(practice.find((entry) => entry.id === 'send_message')?.supported).toBe(false);
  });

  it('玩家属性：容量 10..16、挂载占用、动态容量、可用 Token=上限-已用、速度固定 1.0', () => {
    for (let cleared = 0; cleared <= 6; cleared += 1) {
      expect(contextCapacity(progressWithCleared(cleared))).toBe(Math.min(16, 10 + cleared));
    }
    const profile: PlayerProfile = { tokenWallet: 650, lastSatisfaction: 75 };
    const prep = buildPlayerAttributes({
      progress: emptyProgress(),
      profile,
      state: null,
      contextCapacity: 10,
      intelligence: 4,
      reasoningSpeed: 1,
      level: LEVELS['level-3'],
      mountedTools: ['search_docs', 'ask_user'],
      phase: 'prep',
      toolAccess: 'campaign',
    });
    // 钱包高于建议预算时，主线本局 Token 上限仍按建议预算封顶（不再直接回退成原始钱包）。
    expect(prep).toEqual({
      contextCapacity: 10,
      contextUsed: 7,
      dynamicCapacity: 8,
      mountedCount: 2,
      reasoningSpeed: 1,
      intelligence: 4,
      maxIntelligence: 13,
      tokenWallet: 650,
      tokenLimit: 600,
      tokensAvailable: 600,
      suggestedBudget: 600,
      lastSatisfaction: 75,
    });

    const level3 = LEVELS['level-3'];
    const start = createGame(level3, {
      mountedTools: ['read_file'],
      tokenLimit: 500,
      contextCapacity: 9,
    });
    const state = applyAction(start, { kind: 'focus', slotId: 'log-1' }).state;
    const playing = buildPlayerAttributes({
      progress: emptyProgress(),
      profile,
      state,
      contextCapacity: 12,
      intelligence: 20,
      reasoningSpeed: 1,
      level: level3,
      mountedTools: ['read_file'],
      phase: 'playing',
      toolAccess: 'campaign',
    });
    expect(playing.contextCapacity).toBe(12);
    expect(playing.contextUsed).toBe(1 + state.context.slots.length);
    expect(playing.dynamicCapacity).toBe(9);
    expect(playing.mountedCount).toBe(1);
    expect(playing.tokenLimit).toBe(500);
    expect(playing.tokensAvailable).toBe(500 - state.resources.tokensSpent);
    expect(playing.intelligence).toBe(13);
    expect(playing.reasoningSpeed).toBe(1);

    // 智力派生口径：7 集已看 + 关卡概念卡；应用篇不计。
    expect(intelligence({ ...emptyProgress(), seenConceptCards: ['level-1', 'level-6'] })).toBe(9);
    expect(intelligence(progressWithCleared(6))).toBeGreaterThanOrEqual(7);
  });

  it('准备视图：超容禁用开始并给出原因；主线 0 挂载禁用；练习起始=建议预算', () => {
    const fixture: LevelDefinition = fixtureLevel();
    const allTools = fixtureTools().map((tool) => tool.id);
    const over = buildPrepView({
      level: fixture,
      progress: emptyProgress(),
      profile: defaultProfile(),
      mode: 'practice',
      mountedTools: allTools,
      contextCapacity: 10,
      intelligence: 3,
      reasoningSpeed: 1,
    });
    expect(over.playerContextCapacity).toBe(10);
    expect(over.initialSlotCount).toBe(fixture.initialSlots.length);
    expect(over.mountedCount).toBe(allTools.length);
    expect(over.overCapacity).toBe(true);
    expect(over.remainingCapacity).toBeLessThan(0);
    expect(over.startEnabled).toBe(false);
    expect(over.startDisabledReason).not.toBeNull();
    expect(over.capacityMessage).toContain('超过上下文容量 10');
    expect(over.initialSlots.every((slot) => slot.body === null && slot.trust === 'unknown')).toBe(true);
    expect(over.initialSlots.every((slot) => slot.factLabels.length === 0)).toBe(true);

    const campaign = buildPrepView({
      level: LEVELS['level-1'],
      progress: emptyProgress(),
      profile: { tokenWallet: 650, lastSatisfaction: 80 },
      mode: 'campaign',
      mountedTools: [],
      contextCapacity: 10,
      intelligence: 7,
      reasoningSpeed: 1,
    });
    expect(campaign.startEnabled).toBe(false);
    expect(campaign.startDisabledReason).toContain('至少挂载 1 件工具');
    expect(campaign.tokenMode).toBe('wallet');
    expect(campaign.tokenStart).toBe(LEVELS['level-1'].resources.tokenBudget);
    expect(campaign.tokenWallet).toBe(650);
    expect(campaign.tokenFloor).toBe(Math.ceil(LEVELS['level-1'].resources.tokenBudget * 0.7));
    expect(campaign.remainingCapacity).toBe(10 - LEVELS['level-1'].initialSlots.length);
    expect(campaign.brief).toEqual(LEVELS['level-1'].brief);
    expect(campaign.objectives.length).toBeGreaterThan(0);
    expect(campaign.objectives.every((item) => item.state === 'unmet')).toBe(true);

    const practice = buildPrepView({
      level: LEVELS['level-1'],
      progress: emptyProgress(),
      profile: { tokenWallet: 650, lastSatisfaction: 80 },
      mode: 'practice',
      mountedTools: ['search_docs'],
      contextCapacity: 10,
      intelligence: 7,
      reasoningSpeed: 1,
    });
    expect(practice.tokenMode).toBe('budget');
    expect(practice.tokenStart).toBe(LEVELS['level-1'].resources.tokenBudget);
    expect(practice.tokenWallet).toBe(650);
    expect(practice.startEnabled).toBe(true);

    const practiceZero = buildPrepView({
      level: LEVELS['level-1'],
      progress: emptyProgress(),
      profile: { tokenWallet: 650, lastSatisfaction: 80 },
      mode: 'practice',
      mountedTools: [],
      contextCapacity: 10,
      intelligence: 7,
      reasoningSpeed: 1,
    });
    expect(practiceZero.startEnabled).toBe(true);
  });
});

describe('workbench adapter：结算视图（所有结束状态）', () => {
  it('campaign-settled：读取已结算 outcome 的满意度/充值/结转/成长与固定文案', () => {
    const state = l1WonState();
    const result = l1WonResult();
    const outcome = settleCampaignClear({
      progress: emptyProgress(),
      profile: { tokenWallet: 500, lastSatisfaction: null },
      levelId: 'level-1',
      state,
      result,
      reasoningSpeed: 1,
      now: '2026-12-16T00:00:00.000Z',
    });
    expect(outcome.settled).toBe(true);
    expect(outcome.satisfaction.satisfaction).toBe(89);
    expect(outcome.leftover).toBe(413);
    expect(outcome.recharge).toBe(165);
    expect(outcome.nextWallet).toBe(578);

    const view = buildSettlementView({
      kind: 'campaign-settled',
      outcome,
      level: LEVELS['level-1'],
      tokensSpent: state.resources.tokensSpent,
    });
    expect(view.outcome).toBe('campaign-settled');
    expect(view.statusLabel).toBe(SETTLEMENT_STATUS.campaignSettled);
    expect(view.statusLabel).toBe('已结算 · 用户已充值');
    expect(view.satisfaction).toBe(89);
    expect(view.tokensSpent).toBe(87);
    expect(view.suggestedBudget).toBe(160);
    expect(view.leftover).toBe(413);
    expect(view.recharge).toBe(165);
    expect(view.advanceRepaid).toBe(0);
    expect(view.nextWallet).toBe(578);
    expect(view.walletBalance).toBe(578);
    expect(view.breakdown).toEqual(toSatisfactionBreakdownView(outcome.satisfaction));
    expect(view.breakdown.satisfaction).toBe(89);
    expect(view.growth).toEqual({
      nextLevelLabel: '把纪要变成发布说明',
      contextCapacityBefore: 10,
      contextCapacityAfter: 11,
      newTools: ['读取文件', '写文件'],
      nextLevelUnlocked: '把纪要变成发布说明',
    });
  });

  it('campaign-failed：固定文案、充值/结转/成长为 null、钱包不变、满意度仍计算并带口径', () => {
    const start = createGame(LEVELS['level-1'], {
      mountedTools: ['search_docs', 'ask_user'],
      tokenLimit: 700,
      contextCapacity: 8,
    });
    const state = applyAction(start, {
      kind: 'speak',
      text: '灰度比例是 20%。大概是 30% 左右吧',
    }).state;
    const ended = applyAction(state, { kind: 'submit' }).state;
    const result = ended.result!;
    const breakdown = computeSatisfactionFromState({
      state: ended,
      result,
      reasoningSpeed: 1,
    });
    expect(result.passed).toBe(false);
    expect(breakdown.fatalIndicator).toBe(result.fatal ? 1 : 0);
    expect(breakdown.hallucinationCount).toBe(result.hallucinationCount);
    const unverified = ended.output.statements.reduce(
      (sum, statement) => sum + Math.min(3, new Set(statement.unverifiedText).size),
      0,
    );
    expect(breakdown.unverifiedStatements).toBe(unverified);

    const view = buildSettlementView({
      kind: 'campaign-failed',
      breakdown,
      state: ended,
      profile: { tokenWallet: 700, lastSatisfaction: 66 },
      level: LEVELS['level-1'],
    });
    expect(view.outcome).toBe('campaign-failed');
    expect(view.statusLabel).toBe(SETTLEMENT_STATUS.campaignFailed);
    expect(view.statusLabel).toBe('未合格 · 本关不结算');
    expect(view.satisfaction).toBe(breakdown.satisfaction);
    expect(view.tokensSpent).toBe(ended.resources.tokensSpent);
    expect(view.suggestedBudget).toBe(160);
    expect(view.leftover).toBeNull();
    expect(view.recharge).toBeNull();
    expect(view.nextWallet).toBeNull();
    expect(view.growth).toBeNull();
    expect(view.walletBalance).toBe(700);
    expect(view.breakdown).toEqual(toSatisfactionBreakdownView(breakdown));
    expect(view.breakdown.fatalIndicator).toBe(result.fatal ? 1 : 0);
  });

  it('practice：固定文案「练习模式 · 不结算 Token」，不显示任何已充值/已结转值', () => {
    const ended = applyAction(createGame(LEVELS['level-1']), { kind: 'submit' }).state;
    const result = ended.result!;
    const breakdown = computeSatisfactionFromState({
      state: ended,
      result,
      reasoningSpeed: 1,
    });
    const view = buildSettlementView({
      kind: 'practice',
      breakdown,
      state: ended,
      profile: { tokenWallet: 500, lastSatisfaction: 55 },
      level: LEVELS['level-1'],
    });
    expect(view.outcome).toBe('practice');
    expect(view.statusLabel).toBe(SETTLEMENT_STATUS.practice);
    expect(view.statusLabel).toBe('练习模式 · 不结算 Token');
    expect(view.satisfaction).toBe(breakdown.satisfaction);
    expect(view.leftover).toBeNull();
    expect(view.recharge).toBeNull();
    expect(view.nextWallet).toBeNull();
    expect(view.growth).toBeNull();
    expect(view.walletBalance).toBe(500);
  });

  it('settleCampaignClear 幂等：已通关后重复调用返回 already_cleared，不重复发放', () => {
    const state = l1WonState();
    const result = l1WonResult();
    const progress = progressWithCleared(1);
    const already = settleCampaignClear({
      progress,
      profile: { tokenWallet: 900, lastSatisfaction: 80 },
      levelId: 'level-1',
      state,
      result,
      reasoningSpeed: 1,
      now: '2026-12-16T00:00:00.000Z',
    });
    expect(already.settled).toBe(false);
    expect(already.reason).toBe('already_cleared');
    expect(already.profile).toEqual({ tokenWallet: 900, lastSatisfaction: 80 });
    expect(already.progress).toBe(progress);
    const view = buildSettlementView({
      kind: 'practice',
      breakdown: already.satisfaction,
      state,
      profile: already.profile,
      level: LEVELS['level-1'],
    });
    expect(view.statusLabel).toBe('练习模式 · 不结算 Token');
  });
});

describe('workbench adapter：存档档案默认值', () => {
  it('emptySave/profile 默认 {500, null} 与存档 v3', () => {
    const save = emptySave('2026-12-16T00:00:00.000Z');
    expect(save.version).toBe(3);
    expect(save.profile).toEqual({ tokenWallet: 500, lastSatisfaction: null });
  });
});

describe('文件卡来源提示与关卡匹配', () => {
  it('L1 基于槽位的知识源卡提示聚焦查看，不再错误指引 L6 的 build_index/vector_search 工具', () => {
    const cards = deriveFileCards({
      level: LEVELS['level-1'],
      progress: emptyProgress(),
      mode: 'campaign',
      state: null,
      mountedTools: [],
      phase: 'prep',
    });
    const policyCard = cards.find((card) => card.id === 'l1-policy');
    expect(policyCard).toBeDefined();
    expect(policyCard?.note ?? '').not.toContain('build_index');
    expect(policyCard?.note ?? '').not.toContain('vector_search');
  });
});
