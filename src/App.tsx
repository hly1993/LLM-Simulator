import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDrillLevel, dailySeed, DRILL_LABELS, type DrillScenario } from './engine/modes';
import type { GameState, HabitId, LevelDefinition, LevelResult, StaticLevelId, ToolId } from './engine/types';
import {
  advanceSandboxRun,
  createSandboxLevel,
  createSandboxRun,
  sandboxLevelForRun,
  type SandboxRun,
} from './engine/sandbox';
import {
  campaignTokenLimit,
  contextCapacity as deriveContextCapacity,
  intelligence as deriveIntelligence,
  isLevelCleared,
  reasoningSpeed,
  type PlayerProfile,
  type ToolAccessMode,
} from './features/player-profile/profile';
import { computeSatisfactionFromState } from './features/player-profile/satisfaction';
import { settleCampaignClear } from './features/player-profile/settlement';
import { LEVELS, LEVEL_ORDER } from './levels';
import { habitById } from './levels/habits';
import { createLlmClient } from './llm/client';
import {
  canPersistRun,
  clearSave,
  emptySave,
  loadSave,
  reviveRun,
  saveGame,
  serializeRun,
  type HabitCommitment,
  type Prefs,
  type SaveFile,
} from './storage/save';
import { SAVE_KEY } from './storage/keys';
import { hasSeenIntro, markIntroSeen } from './storage/intro';
import { clearAllAnimationSeen } from './storage/gameAnimationSeen';
import { unlockedEpisodeCount } from './features/animation-series/progress';
import {
  dailyDateKey,
  markConceptSeen,
  recordDailyScore,
  recordDrillScore,
  recordEarnedBadges,
  recordExpertScore,
  recordResult,
  recordSandboxRun,
  setHabitCommitment,
} from './storage/progress';
import { LevelSelectScreen } from './ui/screens/LevelSelectScreen';
import { TitleScreen } from './ui/screens/TitleScreen';
import { GameScreen } from './ui/screens/GameScreen';
import { IntroSequence } from './ui/components/IntroSequence';
import { usePrefersReducedMotion } from './ui/hooks/usePrefersReducedMotion';
import { buildSettlementView } from './ui/workbench/adapter';
import type { ResultSettlementView, WorkbenchViewModel } from './ui/workbench/types';

const LlmAnimationScreen = lazy(async () => {
  const module = await import('./ui/screens/LlmAnimationScreen');
  return { default: module.LlmAnimationScreen };
});

type Screen = 'title' | 'levels' | 'game' | 'animation';
type PlayMode =
  | { kind: 'standard' }
  | { kind: 'sandbox' }
  | { kind: 'expert' }
  | { kind: 'daily' }
  | { kind: 'drill'; scenario?: DrillScenario };
type ResultScope = 'mainline' | 'sandbox' | 'daily' | 'expert' | 'drill';
type ResultDecision = 'rescue' | 'decline' | 'retry' | 'exit' | 'next';

