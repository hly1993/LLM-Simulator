import { useEffect, useMemo, useRef, useState } from 'react';
import { COST } from '../../engine/constants';
import type {
  ActionKind,
  Fidelity,
  GameState,
  LevelDefinition,
  LevelResult,
  StaticLevelId,
} from '../../engine/types';
import { ActionDeck } from '../components/ActionDeck';
import { BriefPanel } from '../components/BriefPanel';
import { EventTimeline } from '../components/EventTimeline';
import { MemoryEditor } from '../components/MemoryEditor';
import { MemoryPanel } from '../components/MemoryPanel';
import { PipelineRail } from '../components/PipelineRail';
import { RejectionToast } from '../components/RejectionToast';
import { ResourceBar } from '../components/ResourceBar';
import { ResultOverlay } from '../components/ResultOverlay';
import { ShortcutHelp } from '../components/ShortcutHelp';
import { SlotGrid } from '../components/SlotGrid';
import { SpeakEditor } from '../components/SpeakEditor';
import { ToolEditor, type ToolDraft } from '../components/ToolEditor';
import { useGame } from '../hooks/useGame';
import { useKeyboard } from '../hooks/useKeyboard';
import { stageForAction } from '../pipelineStage';

export interface SandboxInfo {
  round: number;
  runScore: number;
  best: number;
  status: 'active' | 'ended';
}

