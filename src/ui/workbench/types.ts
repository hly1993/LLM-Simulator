// ─────────────────────────────────────────────────────────────────────────────
// 工作台呈现契约（contracts §6.1）。纯类型声明，无运行时行为；
// 所有动态数据由容器（t6 adapter / App）装配为 WorkbenchViewModel，
// 呈现层只通过 WorkbenchActions 回调把意图交还给容器。
// ─────────────────────────────────────────────────────────────────────────────
import type {
  Action,
  CapabilitySpec,
  ConceptCard,
  EffectReport,
  GameState,
  HabitId,
  LevelDefinition,
  LevelId,
  RejectionCode,
  StaticLevelId,
  ToolId,
  ToolSpec,
} from '../../engine/types';
import type { UndoCheck } from '../../engine/undo';
import type { GameView, ObjectiveView, SlotView } from '../../engine/view';
import type { LlmClient } from '../../llm/client';
import type { HabitCommitment } from '../../storage/save';

export interface SandboxInfo {
  round: number;
  runScore: number;
  best: number;
  status: 'active' | 'ended';
}

export type WorkbenchPhase = 'prep' | 'playing';
export type WorkbenchSettlementOutcome = 'campaign-settled' | 'campaign-failed' | 'practice';

export interface PlayerAttributesView {
  /** 玩家属性容量（10+cleared，上限 16）。 */
  contextCapacity: number;
  /** mountedCount + 动态槽数。 */
  contextUsed: number;
  /** 动态证据容量 = max(0, contextCapacity - mountedCount)。 */
  dynamicCapacity: number;
  mountedCount: number;
  /** 1.0x。 */
  reasoningSpeed: number;
  /** 0..13。 */
  intelligence: number;
  maxIntelligence: number;
  /** profile.tokenWallet。 */
  tokenWallet: number;
  /** 本局硬上限（主线 wallet / 练习建议预算）。 */
  tokenLimit: number;
  /** max(0, tokenLimit - tokensSpent)。 */
  tokensAvailable: number;
  /** level.resources.tokenBudget。 */
  suggestedBudget: number;
  lastSatisfaction: number | null;
}

export interface FileCardView {
  id: string;
  title: string;
  path: string | null;
  kind: 'file' | 'deliverable' | 'knowledge' | 'resource';
  status:
    | 'unread'
    | 'read'
    | 'written'
    | 'evicted'
    | 'indexed'
    | 'viewed'
    | 'focused'
    | 'unavailable';
  statusLabel: string;
  action:
    | { kind: 'read_file'; toolId: 'read_file'; argsText: string }
    | { kind: 'focus_slot'; slotId: string }
    | { kind: 'locate_slot'; slotId: string }
    | { kind: 'none' };
  enabled: boolean;
  disabledReason: string | null;
  note?: string | null;
  // 明确不含 body / preview / factIds。
}

export interface WorkbenchToolEntry {
  id: ToolId;
  label: string;
  kind: 'tool' | 'subagent';
  hint: string;
  tokens: number;
  responseSeconds: number;
  supported: boolean;
  unlocked: boolean;
  mountable: boolean;
  mounted: boolean;
  lockedReason: string | null;
  schemaText: string;
  spec: ToolSpec | null;
}

export interface PrepView {
  initialSlotCount: number;
  playerContextCapacity: number;
  mountedCount: number;
  dynamicCapacity: number;
  remainingCapacity: number;
  overCapacity: boolean;
  capacityMessage: string | null;
  tokenStart: number;
  tokenWallet: number;
  /** 主线保底预算（建议预算的 70%）；练习模式仅作展示。 */
  tokenFloor: number;
  /** 钱包不足保底时的预支额度。 */
  tokenAdvanced: number;
  tokenMode: 'wallet' | 'budget';
  startEnabled: boolean;
  startDisabledReason: string | null;
  /** 仅预览/标题/来源；body=null。 */
  initialSlots: SlotView[];
  brief: LevelDefinition['brief'];
  /** 准备阶段展示的结果型目标（尚未开始，全部为未达成）。 */
  objectives: ObjectiveView[];
}

export interface WaitingView {
  actionKind: 'speak' | 'think' | 'tool';
  /** 说话 / 思考 / 调用工具 · {tool label}。 */
  label: string;
  toolId?: ToolId;
  baseSeconds: number;
  /** base / reasoningSpeed。 */
  totalSeconds: number;
}

