// ─────────────────────────────────────────────────────────────────────────────
// 领域 → 工作台 VM 适配（contracts §7.5）。纯函数，不读写存储、不产生副作用。
// ─────────────────────────────────────────────────────────────────────────────
import { TOOL_LABELS } from '../../engine/constants';
import { activeObjectives } from '../../engine/objectives';
import type { GameState, LevelDefinition, ToolId } from '../../engine/types';
import type { ObjectiveView, SlotView } from '../../engine/view';
import {
  campaignFloorBudget,
  campaignTokenLimit,
  deriveToolAccess,
  dynamicEvidenceCapacity,
  MAX_INTELLIGENCE,
  toolLibrary,
  validateMountLoadout,
  type PlayerProfile,
  type ToolAccessMode,
} from '../../features/player-profile/profile';
import type { SatisfactionBreakdown } from '../../features/player-profile/satisfaction';
import {
  SETTLEMENT_STATUS,
  type CampaignClearOutcome,
} from '../../features/player-profile/settlement';
import { LEVELS } from '../../levels';
import { workspaceFilesForLevel } from '../../levels/workspace';
import type { Progress } from '../../storage/save';
import type {
  FileCardView,
  PlayerAttributesView,
  PrepView,
  ResultSettlementView,
  SatisfactionBreakdownView,
  WorkbenchToolEntry,
} from './types';

/** 任务代号：主线 OP-01..06；沙盒 OP-SBX。 */
export function missionCodeOf(level: LevelDefinition): string {
  return level.id === 'sandbox' ? 'OP-SBX' : `OP-${String(level.index + 1).padStart(2, '0')}`;
}

export interface BuildPlayerAttributesInput {
  progress: Progress;
  profile: PlayerProfile;
  state?: Pick<GameState, 'resources' | 'context' | 'mountedTools' | 'step'> | null;
  contextCapacity: number;
  intelligence: number;
  reasoningSpeed: number;
  level: LevelDefinition;
  mountedTools: ToolId[];
  phase: 'prep' | 'playing';
  /** 工具访问模式（缺省按是否已通关派生）；显式传入以对齐 App 的模式判定。 */
  toolAccess?: ToolAccessMode;
  /** 本局 Token 上限（缺省：运行阶段取 state.resources.tokenLimit，准备阶段按模式派生）。 */
  tokenLimit?: number;
}

/** 玩家属性/上下文/Token 可用额派生（contracts §7.5）。 */
export function buildPlayerAttributes(input: BuildPlayerAttributesInput): PlayerAttributesView {
  const mountedCount = input.mountedTools.length;
  const playing = input.phase === 'playing';
  const state = playing ? (input.state ?? null) : null;
  const mode: ToolAccessMode = input.toolAccess ?? deriveToolAccess(input.level.id, input.progress);
  const tokenLimit =
    input.tokenLimit ??
    (state
      ? state.resources.tokenLimit
      : mode === 'campaign'
        ? campaignTokenLimit(input.level, input.profile.tokenWallet)
        : input.level.resources.tokenBudget);
  const tokensSpent = state ? state.resources.tokensSpent : 0;
  const slotsCount = state ? state.context.slots.length : input.level.initialSlots.length;
  const dynamicCapacity = state
    ? state.context.capacity
    : dynamicEvidenceCapacity(input.contextCapacity, mountedCount, input.level.capacity);
  return {
    contextCapacity: input.contextCapacity,
    contextUsed: mountedCount + slotsCount,
    dynamicCapacity,
    mountedCount,
    reasoningSpeed: input.reasoningSpeed,
    intelligence: Math.max(0, Math.min(MAX_INTELLIGENCE, Math.trunc(input.intelligence) || 0)),
    maxIntelligence: MAX_INTELLIGENCE,
    tokenWallet: input.profile.tokenWallet,
    tokenLimit,
    tokensAvailable: Math.max(0, tokenLimit - tokensSpent),
    suggestedBudget: input.level.resources.tokenBudget,
    lastSatisfaction: input.profile.lastSatisfaction,
  };
}

export interface BuildToolLibraryViewInput {
  level: LevelDefinition;
  progress: Progress;
  mode: ToolAccessMode;
  mountedTools: ToolId[];
}