export interface GameScreenProps {
  level: LevelDefinition;
  onExit: () => void;
  onResult: (result: LevelResult) => void;
  onNext?: () => void;
  onRetry?: () => void;
  nextLevelLabel?: string;
  nextLevelId?: StaticLevelId | 'sandbox' | null;
  initialState?: GameState;
  onStateChange?: (state: GameState) => void;
  sandbox?: SandboxInfo | null;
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

/** 游戏屏：左管线 / 中控制台 / 右简报 / 底时间线。 */
export function GameScreen(props: GameScreenProps): JSX.Element {
  const {
    level,
    onExit,
    onResult,
    onNext,
    onRetry,
    nextLevelLabel,
    nextLevelId = null,
    initialState,
    onStateChange,
    sandbox = null,
  } = props;

  const game = useGame(level, initialState);
  const { view } = game;

  const [selected, setSelected] = useState<ActionKind | null>(null);
  const [speakSel, setSpeakSel] = useState<Record<string, string>>({});
  const [thinkTopic, setThinkTopic] = useState<'risk' | 'plan'>('plan');
  const [toolDraft, setToolDraft] = useState<ToolDraft>({
    tool: level.tools[0]?.id ?? null,
    args: {},
  });
  const [memorySel, setMemorySel] = useState<string[]>([]);
  const [fidelity, setFidelity] = useState<Fidelity>('verbatim');
  const [helpOpen, setHelpOpen] = useState(false);
  const [submitPending, setSubmitPending] = useState(false);
  const compact = useCompactLayout();
  const footerRef = useRef<HTMLElement>(null);

  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  useEffect(() => {
    onStateChangeRef.current?.(game.state);
  }, [game.state]);

  useEffect(() => {
    if (view.result) onResultRef.current(view.result);
  }, [view.result]);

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
    const { tokensSpent, tokenBudget, attention } = view.resources;
    if (attention <= 0) map.focus = '注意力已经用完。';
    if (tokensSpent + COST.think.tokens > tokenBudget) map.think = 'token 预算不够思考。';
    if (tokensSpent + COST.speak.base > tokenBudget) map.speak = 'token 预算不够说话。';
    const toolCost = level.tools.length > 0 ? Math.min(...level.tools.map((t) => t.tokens)) : 0;
    if (tokensSpent + toolCost > tokenBudget) map.tool = 'token 预算不够调用工具。';
    return map;
  }, [ended, level.tools, view.resources]);

  const act = game.act;

  const execute = (): void => {
    if (!selected || ended || disabled[selected]) return;
    switch (selected) {
      case 'think':
        act({ kind: 'think', target: { topic: thinkTopic } });
        break;
      case 'speak':
        if (Object.keys(speakSel).length > 0) act({ kind: 'speak', groups: speakSel });
        break;
      case 'tool':
        if (toolDraft.tool) act({ kind: 'tool', tool: toolDraft.tool, args: toolDraft.args });
        break;
      case 'memory':
        if (memorySel.length > 0 && !memoryFull) {
          act({ kind: 'memory', op: 'compress', slotIds: memorySel, fidelity });
        }
        break;
      default:
        break;
    }
  };

  const confirmSubmit = (): void => {
    setSubmitPending(false);
    act({ kind: 'submit' });
  };

  const requestSubmit = (): void => {
    if (submitPending) confirmSubmit();
    else setSubmitPending(true);
  };

  const retry = (): void => {
    setSelected(null);
    setSpeakSel({});
    setMemorySel([]);
    setSubmitPending(false);
    if (onRetry) onRetry();
    else game.reset();
  };

  useKeyboard({
    enabled: view.result === null,
    canSelect: (kind) => disabled[kind] === undefined,
    onSelect: (kind) => setSelected(kind),
    onExecute: execute,
    onSubmit: requestSubmit,
    onToggleHelp: () => setHelpOpen((open) => !open),
    onEscape: () => {
      if (helpOpen) {
        setHelpOpen(false);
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
    setMemorySel((current) =>
      current.includes(slotId) ? current.filter((id) => id !== slotId) : [...current, slotId].slice(0, 3),
    );
  };

  const dropMemory = (): void => {
    if (memorySel.length === 0) return;
    act({ kind: 'memory', op: 'drop', slotIds: memorySel });
    setMemorySel([]);
  };

  let editor: JSX.Element;
  switch (selected) {
    case 'speak':
      editor = (
        <SpeakEditor
          groups={view.phraseGroups}
          selection={speakSel}
          onChange={(groupId, optionId) =>
            setSpeakSel((current) => ({ ...current, [groupId]: optionId }))
          }
          onSubmit={execute}
        />
      );
      break;
    case 'tool':
      editor = (
        <ToolEditor
          tools={view.tools}
          draft={toolDraft}
          onChange={setToolDraft}
          onSubmit={execute}
        />
      );
      break;
    case 'memory':
      editor = (
        <MemoryEditor
          slots={view.slots}
          selection={memorySel}
          fidelity={fidelity}
          memoryFull={memoryFull}
          onToggle={toggleMemory}
          onFidelity={setFidelity}
          onCompress={execute}
          onDrop={dropMemory}
        />
      );
      break;
    case 'think':
      editor = (
        <div className="editor">
          <label className="editor__row">
            <span className="mono-label">想什么</span>
            <select
              value={thinkTopic}
              onChange={(event) => setThinkTopic(event.target.value as 'risk' | 'plan')}
            >
              <option value="plan">梳理接下来的计划</option>
              <option value="risk">评估这次交付的风险</option>
            </select>
          </label>
          <p className="editor__hint">思考花 25 token、1 步，换 +把握度，不会凭空产生事实。</p>
          <div className="editor__actions">
            <button type="button" className="btn btn--primary" onClick={execute}>
              执行思考
            </button>
          </div>
        </div>
      );
      break;
    case 'focus':
      editor = (
        <p className="editor__empty">
          点击上下文窗口里的任意槽卡片（或把焦点放到卡片上按 Enter）即可聚焦：揭示全文、来源与信任档位。
        </p>
      );
      break;
    default:
      editor = <p className="editor__empty">按 1–5（或点上方动作卡）选择这一回合要做的事。</p>;
  }

  // run 在通关时会立刻 +1 轮，所以「刚打完的那一轮」要按状态回推。
  const playedRound = sandbox
    ? sandbox.status === 'active'
      ? Math.max(1, sandbox.round)
      : sandbox.round + 1
    : 0;
  const sandboxNote = sandbox
    ? `第 ${playedRound} 轮 · 本次总分 ${sandbox.runScore} · 历史最高 ${sandbox.best}`
    : null;

  return (
    <div className={`game-layout${compact ? ' game-layout--compact' : ''}`}>
      <header className="topbar">
        <span className="mono-label topbar__brand">AGENT INTERNALS</span>
        <span className="topbar__level">
          <span className="topbar__title">{view.meta.title}</span>
          <span className="topbar__sub">{view.meta.subtitle}</span>
        </span>
        <span className="mono-label topbar__step">
          步骤 {view.meta.step}/{view.meta.maxSteps}
        </span>
        <span className="topbar__spacer" />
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
            disabled={ended}
          >
            提交 ▸
          </button>
        )}
      </header>

      <section className="col-pipeline" data-testid="pipeline-rail">
        <span className="mono-label">运行时管线</span>
        <PipelineRail stage={stage} />
        <p className="col-note">你选的动作会点亮它经过的那一段。</p>
      </section>

      <section className="col-console" data-testid="console">
        <SlotGrid
          slots={view.slots}
          capacity={level.capacity}
          onFocus={(id) => act({ kind: 'focus', slotId: id })}
          evicted={evictedNow}
        />
        <div className="deck-wrap">
          <ActionDeck selected={selected} disabled={disabled} onSelect={setSelected} />
          <div className="console__editor">{editor}</div>
        </div>
        <p className="tutorial mono-label" data-testid="tutorial-hint">
          提示：先用「聚焦」看清上下文，再「说话」——上下文里没有的东西说了就是幻觉。
        </p>
      </section>

      <aside className="col-brief">
        <BriefPanel brief={view.brief} objectives={view.objectives} />
        <MemoryPanel notes={view.memory} capacity={level.memoryCapacity} />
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
      {view.result ? (
        <ResultOverlay
          result={view.result}
          nextLevelId={nextLevelId}
          nextLevelLabel={nextLevelLabel}
          sandboxNote={sandboxNote}
          onRetry={retry}
          onNext={onNext}
          onExit={onExit}
        />
      ) : null}
    </div>
  );
}
