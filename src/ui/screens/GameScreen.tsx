import { useEffect, useRef, useState } from 'react';
import { TOOL_LABELS } from '../../engine/constants';
import { canApply } from '../../engine/engine';
import {
  isDelayedAction,
  responseBaseSecondsForAction,
  waitSecondsForAction,
} from '../../engine/responseTime';
import type {
  Action,
  GameState,
  HabitId,
  LevelDefinition,
  LevelResult,
  StaticLevelId,
  ToolId,
} from '../../engine/types';
import {
  campaignTokenLimit,
  contextCapacity as computeContextCapacity,
  defaultProfile,
  deriveToolAccess,
  dynamicEvidenceCapacity,
  mountableTools,
  intelligence as computeIntelligence,
  reasoningSpeed as deriveReasoningSpeed,
  toggleMountTool,
  validateMountLoadout,
  type PlayerProfile,
  type ToolAccessMode,
} from '../../features/player-profile/profile';
import { computeSatisfactionFromState } from '../../features/player-profile/satisfaction';
import { settleCampaignClear } from '../../features/player-profile/settlement';
import type { LlmClient } from '../../llm/client';
import {
  emptyProgress,
  type HabitCommitment,
  type Progress,
} from '../../storage/save';
import { useGame } from '../hooks/useGame';
import {
  buildPlayerAttributes,
  buildPrepView,
  buildSettlementView,
  buildToolLibraryView,
  deriveFileCards,
  missionCodeOf,
} from '../workbench/adapter';
import type {
  ResultSettlementView,
  SandboxInfo,
  WaitingView,
  WorkbenchActions,
  WorkbenchGameView,
  WorkbenchViewModel,
} from '../workbench/types';
import { Workbench } from '../workbench/Workbench';

export type { SandboxInfo };

export interface GameScreenProps {
  level: LevelDefinition;
  /** 模式类别（缺省按工具访问模式/专家/沙盒派生）。 */
  modeKind?: WorkbenchViewModel['modeKind'];
  modeLabel?: string | null;
  toolAccess?: ToolAccessMode;
  tokenLimit?: number;
  profile?: PlayerProfile;
  progress?: Progress;
  contextCapacity?: number;
  intelligence?: number;
  reasoningSpeed?: number;
  detailMode: boolean;
  onToggleDetail: () => void;
  onToggleQuick?: () => void;
  reduceMotion: boolean;
  quickMode?: boolean;
  llmAssist: boolean;
  client: LlmClient | null;
  expertMode?: boolean;
  forcedConcept: boolean;
  seriesUnlockedCount?: number;
  habitReminder: { label: string; promise: string } | null;
  previousHabit: HabitCommitment | null;
  committedHabitId: HabitId | null;
  showHabitCommit?: boolean;
  onConceptSeen: () => void;
  /** 动画已看标记变化后通知 App 刷新智力。 */
  onAnimationSeen?: () => void;
  onCommitHabit: (id: HabitId | null) => void;
  onExit: () => void;
  onResult: (result: LevelResult, state: GameState) => void;
  onResultDecision?: (decision: 'rescue' | 'decline' | 'retry' | 'exit' | 'next') => void;
  onNext?: () => void;
  /** 所有模式均提供：重新进入同一关/模式的准备阶段。 */
  onRetry?: () => void;
  nextLevelId?: StaticLevelId | 'sandbox' | null;
  nextLevelLabel?: string;
  initialState?: GameState;
  initialLoadout?: ToolId[];
  onLoadoutChange?: (tools: ToolId[]) => void;
  onStateChange?: (state: GameState) => void;
  sandbox?: SandboxInfo | null;
  /** App 计算的当前结果结算展示；未传（独立渲染 GameScreen）时由容器按纯函数派生展示值。 */
  resultSettlement?: ResultSettlementView | null;
}

interface SharedDerived {
  profile: PlayerProfile;
  progress: Progress;
  toolAccess: ToolAccessMode;
  capacity: number;
  intelligence: number;
  reasoningSpeed: number;
  modeKind: WorkbenchViewModel['modeKind'];
  expertMode: boolean;
}

