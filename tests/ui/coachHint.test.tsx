import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { applyActionAndWorld, createGame } from '../../src/engine/engine';
import { buildTurnEffect } from '../../src/engine/effect';
import { LEVELS } from '../../src/levels';
import type { Action } from '../../src/engine/types';
import { makePlayingVm } from '../../src/ui/workbench/fixtures';
import { renderWorkbench } from './workbenchHelpers';

const tool = (name: string, args: Record<string, unknown>): Action =>
  ({ kind: 'tool', tool: name, argsText: JSON.stringify(args) }) as Action;

describe('回合教练只给提示、不代执行', () => {
  it('点击工具类教练建议只切到工具编辑器，不触发 onAction', () => {
    const level = LEVELS['level-2'];
    const before = createGame(level, {
      mountedTools: ['read_file', 'write_file'],
      contextCapacity: 9,
      tokenLimit: 550,
    });
    const afterRead1 = applyActionAndWorld(before, tool('read_file', { path: 'docs/notes.md' })).state;
    const afterRead2 = applyActionAndWorld(
      afterRead1,
      tool('read_file', { path: 'docs/template.md' }),
    ).state;
    const lastEffect = buildTurnEffect(afterRead1, afterRead2, {
      action: 'tool',
      detailMode: false,
    });
    const vm = makePlayingVm({
      level,
      state: afterRead2,
      mountedTools: ['read_file', 'write_file'],
      game: { lastBefore: afterRead1, lastEffect },
    });
    const { actions } = renderWorkbench(vm);
    const coach = screen.getByTestId('effect-coach');
    expect(coach.textContent).toContain('RELEASE_NOTES.md');
    fireEvent.click(within(coach).getByRole('button'));
    expect(actions.onAction).not.toHaveBeenCalled();
    expect(screen.getByTestId('tool-json-editor')).toBeInTheDocument();
  });
});
