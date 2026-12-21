import { fireEvent, screen } from '@testing-library/react';
import { applyAction, createGame } from '../../src/engine/engine';
import { createSandboxLevel } from '../../src/engine/sandbox';
import { LEVELS, LEVEL_ORDER } from '../../src/levels';
import type { LevelDefinition } from '../../src/engine/types';
import { renderGame } from './helpers';

function endedLevel(level: LevelDefinition) {
  return applyAction(createGame(level), { kind: 'submit' }).state;
}

describe('全流程 playthrough（6 关 + 沙盒）', () => {
  it.each(LEVEL_ORDER)('%s：结算弹层 + 复盘渲染无异常', async (id) => {
    const level = LEVELS[id];
    renderGame({ level, initialState: endedLevel(level) });
    expect(await screen.findByRole('dialog', { name: /交付/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '复盘' }));
    expect(screen.getByTestId('debrief')).toBeInTheDocument();
    expect(screen.getByTestId('debrief-summary').textContent?.length ?? 0).toBeGreaterThan(0);
  });

  it('沙盒一轮：真实题材模板 + 结算', async () => {
    const level = createSandboxLevel(0);
    renderGame({
      level,
      initialState: endedLevel(level),
      sandbox: { round: 0, runScore: 0, best: 0, status: 'active' },
    });
    expect(await screen.findByRole('dialog', { name: /交付/ })).toBeInTheDocument();
    expect(screen.getByTestId('result-sandbox')).toBeInTheDocument();
  });
});