interface LevelMetaVm {
  id: WorkbenchViewModel['level']['id'];
  missionCode: string;
  title: string;
  subtitle: string;
  capability: WorkbenchViewModel['level']['capability'];
  capabilityLabel: string | null;
  brief: LevelDefinition['brief'];
  debriefNotes: LevelDefinition['debriefNotes'];
  conceptCard: LevelDefinition['conceptCard'];
  memoryCapacity: number;
}

function levelMetaOf(level: LevelDefinition): LevelMetaVm {
  const capability = level.capability ?? null;
  return {
    id: level.id,
    missionCode: missionCodeOf(level),
    title: level.title,
    subtitle: level.subtitle,
    capability,
    capabilityLabel: capability ? `能力测试：${capability.label}` : null,
    brief: level.brief,
    debriefNotes: level.debriefNotes,
    conceptCard: level.conceptCard,
    memoryCapacity: level.memoryCapacity,
  };
}

const STANDALONE_NOW = '1970-01-01T00:00:00.000Z';

/** 独立渲染（非 App）时按纯函数派生展示用结算视图；不持久化任何数据。 */
function buildStandaloneSettlement(
  props: GameScreenProps,
  derived: SharedDerived,
  state: GameState,
): ResultSettlementView {
  const result = state.result;
  if (!result) {
    throw new Error('standalone settlement requires a result');
  }
  const breakdown = computeSatisfactionFromState({
    state,
    result,
    reasoningSpeed: derived.reasoningSpeed,
  });
  const levelId = state.levelId;
  if (
    derived.toolAccess === 'campaign' &&
    levelId !== 'sandbox' &&
    levelId === props.level.id
  ) {
    const outcome = settleCampaignClear({
      progress: derived.progress,
      profile: derived.profile,
      levelId: levelId as StaticLevelId,
      state,
      result,
      reasoningSpeed: derived.reasoningSpeed,
      now: STANDALONE_NOW,
    });
    if (outcome.settled) {
      return buildSettlementView({
        kind: 'campaign-settled',
        outcome,
        level: state.level,
        tokensSpent: state.resources.tokensSpent,
        ...(props.nextLevelLabel !== undefined ? { nextLevelLabel: props.nextLevelLabel } : {}),
      });
    }
    if (outcome.reason === 'not_qualified') {
      return buildSettlementView({
        kind: 'campaign-failed',
        breakdown: outcome.satisfaction,
        state,
        profile: derived.profile,
        level: state.level,
      });
    }
  }
  return buildSettlementView({
    kind: 'practice',
    breakdown,
    state,
    profile: derived.profile,
    level: state.level,
  });
}

interface PlayingProps {
  screen: GameScreenProps;
  derived: SharedDerived;
  loadout: ToolId[];
  dynamicCapacity: number | null;
  onLocalRetry: () => void;
}

