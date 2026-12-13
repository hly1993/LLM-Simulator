import { render, screen } from '@testing-library/react';
import { BriefPanel } from '../../src/ui/components/BriefPanel';
import { MemoryPanel } from '../../src/ui/components/MemoryPanel';
import { ResourceBar } from '../../src/ui/components/ResourceBar';
import { EventTimeline } from '../../src/ui/components/EventTimeline';
import { RejectionToast } from '../../src/ui/components/RejectionToast';
import { createGame } from '../../src/engine/engine';
import { level3 } from '../../src/levels/level3-fix';
import type { ObjectiveView } from '../../src/engine/view';
import type { GameEvent, MemoryNote, Resources } from '../../src/engine/types';

const objectives: ObjectiveView[] = [
  { id: 'a', label: '必需且达成', required: true, state: 'met' },
  { id: 'b', label: '可选未达成', required: false, state: 'unmet' },
  { id: 'c', label: '未剧透', required: true, state: 'unknown' },
];

describe('BriefPanel', () => {
  it('required / optional 目标图标不同', () => {
    const { container } = render(
      <BriefPanel brief={createGame(level3).level.brief} objectives={objectives} />,
    );
    const items = container.querySelectorAll('[data-objective-id]');
    expect(items).toHaveLength(3);
    expect(items[0]?.textContent).toContain('◆');
    expect(items[1]?.textContent).toContain('◇');
  });

  it('live 目标显示 met/unmet，非 live 显示 ?', () => {
    render(<BriefPanel brief={createGame(level3).level.brief} objectives={objectives} />);
    expect(screen.getByTestId('objective-a')).toHaveAttribute('data-state', 'met');
    expect(screen.getByTestId('objective-b')).toHaveAttribute('data-state', 'unmet');
    expect(screen.getByTestId('objective-c')).toHaveAttribute('data-state', 'unknown');
    expect(screen.getByTestId('objective-a').textContent).toContain('✔');
    expect(screen.getByTestId('objective-b').textContent).toContain('○');
    expect(screen.getByTestId('objective-c').textContent).toContain('?');
  });

  it('显示简报正文', () => {
    render(<BriefPanel brief={createGame(level3).level.brief} objectives={objectives} />);
    expect(screen.getByText(/夜间模式的开关点了没反应/)).toBeInTheDocument();
  });
});

describe('MemoryPanel', () => {
  const notes: MemoryNote[] = [
    { id: 'mem-1', label: '原文便签', fidelity: 'verbatim', factIds: ['a'], tokens: 30, createdStep: 1 },
    { id: 'mem-2', label: '摘要便签', fidelity: 'summary', factIds: ['b'], tokens: 15, createdStep: 2 },
  ];

  it('verbatim 与 summary 徽标不同', () => {
    render(<MemoryPanel notes={notes} capacity={3} />);
    expect(screen.getByTestId('note-mem-1').textContent).toContain('原文');
    expect(screen.getByTestId('note-mem-2').textContent).toContain('摘要');
    expect(screen.getByText('2/3')).toBeInTheDocument();
  });

  it('没有便签时给出提示', () => {
    render(<MemoryPanel notes={[]} capacity={3} />);
    expect(screen.getByText(/还没有记忆便签/)).toBeInTheDocument();
  });
});

describe('ResourceBar', () => {
  const resources: Resources = {
    attention: 3,
    attentionMax: 4,
    tokensSpent: 120,
    tokenBudget: 320,
    confidence: 46,
    trust: 55,
    risk: 18,
  };

  it('注意力用点阵渲染', () => {
    render(<ResourceBar resources={resources} step={3} maxSteps={8} />);
    expect(screen.getByTestId('attention-dots').textContent).toBe('●●●○');
  });

  it('资源变化有 aria-live', () => {
    render(<ResourceBar resources={resources} step={3} maxSteps={8} />);
    expect(screen.getByTestId('resource-bar')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('3/8')).toBeInTheDocument();
    expect(screen.getByText(/120/)).toBeInTheDocument();
  });
});

describe('EventTimeline', () => {
  const events: GameEvent[] = [
    { id: 'e0', step: 0, type: 'game_started', levelId: 'level-3' },
    {
      id: 'e2',
      step: 2,
      type: 'slot_evicted',
      slotId: 'usr-1',
      title: '用户报障',
      lostFacts: ['ask.bug'],
    },
    { id: 'e1', step: 1, type: 'action_applied', action: 'focus', summary: '聚焦观察' },
  ];

  it('按 step 升序渲染并标出淘汰事件', () => {
    const { container } = render(<EventTimeline events={events} />);
    const items = [...container.querySelectorAll('[data-step]')];
    expect(items.map((el) => el.getAttribute('data-step'))).toEqual(['0', '1', '2']);
    expect(container.textContent).toContain('淘汰');
    expect(container.textContent).toContain('步骤');
  });
});

describe('RejectionToast', () => {
  it('有 aria-live 且给出中文原因', () => {
    render(<RejectionToast rejection={{ code: 'insufficient_tokens', at: 1 }} />);
    expect(screen.getByTestId('rejection-toast')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText(/token 预算不够/)).toBeInTheDocument();
  });

  it('没有拒绝时不渲染', () => {
    render(<RejectionToast rejection={null} />);
    expect(screen.queryByTestId('rejection-toast')).toBeNull();
  });
});