/** 工具库（全量 12 项，主线=支持∩解锁，练习=本关支持）→ 工作台工具条目。 */
export function buildToolLibraryView(input: BuildToolLibraryViewInput): WorkbenchToolEntry[] {
  const mounted = new Set(input.mountedTools);
  return toolLibrary(input.level, input.progress, input.mode).map((entry) => ({
    id: entry.id,
    label: entry.label,
    kind: entry.kind,
    hint: entry.hint,
    tokens: entry.tokens,
    responseSeconds: entry.responseSeconds,
    supported: entry.supported,
    unlocked: entry.unlocked,
    mountable: entry.mountable,
    mounted: mounted.has(entry.id),
    lockedReason: entry.lockedReason,
    schemaText: entry.schemaText,
    spec: entry.spec,
  }));
}

export interface DeriveFileCardsInput {
  level: LevelDefinition;
  progress: Progress;
  mode: ToolAccessMode;
  state: GameState | null;
  mountedTools: ToolId[];
  phase: 'prep' | 'playing';
}

const KNOWLEDGE_NOTE = '通过 build_index → vector_search → view_chunk 查看';

function lastReadRecord(
  state: GameState,
  readPath: string,
): GameState['toolLog'][number] | null {
  for (let index = state.toolLog.length - 1; index >= 0; index -= 1) {
    const record = state.toolLog[index];
    if (
      record &&
      record.ok &&
      record.tool === 'read_file' &&
      record.args.path === readPath
    ) {
      return record;
    }
  }
  return null;
}

