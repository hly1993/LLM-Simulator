import type { LevelDefinition, LevelId, StaticLevelId, ToolId, ToolSpec } from '../../engine/types';
import type { Progress } from '../../storage/save';
import { TOOL_COST, TOOL_LABELS, TOOL_ORDER, TOOL_UNLOCK } from '../../engine/constants';
import { TOOL_RESPONSE_SECONDS } from '../../engine/responseTime';
import { toolJsonSchema } from '../../engine/toolSchema';
import { LEVEL_ORDER } from '../../levels';
import { SERIES_EPISODES } from '../animation-series/episodes';
import { clearedStoryLevelCount } from '../animation-series/progress';
import { hasSeenEpisode } from '../../storage/gameAnimationSeen';

/**
 * 玩家持久档案（Save v3 `profile`）：只由主线首次合格通关结算更新。
 * 上下文容量 / 智力 / 推理速度 / 工具解锁均为派生值，不重复写入存档。
 */
export interface PlayerProfile {
  tokenWallet: number;
  lastSatisfaction: number | null;
}

export const INITIAL_TOKEN_WALLET = 500;
export const BASE_CONTEXT_CAPACITY = 10;
export const MAX_CONTEXT_CAPACITY = 16;
/** 固定基础值：本版推理速度不随通关 / 智力成长。 */
export const REASONING_SPEED = 1.0;
export const MAX_INTELLIGENCE = 13;
/** 主线保底预算：建议预算的 70%，钱包不足时由用户预支，避免软锁。 */
export const CAMPAIGN_FLOOR_RATIO = 0.7;
/** 主线失败后选择“重试”的试错费比例：本局已用 Token 的 10%。 */
export const CAMPAIGN_RETRY_FEE_RATE = 0.1;

export function campaignFloorBudget(level: LevelDefinition): number {
  return Math.ceil(level.resources.tokenBudget * CAMPAIGN_FLOOR_RATIO);
}

/** 本关实际可动用的钱包口径：钱包不足保底时按保底预支。 */
export function campaignStartingWallet(level: LevelDefinition, tokenWallet: number): number {
  return Math.max(tokenWallet, campaignFloorBudget(level));
}

/** 主线本关 Token 硬上限：建议预算封顶，钱包/保底取高。 */
export function campaignTokenLimit(level: LevelDefinition, tokenWallet: number): number {
  return Math.min(level.resources.tokenBudget, campaignStartingWallet(level, tokenWallet));
}

export function campaignRetryFee(tokensSpent: number): number {
  if (!Number.isFinite(tokensSpent) || tokensSpent <= 0) return 0;
  return Math.round(tokensSpent * CAMPAIGN_RETRY_FEE_RATE);
}

export function defaultProfile(): PlayerProfile {
  return { tokenWallet: INITIAL_TOKEN_WALLET, lastSatisfaction: null };
}

export function isLevelCleared(progress: Progress, levelId: StaticLevelId): boolean {
  return (progress.best[levelId]?.stars ?? 0) >= 1;
}

/** 上下文属性容量：10 起步，每通关一个主线关 +1，上限 16。 */
export function contextCapacity(progress: Progress): number {
  return Math.min(MAX_CONTEXT_CAPACITY, BASE_CONTEXT_CAPACITY + clearedStoryLevelCount(progress));
}

/**
 * 智力 = 7 集基础概念短片已看 + 6 张关卡概念卡已看（0..13）。
 * 只看既有「已看」标记；应用篇不计，也不写任何标记。
 */
export function intelligence(progress: Progress): number {
  let count = 0;
  for (const episode of SERIES_EPISODES) {
    if (hasSeenEpisode(episode.id)) count += 1;
  }
  for (const levelId of LEVEL_ORDER) {
    if (progress.seenConceptCards.includes(levelId)) count += 1;
  }
  return Math.min(MAX_INTELLIGENCE, count);
}

export function reasoningSpeed(): number {
  return REASONING_SPEED;
}

/** 已解锁工具：由主线通关数推导（TOOL_UNLOCK = 通关第 N 关后解锁，0 = 初始可用）。 */
export function unlockedTools(progress: Progress): ToolId[] {
  const cleared = clearedStoryLevelCount(progress);
  return TOOL_ORDER.filter((id) => cleared >= TOOL_UNLOCK[id]);
}

export type ToolAccessMode = 'campaign' | 'practice';

/** 工具访问模式统一派生：主线未通关静态关=仅支持∩已解锁；其余（含专家/沙盒/已通关）=本关支持。 */
export function deriveToolAccess(
  levelId: LevelId,
  progress: Progress,
  expert = false,
): ToolAccessMode {
  if (levelId === 'sandbox' || expert) return 'practice';
  return isLevelCleared(progress, levelId) ? 'practice' : 'campaign';
}

