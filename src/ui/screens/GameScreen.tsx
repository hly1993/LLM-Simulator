import { useEffect, useMemo, useRef, useState } from 'react';
import { COST, REJECTION_TEXT } from '../../engine/constants';
import { buildCoach, type CoachAction } from '../../engine/coach';
import { buildDebrief } from '../../engine/debrief';
import { canApply } from '../../engine/engine';
import type {
  ActionKind,
  Fidelity,
  GameState,
  HabitId,
  LevelDefinition,
  LevelResult,
  StaticLevelId,
  ToolId,
} from '../../engine/types';
import { checkHabit, habitById } from '../../levels/habits';
import type { LlmClient } from '../../llm/client';
import type { HabitCommitment } from '../../storage/save';
import { previewClaims } from '../claimsPreview';
import { ActionDeck } from '../components/ActionDeck';
import { BadgeStrip } from '../components/BadgeStrip';
import { BriefPanel } from '../components/BriefPanel';
import { ChatPanel } from '../components/ChatPanel';
import { Composer } from '../components/Composer';
import { ConceptCard } from '../components/ConceptCard';
import { CurveballBanner } from '../components/CurveballBanner';
import { EffectWindow } from '../components/EffectWindow';
import { EventTimeline } from '../components/EventTimeline';
import { MemoryEditor } from '../components/MemoryEditor';
import { MemoryPanel } from '../components/MemoryPanel';
import { PipelineRail } from '../components/PipelineRail';
import { RejectionToast } from '../components/RejectionToast';
import { ResourceBar } from '../components/ResourceBar';
import { ResultOverlay } from '../components/ResultOverlay';
import { ShortcutHelp } from '../components/ShortcutHelp';
import { SlotGrid } from '../components/SlotGrid';
import { ToolJsonEditor, toolExampleText } from '../components/ToolJsonEditor';
import { TabList } from '../components/TabList';
import { UndoButton } from '../components/UndoButton';
import { VectorCandidates } from '../components/VectorCandidates';
import { useGame } from '../hooks/useGame';
import { useKeyboard } from '../hooks/useKeyboard';
import { useSuggestions } from '../hooks/useSuggestions';
import { stageForAction } from '../pipelineStage';

export interface SandboxInfo {
  round: number;
  runScore: number;
  best: number;
  status: 'active' | 'ended';
}

export interface GameScreenProps {
  level: LevelDefinition;
  detailMode: boolean;
  onToggleDetail: () => void;
  reduceMotion: boolean;
  llmAssist: boolean;
  client: LlmClient | null;
  forcedConcept: boolean;
  habitReminder: { label: string; promise: string } | null;
  previousHabit: HabitCommitment | null;
  committedHabitId: HabitId | null;
  onConceptSeen: () => void;
  onCommitHabit: (id: HabitId | null) => void;
  showHabitCommit?: boolean;
  onExit: () => void;
  onResult: (result: LevelResult, state: GameState) => void;
  onResultDecision?: (decision: 'rescue' | 'decline' | 'retry' | 'exit' | 'next') => void;
  onNext?: () => void;
  onRetry?: () => void;
  nextLevelLabel?: string;
  nextLevelId?: StaticLevelId | 'sandbox' | null;
  initialState?: GameState;
  onStateChange?: (state: GameState) => void;
  sandbox?: SandboxInfo | null;
  expertMode?: boolean;
  modeLabel?: string | null;
  quickMode?: boolean;
}

function useCompactLayout(): boolean {
  const query = '(max-width: 1279px)';
  const read = (): boolean => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches;
  };
  const [compact, setCompact] = useState<boolean>(read);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia(query);
    const onChange = (): void => setCompact(mql.matches);
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  }, []);

  return compact;
}