/** 文件区卡片（contracts §5.3；绝不含 body/preview/factIds，不泄露未读正文）。 */
export function deriveFileCards(input: DeriveFileCardsInput): FileCardView[] {
  const { level, state, mountedTools, phase } = input;
  const specs = workspaceFilesForLevel(level);
  const supportsReadFile = level.tools.some((tool) => tool.id === 'read_file');
  const readMounted = mountedTools.includes('read_file');
  const playingReady = phase === 'playing' && state !== null && state.status === 'playing';
  const endedReason = '本局已经结束。';

  const resolveSlot = (
    slotId: string,
  ): { exists: boolean; focused: boolean } => {
    if (phase === 'playing') {
      const slot = state?.context.slots.find((item) => item.id === slotId);
      return { exists: slot !== undefined, focused: slot?.focused === true };
    }
    return {
      exists: level.initialSlots.some((item) => item.id === slotId),
      focused: false,
    };
  };

  const cards: FileCardView[] = [];
  for (const spec of specs) {
    const base = {
      id: spec.id,
      title: spec.title,
      path: spec.path ?? null,
      kind: spec.kind,
    };

    if (spec.kind === 'file' || spec.kind === 'deliverable') {
      const written =
        spec.writePath !== undefined &&
        state !== null &&
        state.world.files.some((file) => file.path === spec.writePath);
      if (written) {
        cards.push({
          ...base,
          status: 'written',
          statusLabel: '已写',
          action: { kind: 'none' },
          enabled: false,
          disabledReason: null,
        });
        continue;
      }

      const filesRead = state?.world.filesRead ?? [];
      if (spec.readPath !== undefined && filesRead.includes(spec.readPath)) {
        const record = state ? lastReadRecord(state, spec.readPath) : null;
        const slot =
          record && state
            ? state.context.slots.find(
                (item) =>
                  item.source === 'tool' &&
                  item.title === record.resultTitle &&
                  item.createdStep === record.step,
              )
            : undefined;
        if (slot && record) {
          cards.push({
            ...base,
            status: 'read',
            statusLabel: '已读',
            action: { kind: 'locate_slot', slotId: slot.id },
            enabled: playingReady,
            disabledReason: playingReady ? null : phase === 'prep' ? '准备阶段不可定位' : endedReason,
          });
        } else {
          cards.push({
            ...base,
            status: 'evicted',
            statusLabel: '已读 · 内容已不在上下文',
            action: { kind: 'none' },
            enabled: false,
            disabledReason: null,
          });
        }
        continue;
      }

      if (spec.readPath !== undefined) {
        if (!supportsReadFile) {
          cards.push({
            ...base,
            status: 'unavailable',
            statusLabel: '不可用',
            action: { kind: 'none' },
            enabled: false,
            disabledReason: '本关不支持 read_file',
          });
          continue;
        }
        let enabled = false;
        let disabledReason: string | null = null;
        if (phase === 'prep') disabledReason = '准备阶段不可读取';
        else if (!readMounted) disabledReason = '需要先挂载 read_file';
        else if (!playingReady) disabledReason = endedReason;
        else enabled = true;
        cards.push({
          ...base,
          status: 'unread',
          statusLabel: '未读',
          action: {
            kind: 'read_file',
            toolId: 'read_file',
            argsText: JSON.stringify({ path: spec.readPath }),
          },
          enabled,
          disabledReason,
        });
        continue;
      }

      if (spec.kind === 'deliverable') {
        cards.push({
          ...base,
          status: 'unread',
          statusLabel: '未写',
          action: { kind: 'none' },
          enabled: false,
          disabledReason: null,
          note: spec.writePath ? `通过 write_file 写入 ${spec.writePath}` : null,
        });
      } else {
        cards.push({
          ...base,
          status: 'unavailable',
          statusLabel: '不可用',
          action: { kind: 'none' },
          enabled: false,
          disabledReason: null,
        });
      }
      continue;
    }

    if (spec.kind === 'knowledge') {
      if (spec.slotId !== undefined) {
        const slot = resolveSlot(spec.slotId);
        if (!slot.exists) {
          cards.push({
            ...base,
            status: 'evicted',
            statusLabel: '已不在上下文',
            action: { kind: 'none' },
            enabled: false,
            disabledReason: null,
          });
          continue;
        }
        if (phase === 'prep') {
          cards.push({
            ...base,
            status: 'unread',
            statusLabel: '未聚焦',
            action: { kind: 'focus_slot', slotId: spec.slotId },
            enabled: false,
            disabledReason: '准备阶段不可聚焦',
            note: '进局后聚焦对应上下文槽查看来源细节',
          });
          continue;
        }
        cards.push({
          ...base,
          status: slot.focused ? 'focused' : 'unread',
          statusLabel: slot.focused ? '已聚焦' : '未聚焦',
          action: { kind: 'focus_slot', slotId: spec.slotId },
          enabled: playingReady,
          disabledReason: playingReady ? null : endedReason,
          note: '聚焦对应上下文槽查看来源细节',
        });
        continue;
      }
      if (spec.source !== undefined) {
        const chunkIds = (level.knowledgeBase?.chunks ?? [])
          .filter((chunk) => chunk.source === spec.source)
          .map((chunk) => chunk.id);
        const indexed = (state?.vector.indexedChunkIds ?? []).some((id) => chunkIds.includes(id));
        const viewed =
          indexed &&
          (state?.vector.viewedChunkIds ?? []).some((id) => chunkIds.includes(id));
        const status: FileCardView['status'] = viewed
          ? 'viewed'
          : indexed
            ? 'indexed'
            : 'unread';
        cards.push({
          ...base,
          status,
          statusLabel: viewed ? '已查看' : indexed ? '已索引' : '未读',
          action: { kind: 'none' },
          enabled: false,
          disabledReason: null,
          note: KNOWLEDGE_NOTE,
        });
        continue;
      }
      cards.push({
        ...base,
        status: 'unavailable',
        statusLabel: '不可用',
        action: { kind: 'none' },
        enabled: false,
        disabledReason: null,
      });
      continue;
    }

    // resource
    if (spec.slotId === undefined) {
      cards.push({
        ...base,
        status: 'unavailable',
        statusLabel: '不可用',
        action: { kind: 'none' },
        enabled: false,
        disabledReason: null,
      });
      continue;
    }
    const slot = resolveSlot(spec.slotId);
    if (!slot.exists) {
      cards.push({
        ...base,
        status: 'evicted',
        statusLabel: '已不在上下文',
        action: { kind: 'none' },
        enabled: false,
        disabledReason: null,
      });
      continue;
    }
    if (phase === 'prep') {
      cards.push({
        ...base,
        status: 'unread',
        statusLabel: '未读',
        action: { kind: 'focus_slot', slotId: spec.slotId },
        enabled: false,
        disabledReason: '准备阶段不可聚焦',
      });
      continue;
    }
    cards.push({
      ...base,
      status: slot.focused ? 'focused' : 'unread',
      statusLabel: slot.focused ? '已聚焦' : '未读',
      action: { kind: 'focus_slot', slotId: spec.slotId },
      enabled: playingReady,
      disabledReason: playingReady ? null : endedReason,
    });
  }
  return cards;
}