interface PendingResult {
  result: LevelResult;
  state: GameState;
  scope: ResultScope;
  levelId: StaticLevelId | null;
  habitBefore: HabitCommitment | null;
  sandboxRunBefore: SandboxRun | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

/** 启动时读档：坏档（解析失败 / 结构不完整 / 版本不兼容）给出安全提示，不崩溃。 */
function loadInitial(): { save: SaveFile; notice: string | null } {
  const loaded = loadSave(window.localStorage);
  if (loaded) {
    const notice = loaded.progress.migratedFromV1
      ? '2.0 关卡已重做，进度已重置；旧档已备份在 save.v1.bak。'
      : null;
    return { save: loaded, notice };
  }
  let hadRawSave = false;
  try {
    hadRawSave = window.localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    hadRawSave = false;
  }
  return {
    save: emptySave(nowIso()),
    notice: hadRawSave ? '存档结构无法识别，已备份原文并重新开局（进度已重置）。' : null,
  };
}

/** 顶层：屏幕切换 + 存档装配 + 进度记录 + 主线首次合格立即结算。 */
export function App(): JSX.Element {
  const [initial] = useState(loadInitial);
  const [save, setSave] = useState<SaveFile>(initial.save);
  const saveRef = useRef(save);
  const [client] = useState(() => createLlmClient({}));
  const systemReduceMotion = usePrefersReducedMotion();
  const reduceMotionEffective =
    save.prefs.reduceMotion || save.prefs.quickMode || systemReduceMotion;

  const persist = useCallback((next: SaveFile) => {
    saveRef.current = next;
    setSave(next);
    saveGame(window.localStorage, next);
  }, []);

  const [screen, setScreen] = useState<Screen>('title');
  const [animationReturn, setAnimationReturn] = useState<'title' | 'levels'>('title');
  const [activeLevelId, setActiveLevelId] = useState<StaticLevelId>('level-1');
  const [revived, setRevived] = useState<GameState | null>(null);
  const [playMode, setPlayMode] = useState<PlayMode>({ kind: 'standard' });
  const [specialLevel, setSpecialLevel] = useState<LevelDefinition | null>(null);
  const [sandboxRun, setSandboxRunState] = useState<SandboxRun | null>(null);
  const sandboxRunRef = useRef<SandboxRun | null>(null);
  const setSandboxRun = useCallback((next: SandboxRun | null) => {
    sandboxRunRef.current = next;
    setSandboxRunState(next);
  }, []);
  const [sandboxLevel, setSandboxLevel] = useState<ReturnType<typeof createSandboxLevel> | null>(
    null,
  );
  const pendingResultRef = useRef<PendingResult | null>(null);
  const settledRunIdRef = useRef<string | null>(null);
  /** 本次会话内各关卡最近一次开始/调整的挂载，重试或重进时保留以减少重复勾选摩擦。 */
  const lastLoadoutsRef = useRef<Record<string, ToolId[]>>({});
  const [resultSettlement, setResultSettlement] = useState<ResultSettlementView | null>(null);
  const [seenVersion, setSeenVersion] = useState(0);
  const bumpSeenVersion = useCallback(() => setSeenVersion((value) => value + 1), []);
  const [gameKey, setGameKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(initial.notice);
  const [habitAtStart, setHabitAtStart] = useState<HabitCommitment | null>(
    initial.save.progress.habit,
  );
  const [introPlaying, setIntroPlaying] = useState<boolean>(() =>
    !initial.save.prefs.quickMode && !hasSeenIntro(),
  );
  /**
   * 首次自动开场与「重看开场」都强制完整时间轴（含视频）。
   * 产品明确要求优先视频：系统 reduced-motion 不再把开场降级成 1.2s 静态构图。
   */
  const [introForceFull, setIntroForceFull] = useState(true);

  // 智力由既有「已看」标记派生；seenVersion 在动画/概念卡/返回/重置后触发重新推导。
  const intelligenceNow = useMemo(
    () => deriveIntelligence(save.progress),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [save.progress, seenVersion],
  );
  const profileNow: PlayerProfile = save.profile;
  const contextCapacityNow = useMemo(
    () => deriveContextCapacity(save.progress),
    [save.progress],
  );
  const reasoningSpeedNow = useMemo(
    () => reasoningSpeed(save.progress),
    [save.progress],
  );
  const [llmHealthMode, setLlmHealthMode] = useState<'unknown' | 'live' | 'fallback'>('unknown');
  useEffect(() => {
    if (!save.prefs.llmAssist) return;
    let active = true;
    void client.health().then((health) => {
      if (active) setLlmHealthMode(health.enabled && health.mode === 'live' ? 'live' : 'fallback');
    });
    return () => {
      active = false;
    };
  }, [client, save.prefs.llmAssist]);

  const primaryStart = useMemo(() => {
    const next = LEVEL_ORDER.find((id) => !isLevelCleared(save.progress, id));
    if (!next) return { label: '主线已通关 · 选择关卡', target: null as StaticLevelId | null };
    const clearedCount = LEVEL_ORDER.filter((id) => isLevelCleared(save.progress, id)).length;
    return {
      label: clearedCount === 0 ? '开始主线任务' : `继续主线：${LEVELS[next].title}`,
      target: next as StaticLevelId | null,
    };
  }, [save.progress]);

  const llmStatusLabel = !save.prefs.llmAssist
    ? '用户模拟：纯离线脚本（LLM 辅助已关）'
    : llmHealthMode === 'live'
      ? '用户模拟：已连接真实 LLM'
      : llmHealthMode === 'fallback'
        ? '用户模拟：脚本台词回退（未接入 LLM，玩法与计分不变）'
        : '用户模拟：正在检测 LLM 连接…';

  const finishIntro = useCallback((): void => {
    markIntroSeen();
    setIntroPlaying(false);
    setIntroForceFull(false);
  }, []);

  const updatePrefs = (patch: Partial<Prefs>): void => {
    const current = saveRef.current;
    persist({ ...current, prefs: { ...current.prefs, ...patch } });
  };

  const acknowledgeMigration = (): void => {
    const current = saveRef.current;
    if (!current.progress.migratedFromV1) return;
    persist({
      ...current,
      progress: { ...current.progress, migratedFromV1: false },
    });
  };

  const startLevel = (id: StaticLevelId): void => {
    acknowledgeMigration();
    setActiveLevelId(id);
    setPlayMode({ kind: 'standard' });
    setSpecialLevel(null);
    setRevived(null);
    setSandboxRun(null);
    setSandboxLevel(null);
    pendingResultRef.current = null;
    settledRunIdRef.current = null;
    setResultSettlement(null);
    setNotice(null);
    setHabitAtStart(saveRef.current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const startSandbox = (): void => {
    acknowledgeMigration();
    const seed = (Date.now() + saveRef.current.progress.sandbox.runs * 7919) >>> 0;
    const run = createSandboxRun(seed);
    setPlayMode({ kind: 'sandbox' });
    setSpecialLevel(null);
    setSandboxRun(run);
    setSandboxLevel(createSandboxLevel(seed));
    setRevived(null);
    pendingResultRef.current = null;
    settledRunIdRef.current = null;
    setResultSettlement(null);
    setNotice(null);
    setHabitAtStart(saveRef.current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const startDaily = (): void => {
    acknowledgeMigration();
    const seed = dailySeed(new Date());
    const run = createSandboxRun(seed);
    setPlayMode({ kind: 'daily' });
    setSpecialLevel(null);
    setSandboxRun(run);
    setSandboxLevel(createSandboxLevel(seed, { daily: true, round: 0 }));
    setRevived(null);
    pendingResultRef.current = null;
    settledRunIdRef.current = null;
    setResultSettlement(null);
    setNotice(null);
    setHabitAtStart(saveRef.current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const startExpert = (id: StaticLevelId): void => {
    acknowledgeMigration();
    setActiveLevelId(id);
    setPlayMode({ kind: 'expert' });
    setSpecialLevel(null);
    setSandboxRun(null);
    setSandboxLevel(null);
    setRevived(null);
    pendingResultRef.current = null;
    settledRunIdRef.current = null;
    setResultSettlement(null);
    setNotice(null);
    setHabitAtStart(saveRef.current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const startDrill = (scenario: DrillScenario): void => {
    acknowledgeMigration();
    const level = createDrillLevel(LEVELS, scenario);
    setActiveLevelId(level.id as StaticLevelId);
    setPlayMode({ kind: 'drill', scenario });
    setSpecialLevel(level);
    setSandboxRun(null);
    setSandboxLevel(null);
    setRevived(null);
    pendingResultRef.current = null;
    settledRunIdRef.current = null;
    setResultSettlement(null);
    setNotice(null);
    setHabitAtStart(saveRef.current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const continueRun = (): void => {
    acknowledgeMigration();
    const current = saveRef.current;
    if (!current.run) return;
    const restored = reviveRun(current.run, LEVELS);
    if (!restored || restored.levelId === 'sandbox') {
      persist({ ...current, run: null });
      setNotice('上次进度与你当前版本不兼容，已回到关卡选择。');
      setScreen('levels');
      return;
    }
    setActiveLevelId(restored.levelId as StaticLevelId);
    setPlayMode({ kind: 'standard' });
    setSpecialLevel(null);
    setRevived(restored);
    setSandboxRun(null);
    setSandboxLevel(null);
    pendingResultRef.current = null;
    settledRunIdRef.current = null;
    setResultSettlement(null);
    setHabitAtStart(current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const handleStateChange = useCallback(
    (state: GameState) => {
      if (state.levelId === 'sandbox' || playMode.kind !== 'standard') return;
      if (!canPersistRun(state)) return;
      // 已结算的 run 不再写回，保持 run:null（刷新/重放不重复发放）。
      if (settledRunIdRef.current !== null && state.runId === settledRunIdRef.current) return;
      const current = saveRef.current;
      const now = nowIso();
      persist({
        ...current,
        savedAt: now,
        run: serializeRun(state, now),
      });
    },
    [persist, playMode.kind],
  );

  const standardLevelId: StaticLevelId | null =
    playMode.kind === 'standard' && !sandboxLevel ? activeLevelId : null;

  /**
   * 结果出现即结算（contracts §7.4）：
   * - 主线尚未通关的关卡首次合格：立即原子持久化 progress + profile + run:null（幂等）；
   * - 主线未合格：不写 profile，展示「未合格 · 本关不结算」，保留 pending 失败决策流程；
   * - 非 campaign（标准重玩/沙盒/每日/专家/短训）：练习展示、不写 profile，保留既有进度规则。
   */
  const handleResult = (result: LevelResult, state: GameState): void => {
    let current = saveRef.current;
    const now = nowIso();
    // 同一 run 的重复结果通知/重放：已结算则直接忽略，不重复发放、不覆盖已保存面板。
    if (settledRunIdRef.current !== null && state.runId === settledRunIdRef.current) return;
    // 徽章是跨局收藏：先合并，再进入各模式的结算流程。
    const progressWithBadges = recordEarnedBadges(current.progress, state.badges, now);
    // 当前局对应的已结束 run（不可应急修正）立即从存档清除，避免刷新后被「继续上次」复活成结束局；
    // 非标准模式未落盘主线 run，不得误清别的主线进度。
    const keepRescuableRun = playMode.kind === 'standard' && canPersistRun(state);
    const shouldClearRun = current.run !== null && current.run.runId === state.runId && !keepRescuableRun;
    if (progressWithBadges !== current.progress || shouldClearRun) {
      current = {
        ...current,
        savedAt: now,
        progress: progressWithBadges,
        ...(shouldClearRun ? { run: null } : {}),
      };
      persist(current);
    }
    if (playMode.kind === 'expert' || playMode.kind === 'drill') {
      let progress = current.progress;
      if (playMode.kind === 'expert' && state.levelId !== 'sandbox') {
        progress = recordExpertScore(progress, state.levelId as StaticLevelId, result);
      }
      if (playMode.kind === 'drill' && playMode.scenario) {
        progress = recordDrillScore(progress, playMode.scenario, result);
      }
      if (progress !== current.progress) {
        current = { ...current, savedAt: now, progress };
        persist(current);
      }
      pendingResultRef.current = null;
      const breakdown = computeSatisfactionFromState({
        state,
        result,
        reasoningSpeed: reasoningSpeedNow,
      });
      setResultSettlement(
        buildSettlementView({
          kind: 'practice',
          breakdown,
          state,
          profile: current.profile,
          level: state.level,
        }),
      );
      return;
    }
    const scope: ResultScope =
      playMode.kind === 'daily'
        ? 'daily'
        : playMode.kind === 'sandbox' || sandboxLevel
          ? 'sandbox'
          : 'mainline';
    const levelId: StaticLevelId | null =
      scope === 'mainline' && state.levelId !== 'sandbox'
        ? (state.levelId as StaticLevelId)
        : null;
    const campaign =
      scope === 'mainline' &&
      levelId !== null &&
      playMode.kind === 'standard' &&
      !isLevelCleared(current.progress, levelId);

    if (campaign && levelId !== null) {
      const outcome = settleCampaignClear({
        progress: current.progress,
        profile: current.profile,
        levelId,
        state,
        result,
        reasoningSpeed: reasoningSpeedNow,
        now,
      });
      if (outcome.settled) {
        const nextLevelId = outcome.growth?.nextLevelId ?? null;
        const nextLabel =
          nextLevelId && nextLevelId !== 'sandbox'
            ? LEVELS[nextLevelId as StaticLevelId]?.title
            : undefined;
        persist({
          ...current,
          savedAt: now,
          progress: outcome.progress,
          profile: outcome.profile,
          run: null,
        });
        settledRunIdRef.current = state.runId;
        pendingResultRef.current = null;
        setResultSettlement(
          buildSettlementView({
            kind: 'campaign-settled',
            outcome,
            level: state.level,
            ...(nextLabel !== undefined ? { nextLevelLabel: nextLabel } : {}),
            tokensSpent: state.resources.tokensSpent,
          }),
        );
        return;
      }
      if (outcome.reason === 'not_qualified') {
        pendingResultRef.current = {
          result,
          state,
          scope,
          levelId,
          habitBefore: current.progress.habit,
          sandboxRunBefore: sandboxRunRef.current,
        };
        setResultSettlement(
          buildSettlementView({
            kind: 'campaign-failed',
            breakdown: outcome.satisfaction,
            state,
            profile: current.profile,
            level: state.level,
          }),
        );
        return;
      }
      // already_cleared（防御路径）：按练习展示、不写 profile，保留现有最佳成绩决策流程。
      pendingResultRef.current = {
        result,
        state,
        scope,
        levelId,
        habitBefore: current.progress.habit,
        sandboxRunBefore: sandboxRunRef.current,
      };
      setResultSettlement(
        buildSettlementView({
          kind: 'practice',
          breakdown: outcome.satisfaction,
          state,
          profile: current.profile,
          level: state.level,
        }),
      );
      return;
    }

    pendingResultRef.current = {
      result,
      state,
      scope,
      levelId,
      habitBefore: current.progress.habit,
      sandboxRunBefore: sandboxRunRef.current,
    };
    const breakdown = computeSatisfactionFromState({
      state,
      result,
      reasoningSpeed: reasoningSpeedNow,
    });
    setResultSettlement(
      buildSettlementView({
        kind: 'practice',
        breakdown,
        state,
        profile: current.profile,
        level: state.level,
      }),
    );
  };

  const handleResultDecision = (decision: ResultDecision): void => {
    const pending = pendingResultRef.current;
    if (!pending) return;
    if (decision === 'rescue') {
      pendingResultRef.current = null;
      return;
    }
    pendingResultRef.current = null;
    const current = saveRef.current;
    const now = nowIso();
    if (pending.scope === 'mainline') {
      const levelId = pending.levelId;
      if (!levelId) return;
      const baseProgress = { ...current.progress, habit: pending.habitBefore };
      const recorded = recordResult(baseProgress, levelId, pending.result, now, pending.state);
      const progress = { ...recorded, habit: current.progress.habit };
      persist({
        ...current,
        savedAt: now,
        run: null,
        progress,
      });
      // 结算面板里可能刚提交了新习惯；重试同一关时提醒/上次承诺必须与最新承诺一致。
      if (decision === 'retry') setHabitAtStart(progress.habit);
      return;
    }
    if (pending.scope === 'sandbox' || pending.scope === 'daily') {
      // 重试 = 放弃当前 run 重新开一局：不推进、不记账（避免把被放弃的局算成已完成挑战）。
      if (decision === 'retry') return;
      const baseRun = pending.sandboxRunBefore ?? sandboxRunRef.current ?? createSandboxRun(0);
      const nextRun = advanceSandboxRun(baseRun, pending.result);
      setSandboxRun(nextRun);
      const shouldRecord =
        nextRun.status === 'ended' || decision === 'exit' || decision === 'decline';
      let progress = shouldRecord
        ? recordSandboxRun(current.progress, nextRun.runScore)
        : current.progress;
      if (pending.scope === 'daily') {
        progress = recordDailyScore(progress, dailyDateKey(new Date(now)), pending.result);
      }
      persist({ ...current, savedAt: now, run: null, progress });
    }
  };

  const handleConceptSeen = (): void => {
    if (playMode.kind !== 'standard' || sandboxLevel) return;
    const current = saveRef.current;
    const progress = markConceptSeen(current.progress, activeLevelId);
    if (progress === current.progress) return;
    persist({ ...current, progress });
    bumpSeenVersion();
  };

  const handleCommitHabit = (id: HabitId | null): void => {
    if (playMode.kind !== 'standard' || sandboxLevel) return;
    const current = saveRef.current;
    const habit = id ? { id, levelId: activeLevelId, at: nowIso() } : null;
    persist({
      ...current,
      savedAt: nowIso(),
      progress: setHabitCommitment(current.progress, habit),
    });
  };

  const nextSandboxRound = (): void => {
    const run = sandboxRunRef.current;
    if (!run || run.status !== 'active') {
      setScreen('levels');
      return;
    }
    setSandboxLevel(
      sandboxLevelForRun(run, playMode.kind === 'daily' ? { daily: true } : {}),
    );
    setResultSettlement(null);
    setHabitAtStart(saveRef.current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const nextStoryLevel = (): void => {
    const target = LEVELS[activeLevelId].unlock;
    if (target && target !== 'sandbox') startLevel(target as StaticLevelId);
    else setScreen('levels');
  };

  /** 所有模式的重试：重新进入同一关/模式的准备阶段（递增 gameKey 重新挂载）。 */
  const retryCurrent = (): void => {
    if (playMode.kind === 'daily') {
      startDaily();
      return;
    }
    if (playMode.kind === 'sandbox' || sandboxLevel) {
      startSandbox();
      return;
    }
    if (playMode.kind === 'expert') {
      startExpert(activeLevelId);
      return;
    }
    if (playMode.kind === 'drill' && playMode.scenario) {
      startDrill(playMode.scenario);
      return;
    }
    startLevel(activeLevelId);
  };

  const openAnimation = (from: 'title' | 'levels'): void => {
    setNotice(null);
    setAnimationReturn(from);
    setScreen('animation');
  };

  const resetSave = (): void => {
    clearSave(window.localStorage);
    clearAllAnimationSeen();
    const fresh = emptySave(nowIso());
    saveRef.current = fresh;
    setSave(fresh);
    setRevived(null);
    setSandboxRun(null);
    setSandboxLevel(null);
    pendingResultRef.current = null;
    settledRunIdRef.current = null;
    lastLoadoutsRef.current = {};
    setResultSettlement(null);
    setHabitAtStart(null);
    bumpSeenVersion();
    setNotice('存档已重置：所有关卡回到未解锁状态。');
    setScreen('title');
  };

  const profileSummary = {
    tokenWallet: save.profile.tokenWallet,
    intelligence: intelligenceNow,
    lastSatisfaction: save.profile.lastSatisfaction,
  };

  let content: JSX.Element;

  if (screen === 'title') {
    content = (
      <TitleScreen
        progress={save.progress}
        prefs={save.prefs}
        hasRun={save.run !== null}
        notice={notice}
        profileSummary={profileSummary}
        startLabel={primaryStart.label}
        llmStatusLabel={llmStatusLabel}
        onStart={() => {
          if (primaryStart.target) startLevel(primaryStart.target);
          else {
            acknowledgeMigration();
            setNotice(null);
            setScreen('levels');
          }
        }}
        onDaily={startDaily}
        onLevels={() => {
          acknowledgeMigration();
          setNotice(null);
          setScreen('levels');
        }}
        onOpenAnimation={() => openAnimation('title')}
        onContinue={continueRun}
        onReset={resetSave}
        onReplayIntro={() => {
          setIntroForceFull(true);
          setIntroPlaying(true);
        }}
        onToggleLlmAssist={() => updatePrefs({ llmAssist: !save.prefs.llmAssist })}
        onToggleDetail={() => updatePrefs({ detailMode: !save.prefs.detailMode })}
        onToggleQuick={() => updatePrefs({ quickMode: !save.prefs.quickMode })}
      />
    );
  } else if (screen === 'levels') {
    content = (
      <LevelSelectScreen
        progress={save.progress}
        sandboxBest={save.progress.sandbox.best}
        notice={notice}
        profileSummary={profileSummary}
        onPick={startLevel}
        onPickSandbox={startSandbox}
        onDaily={startDaily}
        onExpert={startExpert}
        onDrill={startDrill}
        onBack={() => {
          setNotice(null);
          setScreen('title');
        }}
        onOpenAnimation={() => openAnimation('levels')}
      />
    );
  } else if (screen === 'animation') {
    content = (
      <Suspense
        fallback={
          <main className="screen" data-testid="animation-screen-loading">
            <p role="status">正在加载推理动画…</p>
          </main>
        }
      >
        <LlmAnimationScreen
          onBack={() => {
            bumpSeenVersion();
            setScreen(animationReturn);
          }}
          backLabel={animationReturn === 'title' ? '返回标题' : '返回关卡'}
          reduced={systemReduceMotion || save.prefs.reduceMotion}
          progress={save.progress}
        />
      </Suspense>
    );
  } else {
    const level = specialLevel ?? sandboxLevel ?? LEVELS[activeLevelId];
    const nextTarget = playMode.kind === 'standard' && !sandboxLevel ? LEVELS[activeLevelId].unlock : null;
    const hasNext = sandboxLevel ? true : nextTarget !== null;
    const isStaticMainline = playMode.kind === 'standard' && !sandboxLevel;
    const campaignPending =
      isStaticMainline && !isLevelCleared(save.progress, activeLevelId);
    const toolAccess: ToolAccessMode = campaignPending ? 'campaign' : 'practice';
    const tokenLimit =
      playMode.kind === 'expert'
        ? Math.round(level.resources.tokenBudget * 0.8)
        : campaignPending
          ? campaignTokenLimit(level, profileNow.tokenWallet)
          : level.resources.tokenBudget;
    const modeKind: WorkbenchViewModel['modeKind'] =
      playMode.kind === 'expert'
        ? 'expert'
        : playMode.kind === 'drill'
          ? 'drill'
          : playMode.kind === 'daily'
            ? 'daily'
            : playMode.kind === 'sandbox' || sandboxLevel
              ? 'sandbox'
              : campaignPending
                ? 'campaign'
                : 'practice';
    const modeLabel =
      playMode.kind === 'expert'
        ? '专家 · 紧预算 / 无建议 / 禁撤回'
        : playMode.kind === 'drill' && playMode.scenario
          ? `短训 · ${DRILL_LABELS[playMode.scenario]}`
          : playMode.kind === 'daily'
            ? '今日挑战'
            : playMode.kind === 'sandbox' || sandboxLevel
              ? '无尽沙盒'
              : null;
    const habit =
      standardLevelId !== null && habitAtStart ? habitById(habitAtStart.id) : null;
    const committedHabitId =
      standardLevelId !== null &&
      save.progress.habit &&
      save.progress.habit.levelId === standardLevelId
        ? save.progress.habit.id
        : null;

    content = (
      <GameScreen
        key={gameKey}
        level={level}
        modeKind={modeKind}
        modeLabel={modeLabel}
        toolAccess={toolAccess}
        tokenLimit={tokenLimit}
        profile={profileNow}
        progress={save.progress}
        contextCapacity={contextCapacityNow}
        intelligence={intelligenceNow}
        reasoningSpeed={reasoningSpeedNow}
        detailMode={save.prefs.detailMode}
        onToggleDetail={() => updatePrefs({ detailMode: !saveRef.current.prefs.detailMode })}
        onToggleQuick={() => updatePrefs({ quickMode: !saveRef.current.prefs.quickMode })}
        reduceMotion={reduceMotionEffective}
        quickMode={save.prefs.quickMode}
        seriesUnlockedCount={unlockedEpisodeCount()}
        llmAssist={save.prefs.llmAssist}
        client={client}
        expertMode={playMode.kind === 'expert'}
        forcedConcept={
          !save.prefs.quickMode &&
          standardLevelId !== null &&
          !save.progress.seenConceptCards.includes(standardLevelId)
        }
        habitReminder={habit ? { label: habit.label, promise: habit.promise } : null}
        previousHabit={standardLevelId !== null ? habitAtStart : null}
        committedHabitId={committedHabitId}
        showHabitCommit={standardLevelId !== null}
        onConceptSeen={handleConceptSeen}
        onAnimationSeen={bumpSeenVersion}
        onCommitHabit={handleCommitHabit}
        initialLoadout={
          standardLevelId !== null ? lastLoadoutsRef.current[activeLevelId] : undefined
        }
        onLoadoutChange={(tools) => {
          lastLoadoutsRef.current[activeLevelId] = tools;
        }}
        onExit={() => {
          setRevived(null);
          setPlayMode({ kind: 'standard' });
          setSpecialLevel(null);
          setSandboxRun(null);
          setSandboxLevel(null);
          setResultSettlement(null);
          settledRunIdRef.current = null;
          setScreen('levels');
        }}
        onResult={handleResult}
        onResultDecision={handleResultDecision}
        onNext={hasNext ? (sandboxLevel ? nextSandboxRound : nextStoryLevel) : undefined}
        onRetry={retryCurrent}
        nextLevelId={sandboxLevel ? 'sandbox' : nextTarget}
        nextLevelLabel={
          nextTarget && nextTarget !== 'sandbox'
            ? LEVELS[nextTarget as StaticLevelId]?.title
            : undefined
        }
        initialState={playMode.kind === 'standard' && !sandboxLevel ? (revived ?? undefined) : undefined}
        onStateChange={handleStateChange}
        resultSettlement={resultSettlement}
        sandbox={
          sandboxLevel && sandboxRun
            ? {
                round: sandboxRun.round,
                runScore: sandboxRun.runScore,
                best: save.progress.sandbox.best,
                status: sandboxRun.status,
              }
            : null
        }
      />
    );
  }

  return (
    <>
      <div
        className="app-root"
        data-reduce-motion={reduceMotionEffective ? 'true' : 'false'}
        {...(introPlaying ? { inert: '' } : {})}
      >
        {content}
      </div>
      {/* 放在内容之后：首次开场卸载时不会因 fragment 位置变化导致主界面重挂载。 */}
      {introPlaying ? (
        <IntroSequence
          key="intro"
          forceFull={introForceFull}
          reducedMotion={save.prefs.reduceMotion}
          onFinish={finishIntro}
        />
      ) : null}
    </>
  );
}
