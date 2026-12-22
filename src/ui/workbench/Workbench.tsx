import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import { COST, REJECTION_TEXT } from '../../engine/constants';
import { buildCoach, type CoachAction } from '../../engine/coach';
import { buildDebrief } from '../../engine/debrief';
import { canApply } from '../../engine/engine';
import type { ActionKind, Fidelity, ToolId } from '../../engine/types';
import type { SlotView } from '../../engine/view';
import { nextRecommendedEpisodeId } from '../../features/animation-series/progress';
import { APP_EPISODE_ID, SERIES_EPISODE_IDS, type EpisodeViewId } from '../../features/animation-series/types';
import { checkHabit, habitById } from '../../levels/habits';
import {
  hasSeenEpisode,
  markEpisodeSeen,
  markGameAnimationSeen,
} from '../../storage/gameAnimationSeen';
import { previewClaims } from '../claimsPreview';
import { ActionDeck } from '../components/ActionDeck';
import { BadgeStrip } from '../components/BadgeStrip';
import { BriefPanel } from '../components/BriefPanel';
import { ChatPanel } from '../components/ChatPanel';
import { Composer } from '../components/Composer';
import { ConceptCard } from '../components/ConceptCard';
import { CurveballBanner } from '../components/CurveballBanner';
import { EffectWindow } from '../components/EffectWindow';
import { MemoryEditor } from '../components/MemoryEditor';
import { MemoryPanel } from '../components/MemoryPanel';
import { PipelineRail } from '../components/PipelineRail';
import { RejectionToast } from '../components/RejectionToast';
import { ResourceBar } from '../components/ResourceBar';
import { ResultOverlay } from '../components/ResultOverlay';
import { ShortcutHelp } from '../components/ShortcutHelp';
import { SlotGrid } from '../components/SlotGrid';
import { TabList } from '../components/TabList';
import { ToolJsonEditor, toolExampleText } from '../components/ToolJsonEditor';
import { UndoButton } from '../components/UndoButton';
import { useKeyboard } from '../hooks/useKeyboard';
import { useSuggestions } from '../hooks/useSuggestions';
import { stageForAction } from '../pipelineStage';
import { AttributeBar } from './AttributeBar';
import { FilePanel } from './FilePanel';
import { ResponsePending } from './ResponsePending';
import { ToolsPanel } from './ToolsPanel';
import type {
  FileCardView,
  WorkbenchActions,
  WorkbenchGameView,
  WorkbenchToolEntry,
  WorkbenchViewModel,
} from './types';

export interface WorkbenchProps {
  vm: WorkbenchViewModel;
  actions: WorkbenchActions;
}

const EMPTY_SLOTS: SlotView[] = [];
const EMPTY_TOOL_IDS: ToolId[] = [];
const DEFAULT_EPISODE_ID = SERIES_EPISODE_IDS[0];

const GameAnimationModal = lazy(async () => {
  const module = await import('../components/GameAnimationModal');
  return { default: module.GameAnimationModal };
});

interface SpeakEngineEditorProps {
  vm: WorkbenchViewModel;
  game: WorkbenchGameView;
  /** 草稿存在父组件 ref 中：逐字输入只重渲本编辑器，不触发整棵 Workbench 重渲。 */
  draftRef: MutableRefObject<string>;
  onSend: (text: string) => boolean;
  disabled: boolean;
  disabledReason: string | null;
}

/** 说话编辑器容器：LLM 建议与实时断言预览只依赖当前 game.state（不新增网络请求）。 */
function SpeakEngineEditor({
  vm,
  game,
  draftRef,
  onSend,
  disabled,
  disabledReason,
}: SpeakEngineEditorProps): JSX.Element {
  const state = game.state;
  const [draft, setDraft] = useState<string>(() => draftRef.current);
  const updateDraft = (text: string): void => {
    draftRef.current = text;
    setDraft(text);
  };
  const send = (): void => {
    if (draft.trim().length === 0) return;
    if (onSend(draft)) {
      draftRef.current = '';
      setDraft('');
    }
  };
  const suggestions = useSuggestions({
    client: vm.llmClient,
    state,
    enabled: vm.llmAssist && !vm.expertMode && game.view.meta.status === 'playing',
    draft,
  });
  const preview = useMemo(() => previewClaims(state, draft), [state, draft]);
  return (
    <Composer
      draft={draft}
      onDraftChange={updateDraft}
      onSend={send}
      snippets={game.view.snippets}
      suggestions={suggestions.suggestions}
      rejectedSuggestions={suggestions.rejected}
      detailMode={vm.detailMode}
      suggestionStatus={suggestions.status}
      suggestionSource={suggestions.source}
      onDismissSuggestion={suggestions.dismiss}
      onReloadSuggestions={suggestions.reload}
      preview={preview}
      disabled={disabled}
      disabledReason={disabledReason}
      showSuggestions={!vm.expertMode}
    />
  );
}

/**
 * 聊天中心工作台呈现层（contracts §6.2）：
 * 顶栏 + 左列（文件/上下文）+ 中央 main（聊天/效果卡/输入区）+ 右列（工具区）+ 底部属性区。
 * 所有动态数据来自 vm；状态变化通过 actions 交还容器。本地只保留 UI 状态。
 */