/** 准备阶段初始槽位预览：不揭示正文/信任/事实，只给标题与 preview。 */
export function prepInitialSlotViews(level: LevelDefinition): SlotView[] {
  return level.initialSlots.map((slot) => ({
    id: slot.id,
    source: slot.source,
    system: slot.system === true,
    tokens: slot.tokens,
    title: slot.title,
    preview: slot.preview,
    body: null,
    trust: 'unknown',
    from: null,
    focused: false,
    stale: false,
    factLabels: [],
  }));
}

export interface BuildPrepViewInput {
  level: LevelDefinition;
  progress: Progress;
  profile: PlayerProfile;
  mode: ToolAccessMode;
  mountedTools: ToolId[];
  contextCapacity: number;
  intelligence: number;
  reasoningSpeed: number;
  /** 起始 Token 覆盖值（缺省：campaign=钱包，practice=建议预算）。 */
  tokenLimit?: number;
}

/** 准备阶段视图：挂载校验、容量提示、起始 Token、简报与初始槽预览。 */
export function buildPrepView(input: BuildPrepViewInput): PrepView {
  const validation = validateMountLoadout({
    level: input.level,
    progress: input.progress,
    mode: input.mode,
    mountedTools: input.mountedTools,
  });
  const tokenMode: 'wallet' | 'budget' = input.mode === 'campaign' ? 'wallet' : 'budget';
  const tokenFloor = campaignFloorBudget(input.level);
  const tokenStart =
    input.tokenLimit ??
    (tokenMode === 'wallet'
      ? campaignTokenLimit(input.level, input.profile.tokenWallet)
      : input.level.resources.tokenBudget);
  const tokenAdvanced =
    tokenMode === 'wallet' ? Math.max(0, tokenFloor - input.profile.tokenWallet) : 0;
  const capacityMessage = validation.overCapacity
    ? `初始槽 ${validation.initialSlotCount} + 已挂载 ${validation.mountedCount} 超过上下文容量 ${validation.playerContextCapacity}，请卸载工具后再开始。`
    : null;
  const noMountCampaign = input.mode === 'campaign' && validation.mountedCount === 0;
  const startDisabledReason =
    validation.reason === 'over_capacity'
      ? (capacityMessage ?? '上下文超出容量，无法开始任务。')
      : validation.reason === 'tool_not_mountable'
        ? '存在不可挂载的工具，请调整挂载后再开始。'
        : noMountCampaign
          ? '主线至少挂载 1 件工具后再开始任务'
          : null;
  const objectives: ObjectiveView[] = activeObjectives({
    level: input.level,
    curveballs: [],
  }).map((objective) => ({
    id: objective.id,
    label: objective.label,
    required: objective.required,
    state: 'unmet',
    ...(objective.scoreGroup !== undefined ? { scoreGroup: objective.scoreGroup } : {}),
  }));
  return {
    initialSlotCount: validation.initialSlotCount,
    playerContextCapacity: validation.playerContextCapacity,
    mountedCount: validation.mountedCount,
    dynamicCapacity: validation.dynamicCapacity,
    remainingCapacity: validation.remainingCapacity,
    overCapacity: validation.overCapacity,
    capacityMessage,
    tokenStart,
    tokenWallet: input.profile.tokenWallet,
    tokenFloor,
    tokenAdvanced,
    tokenMode,
    startEnabled: validation.ok && !noMountCampaign,
    startDisabledReason,
    initialSlots: prepInitialSlotViews(input.level),
    brief: input.level.brief,
    objectives,
  };
}