export interface ToolLibraryEntry {
  id: ToolId;
  label: string;
  kind: 'tool' | 'subagent';
  hint: string;
  tokens: number;
  responseSeconds: number;
  supported: boolean;
  unlocked: boolean;
  mountable: boolean;
  lockedReason: string | null;
  spec: ToolSpec | null;
  schemaText: string;
}

/**
 * 工具库全量 12 项（按 TOOL_ORDER）：
 * - campaign：本关支持 ∩ 已解锁 才可挂载；
 * - practice：本关支持即可挂载（练习沙盒例外，不因解锁阈值锁死）。
 */
export function toolLibrary(
  level: LevelDefinition,
  progress: Progress,
  mode: ToolAccessMode,
): ToolLibraryEntry[] {
  const cleared = clearedStoryLevelCount(progress);
  return TOOL_ORDER.map((id) => {
    const spec = level.tools.find((tool) => tool.id === id) ?? null;
    const supported = spec !== null;
    const unlocked = mode === 'practice' ? true : cleared >= TOOL_UNLOCK[id];
    const mountable = supported && unlocked;
    const lockedReason = !supported
      ? '本关不支持该工具'
      : !unlocked
        ? `通关第 ${TOOL_UNLOCK[id]} 关后解锁`
        : null;
    return {
      id,
      label: spec?.label ?? TOOL_LABELS[id],
      kind: spec?.kind === 'subagent' ? 'subagent' : 'tool',
      hint: spec?.hint ?? '',
      tokens: spec?.tokens ?? TOOL_COST[id],
      responseSeconds: TOOL_RESPONSE_SECONDS[id],
      supported,
      unlocked,
      mountable,
      lockedReason,
      spec,
      schemaText: spec ? JSON.stringify(toolJsonSchema(spec), null, 2) : '',
    };
  });
}

export function mountableTools(
  level: LevelDefinition,
  progress: Progress,
  mode: ToolAccessMode,
): ToolId[] {
  return toolLibrary(level, progress, mode)
    .filter((entry) => entry.mountable)
    .map((entry) => entry.id);
}

export interface MountValidationInput {
  level: LevelDefinition;
  progress: Progress;
  mode: ToolAccessMode;
  mountedTools: ToolId[];
  initialSlotCount?: number;
}

export interface MountValidation {
  ok: boolean;
  playerContextCapacity: number;
  initialSlotCount: number;
  mountedCount: number;
  dynamicCapacity: number;
  remainingCapacity: number;
  overCapacity: boolean;
  invalidTools: ToolId[];
  reason: 'tool_not_mountable' | 'over_capacity' | null;
}

/** 准备阶段挂载校验：初始槽 + 挂载数 <= 玩家属性容量，且挂载项必须可挂。 */
export function validateMountLoadout(input: MountValidationInput): MountValidation {
  const playerContextCapacity = contextCapacity(input.progress);
  const initialSlotCount = input.initialSlotCount ?? input.level.initialSlots.length;
  const uniqueMounted = [...new Set(input.mountedTools)];
  const mountedCount = uniqueMounted.length;
  const mountable = new Set(mountableTools(input.level, input.progress, input.mode));
  const invalidTools = uniqueMounted.filter((id) => !mountable.has(id));
  const dynamicCapacity = Math.max(0, playerContextCapacity - mountedCount);
  const remainingCapacity = playerContextCapacity - initialSlotCount - mountedCount;
  const overCapacity = initialSlotCount + mountedCount > playerContextCapacity;
  const reason: MountValidation['reason'] =
    invalidTools.length > 0 ? 'tool_not_mountable' : overCapacity ? 'over_capacity' : null;
  return {
    ok: reason === null,
    playerContextCapacity,
    initialSlotCount,
    mountedCount,
    dynamicCapacity,
    remainingCapacity,
    overCapacity,
    invalidTools,
    reason,
  };
}

export interface ToggleMountInput {
  level: LevelDefinition;
  progress: Progress;
  mode: ToolAccessMode;
  mountedTools: ToolId[];
  toolId: ToolId;
  initialSlotCount?: number;
}

/** 已挂载则移除（总是允许）；未挂载要求可挂且不超容，否则保持原 loadout。 */
export function toggleMountTool(input: ToggleMountInput): {
  mountedTools: ToolId[];
  ok: boolean;
  reason: 'not_mountable' | 'over_capacity' | null;
} {
  const current = [...new Set(input.mountedTools)];
  if (current.includes(input.toolId)) {
    return {
      mountedTools: current.filter((id) => id !== input.toolId),
      ok: true,
      reason: null,
    };
  }
  if (!mountableTools(input.level, input.progress, input.mode).includes(input.toolId)) {
    return { mountedTools: input.mountedTools, ok: false, reason: 'not_mountable' };
  }
  const initialSlotCount = input.initialSlotCount ?? input.level.initialSlots.length;
  if (initialSlotCount + current.length + 1 > contextCapacity(input.progress)) {
    return { mountedTools: input.mountedTools, ok: false, reason: 'over_capacity' };
  }
  return { mountedTools: [...current, input.toolId], ok: true, reason: null };
}