export function Workbench({ vm, actions }: WorkbenchProps): JSX.Element {
  const phase = vm.phase;
  const game = vm.game;
  const state = game?.state ?? null;
  const view = game?.view ?? null;
  const waiting = game?.waiting ?? null;
  const ended = view?.meta.status === 'ended';
  const playing = phase === 'playing' && game !== null && view !== null && state !== null;
  const userTurnPending = game?.userTurnPending ?? false;
  const interactive = playing && waiting === null && !ended && !userTurnPending;
  const disableMotion = vm.reduceMotion || vm.quickMode;
  const result = view?.result ?? null;
  const resultOpen = Boolean(result && game?.settlement);
  const debrief = useMemo(
    () => (result && state ? buildDebrief(state, result, { detailMode: vm.detailMode }) : null),
    [result, state, vm.detailMode],
  );

  // ── 本地 UI 状态 ─────────────────────────────────────────────────────────
  const [selected, setSelected] = useState<ActionKind | null>('speak');
  const [tab, setTab] = useState<'speak' | 'tool'>('speak');
  const draftRef = useRef('');
  const [focusSlotId, setFocusSlotId] = useState<string | null>(null);
  const [locatedSlotId, setLocatedSlotId] = useState<string | null>(null);
  const [thinkTopic, setThinkTopic] = useState<'plan' | 'risk'>('plan');
  const [memorySel, setMemorySel] = useState<string[]>([]);
  const [fidelity, setFidelity] = useState<Fidelity>('verbatim');
  const [briefOpen, setBriefOpen] = useState(true);
  const [memoryOpen, setMemoryOpen] = useState(true);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [submitPending, setSubmitPending] = useState(false);
  const [undoPending, setUndoPending] = useState(false);
  const [rescueDeclined, setRescueDeclined] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);

  const seriesUnlocked = Math.min(7, Math.max(1, Math.trunc(vm.seriesUnlockedCount) || 1));
  // 入场不再自动弹短片：只保留手动入口，避免首关前叠四层内容。
  const [animationOpen, setAnimationOpen] = useState(false);
  const [animationInitial, setAnimationInitial] = useState<EpisodeViewId>(DEFAULT_EPISODE_ID);
  const [conceptOpen, setConceptOpen] = useState(vm.forcedConcept);

  // 挂载工具与规格（顺序跟随 mountedTools）。
  const mountedIds = vm.mountedTools.length > 0 ? vm.mountedTools : (game?.mountedTools ?? EMPTY_TOOL_IDS);
  const mountedEntries = useMemo(
    () =>
      mountedIds
        .map((id) => vm.toolLibrary.find((entry) => entry.id === id))
        .filter((entry): entry is WorkbenchToolEntry => entry !== undefined),
    [mountedIds, vm.toolLibrary],
  );
  const mountedToolSpecs = useMemo(
    () => mountedEntries.flatMap((entry) => (entry.spec ? [entry.spec] : [])),
    [mountedEntries],
  );

  const [toolDraft, setToolDraft] = useState<{ tool: ToolId | null; argsText: string }>(() => {
    const first = mountedToolSpecs[0] ?? null;
    return { tool: first?.id ?? null, argsText: toolExampleText(first) };
  });
  useEffect(() => {
    setToolDraft((prev) => {
      const current = prev.tool
        ? mountedToolSpecs.find((spec) => spec.id === prev.tool) ?? null
        : null;
      if (current) return prev;
      const first = mountedToolSpecs[0] ?? null;
      return { tool: first?.id ?? null, argsText: toolExampleText(first) };
    });
  }, [mountedToolSpecs]);

  useEffect(() => {
    // 目标清单是必需信息：进入运行阶段默认展开，玩家可自行收起。
    setBriefOpen(true);
  }, [phase]);

  // 进入关卡/阶段切换（准备 → 运行）时回到页面顶部，避免沿用上一屏的滚动位置。
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [phase]);

  // 新动作/等待/结果出现时，让最新效果卡进入视野；工作台按页面自然滚动，
  // 因此直接滚动到对应卡片（首次挂载不滚动）。
  const prevScrollStateRef = useRef<{
    effect: unknown;
    waiting: unknown;
    userTurnPending: boolean;
    ended: boolean;
  } | null>(null);
  useEffect(() => {
    const next = {
      effect: game?.lastEffect ?? null,
      waiting: game?.waiting ?? null,
      userTurnPending: game?.userTurnPending ?? false,
      ended: Boolean(result),
    };
    const prev = prevScrollStateRef.current;
    prevScrollStateRef.current = next;
    if (prev === null) return;
    if (
      prev.effect === next.effect &&
      prev.waiting === next.waiting &&
      prev.userTurnPending === next.userTurnPending &&
      prev.ended === next.ended
    ) {
      return;
    }
    // 结算弹层盖住页面：不要滚动背后的工作台（否则「下一关」会沿用被滚走的页面位置）。
    if (next.ended) return;
    const node = streamRef.current;
    if (!node) return;
    if (node.scrollHeight > node.clientHeight + 1) {
      node.scrollTop = node.scrollHeight;
      return;
    }
    const target = (
      node.querySelector('[data-testid="response-pending"]') ??
      node.querySelector('[data-testid="effect-window"]')
    ) as HTMLElement | null;
    target?.scrollIntoView?.({ block: 'nearest' });
  }, [game?.lastEffect, game?.waiting, game?.userTurnPending, result]);

  useEffect(() => {
    setRescueDeclined(false);
  }, [result]);

  // 等待/锁定期间取消未确认的提交/撤回提示。
  const lockReason: string | null = !playing
    ? '准备阶段不可操作。'
    : waiting !== null
      ? '等待响应中…'
      : ended
        ? '本局已经结束。'
        : userTurnPending
          ? '等对方回复后再行动。'
          : null;
  useEffect(() => {
    if (lockReason) {
      setSubmitPending(false);
      setUndoPending(false);
    }
  }, [lockReason]);

  const slots = view?.slots ?? EMPTY_SLOTS;
  const memorySelection = useMemo(
    () => memorySel.filter((id) => slots.some((slot) => slot.id === id && !slot.system)),
    [memorySel, slots],
  );
  useEffect(() => {
    setMemorySel((current) => {
      const next = current.filter((id) => slots.some((slot) => slot.id === id && !slot.system));
      return next.length === current.length ? current : next;
    });
  }, [slots]);

  const disabled = useMemo<Partial<Record<ActionKind, string>>>(() => {
    const map: Partial<Record<ActionKind, string>> = {};
    if (lockReason) {
      map.focus = lockReason;
      map.think = lockReason;
      map.speak = lockReason;
      map.tool = lockReason;
      map.memory = lockReason;
      return map;
    }
    if (!view) return map;
    const { tokensSpent, tokenLimit, attention } = view.resources;
    if (attention <= 0) map.focus = '注意力已经用完。';
    if (tokensSpent + COST.think.tokens > tokenLimit) map.think = 'token 预算不够思考。';
    if (tokensSpent + COST.speak.base > tokenLimit) map.speak = 'token 预算不够说话。';
    if (mountedToolSpecs.length > 0) {
      const minCost = Math.min(...mountedToolSpecs.map((tool) => tool.tokens));
      if (tokensSpent + minCost > tokenLimit) map.tool = 'token 预算不够调用工具。';
    }
    return map;
  }, [lockReason, mountedToolSpecs, view]);

  const memoryFull = view ? view.memory.length >= vm.level.memoryCapacity : false;
  const compressCheck = useMemo(
    () =>
      memorySelection.length > 0 && state
        ? canApply(state, {
            kind: 'memory',
            op: 'compress',
            slotIds: memorySelection,
            fidelity,
          })
        : null,
    [state, memorySelection, fidelity],
  );
  const dropCheck = useMemo(
    () =>
      memorySelection.length > 0 && state
        ? canApply(state, { kind: 'memory', op: 'drop', slotIds: memorySelection })
        : null,
    [state, memorySelection],
  );
  const compressDisabledReason =
    disabled.memory ??
    (memorySelection.length === 0
      ? null
      : compressCheck
        ? (REJECTION_TEXT[compressCheck] ?? '现在不能压缩。')
        : null);
  const dropDisabledReason =
    disabled.memory ??
    (memorySelection.length === 0
      ? null
      : dropCheck
        ? (REJECTION_TEXT[dropCheck] ?? '现在不能丢弃。')
        : null);

  const executed = useMemo(() => {
    const applied = [...(view?.events ?? [])].reverse().find((event) => event.type === 'action_applied');
    return applied && applied.type === 'action_applied' ? applied.action : null;
  }, [view?.events]);
  const stage = stageForAction(selected ?? executed);

  const evictedNow = useMemo(() => {
    if (!view) return [];
    const step = view.meta.step;
    return view.events.flatMap((event) =>
      event.type === 'slot_evicted' && event.step === step
        ? [{ id: event.slotId, title: event.title, lostFacts: event.lostFacts }]
        : [],
    );
  }, [view]);

  const focusSlot = slots.find((slot) => slot.id === focusSlotId) ?? null;
  const highlightSlotId =
    locatedSlotId ?? (selected === 'focus' ? focusSlotId : null);

  useEffect(() => {
    if (!locatedSlotId) return;
    const escaped = locatedSlotId.replace(/["\\]/g, '\\$&');
    const target = rootRef.current?.querySelector<HTMLElement>(`[data-slot-id="${escaped}"]`);
    target?.scrollIntoView?.({ block: 'nearest' });
  }, [locatedSlotId]);

  // 等待结束后把焦点还给当前编辑器的首个控件（说话=输入框 / 思考=主题 / 工具=参数）。
  const prevWaitingRef = useRef<boolean>(false);
  useEffect(() => {
    const wasWaiting = prevWaitingRef.current;
    const nowWaiting = waiting !== null;
    prevWaitingRef.current = nowWaiting;
    if (!wasWaiting || nowWaiting || !interactive) return;
    const root = rootRef.current;
    const target = (() => {
      if (!root) return null;
      if (selected === 'speak') {
        return root.querySelector<HTMLElement>('#composer-input');
      }
      if (selected === 'tool') {
        return root.querySelector<HTMLElement>('[data-focus-target="tool-args"]');
      }
      if (selected === 'think') {
        return root.querySelector<HTMLElement>('[data-focus-target="think-topic"]');
      }
      if (selected === 'focus') {
        return (
          root.querySelector<HTMLElement>('[data-focus-target="focus-slot-select"]') ??
          root.querySelector<HTMLElement>('[data-focus-target="focus-execute"]')
        );
      }
      if (selected === 'memory') {
        return editorRef.current?.querySelector<HTMLElement>('input, select, button') ?? null;
      }
      return null;
    })();
    // 不触发页面滚动：滚动位置由上面的效果卡滚动逻辑负责，避免焦点把新效果卡顶出视野。
    target?.focus({ preventScroll: true });
  }, [interactive, selected, waiting]);

  // ── 派生展示数据 ─────────────────────────────────────────────────────────
  const capabilityLabel =
    vm.level.capabilityLabel ??
    (vm.level.capability ? `能力测试：${vm.level.capability.label}` : null);
  const playedRound = vm.sandbox ? Math.max(1, vm.sandbox.round + 1) : 0;
  const sandboxTopNote = vm.sandbox
    ? `第 ${playedRound} 轮 · 累计 ${vm.sandbox.runScore} · 历史最高 ${vm.sandbox.best}`
    : null;
  const sandboxResultNote =
    vm.sandbox && result
      ? `第 ${playedRound} 轮 · 本轮 ${result.total} · 累计 ${
          vm.sandbox.runScore + result.total
        } · 历史最高 ${vm.sandbox.best}`
      : sandboxTopNote;
  const previousHabitView = useMemo(() => {
    if (!vm.previousHabit || !result || !state) return null;
    const habit = habitById(vm.previousHabit.id);
    if (!habit) return null;
    return {
      label: habit.label,
      promise: habit.promise,
      achieved: checkHabit(vm.previousHabit.id, state, result),
    };
  }, [result, state, vm.previousHabit]);
  const conceptToolLabels = vm.toolLibrary
    .filter((entry) => entry.supported)
    .map((entry) => entry.label);
  const refundPreview = useMemo(() => {
    if (!state) return 0;
    const snapshot = state.undo.snapshot;
    if (!snapshot) return 0;
    const delta = state.resources.tokensSpent - snapshot.resources.tokensSpent;
    return Math.max(0, Math.floor(delta / 2));
  }, [state]);
  const budgetText =
    view && state
      ? `步数 ${view.meta.step}/${view.meta.maxSteps} · token ${view.resources.tokensSpent}/${view.resources.tokenLimit} · 上下文 ${view.slots.length}/${state.context.capacity}`
      : null;
  const efficiencyText = (() => {
    if (!game?.lastEffect?.output) return null;
    const tokenRow = game.lastEffect.rows.find((row) => row.id === 'resource:tokensSpent');
    const delta = tokenRow?.delta ?? 0;
    if (delta <= 0) return null;
    const value = Math.round((game.lastEffect.output.asserted.length / delta) * 100);
    return `每 100 token 换到 ${value} 条断言`;
  })();
  const coach = useMemo(
    () => (game?.lastBefore && state ? buildCoach(game.lastBefore, state) : null),
    [game?.lastBefore, state],
  );

  // ── 交互回调 ─────────────────────────────────────────────────────────────
  const selectAction = (kind: ActionKind): void => {
    if (!interactive) return;
    setSelected(kind);
    if (kind === 'speak') setTab('speak');
    if (kind === 'tool') setTab('tool');
  };

  const pickSlotForFocus = (slotId: string): void => {
    if (!interactive) return;
    setLocatedSlotId(null);
    setSelected('focus');
    setFocusSlotId(slotId);
  };

  const handleFileAction = (file: FileCardView): void => {
    if (!interactive) return;
    const action = file.action;
    if (action.kind === 'read_file') {
      setSelected('tool');
      setTab('tool');
      setToolDraft({ tool: action.toolId, argsText: action.argsText });
      return;
    }
    if (action.kind === 'focus_slot') {
      setLocatedSlotId(null);
      setSelected('focus');
      setFocusSlotId(action.slotId);
      return;
    }
    if (action.kind === 'locate_slot') {
      setLocatedSlotId(action.slotId);
    }
  };

  const handleCallTool = (entry: WorkbenchToolEntry): void => {
    if (!interactive || !entry.spec) return;
    setSelected('tool');
    setTab('tool');
    setToolDraft({ tool: entry.id, argsText: toolExampleText(entry.spec) });
  };

  const handleViewChunk = (chunkId: string): void => {
    if (!interactive || !mountedIds.includes('view_chunk')) return;
    actions.onAction({
      kind: 'tool',
      tool: 'view_chunk',
      argsText: JSON.stringify({ chunkId }),
    });
  };

  const handleToolChange = (id: ToolId): void => {
    const spec = mountedToolSpecs.find((item) => item.id === id) ?? null;
    setToolDraft({ tool: id, argsText: toolExampleText(spec) });
  };

  const handleSendDraft = (text: string): boolean => {
    if (!interactive || disabled.speak !== undefined) return false;
    if (text.trim().length === 0) return false;
    return actions.onAction({ kind: 'speak', text });
  };

  const executeThink = (): void => {
    if (!interactive || disabled.think !== undefined) return;
    actions.onAction({ kind: 'think', target: { topic: thinkTopic } });
  };

  const executeFocus = (): void => {
    if (!interactive || disabled.focus !== undefined || !focusSlotId) return;
    actions.onAction({ kind: 'focus', slotId: focusSlotId });
  };

  const executeTool = (): void => {
    if (!interactive || disabled.tool !== undefined) return;
    if (!toolDraft.tool) return;
    if (!mountedToolSpecs.some((spec) => spec.id === toolDraft.tool)) return;
    actions.onAction({
      kind: 'tool',
      tool: toolDraft.tool,
      argsText: toolDraft.argsText,
    });
  };

  const toggleMemory = (slotId: string): void => {
    const slot = slots.find((item) => item.id === slotId);
    if (!slot || slot.system) return;
    setMemorySel((current) => {
      const valid = current.filter((id) => slots.some((item) => item.id === id && !item.system));
      return valid.includes(slotId)
        ? valid.filter((id) => id !== slotId)
        : [...valid, slotId].slice(0, 3);
    });
  };

  const executeMemoryCompress = (): void => {
    if (!interactive || disabled.memory !== undefined) return;
    if (memorySelection.length === 0 || memoryFull) return;
    if (compressDisabledReason !== null) return;
    const accepted = actions.onAction({
      kind: 'memory',
      op: 'compress',
      slotIds: memorySelection,
      fidelity,
    });
    if (accepted) setMemorySel([]);
  };

  const dropMemory = (): void => {
    if (!interactive || disabled.memory !== undefined) return;
    if (memorySelection.length === 0) return;
    if (dropDisabledReason !== null) return;
    const accepted = actions.onAction({
      kind: 'memory',
      op: 'drop',
      slotIds: memorySelection,
    });
    if (accepted) setMemorySel([]);
  };

  const runCoachAction = (action: CoachAction): void => {
    if (!interactive) return;
    if (action.kind === 'tab') {
      setTab(action.tab);
      setSelected(action.tab);
      return;
    }
    if (action.kind === 'tool') {
      setSelected('tool');
      setTab('tool');
      const entry = vm.toolLibrary.find((item) => item.id === action.tool);
      if (entry?.spec) {
        // 教练只负责把玩家带到正确的编辑器；参数必须由玩家自己填写。
        setToolDraft({ tool: entry.id, argsText: toolExampleText(entry.spec) });
      }
      return;
    }
    if (action.kind === 'memory') {
      setSelected('memory');
      setMemorySel(action.slotIds.filter((id) => slots.some((slot) => slot.id === id && !slot.system)));
      setFidelity(action.fidelity ?? 'summary');
      return;
    }
    if (action.kind === 'speak') {
      setSelected('speak');
      setTab('speak');
    } else if (action.kind === 'focus') {
      setSelected('focus');
      setFocusSlotId(action.slotId);
    } else if (action.kind === 'think') {
      setSelected('think');
      if ('topic' in action.target) setThinkTopic(action.target.topic);
    }
  };

  const requestSubmit = (): void => {
    if (!interactive) return;
    if (submitPending) {
      confirmSubmit();
      return;
    }
    setSubmitPending(true);
  };

  const confirmSubmit = (): void => {
    if (!interactive) return;
    setSubmitPending(false);
    actions.onAction({ kind: 'submit' });
  };

  const requestUndo = (): void => {
    if (!interactive || !game || !game.undoCheck.ok) return;
    setUndoPending(true);
  };

  const confirmUndo = (): void => {
    if (!interactive) return;
    setUndoPending(false);
    actions.onUndo();
  };

  const openGameAnimation = (): void => {
    const recommended = nextRecommendedEpisodeId(seriesUnlocked, hasSeenEpisode);
    setAnimationInitial(recommended ?? DEFAULT_EPISODE_ID);
    setHelpOpen(false);
    setConceptOpen(false);
    setAnimationOpen(true);
  };

  const closeGameAnimation = (viewedEpisodeId: EpisodeViewId, completed = false): void => {
    setAnimationOpen(false);
    if (completed) {
      if (viewedEpisodeId === APP_EPISODE_ID) markGameAnimationSeen();
      else markEpisodeSeen(viewedEpisodeId);
      actions.onAnimationSeen();
    }
  };

  // 帮助打开时全局键盘停用；这里只保留 ? 关闭（Esc 由 ModalDialog 处理）。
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

  useKeyboard({
    enabled: !conceptOpen && !helpOpen && !animationOpen && !resultOpen,
    canSelect: (kind) => interactive && disabled[kind] === undefined,
    onSelect: selectAction,
    onTab: (nextTab) => {
      if (!interactive) return;
      setTab(nextTab);
      setSelected(nextTab);
    },
    onToggleDetail: actions.onToggleDetail,
    onUndo: requestUndo,
    onExecute: () => {
      if (selected === 'think') executeThink();
      else if (selected === 'memory') executeMemoryCompress();
      else if (selected === 'focus') executeFocus();
      else if (selected === 'tool') executeTool();
    },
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
      if (submitPending) {
        setSubmitPending(false);
        return;
      }
      setSelected(null);
    },
    onTimeline: () => {
      setTimelineOpen(true);
      footerRef.current?.focus();
    },
  });

  // ── 编辑器 ───────────────────────────────────────────────────────────────
  const renderEditor = (): JSX.Element => {
    if (!playing || !game || !view) return <></>;
    if (selected === null) {
      return (
        <p className="editor__empty" data-testid="editor-empty">
          从 5 个动作里选一个开始（1–5）：聚焦观察 / 思考 / 说话 / 调用工具 / 记忆整理。
        </p>
      );
    }
    if (selected === 'speak' || selected === 'tool') {
      return (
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
                disabled: lockReason !== null,
                label: (
                  <>
                    说话 <span className="mono-label">Alt+1</span>
                  </>
                ),
              },
              {
                id: 'tool',
                testId: 'tab-tool',
                className: `tab${tab === 'tool' ? ' is-active' : ''}`,
                disabled: lockReason !== null,
                label: (
                  <>
                    工具 JSON <span className="mono-label">Alt+2</span>
                  </>
                ),
              },
            ]}
            selected={tab}
            onSelect={(nextTab) => {
              if (lockReason !== null) return;
              setTab(nextTab);
              setSelected(nextTab);
            }}
          />
          {vm.habitReminder ? (
            <p className="habit-reminder" data-testid="habit-reminder">
              承诺：{vm.habitReminder.promise}
            </p>
          ) : null}
          <div
            className="wb-input-panel"
            id="input-tab-panel"
            role="tabpanel"
            aria-labelledby={`input-tab-${tab}`}
            data-testid="input-panel"
          >
            {tab === 'speak' ? (
              <SpeakEngineEditor
                vm={vm}
                game={game}
                draftRef={draftRef}
                onSend={handleSendDraft}
                disabled={disabled.speak !== undefined}
                disabledReason={disabled.speak ?? null}
              />
            ) : (
              <ToolJsonEditor
                tools={mountedToolSpecs}
                toolId={toolDraft.tool}
                onToolChange={handleToolChange}
                argsText={toolDraft.argsText}
                onArgsTextChange={(text) => setToolDraft((current) => ({ ...current, argsText: text }))}
                onExecute={executeTool}
                history={state.toolLog}
                disabled={disabled.tool !== undefined}
                disabledReason={disabled.tool ?? null}
              />
            )}
          </div>
        </>
      );
    }
    if (selected === 'focus') {
      return (
        <div className="editor" data-testid="focus-editor">
          <label className="editor__row">
            <span className="mono-label">聚焦槽位</span>
            <select
              data-testid="focus-slot-select"
              data-focus-target="focus-slot-select"
              value={focusSlotId ?? ''}
              disabled={disabled.focus !== undefined}
              onChange={(event) => setFocusSlotId(event.target.value || null)}
            >
              <option value="">选择一个槽位…</option>
              {slots.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {slot.title}
                  {slot.system ? '（系统）' : ''}
                </option>
              ))}
            </select>
          </label>
          <p className="editor__hint" data-testid="focus-selected">
            {focusSlot
              ? `已选槽位：${focusSlot.title}`
              : '点击左列槽卡或文件卡带入，或在上面选择槽位。'}
          </p>
          {disabled.focus ? (
            <p className="editor__hint" role="status" data-testid="focus-disabled-reason">
              {disabled.focus}
            </p>
          ) : null}
          <div className="editor__actions">
            <button
              type="button"
              className="btn btn--primary"
              data-testid="focus-execute"
              data-focus-target="focus-execute"
              disabled={!focusSlot || disabled.focus !== undefined}
              title={disabled.focus ?? undefined}
              onClick={executeFocus}
            >
              执行聚焦
            </button>
          </div>
        </div>
      );
    }
    if (selected === 'think') {
      return (
        <div className="editor" data-testid="think-editor">
          <label className="editor__row">
            <span className="mono-label">想什么</span>
            <select
              data-testid="think-topic"
              data-focus-target="think-topic"
              value={thinkTopic}
              disabled={disabled.think !== undefined}
              onChange={(event) => setThinkTopic(event.target.value as 'risk' | 'plan')}
            >
              <option value="plan">梳理接下来的计划</option>
              <option value="risk">评估这次交付的风险</option>
            </select>
          </label>
          <p className="editor__hint">
            思考花 25 token、1 步：提升把握度（计入满意度质量项）；选「评估风险」还会降风险并揭示来源信任档位。
          </p>
          {disabled.think ? (
            <p className="editor__hint" role="status" data-testid="think-disabled-reason">
              {disabled.think}
            </p>
          ) : null}
          <div className="editor__actions">
            <button
              type="button"
              className="btn btn--primary"
              data-testid="execute-think"
              disabled={disabled.think !== undefined}
              title={disabled.think ?? undefined}
              onClick={executeThink}
            >
              执行思考
            </button>
          </div>
        </div>
      );
    }
    return (
      <MemoryEditor
        slots={slots}
        selection={memorySelection}
        fidelity={fidelity}
        memoryFull={memoryFull}
        locked={lockReason !== null}
        disabledReason={disabled.memory ?? null}
        compressDisabledReason={compressDisabledReason}
        dropDisabledReason={dropDisabledReason}
        onToggle={toggleMemory}
        onFidelity={setFidelity}
        onCompress={executeMemoryCompress}
        onDrop={dropMemory}
      />
    );
  };

  // ── 渲染 ─────────────────────────────────────────────────────────────────
  const submitDisabled = !interactive;
  const centerSlots = playing ? slots : (vm.prep?.initialSlots ?? EMPTY_SLOTS);
  const contextCapacity = playing
    ? (state?.context.capacity ?? 0)
    : (vm.prep?.dynamicCapacity ?? 0);
  // 运行阶段简报放在左列底部，让上下文槽位与文件区优先占据首屏；准备阶段简报在中央。
  const briefDrawer = briefOpen ? (
    <div className="wb-brief" data-testid={phase === 'prep' ? 'prep-brief' : 'brief-drawer'}>
      <BriefPanel
        brief={vm.level.brief}
        objectives={playing && view ? view.objectives : (vm.prep?.objectives ?? [])}
      />
    </div>
  ) : null;

  return (
    <div
      ref={rootRef}
      className="game-layout workbench"
      data-testid="workbench"
      data-phase={phase}
      data-reduce-motion={disableMotion ? 'true' : 'false'}
    >
      <header className="topbar wb-topbar" data-testid="workbench-topbar">
        <button
          type="button"
          className="btn btn--ghost"
          data-testid="exit-button"
          aria-label="退出任务"
          onClick={actions.onExitGame}
        >
          退出
        </button>
        <span className="topbar__level">
          <span className="topbar__code mono-label" data-testid="mission-code">
            {vm.level.missionCode}
          </span>
          <span className="topbar__title">{vm.level.title}</span>
          <span className="topbar__sub">{vm.level.subtitle}</span>
          {vm.modeLabel ? (
            <span className="mode-label" data-testid="mode-label">
              {vm.modeLabel}
            </span>
          ) : null}
          {capabilityLabel ? (
            <span className="capability-label mono-label" data-testid="capability-label">
              {capabilityLabel}
            </span>
          ) : null}
          {sandboxTopNote ? (
            <span className="sandbox-note mono-label" data-testid="sandbox-note">
              {sandboxTopNote}
            </span>
          ) : null}
        </span>
        <span className="topbar__spacer" />
        <span
          className="user-link-indicator mono-label"
          data-testid="user-link-indicator"
          role="status"
          aria-label="用户链路已连接"
        >
          <span className="user-link-indicator__dot" aria-hidden="true" />
          USER LINK
        </span>
        <button
          type="button"
          className="btn btn--ghost"
          aria-pressed={vm.detailMode}
          title="详细模式（Alt+D）"
          data-testid="detail-toggle"
          onClick={actions.onToggleDetail}
        >
          详细{vm.detailMode ? ' ✓' : ''}
        </button>
        {actions.onToggleQuick ? (
          <button
            type="button"
            className="btn btn--ghost"
            aria-pressed={vm.quickMode}
            title="快速模式：跳过引导并缩短等待"
            data-testid="quick-toggle"
            onClick={actions.onToggleQuick}
          >
            快速{vm.quickMode ? ' ✓' : ''}
          </button>
        ) : null}
        <UndoButton
          check={game ? game.undoCheck : { ok: false, reason: 'no_snapshot' }}
          refundPreview={refundPreview}
          step={view?.meta.step ?? 0}
          undoInfo={game?.undoInfo ?? null}
          pending={undoPending}
          lockedReason={game ? lockReason : '准备阶段不可撤回。'}
          onRequest={requestUndo}
          onCancel={() => setUndoPending(false)}
          onConfirm={confirmUndo}
        />
        <button
          type="button"
          className="btn btn--ghost"
          aria-label="快捷键"
          data-testid="help-button"
          onClick={() => setHelpOpen((open) => !open)}
        >
          ?
        </button>
        {submitPending ? (
          <>
            <span className="topbar__hint" data-testid="submit-hint">
              再按一次提交（s 或 Enter）
            </span>
            <button
              type="button"
              className="btn btn--primary"
              data-testid="confirm-submit"
              onClick={confirmSubmit}
            >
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
            data-testid="submit-button"
            disabled={submitDisabled}
            title={submitDisabled ? (lockReason ?? '准备阶段不可提交。') : undefined}
            onClick={requestSubmit}
          >
            提交 ▸
          </button>
        )}
      </header>

      <aside className="wb-left" aria-label="文件与上下文" data-testid="workbench-left">
        <div className="wb-context">
          <SlotGrid
            slots={centerSlots}
            capacity={contextCapacity}
            onFocus={pickSlotForFocus}
            evicted={evictedNow}
            mountedTools={mountedEntries.map((entry) => ({ id: entry.id, label: entry.label }))}
            usage={{ used: vm.player.contextUsed, capacity: vm.player.contextCapacity }}
            selectedSlotId={highlightSlotId}
            locked={!interactive}
          />
          <section className="panel wb-memory" data-testid="memory-panel" aria-label="记忆便签">
            <header className="panel__head">
              <button
                type="button"
                className="btn btn--tiny btn--ghost"
                data-testid="memory-toggle"
                aria-expanded={memoryOpen}
                onClick={() => setMemoryOpen((open) => !open)}
              >
                {memoryOpen ? '收起记忆便签' : '展开记忆便签'}
              </button>
              <span className="panel__count">
                {view ? view.memory.length : 0}/{vm.level.memoryCapacity}
              </span>
            </header>
            {memoryOpen ? (
              <MemoryPanel
                notes={playing && view ? view.memory : []}
                capacity={vm.level.memoryCapacity}
              />
            ) : null}
          </section>
        </div>
        <FilePanel files={vm.files} interactive={interactive} onFileAction={handleFileAction} />
        {phase === 'playing' ? briefDrawer : null}
      </aside>

      <main className="wb-center" data-testid="workbench-center">
        <div className="wb-center__bar">
          <div className="wb-pipeline" data-testid="pipeline-rail">
            <PipelineRail stage={stage} />
          </div>
          <div className="wb-center__tools">
            <button
              type="button"
              className="btn btn--tiny btn--ghost"
              data-testid="brief-toggle"
              aria-expanded={briefOpen}
              onClick={() => setBriefOpen((open) => !open)}
            >
              {briefOpen ? '收起简报' : '任务简报'}
            </button>
            <button
              type="button"
              className="btn btn--tiny btn--ghost"
              disabled={animationOpen || helpOpen || resultOpen}
              onClick={() => setConceptOpen(true)}
            >
              概念
            </button>
            <button
              type="button"
              className="btn btn--tiny btn--ghost"
              data-testid="open-game-animation"
              disabled={animationOpen || helpOpen || conceptOpen || resultOpen}
              onClick={openGameAnimation}
            >
              推理动画
            </button>
          </div>
        </div>

        {phase === 'prep' ? briefDrawer : null}

        {playing && game && view ? (
          <>
            <div className="wb-stream" ref={streamRef}>
              <ChatPanel transcript={view.transcript} userTurnPending={game.userTurnPending} />
              {waiting ? <ResponsePending waiting={waiting} disableMotion={disableMotion} /> : null}
              <CurveballBanner warned={view.curveball.warned} />
              <BadgeStrip badges={view.badges} />
              <EffectWindow
                report={game.lastEffect}
                detailMode={vm.detailMode}
                reducedMotion={disableMotion}
                undoInfo={game.undoInfo}
                budgetText={budgetText}
                efficiencyText={efficiencyText}
                coach={coach}
                onCoach={runCoachAction}
                quickMode={vm.quickMode}
              />
            </div>
            <div className="wb-input-dock" data-testid="input-dock">
              <div className="wb-dock-resources" aria-label="本局资源">
                <ResourceBar
                  resources={view.resources}
                  step={view.meta.step}
                  maxSteps={view.meta.maxSteps}
                />
              </div>
              <ActionDeck selected={selected} disabled={disabled} onSelect={selectAction} />
              <div
                className="wb-editor"
                ref={editorRef}
                role="tabpanel"
                id="action-tab-panel"
                aria-labelledby={selected ? `action-tab-${selected}` : undefined}
              >
                {renderEditor()}
              </div>
            </div>
          </>
        ) : (
          <section className="wb-prep" data-testid="prep-phase">
            <div className="wb-prep__hint panel" data-testid="prep-hint">
              <h3 className="mono-label">PREP // 准备阶段</h3>
              <p>
                在右侧工具区勾选要挂载的工具（每件占 1 格上下文），确认后点击「开始任务」。挂载在本次尝试内固定；重试可重新挂载。
              </p>
              <p className="mono-label">准备阶段不消耗 Token，也不能读取/聚焦正文或发送消息。</p>
            </div>
            <ChatPanel transcript={[]} userTurnPending={false} />
            <div className="wb-prep-locked" data-testid="prep-locked-input" role="status">
              准备阶段：开始任务后才能输入与执行动作。
            </div>
          </section>
        )}
      </main>

      <aside className="wb-right" aria-label="工具" data-testid="tools-panel">
        <ToolsPanel
          vm={vm}
          interactive={interactive}
          onToggleMount={actions.onToggleMount}
          onStartMission={actions.onStartMission}
          onCallTool={handleCallTool}
          onViewChunk={handleViewChunk}
        />
      </aside>

      <AttributeBar
        player={vm.player}
        game={game}
        footerRef={footerRef}
        timelineOpen={timelineOpen}
        onToggleTimeline={() => setTimelineOpen((open) => !open)}
      />

      <div className="viewport-warning" data-testid="viewport-warning">
        这个界面需要 ≥1024px 的窗口宽度；请把窗口放宽。
      </div>

      {game ? <RejectionToast rejection={game.rejection} /> : null}
      {helpOpen ? <ShortcutHelp onClose={() => setHelpOpen(false)} /> : null}
      {conceptOpen ? (
        <ConceptCard
          card={vm.level.conceptCard}
          missionCode={vm.level.missionCode}
          toolLabels={conceptToolLabels}
          onClose={() => {
            setConceptOpen(false);
          }}
          onSeen={actions.onConceptSeen}
        />
      ) : null}
      {animationOpen ? (
        <Suspense
          fallback={
            <div className="overlay" role="status" aria-live="polite">
              <p className="mono-label">正在加载推理动画…</p>
            </div>
          }
        >
          <GameAnimationModal
            unlockedCount={seriesUnlocked}
            initialEpisodeId={animationInitial}
            onClose={closeGameAnimation}
            reduced={vm.reduceMotion}
          />
        </Suspense>
      ) : null}
      {result && debrief && game?.settlement ? (
        <ResultOverlay
          result={result}
          debrief={debrief}
          notes={vm.level.debriefNotes}
          nextLevelId={vm.nextLevelId}
          nextLevelLabel={vm.nextLevelLabel}
          sandboxNote={sandboxResultNote}
          hasViolations={state ? state.violations.length > 0 : false}
          previousHabit={previousHabitView}
          committedHabitId={vm.committedHabitId}
          showHabitCommit={vm.showHabitCommit}
          reduceMotion={vm.reduceMotion}
          onCommitHabit={actions.onCommitHabit}
          onRetry={actions.onResultRetry}
          rescueAvailable={game.rescueAvailable && !rescueDeclined}
          onRescue={actions.onResultRescue}
          onDeclineRescue={() => {
            setRescueDeclined(true);
            actions.onResultDeclineRescue();
          }}
          onNext={vm.nextLevelId !== null ? actions.onResultNext : undefined}
          onExit={actions.onResultExit}
          settlement={game.settlement}
          capabilityLabel={capabilityLabel}
        />
      ) : null}
    </div>
  );
}