/** 运行阶段容器：持有 useGame、真实等待计时器与结果回调。 */
function PlayingGame({
  screen,
  derived,
  loadout,
  dynamicCapacity,
  onLocalRetry,
}: PlayingProps): JSX.Element {
  const {
    level,
    detailMode,
  onToggleDetail,
  onToggleQuick,
    reduceMotion,
    quickMode = false,
    llmAssist,
    client,
    expertMode = false,
    forcedConcept,
    seriesUnlockedCount = 0,
    habitReminder,
    previousHabit,
    committedHabitId,
    showHabitCommit = true,
    onConceptSeen,
    onAnimationSeen,
    onCommitHabit,
    onExit,
    onResult,
    onResultDecision,
    onNext,
    onRetry,
    nextLevelId = null,
    nextLevelLabel,
    initialState,
    onStateChange,
    sandbox = null,
    resultSettlement,
  } = screen;

  const tokenLimitForStart =
    screen.tokenLimit ??
    (derived.toolAccess === 'campaign'
      ? derived.profile.tokenWallet
      : level.resources.tokenBudget);

  const game = useGame(level, initialState, {
    client,
    llmAssist,
    detailMode,
    expert: expertMode,
    ...(initialState
      ? {}
      : {
          mountedTools: loadout,
          tokenLimit: tokenLimitForStart,
          contextCapacity:
            dynamicCapacity ?? Math.max(0, derived.capacity - loadout.length),
        }),
  });
  const { state, view } = game;

  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const resultSent = useRef<LevelResult | null>(null);

  // effect 声明顺序：先保存 run（onStateChange），再通知结果（onResult）。
  useEffect(() => {
    onStateChangeRef.current?.(game.state);
  }, [game.state]);

  useEffect(() => {
    if (view.result && resultSent.current !== view.result) {
      resultSent.current = view.result;
      onResultRef.current(view.result, game.state);
    }
  }, [view.result, game.state]);

  // ── 真实响应等待状态机（contracts §7.3） ────────────────────────────────
  const [waiting, setWaiting] = useState<WaitingView | null>(null);
  const waitingRef = useRef<WaitingView | null>(null);
  const seqRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  const speed = derived.reasoningSpeed;

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      seqRef.current += 1;
      waitingRef.current = null;
    },
    [],
  );

  const handleAction = (action: Action): boolean => {
    const current = gameRef.current;
    if (waitingRef.current !== null || current.state.status === 'ended' || current.userTurnPending) {
      return false;
    }
    if (!isDelayedAction(action)) {
      const outcome = current.act(action);
      return outcome.ok;
    }
    // 延迟动作先做前置校验：拒绝/schema/Token 不足即时记录，不进入等待。
    const code = canApply(current.state, action);
    if (code !== null) {
      current.act(action);
      return false;
    }
    const baseSeconds = responseBaseSecondsForAction(action);
    const totalSeconds = waitSecondsForAction(action, speed, quickMode);
    const waitingView: WaitingView = {
      actionKind: action.kind,
      label:
        action.kind === 'speak'
          ? '说话'
          : action.kind === 'think'
            ? '思考'
            : `调用工具 · ${TOOL_LABELS[action.tool]}`,
      ...(action.kind === 'tool' ? { toolId: action.tool } : {}),
      baseSeconds,
      totalSeconds,
    };
    seqRef.current += 1;
    const seq = seqRef.current;
    waitingRef.current = waitingView;
    setWaiting(waitingView);
    timerRef.current = window.setTimeout(() => {
      if (seq !== seqRef.current) return;
      timerRef.current = null;
      waitingRef.current = null;
      setWaiting(null);
      gameRef.current.act(action);
    }, Math.max(0, totalSeconds * 1000));
    return true;
  };

  const handleResultRetry = (): void => {
    onResultDecision?.('retry');
    if (onRetry) onRetry();
    else onLocalRetry();
  };
  const handleResultExit = (): void => {
    onResultDecision?.('exit');
    onExit();
  };
  const handleResultNext = (): void => {
    onResultDecision?.('next');
    onNext?.();
  };
  const handleResultRescue = (): void => {
    onResultDecision?.('rescue');
    gameRef.current.rescue();
  };
  const handleResultDeclineRescue = (): void => {
    onResultDecision?.('decline');
  };

  const actions: WorkbenchActions = {
    onStartMission: () => undefined,
    onToggleMount: () => undefined,
    onExitGame: onExit,
    onAction: handleAction,
    onUndo: () => gameRef.current.undo(),
    onToggleDetail,
    ...(onToggleQuick ? { onToggleQuick } : {}),
    onConceptSeen,
    onAnimationSeen: () => onAnimationSeen?.(),
    onCommitHabit,
    onResultRescue: handleResultRescue,
    onResultDeclineRescue: handleResultDeclineRescue,
    onResultRetry: handleResultRetry,
    onResultExit: handleResultExit,
    onResultNext: handleResultNext,
  };

  const effectiveMounted = state.mountedTools;
  const toolLibraryView = buildToolLibraryView({
    level,
    progress: derived.progress,
    mode: derived.toolAccess,
    mountedTools: effectiveMounted,
  });
  const player = buildPlayerAttributes({
    progress: derived.progress,
    profile: derived.profile,
    state,
    contextCapacity: derived.capacity,
    intelligence: derived.intelligence,
    reasoningSpeed: derived.reasoningSpeed,
    level,
    mountedTools: effectiveMounted,
    phase: 'playing',
    toolAccess: derived.toolAccess,
  });
  const files = deriveFileCards({
    level,
    progress: derived.progress,
    mode: derived.toolAccess,
    state,
    mountedTools: effectiveMounted,
    phase: 'playing',
  });
  const settlement: ResultSettlementView | null =
    resultSettlement !== undefined
      ? resultSettlement
      : view.result
        ? buildStandaloneSettlement(screen, derived, state)
        : null;

  const gameVm: WorkbenchGameView = {
    state,
    view,
    lastEffect: game.lastEffect,
    lastBefore: game.lastBefore,
    rejection: game.rejection,
    undoInfo: game.undoInfo,
    undoCheck: game.undoCheck,
    rescueAvailable: game.rescueAvailable,
    userTurnPending: game.userTurnPending,
    waiting,
    settlement,
    mountedTools: effectiveMounted,
    toolLibrary: toolLibraryView,
  };

  const vm: WorkbenchViewModel = {
    phase: 'playing',
    level: levelMetaOf(level),
    modeKind: derived.modeKind,
    modeLabel: screen.modeLabel ?? null,
    toolAccess: derived.toolAccess,
    detailMode,
    quickMode,
    expertMode,
    reduceMotion,
    llmAssist,
    llmClient: client,
    forcedConcept,
    seriesUnlockedCount,
    showHabitCommit,
    habitReminder,
    previousHabit,
    committedHabitId,
    sandbox,
    nextLevelId,
    ...(nextLevelLabel !== undefined ? { nextLevelLabel } : {}),
    player,
    files,
    toolLibrary: toolLibraryView,
    mountedTools: effectiveMounted,
    prep: null,
    game: gameVm,
  };

  return <Workbench vm={vm} actions={actions} />;
}