/** 满意度分项 → 呈现层视图（智力不再参与满意度）。 */
export function toSatisfactionBreakdownView(
  breakdown: SatisfactionBreakdown,
): SatisfactionBreakdownView {
  return {
    passed: breakdown.passed,
    steps: breakdown.steps,
    maxSteps: breakdown.maxSteps,
    parSteps: breakdown.parSteps,
    stepsEff: breakdown.stepsEff,
    avgResponseSeconds: breakdown.avgResponseSeconds,
    latencyEff: breakdown.latencyEff,
    trust: breakdown.trust,
    confidence: breakdown.confidence,
    risk: breakdown.risk,
    hallucinationCount: breakdown.hallucinationCount,
    unverifiedStatements: breakdown.unverifiedStatements,
    fatalIndicator: breakdown.fatalIndicator,
    qualityEff: breakdown.qualityEff,
    successPoints: breakdown.successPoints,
    stepsPoints: breakdown.stepsPoints,
    latencyPoints: breakdown.latencyPoints,
    qualityPoints: breakdown.qualityPoints,
    satisfaction: breakdown.satisfaction,
  };
}

function nextLevelLabelFor(levelId: string | null | undefined): string | null {
  if (!levelId || levelId === 'sandbox') return null;
  return LEVELS[levelId as keyof typeof LEVELS]?.title ?? null;
}

export type BuildSettlementViewInput =
  | {
      kind: 'campaign-settled';
      outcome: CampaignClearOutcome;
      level: LevelDefinition;
      nextLevelLabel?: string | null;
      /** 本局已用 Token（结算面板展示用，来自 state.resources.tokensSpent）。 */
      tokensSpent?: number;
    }
  | {
      kind: 'campaign-failed';
      breakdown: SatisfactionBreakdown;
      state: Pick<GameState, 'resources'>;
      profile: PlayerProfile;
      level: LevelDefinition;
    }
  | {
      kind: 'practice';
      breakdown: SatisfactionBreakdown;
      state: Pick<GameState, 'resources'>;
      profile: PlayerProfile;
      level: LevelDefinition;
    };

/** 所有结束状态的结算展示视图；标签严格来自 SETTLEMENT_STATUS，未结算项为 null（UI 显示 —）。 */
export function buildSettlementView(input: BuildSettlementViewInput): ResultSettlementView {
  if (input.kind === 'campaign-settled') {
    const { outcome, level } = input;
    const fallbackLabel = nextLevelLabelFor(outcome.growth?.nextLevelId ?? null);
    const resolvedLabel = input.nextLevelLabel ?? fallbackLabel;
    return {
      outcome: 'campaign-settled',
      statusLabel: SETTLEMENT_STATUS.campaignSettled,
      satisfaction: outcome.satisfaction.satisfaction,
      breakdown: toSatisfactionBreakdownView(outcome.satisfaction),
      tokensSpent: input.tokensSpent ?? 0,
      suggestedBudget: level.resources.tokenBudget,
      leftover: outcome.leftover,
      recharge: outcome.recharge,
      advanceRepaid: outcome.advanceRepaid,
      nextWallet: outcome.nextWallet,
      walletBalance: outcome.profile.tokenWallet,
      growth: outcome.growth
        ? {
            nextLevelLabel: resolvedLabel,
            contextCapacityBefore: outcome.growth.contextCapacityBefore,
            contextCapacityAfter: outcome.growth.contextCapacityAfter,
            newTools: outcome.growth.newTools.map((id) => TOOL_LABELS[id]),
            nextLevelUnlocked: resolvedLabel,
          }
        : null,
    };
  }
  return {
    outcome: input.kind,
    statusLabel:
      input.kind === 'campaign-failed'
        ? SETTLEMENT_STATUS.campaignFailed
        : SETTLEMENT_STATUS.practice,
    satisfaction: input.breakdown.satisfaction,
    breakdown: toSatisfactionBreakdownView(input.breakdown),
    tokensSpent: input.state.resources.tokensSpent,
    suggestedBudget: input.level.resources.tokenBudget,
    leftover: null,
    recharge: null,
    advanceRepaid: null,
    nextWallet: null,
    walletBalance: input.profile.tokenWallet,
    growth: null,
  };
}