export interface SatisfactionBreakdownView {
  passed: boolean;
  steps: number;
  maxSteps: number;
  parSteps: number;
  stepsEff: number;
  avgResponseSeconds: number;
  latencyEff: number;
  trust: number;
  confidence: number;
  risk: number;
  hallucinationCount: number;
  unverifiedStatements: number;
  fatalIndicator: 0 | 1;
  qualityEff: number;
  successPoints: number;
  stepsPoints: number;
  latencyPoints: number;
  qualityPoints: number;
  satisfaction: number;
}

export interface ResultSettlementView {
  outcome: WorkbenchSettlementOutcome;
  /** 来自 SETTLEMENT_STATUS。 */
  statusLabel: string;
  satisfaction: number;
  breakdown: SatisfactionBreakdownView;
  tokensSpent: number;
  suggestedBudget: number;
  leftover: number | null;
  recharge: number | null;
  advanceRepaid: number | null;
  nextWallet: number | null;
  walletBalance: number;
  growth: {
    nextLevelLabel: string | null;
    contextCapacityBefore: number;
    contextCapacityAfter: number;
    newTools: string[];
    nextLevelUnlocked: string | null;
  } | null;
}

export interface WorkbenchGameView {
  state: GameState;
  view: GameView;
  lastEffect: EffectReport | null;
  lastBefore: GameState | null;
  rejection: { code: RejectionCode; at: number } | null;
  undoInfo: { step: number; refundedTokens: number } | null;
  undoCheck: UndoCheck;
  rescueAvailable: boolean;
  userTurnPending: boolean;
  waiting: WaitingView | null;
  settlement: ResultSettlementView | null;
  mountedTools: ToolId[];
  toolLibrary: WorkbenchToolEntry[];
}

export interface WorkbenchViewModel {
  phase: WorkbenchPhase;
  level: {
    id: LevelId;
    missionCode: string;
    title: string;
    subtitle: string;
    capability: CapabilitySpec | null;
    /** `能力测试：${capability.label}` 或 null。 */
    capabilityLabel: string | null;
    brief: LevelDefinition['brief'];
    debriefNotes: LevelDefinition['debriefNotes'];
    conceptCard: ConceptCard;
    memoryCapacity: number;
  };
  modeKind: 'campaign' | 'practice' | 'expert' | 'daily' | 'drill' | 'sandbox';
  modeLabel: string | null;
  toolAccess: 'campaign' | 'practice';
  detailMode: boolean;
  quickMode: boolean;
  expertMode: boolean;
  reduceMotion: boolean;
  llmAssist: boolean;
  llmClient: LlmClient | null;
  forcedConcept: boolean;
  seriesUnlockedCount: number;
  showHabitCommit: boolean;
  habitReminder: { label: string; promise: string } | null;
  previousHabit: HabitCommitment | null;
  committedHabitId: HabitId | null;
  sandbox: SandboxInfo | null;
  nextLevelId: StaticLevelId | 'sandbox' | null;
  nextLevelLabel?: string;
  player: PlayerAttributesView;
  files: FileCardView[];
  toolLibrary: WorkbenchToolEntry[];
  mountedTools: ToolId[];
  /** phase==='prep' 时非 null。 */
  prep: PrepView | null;
  /** phase==='playing' 时非 null。 */
  game: WorkbenchGameView | null;
}

export interface WorkbenchActions {
  onStartMission(): void;
  onToggleMount(toolId: ToolId): void;
  onExitGame(): void;
  /** 返回是否被接受处理（即时动作 ok；延迟动作已通过前置校验并开始等待）；拒绝时由容器记录 toast/事件。 */
  onAction(action: Action): boolean;
  onUndo(): void;
  onToggleDetail(): void;
  onToggleQuick?(): void;
  onConceptSeen(): void;
  /** 动画已看标记变化后通知 App 重新派生智力。 */
  onAnimationSeen(): void;
  onCommitHabit(id: HabitId | null): void;
  onResultRescue(): void;
  onResultDeclineRescue(): void;
  onResultRetry(): void;
  onResultExit(): void;
  onResultNext(): void;
}
