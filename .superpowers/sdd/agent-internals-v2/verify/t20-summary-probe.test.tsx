import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderGame } from './helpers';

describe('T20 复验探针：<summary> 原生展开是否被全局键盘拦截（F-01 同类残余）', () => {
  it('schema 卡 summary 上的 Enter 不应被全局 handler preventDefault', async () => {
    renderGame();
    await userEvent.click(screen.getByTestId('tab-tool'));
    const summary = document.querySelector('.tool-editor__schema summary') as HTMLElement | null;
    expect(summary).not.toBeNull();
    if (!summary) return;
    summary.focus();
    const notPrevented = fireEvent.keyDown(summary, { key: 'Enter' });
    const details = summary.closest('details') as HTMLDetailsElement | null;
    console.log('PROBE_SUMMARY_ENTER_NOT_PREVENTED=', notPrevented, 'OPEN=', details?.open, 'TAG=', summary.tagName);
    expect(notPrevented, '交互元素（summary）上的 Enter 不应被全局键盘吞掉').toBe(true);
  });
});
