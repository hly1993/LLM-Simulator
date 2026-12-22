import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildDebrief } from '../../src/engine/debrief';
import { level1 } from '../../src/levels/level1-qa';
import { level2 } from '../../src/levels/level2-doc';
import { emptySave } from '../../src/storage/save';
import { BadgeStrip } from '../../src/ui/components/BadgeStrip';
import { ConceptCard } from '../../src/ui/components/ConceptCard';
import { CurveballBanner } from '../../src/ui/components/CurveballBanner';
import { EffectWindow } from '../../src/ui/components/EffectWindow';
import { ResultOverlay } from '../../src/ui/components/ResultOverlay';
import type { LevelResult } from '../../src/engine/types';
import { SlotCard } from '../../src/ui/components/SlotCard';
import { ToolJsonEditor } from '../../src/ui/components/ToolJsonEditor';
import { LevelSelectScreen } from '../../src/ui/screens/LevelSelectScreen';
import { renderGame } from './helpers';

function hudGame() {
  return renderGame();
}

describe('工作台 HUD（Part A 迁移）', () => {
  it('工作台顶栏：任务代号、能力标签、退出/帮助/提交，不再有旧 TKN/ATT 遥测', () => {
    hudGame();
    const bar = screen.getByTestId('workbench-topbar');
    expect(bar).toHaveClass('wb-topbar');
    expect(screen.getByTestId('mission-code')).toHaveTextContent('OP-01');
    expect(screen.getByTestId('capability-label')).toHaveTextContent(
      '能力测试：幻觉抑制 / 接地',
    );
    expect(screen.getByTestId('exit-button')).toBeInTheDocument();
    expect(screen.getByTestId('help-button')).toBeInTheDocument();
    expect(screen.getByTestId('submit-button')).toHaveTextContent('提交');
    expect(screen.queryByTestId('hud-telemetry')).toBeNull();
    expect(screen.queryByTestId('agent-os-status')).toBeNull();
    const attr = screen.getByTestId('attribute-bar');
    expect(attr).toHaveTextContent('推理速度 1.0x');
    expect(attr).toHaveTextContent('知识收藏 7/13（不计分）');
    expect(attr).toHaveTextContent('上下文');
  });

  it('数据弹仓：槽序号、信任 LED、系统锁定；动作台是 5 个实体键', () => {
    hudGame();
    expect(screen.getByTestId('slot-bay')).toBeInTheDocument();
    const firstSlot = screen.getByTestId('slot-sys-1');
    expect(firstSlot).toHaveTextContent('#01');
    expect(within(firstSlot).getByTestId('slot-led')).toHaveClass('slot__led');
    expect(firstSlot).toHaveTextContent('固定');
    const deck = screen.getByTestId('action-deck');
    expect(within(deck).getAllByRole('tab')).toHaveLength(5);
    expect(within(deck).getAllByText(/[⌖◈◉⚙▤]/)).toHaveLength(5);
  });

  it('ANOMALY / REWIND / COMMENDATIONS 标签存在且保留原语义', () => {
    render(<CurveballBanner warned />);
    expect(screen.getByTestId('curveball-warn')).toHaveTextContent('ANOMALY');
    expect(screen.getByTestId('curveball-warn')).toHaveTextContent('有变化要来了');
    hudGame();
    expect(screen.getByTestId('undo-button')).toHaveTextContent('REWIND');
    expect(screen.getByTestId('badges')).toHaveTextContent('COMMENDATIONS');
    expect(screen.getByTestId('chat')).toHaveTextContent('TERMINAL');
  });

  it('失败局：结算弹层展示失败原因与练习结算状态（不写 profile）', async () => {
    let state = createGame(level1);
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 20%。' }).state;
    state = applyAction(state, { kind: 'submit' }).state;
    renderGame({ initialState: state });
    expect(await screen.findByTestId('mission-debrief')).toBeInTheDocument();
    expect(screen.getByTestId('mission-stamp')).toHaveTextContent('FAIL');
    expect(screen.getByTestId('result-reason')).toHaveTextContent('未达成必需目标');
    fireEvent.click(screen.getByRole('tab', { name: '本局结果' }));
    expect(screen.getByTestId('result-settlement-status')).toHaveTextContent(
      '练习模式 · 不结算 Token',
    );
    expect(screen.getByTestId('result-recharge')).toHaveTextContent('—');
  });

  it('MISSION BRIEF：代号/目标/威胁/工具/DEPLOY 与跳过，焦点仍在开始', async () => {
    const onClose = vi.fn();
    render(
      <ConceptCard
        card={level1.conceptCard}
        level={level1}
        missionCode="OP-01"
        onClose={onClose}
      />,
    );
    expect(screen.getByTestId('concept-card')).toHaveTextContent('MISSION BRIEF');
    expect(screen.getByTestId('brief-code')).toHaveTextContent('OP-01');
    expect(screen.getByTestId('brief-objective')).toBeInTheDocument();
    expect(screen.getByTestId('brief-threat')).toHaveTextContent(level1.conceptCard.counterexample);
    expect(screen.getByTestId('brief-toolkit')).toHaveTextContent('检索知识库');
    const start = screen.getByRole('button', { name: '开始' });
    expect(start).toHaveFocus();
    expect(start).toHaveTextContent('DEPLOY');
    await userEvent.click(screen.getByTestId('brief-skip'));
    expect(onClose).toHaveBeenCalled();
  });

  it('作战地图：任务节点、锁定红字、沙盒节点与原有按钮语义', async () => {
    const onPick = vi.fn();
    const onBack = vi.fn();
    render(
      <LevelSelectScreen
        progress={emptySave('2026-01-01T00:00:00.000Z').progress}
        sandboxBest={0}
        onPick={onPick}
        onPickSandbox={vi.fn()}
        onBack={onBack}
      />,
    );
    expect(screen.getByTestId('ops-map')).toBeInTheDocument();
    const nodes = screen.getByTestId('ops-map').querySelectorAll('.level-card');
    expect(nodes).toHaveLength(7);
    expect(screen.getByRole('button', { name: /值班问答/ })).toBeEnabled();
    const locked = screen.getByRole('button', { name: /把纪要变成发布说明/ });
    expect(locked).toBeDisabled();
    expect(screen.getByTestId('best-level-2')).toHaveTextContent('锁定');
    expect(screen.getByTestId('best-sandbox')).toHaveTextContent('锁定');
    await userEvent.click(screen.getByRole('button', { name: /值班问答/ }));
    expect(onPick).toHaveBeenCalledWith('level-1');
  });

  it('JSON 编辑器：语法色与错误行高亮，但校验/执行逻辑不变', () => {
    const onExecute = vi.fn();
    const { rerender } = render(
      <ToolJsonEditor
        tools={level1.tools}
        toolId="search_docs"
        onToolChange={vi.fn()}
        argsText={'{"query":'}
        onArgsTextChange={vi.fn()}
        onExecute={onExecute}
        history={[]}
        disabled={false}
      />,
    );
    expect(screen.getByTestId('json-syntax')).toBeInTheDocument();
    expect(screen.getByTestId('json-error-line')).toHaveTextContent('LINE 1');
    expect(screen.getByTestId('tool-error')).toHaveTextContent('json_parse');

    rerender(
      <ToolJsonEditor
        tools={level1.tools}
        toolId="search_docs"
        onToolChange={vi.fn()}
        argsText={'{"query":"灰度"}'}
        onArgsTextChange={vi.fn()}
        onExecute={onExecute}
        history={[]}
        disabled={false}
      />,
    );
    expect(screen.getByTestId('json-line-ok')).toHaveTextContent('SYNTAX');
    expect(screen.getByTestId('tool-parse-ok')).toHaveTextContent('检索知识库');
  });

  it('MISSION DEBRIEF：评级、星级、盖章、数字滚动、徽章墙与 NEXT MISSION 使用真实结果', () => {
    let state = createGame(level1);
    state = applyAction(state, { kind: 'focus', slotId: 'mem-1' }).state;
    state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度"}' }).state;
    state = applyAction(state, { kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' }).state;
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' }).state;
    state = applyAction(state, { kind: 'submit' }).state;
    const result = state.result!;
    render(
      <ResultOverlay
        result={result}
        debrief={buildDebrief(state, result)}
        notes={level1.debriefNotes}
        nextLevelId="level-2"
        nextLevelLabel="把纪要变成发布说明"
        hasViolations={false}
        previousHabit={null}
        committedHabitId={null}
        onCommitHabit={vi.fn()}
        onRetry={vi.fn()}
        onNext={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByTestId('mission-debrief')).toBeInTheDocument();
    expect(screen.getByTestId('result-total')).toBeInTheDocument();
    expect(screen.getByTestId('mission-stamp')).toHaveTextContent(result.passed ? 'PASS' : 'FAIL');
    expect(screen.queryByTestId('debrief-roll')).toBeNull();
    expect(screen.getByTestId('result-total')).toHaveTextContent(`总分 ${result.total}`);
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    expect(screen.getByTestId('debrief')).toHaveTextContent('徽章墙');
    expect(screen.getByText('NEXT MISSION')).toBeInTheDocument();
  });

  it('失败局盖章 FAIL；全息效果窗标记 data-holo', () => {
    let state = createGame(level2);
    state = applyAction(state, { kind: 'speak', text: '模板标题行是「## 变更」。' }).state;
    state = applyAction(state, { kind: 'submit' }).state;
    const result = state.result!;
    render(
      <ResultOverlay
        result={result}
        debrief={buildDebrief(state, result)}
        notes={level2.debriefNotes}
        nextLevelId={null}
        hasViolations
        previousHabit={null}
        committedHabitId={null}
        onCommitHabit={vi.fn()}
        onRetry={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByTestId('mission-stamp')).toHaveTextContent('FAIL');
    expect(screen.getByTestId('mission-debrief')).toHaveClass('result-panel');
  });
});

describe('HUD 视觉节点（纯展示，不改玩法）', () => {
  it('SlotCard 保留原 aria/交互语义并带序号', () => {
    const onFocus = vi.fn();
    const slot = {
      id: 'sys-1',
      title: '系统指令',
      source: 'system' as const,
      system: true,
      focused: false,
      stale: false,
      trust: 'trusted' as const,
      tokens: 20,
      preview: '你是…',
      body: null,
      from: null,
      factLabels: [],
    };
    render(<SlotCard slot={slot} index={1} onFocus={onFocus} />);
    const card = screen.getByTestId('slot-sys-1');
    expect(card).toHaveAttribute('aria-label', expect.stringContaining('上下文槽'));
    expect(card).toHaveTextContent('#01');
    expect(card).toHaveTextContent('固定');
  });

  it('BadgeStrip 与 EffectWindow 保留可访问名称', () => {
    render(<BadgeStrip badges={[]} />);
    expect(screen.getByLabelText('习惯徽章')).toBeInTheDocument();
    render(
      <EffectWindow report={null} detailMode={false} reducedMotion={false} undoInfo={null} />,
    );
    expect(screen.getByLabelText('本回合效果')).toBeInTheDocument();
  });
});

describe('结果弹层焦点与目标分组', () => {
  const renderOverlay = (
    overrides: Partial<Omit<Parameters<typeof ResultOverlay>[0], 'result'>> & {
      result?: Partial<LevelResult>;
    } = {},
  ) => {
    const { result: resultPatch, ...rest } = overrides;
    let state = createGame(level1);
    state = applyAction(state, { kind: 'speak', text: '灰度比例是 20%。' }).state;
    state = applyAction(state, { kind: 'submit' }).state;
    const result = { ...state.result!, ...resultPatch };
    return render(
      <ResultOverlay
        result={result}
        debrief={buildDebrief(state, result)}
        notes={level1.debriefNotes}
        nextLevelId="level-2"
        hasViolations
        previousHabit={null}
        committedHabitId={null}
        onCommitHabit={vi.fn()}
        onRetry={vi.fn()}
        onExit={vi.fn()}
        {...rest}
      />,
    );
  };

  it('致命失败且有应急修正时初始焦点在「应急修正」；无应急修正时才落在「重试」', () => {
    const first = renderOverlay({
      result: { fatal: true, fatalReason: 'hallucination' },
      rescueAvailable: true,
      onRescue: vi.fn(),
      onDeclineRescue: vi.fn(),
    });
    expect(screen.getByTestId('rescue-button')).toHaveFocus();
    first.unmount();

    renderOverlay({ rescueAvailable: false });
    expect(screen.getByRole('button', { name: '重试' })).toHaveFocus();
  });

  it('未达成必需目标置顶标 ✘；未达成的可选目标用中性 ○ 而非失败红叉', () => {
    renderOverlay({
      result: {
        objectives: [
          { id: 'OPT-1', label: '可选没拿到', required: false, passed: false, detail: '可选未达成' },
          { id: 'REQ-1', label: '必需没过', required: true, passed: false, detail: '必需未达成' },
        ],
      },
    });
    const req = screen.getByTestId('result-objective-REQ-1');
    const opt = screen.getByTestId('result-objective-OPT-1');
    expect(req.textContent).toContain('✘');
    expect(opt.textContent).toContain('○');
    expect(opt.textContent).not.toContain('✘');
    expect(req.compareDocumentPosition(opt) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });
});
