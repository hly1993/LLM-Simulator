import { fireEvent, render, screen } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { buildCoach } from '../../src/engine/coach';
import { buildTurnEffect } from '../../src/engine/effect';
import { level1 } from '../../src/levels/level1-qa';
import { EffectWindow } from '../../src/ui/components/EffectWindow';
import { testLevel } from '../helpers/fixtures';
import { undoLastAction } from '../../src/engine/undo';
import { level2 } from '../../src/levels/level2-doc';

const before = createGame(level1);
const after = applyAction(before, { kind: 'speak', text: '灰度比例是 20%。' }).state;
const detailReport = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
const compactReport = buildTurnEffect(before, after, { action: 'speak', detailMode: false });

describe('效果窗（Before → After 差异卡）', () => {
  it('渲染「信任 50 → 30 (−20) ↓」这样的差异文案', () => {
    render(
      <EffectWindow report={detailReport} detailMode reducedMotion={false} undoInfo={null} />,
    );
    const row = document.querySelector('[data-delta-id="resource:trust"]') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain('信任');
    expect(row.textContent).toContain('25');
    expect(row.textContent).toContain('→');
    expect(row.textContent).toContain('0');
    expect(row.textContent).toContain('(−25)');
    expect(row.textContent).toContain('↓');
    expect(row.getAttribute('data-good')).toBe('false');
    expect(row.className).toContain('delta--bad');
  });

  it('整卡 aria-label 与 aria-live 摘要（不看颜色也能懂）', () => {
    render(
      <EffectWindow report={detailReport} detailMode={false} reducedMotion={false} undoInfo={null} />,
    );
    expect(screen.getByLabelText('本回合效果')).toBeInTheDocument();
    expect(screen.getByTestId('effect-window')).toHaveAttribute('data-holo', 'true');
    const live = screen.getByTestId('effect-live-summary');
    expect(live).toHaveTextContent('信任');
    expect(live).toHaveTextContent('降到');
  });

  it('紧凑模式最多 6 行，展开后更多', () => {
    const { container } = render(
      <EffectWindow report={detailReport} detailMode={false} reducedMotion={false} undoInfo={null} />,
    );
    expect(container.querySelectorAll('[data-delta-id]').length).toBeLessThanOrEqual(6);
    fireEvent.click(screen.getByRole('button', { name: /展开详细/ }));
    expect(container.querySelectorAll('[data-delta-id]').length).toBeGreaterThan(6);
  });

  it('reduced-motion 下不加动画 class', () => {
    const { container, unmount } = render(
      <EffectWindow report={detailReport} detailMode reducedMotion={false} undoInfo={null} />,
    );
    expect(container.querySelector('.delta--animate')).not.toBeNull();
    unmount();
    const reduced = render(
      <EffectWindow report={detailReport} detailMode reducedMotion undoInfo={null} />,
    );
    expect(reduced.container.querySelector('.delta--animate')).toBeNull();
    expect(reduced.container.querySelector('.is-static')).not.toBeNull();
  });

  it('详细模式渲染源事件 id 与原始值（F-07）', () => {
    render(
      <EffectWindow report={detailReport} detailMode reducedMotion={false} undoInfo={null} />,
    );
    const source = document.querySelector('[data-testid="delta-source-resource:trust"]');
    expect(source).not.toBeNull();
    expect(source?.textContent).toContain('evt-');
    expect(source?.textContent).toContain('raw=');
  });

  it('objective 行在详细模式也有 sourceEventId（F-10）', () => {
    const before = createGame(testLevel());
    const after = applyAction(before, { kind: 'speak', text: '核心事实成立。' }).state;
    const report = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
    const objective = report.rows.find((row) => row.id === 'objective:O1');
    expect(objective?.sourceEventId).toBeDefined();
    render(
      <EffectWindow report={report} detailMode reducedMotion={false} undoInfo={null} />,
    );
    const source = document.querySelector('[data-testid="delta-source-objective:O1"]');
    expect(source).not.toBeNull();
    expect(source?.textContent).toContain('evt-');
  });

  it('撤回回合 objective 行在详细模式显示 undo_applied 源 id（F-25-02）', () => {
    let state = createGame(testLevel());
    state = applyAction(state, { kind: 'speak', text: '核心事实成立。' }).state;
    const undone = undoLastAction(state);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    const undoEvent = undone.state.events.find((event) => event.type === 'undo_applied');
    const report = buildTurnEffect(state, undone.state, {
      action: 'focus',
      detailMode: true,
      undo: { step: 1, refundedTokens: 8 },
    });
    render(
      <EffectWindow report={report} detailMode reducedMotion={false} undoInfo={null} />,
    );
    const source = document.querySelector('[data-testid="delta-source-objective:O1"]');
    expect(source).not.toBeNull();
    expect(source?.textContent).toContain(undoEvent?.id ?? '');
  });

  it('v3 文件覆盖行在详细模式可见（F-02）', () => {
    let before = createGame(level2);
    const read = (path: string) => ({
      kind: 'tool' as const,
      tool: 'read_file' as const,
      argsText: JSON.stringify({ path }),
    });
    const write = (content: string) => ({
      kind: 'tool' as const,
      tool: 'write_file' as const,
      argsText: JSON.stringify({ path: 'RELEASE_NOTES.md', content }),
    });
    before = applyAction(before, read('docs/notes.md')).state;
    before = applyAction(before, write('决定一：灰度 5%\n## 变更')).state;
    const after = applyAction(before, write('决定一：灰度 5%\n### 变更（新版）')).state;
    const report = buildTurnEffect(before, after, { action: 'tool', detailMode: true });
    render(<EffectWindow report={report} detailMode reducedMotion={false} undoInfo={null} />);
    expect(document.querySelector('[data-delta-id="file:RELEASE_NOTES.md"]')).not.toBeNull();
  });

  it('显示输出、教学提示与用户反应来源', () => {
    render(
      <EffectWindow
        report={detailReport}
        detailMode
        reducedMotion
        undoInfo={{ step: 3, refundedTokens: 12 }}
      />,
    );
    expect(screen.getByTestId('effect-output')).toHaveTextContent('灰度比例是 20%');
    expect(screen.getByTestId('effect-window').textContent).toContain('不在你的窗口里');
    expect(screen.getByTestId('effect-undo')).toHaveTextContent('退回 12 token');
  });

  it('空报告给出占位说明', () => {
    render(<EffectWindow report={null} detailMode={false} reducedMotion={false} undoInfo={null} />);
    expect(screen.getByTestId('effect-window')).toHaveTextContent('之前 → 之后');
    expect(compactReport.rows.length).toBeLessThanOrEqual(6);
  });
});