/** 游戏屏：左管线 / 中「窗口 + 对话 + 输入」 / 右「简报 + 本回合效果」。 */
export function GameScreen(props: GameScreenProps): JSX.Element {
  const {
    level,
    detailMode,
    onToggleDetail,
    reduceMotion,
    llmAssist,
    client,
    forcedConcept,
    habitReminder,
    previousHabit,
    committedHabitId,
    onConceptSeen,
    onCommitHabit,
    showHabitCommit = true,
    onExit,
    onResult,
    onResultDecision,
    onNext,
    onRetry,
    nextLevelLabel,
    nextLevelId = null,
    initialState,
    onStateChange,
    sandbox = null,
    expertMode = false,
    modeLabel = null,
    quickMode = false,
  } = props;

  const game = useGame(level, initialState, {
    client,
    llmAssist,
    detailMode,
    expert: expertMode,
  });
  const { view, state } = game;

  const [selected, setSelected] = useState<ActionKind | null>('speak');
  const [tab, setTab] = useState<'speak' | 'tool'>('speak');
  const [draft, setDraft] = useState('');
  const [toolDraft, setToolDraft] = useState<{ tool: ToolId | null; argsText: string }>(() => {
    const tool = level.tools[0]?.id ?? null;
    return { tool, argsText: tool ? toolExampleText(level, tool) : '' };
  });
  const [thinkTopic, setThinkTopic] = useState<'risk' | 'plan'>('plan');
  const [memorySel, setMemorySel] = useState<string[]>([]);
  const [fidelity, setFidelity] = useState<Fidelity>('verbatim');
  const [helpOpen, setHelpOpen] = useState(false);
  const [submitPending, setSubmitPending] = useState(false);
  const [undoPending, setUndoPending] = useState(false);
  const [conceptOpen, setConceptOpen] = useState(forcedConcept);
  const [rescueDeclined, setRescueDeclined] = useState(false);
  const compact = useCompactLayout();
  const footerRef = useRef<HTMLElement>(null);

  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const resultSent = useRef<LevelResult | null>(null);

  useEffect(() => {
    onStateChangeRef.current?.(game.state);
  }, [game.state]);

  useEffect(() => {
    if (view.result && resultSent.current !== view.result) {
      resultSent.current = view.result;
      onResultRef.current(view.result, game.state);
    }
  }, [view.result, game.state]);

  useEffect(() => {
    setRescueDeclined(false);
  }, [view.result]);

  // 帮助打开时全局 useKeyboard 停用；这里只保留 ? 关闭（Esc 由 ModalDialog/原生 dialog 处理）。
  useEffect(() => {
    if (!helpOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key !== '?') return;
      event.preventDefault();
      setHelpOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [helpOpen]);

  const memorySelection = useMemo(
    () =>
      memorySel.filter((id) =>
        view.slots.some((slot) => slot.id === id && !slot.system),
      ),
    [memorySel, view.slots],
  );

  useEffect(() => {
    setMemorySel((current) => {
      const next = current.filter((id) =>
        view.slots.some((slot) => slot.id === id && !slot.system),
      );
      return next.length === current.length ? current : next;
    });
  }, [view.slots]);

  const suggestions = useSuggestions({
    client,
    state,
    enabled: llmAssist && !expertMode && view.meta.status === 'playing',
    draft,
  });

  const preview = useMemo(() => previewClaims(state, draft), [state, draft]);
  const coach = game.lastBefore
    ? buildCoach(game.lastBefore, state)
    : null;
  const runCoachAction = (action: CoachAction): void => {
    if (action.kind === 'tab') {
      setTab(action.tab);
      setSelected(action.tab);
      return;
    }
    if (action.kind === 'tool') {
      setTab('tool');
      setSelected('tool');
      setToolDraft({ tool: action.tool, argsText: action.argsText });
    }
    if (action.kind === 'memory') {
      setSelected('memory');
      setMemorySel(action.slotIds);
      setFidelity(action.fidelity ?? 'summary');
    }
    game.act(action);
  };
  const executed = useMemo(() => {
    const applied = [...view.events].reverse().find((event) => event.type === 'action_applied');
    return applied && applied.type === 'action_applied' ? applied.action : null;
  }, [view.events]);
  const stage = stageForAction(selected ?? executed);
  const ended = view.meta.status === 'ended';
  const memoryFull = view.memory.length >= level.memoryCapacity;

  const evictedNow = useMemo(() => {
    const step = view.meta.step;
    return view.events.flatMap((event) =>
      event.type === 'slot_evicted' && event.step === step
        ? [{ id: event.slotId, title: event.title, lostFacts: event.lostFacts }]
        : [],
    );
  }, [view.events, view.meta.step]);

  const disabled = useMemo(() => {
    const map: Partial<Record<ActionKind, string>> = {};
    if (ended) {
      const reason = '本局已经结束。';
      map.focus = reason;
      map.think = reason;
      map.speak = reason;
      map.tool = reason;
      map.memory = reason;
      return map;
    }
    if (game.userTurnPending) {
      const reason = '等对方回复后再行动。';
      map.focus = reason;
      map.think = reason;
      map.speak = reason;
      map.tool = reason;
      map.memory = reason;
      return map;
    }
    const { tokensSpent, tokenBudget, attention } = view.resources;
    if (attention <= 0) map.focus = '注意力已经用完。';
    if (tokensSpent + COST.think.tokens > tokenBudget) map.think = 'token 预算不够思考。';
    if (tokensSpent + COST.speak.base > tokenBudget) map.speak = 'token 预算不够说话。';
    const toolCost = level.tools.length > 0 ? Math.min(...level.tools.map((tool) => tool.tokens)) : 0;
    if (tokensSpent + toolCost > tokenBudget) map.tool = 'token 预算不够调用工具。';
    return map;
  }, [ended, game.userTurnPending, level.tools, view.resources]);

  const thinkDisabledReason = disabled.think ?? null;
  const compressCheck =
    memorySelection.length > 0
      ? canApply(state, {
          kind: 'memory',
          op: 'compress',
          slotIds: memorySelection,
          fidelity,
        })
      : null;
  const dropCheck =
    memorySelection.length > 0
      ? canApply(state, { kind: 'memory', op: 'drop', slotIds: memorySelection })
      : null;
  const compressDisabledReason =
    disabled.memory ??
    (memorySelection.length === 0
      ? null
      : compressCheck
        ? REJECTION_TEXT[compressCheck] ?? '现在不能压缩。'
        : null);
  const dropDisabledReason =
    disabled.memory ??
    (memorySelection.length === 0
      ? null
      : dropCheck
        ? REJECTION_TEXT[dropCheck] ?? '现在不能丢弃。'
        : null);

  const selectAction = (kind: ActionKind): void => {
    setSelected(kind);
    if (kind === 'speak') setTab('speak');
    if (kind === 'tool') setTab('tool');
  };

  const sendDraft = (): void => {
    if (ended || disabled.speak !== undefined || draft.trim().length === 0) return;
    const outcome = game.act({ kind: 'speak', text: draft });
    if (outcome.ok) setDraft('');
  };

  const executeTool = (): void => {
    if (!toolDraft.tool || ended || disabled.tool !== undefined) return;
    game.act({ kind: 'tool', tool: toolDraft.tool, argsText: toolDraft.argsText });
  };

  const viewVectorChunk = (chunkId: string): void => {
    if (ended || game.userTurnPending) return;
    game.act({
      kind: 'tool',
      tool: 'view_chunk',
      argsText: JSON.stringify({ chunkId }),
    });
  };

  const executeSelected = (): void => {
    if (selected === 'think') {
      if (disabled.think !== undefined) return;
      game.act({ kind: 'think', target: { topic: thinkTopic } });
    } else if (
      selected === 'memory' &&
      memorySelection.length > 0 &&
      !memoryFull &&
      disabled.memory === undefined &&
      compressDisabledReason === null
    ) {
      const outcome = game.act({
        kind: 'memory',
        op: 'compress',
        slotIds: memorySelection,
        fidelity,
      });
      if (outcome.ok) setMemorySel([]);
    }
  };

  const confirmSubmit = (): void => {
    if (ended || game.userTurnPending) return;
    setSubmitPending(false);
    game.act({ kind: 'submit' });
  };

  const requestSubmit = (): void => {
    if (ended || game.userTurnPending) return;
    if (submitPending) confirmSubmit();
    else setSubmitPending(true);
  };

  const requestUndo = (): void => {
    if (game.undoCheck.ok) setUndoPending(true);
  };

  const confirmUndo = (): void => {
    setUndoPending(false);
    game.undo();
  };

  useKeyboard({
    enabled: view.result === null && !conceptOpen && !helpOpen,
    canSelect: (kind) => disabled[kind] === undefined,
    onSelect: selectAction,
    onTab: (nextTab) => {
      setTab(nextTab);
      setSelected(nextTab === 'speak' ? 'speak' : 'tool');
    },
    onToggleDetail,
    onUndo: requestUndo,
    onExecute: executeSelected,
    onSubmit: requestSubmit,
    onToggleHelp: () => setHelpOpen((open) => !open),
    onEscape: () => {
      if (helpOpen) {
        setHelpOpen(false);
        return;
      }
      if (undoPending) {
        setUndoPending(false);
        return;
      }
      setSubmitPending(false);
      setSelected(null);
    },
    onTimeline: () => footerRef.current?.focus(),
  });

  const toggleMemory = (slotId: string): void => {
    const slot = view.slots.find((item) => item.id === slotId);
    if (!slot || slot.system) return;
    setMemorySel((current) => {
      const valid = current.filter((id) =>
        view.slots.some((item) => item.id === id && !item.system),
      );
      return valid.includes(slotId)
        ? valid.filter((id) => id !== slotId)
        : [...valid, slotId].slice(0, 3);
    });
  };

  const dropMemory = (): void => {
    if (memorySelection.length === 0 || disabled.memory !== undefined) return;
    const outcome = game.act({ kind: 'memory', op: 'drop', slotIds: memorySelection });
    if (outcome.ok) setMemorySel([]);
  };

  const retry = (): void => {
    setSelected('speak');
    setDraft('');
    setMemorySel([]);
    setSubmitPending(false);
    onResultDecision?.('retry');
    if (onRetry) onRetry();
    else game.reset();
  };

  const handleResultExit = (): void => {
    onResultDecision?.('exit');
    onExit();
  };

  const handleResultNext = (): void => {
    onResultDecision?.('next');
    onNext?.();
  };

  const handleRescue = (): void => {
    onResultDecision?.('rescue');
    game.rescue();
  };

  const handleDeclineRescue = (): void => {
    setRescueDeclined(true);
    onResultDecision?.('decline');
  };

  const debrief = view.result
    ? buildDebrief(state, view.result, { detailMode })
    : null;
  const previousHabitView = useMemo(() => {
    if (!previousHabit || !view.result) return null;
    const habit = habitById(previousHabit.id);
    if (!habit) return null;
    return {
      label: habit.label,
      promise: habit.promise,
      achieved: checkHabit(previousHabit.id, state, view.result),
    };
  }, [previousHabit, state, view.result]);

  const refundPreview = useMemo(() => {
    const snapshot = state.undo.snapshot;
    if (!snapshot) return 0;
    const delta = state.resources.tokensSpent - snapshot.resources.tokensSpent;
    return Math.max(0, Math.floor(delta / 2));
  }, [state]);

  const budgetText = `步数 ${view.meta.step}/${view.meta.maxSteps} · token ${view.resources.tokensSpent}/${view.resources.tokenBudget} · 上下文 ${view.slots.length}/${state.context.capacity}`;
  const tokenRow = game.lastEffect?.rows.find((row) => row.id === 'resource:tokensSpent');
  const efficiencyText = (() => {
    if (!game.lastEffect?.output) return null;
    const delta = tokenRow?.delta ?? 0;
    if (delta <= 0) return null;
    const value = Math.round((game.lastEffect.output.asserted.length / delta) * 100);
    return `每 100 token 换到 ${value} 条断言`;
  })();

  const missionCode =
    level.id === 'sandbox' ? 'OP-SBX' : `OP-${String(level.index + 1).padStart(2, '0')}`;
  const tokenRatio = view.resources.tokensSpent / Math.max(1, view.resources.tokenBudget);
  const requiredObjectives = view.objectives.filter((objective) => objective.required);
  const objectivesClear =
    requiredObjectives.length > 0 &&
    requiredObjectives.every((objective) => objective.state === 'met');
  const hudAlerts: string[] = [];
  if (!ended && view.resources.attention <= 0) hudAlerts.push('ATTENTION DEPLETED');
  if (!ended && tokenRatio >= 0.85) hudAlerts.push('TOKEN LOW');
  if (!ended && view.resources.risk >= 70) hudAlerts.push('RISK HIGH');
  if (ended && view.result && !view.result.passed) hudAlerts.push('FATAL // MISSION FAILED');
  if (ended && view.result?.passed) hudAlerts.push('MISSION COMPLETE');
  else if (!ended && objectivesClear) hudAlerts.push('OBJECTIVES CLEAR');
  const osState = ended
    ? view.result?.passed
      ? 'complete'
      : 'fatal'
    : view.curveball.warned
      ? 'anomaly'
      : hudAlerts.length > 0
        ? 'critical'
        : 'nominal';

  let editor: JSX.Element;
  if (selected === 'speak' || selected === 'tool' || selected === null) {
    editor = (
      <>
        <TabList
          className="tabs"
          idPrefix="input-tab"
          label="输入页签"
          tabs={[
            {
              id: 'speak',
              testId: 'tab-speak',
              className: `tab${tab === 'speak' ? ' is-active' : ''}`,
              label: <>说话 <span className="mono-label">Alt+1</span></>,
            },
            {
              id: 'tool',
              testId: 'tab-tool',
              className: `tab${tab === 'tool' ? ' is-active' : ''}`,
              label: <>工具 JSON <span className="mono-label">Alt+2</span></>,
            },
          ]}
          selected={tab}
          onSelect={(nextTab) => {
            setTab(nextTab);
            setSelected(nextTab);
          }}
        />
        {habitReminder ? (
          <p className="habit-reminder" data-testid="habit-reminder">
            承诺：{habitReminder.promise}
          </p>
        ) : null}
        <div
          role="tabpanel"
          id="input-tab-panel"
          aria-labelledby={`input-tab-${tab}`}
          data-testid="input-panel"
        >
        {tab === 'speak' ? (
          <Composer
            draft={draft}
            onDraftChange={setDraft}
            onSend={sendDraft}
            snippets={view.snippets}
            suggestions={suggestions.suggestions}
            rejectedSuggestions={suggestions.rejected}
            detailMode={detailMode}
            suggestionStatus={suggestions.status}
            suggestionSource={suggestions.source}
            onDismissSuggestion={suggestions.dismiss}
            onReloadSuggestions={suggestions.reload}
            preview={preview}
            disabled={ended || disabled.speak !== undefined}
            disabledReason={disabled.speak ?? null}
            showSuggestions={!expertMode}
          />
        ) : (
          <ToolJsonEditor
            level={level}
            toolId={toolDraft.tool}
            onToolChange={(id) => {
              const owned = level.tools.some((tool) => tool.id === id);
              setToolDraft({
                tool: id,
                argsText: owned ? toolExampleText(level, id) : '',
              });
            }}
            argsText={toolDraft.argsText}
            onArgsTextChange={(text) => setToolDraft((current) => ({ ...current, argsText: text }))}
            onExecute={executeTool}
            history={state.toolLog}
            disabled={ended || disabled.tool !== undefined}
          />
        )}
        </div>
      </>
    );
  } else if (selected === 'think') {
    editor = (
      <div className="editor">
        <label className="editor__row">
          <span className="mono-label">想什么</span>
          <select value={thinkTopic} onChange={(event) => setThinkTopic(event.target.value as 'risk' | 'plan')}>
            <option value="plan">梳理接下来的计划</option>
            <option value="risk">评估这次交付的风险</option>
          </select>
        </label>
        <p className="editor__hint">思考花 25 token、1 步，换 +把握度，不会凭空产生事实。</p>
        {thinkDisabledReason ? (
          <p className="editor__hint" role="status" data-testid="think-disabled-reason">
            {thinkDisabledReason}
          </p>
        ) : null}
        <div className="editor__actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={thinkDisabledReason !== null}
            title={thinkDisabledReason ?? undefined}
            onClick={executeSelected}
          >
            执行思考
          </button>
        </div>
      </div>
    );
  } else if (selected === 'memory') {
    editor = (
      <MemoryEditor
        slots={view.slots}
        selection={memorySelection}
        fidelity={fidelity}
        memoryFull={memoryFull}
        disabledReason={disabled.memory ?? null}
        compressDisabledReason={compressDisabledReason}
        dropDisabledReason={dropDisabledReason}
        onToggle={toggleMemory}
        onFidelity={setFidelity}
        onCompress={executeSelected}
        onDrop={dropMemory}
      />
    );
  } else {
    editor = (
      <p className="editor__empty">
        点击上下文窗口里的任意槽卡片（或把焦点放到卡片上按 Enter）即可聚焦：揭示全文、来源与信任档位。
      </p>
    );
  }

  const playedRound = sandbox
    ? Math.max(1, sandbox.round + 1)
    : 0;
  const sandboxNote = sandbox
    ? `第 ${playedRound} 轮 · 本次总分 ${sandbox.runScore} · 历史最高 ${sandbox.best}`
    : null;

  return (
    <div
      className={`game-layout hud-grid${compact ? ' game-layout--compact' : ''}`}
      data-mission={missionCode}
      data-reduce-motion={reduceMotion || quickMode ? 'true' : 'false'}
    >
      <header className="topbar hud-bar" data-testid="agent-os-status" data-state={osState}>
        <span className="mono-label topbar__brand">AGENT INTERNALS</span>
        <span
          className={`hud-led hud-led--${osState}`}
          data-testid="os-status-led"
          aria-label={`AGENT OS 状态：${osState}`}
          title={`AGENT OS // ${osState.toUpperCase()}`}
        />
        <span
          className="user-link-indicator mono-label"
          data-testid="user-link-indicator"
          role="status"
          aria-label="用户链路已连接"
        >
          <span className="user-link-indicator__dot" aria-hidden="true" />
          USER LINK
        </span>
        <span className="topbar__level">
          <span className="topbar__code mono-label" data-testid="mission-code">
            {missionCode}
          </span>
          <span className="topbar__title">{view.meta.title}</span>
          <span className="topbar__sub">{view.meta.subtitle}</span>
          {modeLabel ? <span className="mode-label" data-testid="mode-label">{modeLabel}</span> : null}
        </span>
        <span className="mono-label topbar__step topbar__telemetry" data-testid="hud-telemetry">
          步骤 {view.meta.step}/{view.meta.maxSteps}
          <span className="topbar__telemetry-sep"> · </span>
          TKN {view.resources.tokensSpent}/{view.resources.tokenBudget}
          <span className="topbar__telemetry-sep"> · </span>
          ATT {view.resources.attention}/{view.resources.attentionMax}
        </span>
        <span className="topbar__spacer" />
        <button
          type="button"
          className="btn btn--ghost"
          aria-pressed={detailMode}
          title="详细模式（Alt+D）"
          data-testid="detail-toggle"
          onClick={onToggleDetail}
        >
          详细{detailMode ? ' ✓' : ''}
        </button>
        <UndoButton
          check={game.undoCheck}
          refundPreview={refundPreview}
          step={view.meta.step}
          undoInfo={game.undoInfo}
          pending={undoPending}
          onRequest={requestUndo}
          onCancel={() => setUndoPending(false)}
          onConfirm={confirmUndo}
        />
        <button
          type="button"
          className="btn btn--ghost"
          aria-label="快捷键"
          onClick={() => setHelpOpen((open) => !open)}
        >
          ?
        </button>
        {submitPending ? (
          <>
            <span className="topbar__hint" data-testid="submit-hint">
              再按一次提交（s 或 Enter）
            </span>
            <button type="button" className="btn btn--primary" onClick={confirmSubmit}>
              确认提交
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setSubmitPending(false)}>
              取消
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn--primary"
            onClick={requestSubmit}
            disabled={ended || game.userTurnPending}
          >
            提交 ▸
          </button>
        )}
      </header>

      {hudAlerts.length > 0 ? (
        <div className="hud-alerts" data-testid="hud-alerts" role="status" aria-live="polite">
          {hudAlerts.map((alert) => (
            <span className="hud-alert" key={alert}>
              <span className="hud-alert__icon" aria-hidden="true">
                ▲
              </span>
              {alert}
            </span>
          ))}
        </div>
      ) : null}

      <section className="col-pipeline" data-testid="pipeline-rail">
        <span className="mono-label">运行时管线</span>
        <PipelineRail stage={stage} />
        <p className="col-note">你选的动作会点亮它经过的那一段。</p>
      </section>

      <section className="col-console" data-testid="console">
        <SlotGrid
          slots={view.slots}
          capacity={state.context.capacity}
          onFocus={(id) => {
            if (ended || game.userTurnPending) return;
            game.act({ kind: 'focus', slotId: id });
          }}
          evicted={evictedNow}
        />
        <BadgeStrip badges={view.badges} />
        {sandboxNote ? (
          <p className="sandbox-note mono-label" data-testid="sandbox-note">
            {sandboxNote}
          </p>
        ) : null}
        <CurveballBanner warned={view.curveball.warned} />
        <ChatPanel transcript={view.transcript} userTurnPending={game.userTurnPending} />
        <div className="deck-wrap">
          <ActionDeck selected={selected} disabled={disabled} onSelect={selectAction} />
          <div
            className="console__editor"
            role="tabpanel"
            id="action-tab-panel"
            aria-labelledby={selected ? `action-tab-${selected}` : undefined}
          >
            {editor}
          </div>
        </div>
      </section>

      <aside className="col-brief">
        <BriefPanel brief={view.brief} objectives={view.objectives} />
        {view.vector.available ? (
          <VectorCandidates
            vector={view.vector}
            disabled={ended || game.userTurnPending}
            onView={viewVectorChunk}
          />
        ) : null}
        <EffectWindow
          report={game.lastEffect}
          detailMode={detailMode}
          reducedMotion={reduceMotion}
          undoInfo={game.undoInfo}
          budgetText={budgetText}
          efficiencyText={efficiencyText}
          coach={coach}
          onCoach={runCoachAction}
          quickMode={quickMode}
        />
        <MemoryPanel notes={view.memory} capacity={level.memoryCapacity} />
        <div className="brief-actions">
          <button type="button" className="btn btn--tiny" onClick={() => setConceptOpen(true)}>
            概念
          </button>
          <button type="button" className="btn btn--tiny" onClick={onToggleDetail}>
            详细模式
          </button>
        </div>
      </aside>

      <footer className="game-footer" data-testid="footer" ref={footerRef} tabIndex={-1}>
        <ResourceBar resources={view.resources} step={view.meta.step} maxSteps={view.meta.maxSteps} />
        <EventTimeline events={view.events} />
      </footer>

      <div className="viewport-warning" data-testid="viewport-warning">
        这个界面需要 ≥1024px 的窗口宽度；请把窗口放宽。
      </div>

      <RejectionToast rejection={game.rejection} />
      {helpOpen ? <ShortcutHelp onClose={() => setHelpOpen(false)} /> : null}
      {conceptOpen ? (
        <ConceptCard
          card={level.conceptCard}
          level={level}
          missionCode={missionCode}
          onClose={() => {
            setConceptOpen(false);
            onConceptSeen();
          }}
        />
      ) : null}
      {view.result && debrief ? (
        <ResultOverlay
          result={view.result}
          debrief={debrief}
          notes={level.debriefNotes}
          nextLevelId={nextLevelId}
          nextLevelLabel={nextLevelLabel}
          sandboxNote={sandboxNote}
          hasViolations={state.violations.length > 0}
          previousHabit={previousHabitView}
          committedHabitId={committedHabitId}
          showHabitCommit={showHabitCommit}
          reduceMotion={reduceMotion}
          onCommitHabit={onCommitHabit}
          onRetry={retry}
          rescueAvailable={game.rescueAvailable && !rescueDeclined}
          onRescue={handleRescue}
          onDeclineRescue={handleDeclineRescue}
          onNext={onNext ? handleResultNext : undefined}
          onExit={handleResultExit}
        />
      ) : null}
    </div>
  );
}