/**
 * 游戏屏容器（contracts §7.2/§7.3）：
 * 非恢复状态下先进入准备阶段（不建 GameState/不写 run/不扣 Token），
 * 确认挂载后以动态容量/Token 上限开始任务；恢复（initialState）直接进入运行阶段。
 */
export function GameScreen(props: GameScreenProps): JSX.Element {
  const expertMode = props.expertMode === true;
  const profile = props.profile ?? defaultProfile();
  const progress = props.progress ?? emptyProgress();
  const capacity = props.contextCapacity ?? computeContextCapacity(progress);
  const intelligence = props.intelligence ?? computeIntelligence(progress);
  const reasoningSpeed = props.reasoningSpeed ?? deriveReasoningSpeed(progress);
  const derivedToolAccess: ToolAccessMode =
    props.toolAccess ?? deriveToolAccess(props.level.id, progress, expertMode);
  const derivedModeKind: WorkbenchViewModel['modeKind'] =
    props.modeKind ??
    (expertMode
      ? 'expert'
      : derivedToolAccess === 'campaign'
        ? 'campaign'
        : 'practice');

  const derived: SharedDerived = {
    profile,
    progress,
    toolAccess: derivedToolAccess,
    capacity,
    intelligence,
    reasoningSpeed,
    modeKind: derivedModeKind,
    expertMode,
  };

  const [phase, setPhase] = useState<'prep' | 'playing'>(() =>
    props.initialState ? 'playing' : 'prep',
  );
  const [mountedTools, setMountedTools] = useState<ToolId[]>(() => {
    if (props.initialState) return props.initialState.mountedTools;
    const allowed = new Set(mountableTools(props.level, progress, derived.toolAccess));
    const candidate = [...new Set((props.initialLoadout ?? []).filter((id) => allowed.has(id)))];
    const initialCount = props.level.initialSlots.length;
    const valid: ToolId[] = [];
    for (const id of candidate) {
      const next = [...valid, id];
      if (
        initialCount + next.length <= capacity &&
        dynamicEvidenceCapacity(capacity, next.length, props.level.capacity) >= initialCount
      ) {
        valid.push(id);
      }
    }
    return valid;
  });
  const [dynamicCapacity, setDynamicCapacity] = useState<number | null>(null);

  const handleToggleMount = (toolId: ToolId): void => {
    const outcome = toggleMountTool({
      level: props.level,
      progress,
      mode: derived.toolAccess,
      mountedTools,
      toolId,
    });
    if (outcome.ok) {
      setMountedTools(outcome.mountedTools);
      props.onLoadoutChange?.(outcome.mountedTools);
    }
  };

  const startMission = (): void => {
    const validation = validateMountLoadout({
      level: props.level,
      progress,
      mode: derived.toolAccess,
      mountedTools,
    });
    if (!validation.ok) return;
    props.onLoadoutChange?.(mountedTools);
    setDynamicCapacity(validation.dynamicCapacity);
    setPhase('playing');
  };

  if (phase === 'playing') {
    return (
      <PlayingGame
        // 概念卡在准备阶段已经展示过；进入运行阶段时不再因 Workbench 重挂载而二次弹出。
        screen={{ ...props, forcedConcept: false }}
        derived={derived}
        loadout={mountedTools}
        dynamicCapacity={dynamicCapacity}
        onLocalRetry={() => {
          setDynamicCapacity(null);
          setPhase('prep');
        }}
      />
    );
  }

  const prepToolLibrary = buildToolLibraryView({
    level: props.level,
    progress,
    mode: derived.toolAccess,
    mountedTools,
  });
  const prepPlayer = buildPlayerAttributes({
    progress,
    profile,
    state: null,
    contextCapacity: capacity,
    intelligence,
    reasoningSpeed,
    level: props.level,
    mountedTools,
    phase: 'prep',
    toolAccess: derived.toolAccess,
    tokenLimit:
      props.tokenLimit ??
      (derived.toolAccess === 'campaign'
        ? campaignTokenLimit(props.level, profile.tokenWallet)
        : props.level.resources.tokenBudget),
  });
  const prepFiles = deriveFileCards({
    level: props.level,
    progress,
    mode: derived.toolAccess,
    state: null,
    mountedTools,
    phase: 'prep',
  });
  const prep = buildPrepView({
    level: props.level,
    progress,
    profile,
    mode: derived.toolAccess,
    mountedTools,
    contextCapacity: capacity,
    intelligence,
    reasoningSpeed,
    ...(props.tokenLimit !== undefined ? { tokenLimit: props.tokenLimit } : {}),
  });

  const noop = (): void => undefined;
  const prepActions: WorkbenchActions = {
    onStartMission: startMission,
    onToggleMount: handleToggleMount,
    onExitGame: props.onExit,
    onAction: () => false,
    onUndo: noop,
    onToggleDetail: props.onToggleDetail,
    onConceptSeen: props.onConceptSeen,
    onAnimationSeen: () => props.onAnimationSeen?.(),
    onCommitHabit: props.onCommitHabit,
    onResultRescue: noop,
    onResultDeclineRescue: noop,
    onResultRetry: noop,
    onResultExit: props.onExit,
    onResultNext: noop,
  };

  const prepVm: WorkbenchViewModel = {
    phase: 'prep',
    level: levelMetaOf(props.level),
    modeKind: derived.modeKind,
    modeLabel: props.modeLabel ?? null,
    toolAccess: derived.toolAccess,
    detailMode: props.detailMode,
    quickMode: props.quickMode === true,
    expertMode,
    reduceMotion: props.reduceMotion,
    llmAssist: props.llmAssist,
    llmClient: props.client,
    forcedConcept: props.forcedConcept,
    seriesUnlockedCount: props.seriesUnlockedCount ?? 0,
    showHabitCommit: props.showHabitCommit ?? true,
    habitReminder: props.habitReminder,
    previousHabit: props.previousHabit,
    committedHabitId: props.committedHabitId,
    sandbox: props.sandbox ?? null,
    nextLevelId: props.nextLevelId ?? null,
    ...(props.nextLevelLabel !== undefined ? { nextLevelLabel: props.nextLevelLabel } : {}),
    player: prepPlayer,
    files: prepFiles,
    toolLibrary: prepToolLibrary,
    mountedTools,
    prep,
    game: null,
  };

  return <Workbench vm={prepVm} actions={prepActions} />;
}