describe('回合行动教练', () => {
  it('显示因果原因，点击后调用对应动作', () => {
    const before = createGame(level1);
    const after = applyAction(before, { kind: 'speak', text: '灰度比例是 20%。' }).state;
    const report = buildTurnEffect(before, after, { action: 'speak', detailMode: false });
    const coach = buildCoach(before, after);
    const onCoach = vi.fn();
    render(
      <EffectWindow
        report={report}
        detailMode={false}
        reducedMotion
        undoInfo={null}
        coach={coach}
        onCoach={onCoach}
      />,
    );
    expect(screen.getByTestId('effect-coach')).toHaveTextContent('没有依据');
    fireEvent.click(screen.getByRole('button', { name: '重新检索' }));
    expect(onCoach).toHaveBeenCalledWith(expect.objectContaining({ kind: 'tool', tool: 'search_docs' }));
  });
});


describe('快速模式效果窗', () => {
  it('只保留差异行和教学提示', () => {
    const before = createGame(level1);
    const after = applyAction(before, { kind: 'speak', text: '灰度比例是 20%。' }).state;
    const report = buildTurnEffect(before, after, { action: 'speak', detailMode: true });
    render(<EffectWindow report={report} detailMode={false} reducedMotion undoInfo={null} quickMode />);
    expect(screen.getByTestId('effect-rows')).toBeInTheDocument();
    expect(screen.getAllByText(/不在你的窗口里/).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('effect-output')).toBeNull();
    expect(screen.queryByTestId('effect-coach')).toBeNull();
  });
});
