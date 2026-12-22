import type {
  GameState,
  LevelId,
  LevelResult,
  StaticLevelId,
  ToolId,
} from '../../engine/types';
import { LEVELS } from '../../levels';
import { recordResult } from '../../storage/progress';
import type { Progress } from '../../storage/save';
import {
  contextCapacity,
  isLevelCleared,
  unlockedTools,
  type PlayerProfile,
} from './profile';
import {
  computeSatisfactionFromState,
  rechargeForSatisfaction,
  type SatisfactionBreakdown,
} from './satisfaction';

/** 所有结束状态的固定结算文案（失败/练习不得伪装为已充值/已结转）。 */
export const SETTLEMENT_STATUS = {
  campaignSettled: '已结算 · 用户已充值',
  campaignFailed: '未合格 · 本关不结算',
  practice: '练习模式 · 不结算 Token',
} as const;

export interface CampaignGrowth {
  contextCapacityBefore: number;
  contextCapacityAfter: number;
  newTools: ToolId[];
  nextLevelId: LevelId | null;
}

export interface CampaignClearInput {
  progress: Progress;
  profile: PlayerProfile;
  levelId: StaticLevelId;
  state: GameState;
  result: LevelResult;
  reasoningSpeed?: number;
  now: string;
}

export interface CampaignClearOutcome {
  settled: boolean;
  reason: 'settled' | 'not_qualified' | 'already_cleared';
  progress: Progress;
  profile: PlayerProfile;
  satisfaction: SatisfactionBreakdown;
  leftover: number | null;
  recharge: number | null;
  /** 本局使用的保底预支中由本次充值归还的数量（未结算为 null）。 */
  advanceRepaid: number | null;
  nextWallet: number | null;
  growth: CampaignGrowth | null;
}

/**
 * 主线首次合格通关结算（纯函数，幂等由调用方以 progress 合格记录守卫）：
 * - 不合格（!passed 或 stars < 1）→ not_qualified，不改 progress/profile；
 * - 已通关 → already_cleared，不改 progress/profile；
 * - 首次合格 → leftover = max(0, 钱包 − tokensSpent)（真实钱包口径，保底预支不虚增钱包），
 *   充值 = round(120 + 0.5×满意度)，nextWallet = max(0, 钱包 − tokensSpent + 充值)，
 *   advanceRepaid = leftover + recharge − nextWallet（从充值里归还的预支），写入 best/解锁/habitHistory。
 * 所有路径都计算 satisfaction 以供结果面板展示。
 */
export function settleCampaignClear(input: CampaignClearInput): CampaignClearOutcome {
  const satisfaction = computeSatisfactionFromState({
    state: input.state,
    result: input.result,
    ...(input.reasoningSpeed !== undefined ? { reasoningSpeed: input.reasoningSpeed } : {}),
  });
  const qualified = input.result.passed && input.result.stars >= 1;
  if (!qualified) {
    return {
      settled: false,
      reason: 'not_qualified',
      progress: input.progress,
      profile: input.profile,
      satisfaction,
      leftover: null,
      recharge: null,
      advanceRepaid: null,
      nextWallet: null,
      growth: null,
    };
  }
  if (isLevelCleared(input.progress, input.levelId)) {
    return {
      settled: false,
      reason: 'already_cleared',
      progress: input.progress,
      profile: input.profile,
      satisfaction,
      leftover: null,
      recharge: null,
      advanceRepaid: null,
      nextWallet: null,
      growth: null,
    };
  }

  const walletBefore = input.profile.tokenWallet;
  const tokensSpent = input.state.resources.tokensSpent;
  const leftover = Math.max(0, walletBefore - tokensSpent);
  const recharge = rechargeForSatisfaction(satisfaction.satisfaction);
  const nextWallet = Math.max(0, walletBefore - tokensSpent + recharge);
  const advanceRepaid = leftover + recharge - nextWallet;
  const profileAfter: PlayerProfile = {
    tokenWallet: nextWallet,
    lastSatisfaction: satisfaction.satisfaction,
  };
  const progressAfter = recordResult(
    input.progress,
    input.levelId,
    input.result,
    input.now,
    input.state,
  );
  const unlockedBefore = unlockedTools(input.progress);
  const newTools = unlockedTools(progressAfter).filter((id) => !unlockedBefore.includes(id));
  const growth: CampaignGrowth = {
    contextCapacityBefore: contextCapacity(input.progress),
    contextCapacityAfter: contextCapacity(progressAfter),
    newTools,
    nextLevelId: LEVELS[input.levelId]?.unlock ?? null,
  };
  return {
    settled: true,
    reason: 'settled',
    progress: progressAfter,
    profile: profileAfter,
    satisfaction,
    leftover,
    recharge,
    advanceRepaid,
    nextWallet,
    growth,
  };
}
