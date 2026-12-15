import { useCallback, useRef, useState } from 'react';
import { createDrillLevel, dailySeed, DRILL_LABELS, type DrillScenario } from './engine/modes';
import type { GameState, HabitId, LevelDefinition, LevelResult, StaticLevelId } from './engine/types';
import {
  advanceSandboxRun,
  createSandboxLevel,
  createSandboxRun,
  sandboxLevelForRun,
  type SandboxRun,
} from './engine/sandbox';
import { LEVELS } from './levels';
import { habitById } from './levels/habits';
import { createLlmClient } from './llm/client';
import {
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
import {
  markConceptSeen,
  recordResult,
  recordSandboxRun,
  setHabitCommitment,
} from './storage/progress';
import { LevelSelectScreen } from './ui/screens/LevelSelectScreen';
import { TitleScreen } from './ui/screens/TitleScreen';
import { GameScreen } from './ui/screens/GameScreen';
import { IntroSequence } from './ui/components/IntroSequence';
import { usePrefersReducedMotion } from './ui/hooks/usePrefersReducedMotion';

type Screen = 'title' | 'levels' | 'game';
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

/** 顶层：屏幕切换 + 存档装配 + 进度记录。 */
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
    setSandboxLevel(createSandboxLevel(seed));
    setRevived(null);
    pendingResultRef.current = null;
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
    setHabitAtStart(current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const handleStateChange = useCallback(
    (state: GameState) => {
      if (state.levelId === 'sandbox' || playMode.kind !== 'standard') return;
      const current = saveRef.current;
      const now = nowIso();
      persist({ ...current, savedAt: now, run: serializeRun(state, now) });
    },
    [persist, playMode.kind],
  );

  const standardLevelId: StaticLevelId | null =
    playMode.kind === 'standard' && !sandboxLevel ? activeLevelId : null;

  /**
   * 结果出现只做通知：把结果暂存为待结算，不写最终 progress、不清 run、不推进 sandboxRun，
   * 等玩家明确决定（应急修正/放弃修正/重试/下一关/回大厅）才落盘。
   */
  const handleResult = (result: LevelResult, state: GameState): void => {
    if (playMode.kind === 'expert' || playMode.kind === 'drill') {
      pendingResultRef.current = null;
      return;
    }
    const scope: ResultScope =
      playMode.kind === 'daily'
        ? 'daily'
        : playMode.kind === 'sandbox' || sandboxLevel
          ? 'sandbox'
          : 'mainline';
    pendingResultRef.current = {
      result,
      state,
      scope,
      levelId:
        scope === 'mainline' && state.levelId !== 'sandbox'
          ? (state.levelId as StaticLevelId)
          : null,
      habitBefore: saveRef.current.progress.habit,
      sandboxRunBefore: sandboxRunRef.current,
    };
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
      persist({ ...current, savedAt: now, run: null, progress });
      // 结算面板里可能刚提交了新习惯；重试同一关时提醒/上次承诺必须与最新承诺一致。
      if (decision === 'retry') setHabitAtStart(progress.habit);
      return;
    }
    if (pending.scope === 'sandbox' || pending.scope === 'daily') {
      const baseRun = pending.sandboxRunBefore ?? sandboxRunRef.current ?? createSandboxRun(0);
      const nextRun = advanceSandboxRun(baseRun, pending.result);
      setSandboxRun(nextRun);
      const shouldRecord =
        nextRun.status === 'ended' ||
        decision === 'exit' ||
        decision === 'retry' ||
        decision === 'decline';
      const progress = shouldRecord
        ? recordSandboxRun(current.progress, nextRun.runScore)
        : current.progress;
      persist({ ...current, savedAt: now, run: null, progress });
    }
  };

  const handleConceptSeen = (): void => {
    if (playMode.kind !== 'standard' || sandboxLevel) return;
    const current = saveRef.current;
    const progress = markConceptSeen(current.progress, activeLevelId);
    if (progress === current.progress) return;
    persist({ ...current, progress });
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
    setSandboxLevel(sandboxLevelForRun(run));
    setHabitAtStart(saveRef.current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const nextStoryLevel = (): void => {
    const target = LEVELS[activeLevelId].unlock;
    if (target && target !== 'sandbox') startLevel(target as StaticLevelId);
    else setScreen('levels');
  };

  const resetSave = (): void => {
    clearSave(window.localStorage);
    const fresh = emptySave(nowIso());
    saveRef.current = fresh;
    setSave(fresh);
    setRevived(null);
    setSandboxRun(null);
    setSandboxLevel(null);
    pendingResultRef.current = null;
    setHabitAtStart(null);
    setNotice('存档已重置：所有关卡回到未解锁状态。');
    setScreen('title');
  };

  let content: JSX.Element;

  if (screen === 'title') {
    content = (
      <TitleScreen
        progress={save.progress}
        prefs={save.prefs}
        hasRun={save.run !== null}
        notice={notice}
        onStart={() => startLevel('level-1')}
        onDaily={startDaily}
        onLevels={() => {
          acknowledgeMigration();
          setNotice(null);
          setScreen('levels');
        }}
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
        onPick={startLevel}
        onPickSandbox={startSandbox}
        onDaily={startDaily}
        onExpert={startExpert}
        onDrill={startDrill}
        onBack={() => {
          setNotice(null);
          setScreen('title');
        }}
      />
    );
  } else {
    const level = specialLevel ?? sandboxLevel ?? LEVELS[activeLevelId];
    const nextTarget = playMode.kind === 'standard' && !sandboxLevel ? LEVELS[activeLevelId].unlock : null;
    const hasNext = sandboxLevel ? true : nextTarget !== null;
    const modeLabel =
      playMode.kind === 'expert'
        ? '专家 · 6 格 / 无建议 / 禁撤回'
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
      detailMode={save.prefs.detailMode}
      onToggleDetail={() => updatePrefs({ detailMode: !saveRef.current.prefs.detailMode })}
      reduceMotion={reduceMotionEffective}
      quickMode={save.prefs.quickMode}
      llmAssist={save.prefs.llmAssist}
      client={client}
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
      onCommitHabit={handleCommitHabit}
      onExit={() => {
        setRevived(null);
        setPlayMode({ kind: 'standard' });
        setSpecialLevel(null);
        setSandboxRun(null);
        setSandboxLevel(null);
        setScreen('levels');
      }}
      onResult={handleResult}
      onResultDecision={handleResultDecision}
      onNext={hasNext ? (sandboxLevel ? nextSandboxRound : nextStoryLevel) : undefined}
      onRetry={
        sandboxLevel
          ? playMode.kind === 'daily'
            ? startDaily
            : startSandbox
          : undefined
      }
      nextLevelId={sandboxLevel ? 'sandbox' : nextTarget}
      nextLevelLabel={
        nextTarget && nextTarget !== 'sandbox'
          ? LEVELS[nextTarget as StaticLevelId]?.title
          : undefined
      }
      initialState={playMode.kind === 'standard' && !sandboxLevel ? (revived ?? undefined) : undefined}
      onStateChange={handleStateChange}
      expertMode={playMode.kind === 'expert'}
      modeLabel={modeLabel}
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
      <div className="app-root" data-reduce-motion={reduceMotionEffective ? 'true' : 'false'}>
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
