import { useCallback, useRef, useState } from 'react';
import type { GameState, LevelResult, StaticLevelId } from './engine/types';
import {
  advanceSandboxRun,
  createSandboxLevel,
  createSandboxRun,
  sandboxLevelForRun,
  type SandboxRun,
} from './engine/sandbox';
import { LEVELS } from './levels';
import {
  clearSave,
  emptySave,
  loadSave,
  reviveRun,
  saveGame,
  serializeRun,
  type SaveFile,
} from './storage/save';
import { SAVE_KEY } from './storage/keys';
import { recordResult, recordSandboxRun } from './storage/progress';
import { LevelSelectScreen } from './ui/screens/LevelSelectScreen';
import { TitleScreen } from './ui/screens/TitleScreen';
import { GameScreen } from './ui/screens/GameScreen';

type Screen = 'title' | 'levels' | 'game';

function nowIso(): string {
  return new Date().toISOString();
}

/** 启动时读档：坏档（解析失败 / 结构不完整 / 版本不兼容）给出安全提示，不崩溃。 */
function loadInitial(): { save: SaveFile; notice: string | null } {
  const loaded = loadSave(window.localStorage);
  if (loaded) return { save: loaded, notice: null };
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

  const startLevel = (id: StaticLevelId): void => {
    setActiveLevelId(id);
    setRevived(null);
    setSandboxRun(null);
    setSandboxLevel(null);
    setNotice(null);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const startSandbox = (): void => {
    const seed = (Date.now() + saveRef.current.progress.sandbox.runs * 7919) >>> 0;
    const run = createSandboxRun(seed);
    setSandboxRun(run);
    setSandboxLevel(createSandboxLevel(seed));
    setRevived(null);
    setNotice(null);
    setGameKey((key) => key + 1);
    setScreen('game');
  };

  const continueRun = (): void => {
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

  const handleResult = (result: LevelResult): void => {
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

  const nextSandboxRound = (): void => {
    if (!sandboxRun || sandboxRun.status !== 'active') {
      setScreen('levels');
      return;
    }
    setSandboxLevel(sandboxLevelForRun(sandboxRun));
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
    setNotice('存档已重置：所有关卡回到未解锁状态。');
    setScreen('title');
  };

  if (screen === 'title') {
    return (
      <TitleScreen
        progress={save.progress}
        hasRun={save.run !== null}
        notice={notice}
        onStart={() => startLevel('level-1')}
        onLevels={() => {
          setNotice(null);
          setScreen('levels');
        }}
        onContinue={continueRun}
        onReset={resetSave}
      />
    );
  }

  if (screen === 'levels') {
    return (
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
  }

  const level = sandboxLevel ?? LEVELS[activeLevelId];
  const nextTarget = sandboxLevel ? null : LEVELS[activeLevelId].unlock;
  const hasNext = sandboxLevel ? true : nextTarget !== null;

  return (
    <GameScreen
      key={gameKey}
      level={level}
      initialState={sandboxLevel ? undefined : (revived ?? undefined)}
      onExit={() => {
        setRevived(null);
        setScreen('levels');
      }}
      onResult={handleResult}
      onNext={hasNext ? (sandboxLevel ? nextSandboxRound : nextStoryLevel) : undefined}
      onRetry={sandboxLevel ? startSandbox : undefined}
      nextLevelId={sandboxLevel ? 'sandbox' : nextTarget}
      nextLevelLabel={
        nextTarget && nextTarget !== 'sandbox' ? LEVELS[nextTarget as StaticLevelId]?.title : undefined
      }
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
