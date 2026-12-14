import { useCallback, useRef, useState } from 'react';
import type { GameState, HabitId, LevelResult, StaticLevelId } from './engine/types';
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

type Screen = 'title' | 'levels' | 'game';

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

  const persist = useCallback((next: SaveFile) => {
    saveRef.current = next;
    setSave(next);
    saveGame(window.localStorage, next);
  }, []);

  const [screen, setScreen] = useState<Screen>('title');
  const [activeLevelId, setActiveLevelId] = useState<StaticLevelId>('level-1');
  const [revived, setRevived] = useState<GameState | null>(null);
  const [sandboxRun, setSandboxRun] = useState<SandboxRun | null>(null);
  const [sandboxLevel, setSandboxLevel] = useState<ReturnType<typeof createSandboxLevel> | null>(
    null,
  );
  const [gameKey, setGameKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(initial.notice);
  const [habitAtStart, setHabitAtStart] = useState<HabitCommitment | null>(
    initial.save.progress.habit,
  );
  const [introPlaying, setIntroPlaying] = useState<boolean>(() => !hasSeenIntro());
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
    setRevived(null);
    setSandboxRun(null);
    setSandboxLevel(null);
    setNotice(null);
    setHabitAtStart(saveRef.current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const startSandbox = (): void => {
    acknowledgeMigration();
    const seed = (Date.now() + saveRef.current.progress.sandbox.runs * 7919) >>> 0;
    const run = createSandboxRun(seed);
    setSandboxRun(run);
    setSandboxLevel(createSandboxLevel(seed));
    setRevived(null);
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
    setRevived(restored);
    setSandboxRun(null);
    setSandboxLevel(null);
    setHabitAtStart(current.progress.habit);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const handleStateChange = useCallback(
    (state: GameState) => {
      if (state.levelId === 'sandbox') return;
      const current = saveRef.current;
      const now = nowIso();
      persist({ ...current, savedAt: now, run: serializeRun(state, now) });
    },
    [persist],
  );

  const handleResult = (result: LevelResult, _state: GameState): void => {
    const current = saveRef.current;
    const now = nowIso();
    if (sandboxLevel) {
      const run = sandboxRun ?? createSandboxRun(0);
      const next = advanceSandboxRun(run, result);
      setSandboxRun(next);
      if (next.status === 'ended') {
        persist({
          ...current,
          savedAt: now,
          run: null,
          progress: recordSandboxRun(current.progress, next.runScore),
        });
      }
      return;
    }
    persist({
      ...current,
      savedAt: now,
      run: null,
      progress: recordResult(current.progress, activeLevelId, result, now),
    });
  };

  const handleConceptSeen = (): void => {
    const current = saveRef.current;
    const progress = sandboxLevel
      ? current.progress
      : markConceptSeen(current.progress, activeLevelId);
    if (progress === current.progress) return;
    persist({ ...current, progress });
  };

  const handleCommitHabit = (id: HabitId | null): void => {
    const current = saveRef.current;
    const habit = id ? { id, levelId: activeLevelId, at: nowIso() } : null;
    persist({
      ...current,
      savedAt: nowIso(),
      progress: setHabitCommitment(current.progress, habit),
    });
  };

  const nextSandboxRound = (): void => {
    if (!sandboxRun || sandboxRun.status !== 'active') {
      setScreen('levels');
      return;
    }
    setSandboxLevel(sandboxLevelForRun(sandboxRun));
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
        onBack={() => {
          setNotice(null);
          setScreen('title');
        }}
      />
    );
  } else {
    const level = sandboxLevel ?? LEVELS[activeLevelId];
    const nextTarget = sandboxLevel ? null : LEVELS[activeLevelId].unlock;
    const hasNext = sandboxLevel ? true : nextTarget !== null;
    const habit = habitAtStart ? habitById(habitAtStart.id) : null;
    const committedHabitId =
      save.progress.habit && save.progress.habit.levelId === activeLevelId
        ? save.progress.habit.id
        : null;

    content = (
      <GameScreen
      key={gameKey}
      level={level}
      detailMode={save.prefs.detailMode}
      onToggleDetail={() => updatePrefs({ detailMode: !saveRef.current.prefs.detailMode })}
      reduceMotion={save.prefs.reduceMotion}
      llmAssist={save.prefs.llmAssist}
      client={client}
      forcedConcept={!sandboxLevel && !save.progress.seenConceptCards.includes(activeLevelId)}
      habitReminder={habit ? { label: habit.label, promise: habit.promise } : null}
      previousHabit={habitAtStart}
      committedHabitId={committedHabitId}
      onConceptSeen={handleConceptSeen}
      onCommitHabit={handleCommitHabit}
      onExit={() => {
        setRevived(null);
        setScreen('levels');
      }}
      onResult={handleResult}
      onNext={hasNext ? (sandboxLevel ? nextSandboxRound : nextStoryLevel) : undefined}
      onRetry={sandboxLevel ? startSandbox : undefined}
      nextLevelId={sandboxLevel ? 'sandbox' : nextTarget}
      nextLevelLabel={
        nextTarget && nextTarget !== 'sandbox'
          ? LEVELS[nextTarget as StaticLevelId]?.title
          : undefined
      }
      initialState={sandboxLevel ? undefined : (revived ?? undefined)}
      onStateChange={handleStateChange}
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
      {content}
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
