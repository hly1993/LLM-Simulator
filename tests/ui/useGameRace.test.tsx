import { act, renderHook, waitFor } from '@testing-library/react';
import type { SimulatedUserResult } from '../../src/llm/client';
import { level1 } from '../../src/levels/level1-qa';
import { useGame } from '../../src/ui/hooks/useGame';
import { fakeClient } from './helpers';

function slowClient(): {
  client: ReturnType<typeof fakeClient>;
  resolve: (value: SimulatedUserResult) => void;
} {
  let resolve: (value: SimulatedUserResult) => void = () => undefined;
  const client = fakeClient({
    simulateUser: () =>
      new Promise<SimulatedUserResult>((done) => {
        resolve = done;
      }),
  });
  return {
    client,
    resolve: (value: SimulatedUserResult) => resolve(value),
  };
}

describe('useGame 异步用户轮竞态', () => {
  it('慢 LLM 回复前的新动作被阻止且状态不变；resolve 后回复落在原状态上', async () => {
    const { client, resolve } = slowClient();
    const view = renderHook(() => useGame(level1, undefined, { client, llmAssist: true }));

    act(() => {
      view.result.current.act({ kind: 'speak', text: '我来查一下' });
    });
    expect(view.result.current.userTurnPending).toBe(true);
    expect(view.result.current.state.step).toBe(1);
    expect(view.result.current.state.userTurns).toHaveLength(0);

    const blockedResults: boolean[] = [];
    act(() => {
      blockedResults.push(
        view.result.current.act({ kind: 'focus', slotId: 'mem-1' }).ok,
      );
    });
    expect(blockedResults[0]).toBe(false);
    expect(view.result.current.state.step).toBe(1);
    expect(
      view.result.current.state.context.slots.find((slot) => slot.id === 'mem-1')?.focused,
    ).toBe(false);
    expect(view.result.current.userTurnPending).toBe(true);

    resolve({ text: '慢回复', source: 'llm' });
    await waitFor(() => expect(view.result.current.userTurnPending).toBe(false));
    expect(view.result.current.state.userTurns).toHaveLength(1);
    expect(view.result.current.state.userTurns[0]?.text).toBe('慢回复');
    expect(
      view.result.current.state.transcript.filter((turn) => turn.role === 'user').at(-1)?.text,
    ).toBe('慢回复');
    expect(view.result.current.state.step).toBe(1);

    act(() => {
      view.result.current.act({ kind: 'focus', slotId: 'mem-1' });
    });
    expect(
      view.result.current.state.context.slots.find((slot) => slot.id === 'mem-1')?.focused,
    ).toBe(true);
  });

  it('undo 取消在途请求，过期回复不再落地', async () => {
    const { client, resolve } = slowClient();
    const view = renderHook(() => useGame(level1, undefined, { client, llmAssist: true }));
    act(() => {
      view.result.current.act({ kind: 'speak', text: '我来查一下' });
    });
    expect(view.result.current.userTurnPending).toBe(true);

    act(() => {
      view.result.current.undo();
    });
    expect(view.result.current.userTurnPending).toBe(false);
    expect(view.result.current.state.userTurns).toHaveLength(0);

    act(() => {
      resolve({ text: '过期回复', source: 'llm' });
    });
    await Promise.resolve();
    await waitFor(() => expect(view.result.current.userTurnPending).toBe(false));
    expect(view.result.current.state.userTurns).toHaveLength(0);
    expect(
      view.result.current.state.transcript.some((turn) => turn.text === '过期回复'),
    ).toBe(false);
  });
});
