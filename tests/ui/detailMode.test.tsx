import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { level1 } from '../../src/levels/level1-qa';
import { GameScreen } from '../../src/ui/screens/GameScreen';

function Harness(): JSX.Element {
  const [detail, setDetail] = useState(false);
  return (
    <GameScreen
      level={level1}
      detailMode={detail}
      onToggleDetail={() => setDetail((value) => !value)}
      reduceMotion
      llmAssist={false}
      client={null}
      forcedConcept={false}
      habitReminder={null}
      previousHabit={null}
      committedHabitId={null}
      onConceptSeen={() => undefined}
      onCommitHabit={() => undefined}
      onExit={() => undefined}
      onResult={() => undefined}
    />
  );
}

async function speak(text: string): Promise<void> {
  await userEvent.type(screen.getByLabelText(/对用户说话/), `${text}{Enter}`);
}

describe('F-03：当回合切换详细模式立即出现 E12/E9', () => {
  it('切换详细模式后当前效果窗立刻显示预算与效率；关闭后隐藏', async () => {
    render(<Harness />);
    await speak('我来查一下');
    expect(screen.queryByTestId('effect-budget')).toBeNull();
    expect(screen.queryByTestId('effect-efficiency')).toBeNull();

    fireEvent.click(screen.getByTestId('detail-toggle'));
    expect(await screen.findByTestId('effect-budget')).toBeInTheDocument();
    expect(screen.getByTestId('effect-efficiency')).toBeInTheDocument();
    expect(screen.getByTestId('detail-toggle')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('detail-toggle'));
    expect(screen.queryByTestId('effect-budget')).toBeNull();
    expect(screen.queryByTestId('effect-efficiency')).toBeNull();
    expect(screen.getByTestId('detail-toggle')).toHaveAttribute('aria-pressed', 'false');
  });

  it('详细模式开启时的新回合生成即包含 E12/E9', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId('detail-toggle'));
    await speak('我来查一下');
    expect(await screen.findByTestId('effect-budget')).toBeInTheDocument();
    expect(screen.getByTestId('effect-efficiency')).toBeInTheDocument();
  });

  it('用户轮落地后切换详细模式，E9 仍按本回合 token 计算', async () => {
    render(<Harness />);
    await speak('灰度比例是 5%。');
    // L1 的 t1 用户轮以脚本落地
    expect(screen.getAllByTestId('chat-user').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByTestId('detail-toggle'));
    expect(await screen.findByTestId('effect-efficiency')).toHaveTextContent('每 100 token');
  });
});
