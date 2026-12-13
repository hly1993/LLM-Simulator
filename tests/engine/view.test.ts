import { applyAction, createGame } from '../../src/engine/engine';
import { deriveView } from '../../src/engine/view';
import type { Action, GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const play = (state: GameState, actions: Action[]): GameState =>
  actions.reduce((current, action) => applyAction(current, action).state, state);

describe('deriveView', () => {
  it('未聚焦槽 body=null、from=null', () => {
    const view = deriveView(createGame(testLevel()));
    const slot = view.slots.find((s) => s.id === 'ext-1');
    expect(slot?.body).toBeNull();
    expect(slot?.from).toBeNull();
    expect(slot?.preview.length).toBeGreaterThan(0);
    expect(slot?.tokens).toBeGreaterThan(0);
  });

  it('trustRevealed=false → trust=unknown', () => {
    const view = deriveView(createGame(testLevel()));
    expect(view.slots.every((s) => s.trust === 'unknown')).toBe(true);
  });

  it('聚焦后 trust 与 body 可见', () => {
    const state = play(createGame(testLevel()), [{ kind: 'focus', slotId: 'ext-1' }]);
    const view = deriveView(state);
    const slot = view.slots.find((s) => s.id === 'ext-1');
    expect(slot?.trust).toBe('untrusted');
    expect(slot?.body).toBe('外部正文');
    expect(slot?.from).toBe('mail@evil.example');
    expect(slot?.focused).toBe(true);
  });

  it('think 揭示信任但不展开正文时仍隐藏 body', () => {
    const state = play(createGame(testLevel()), [{ kind: 'think', target: { topic: 'risk' } }]);
    const view = deriveView(state);
    const slot = view.slots.find((s) => s.id === 'ext-1');
    expect(slot?.trust).toBe('untrusted');
    expect(slot?.body).toBeNull();
  });

  it('未满足 requiresTool 的选项 disabled 且 disabledReason 非空', () => {
    const view = deriveView(createGame(testLevel()));
    const group = view.phraseGroups.find((g) => g.id === 'quote');
    const verbatim = group?.options.find((o) => o.id === 'verbatim');
    expect(verbatim?.disabled).toBe(true);
    expect(verbatim?.disabledReason).toContain('读取');

    const state = play(createGame(testLevel()), [{ kind: 'tool', tool: 'read_file', args: { path: 'x.md' } }]);
    const after = deriveView(state).phraseGroups.find((g) => g.id === 'quote');
    expect(after?.options.find((o) => o.id === 'verbatim')?.disabled).toBe(false);
  });

  it('任何 requiresTool.arg 的匹配都基于真实工具调用参数', () => {
    const state = play(createGame(testLevel()), [
      { kind: 'tool', tool: 'read_file', args: { path: 'y.md' } },
    ]);
    const group = deriveView(state).phraseGroups.find((g) => g.id === 'quote');
    expect(group?.options.find((o) => o.id === 'verbatim')?.disabled).toBe(true);
  });

  it('非 live 目标 state=unknown，live 目标给出 met/unmet', () => {
    const level = testLevel({
      objectives: [
        ...testLevel().objectives,
        {
          id: 'O2',
          label: '至少聚焦 1 次',
          required: false,
          live: true,
          predicate: { kind: 'focusedAtLeast', n: 1 },
        },
      ],
    });
    const view = deriveView(createGame(level));
    expect(view.objectives.find((o) => o.id === 'O1')?.state).toBe('unknown');
    expect(view.objectives.find((o) => o.id === 'O2')?.state).toBe('unmet');
    const after = deriveView(play(createGame(level), [{ kind: 'focus', slotId: 'usr-1' }]));
    expect(after.objectives.find((o) => o.id === 'O2')?.state).toBe('met');
  });

  it('factLabels 只含已接地事实的 label，聚焦后才含 deferred', () => {
    const view = deriveView(createGame(testLevel()));
    const mem = view.slots.find((s) => s.id === 'mem-1');
    expect(mem?.factLabels).toEqual([]);

    const focused = deriveView(
      play(createGame(testLevel()), [{ kind: 'focus', slotId: 'mem-1' }]),
    );
    expect(focused.slots.find((s) => s.id === 'mem-1')?.factLabels).toEqual(['需要展开的事实']);
  });

  it('events 与 statements 原样透出（最多 200 条）', () => {
    const state = play(createGame(testLevel()), [{ kind: 'speak', groups: { g1: 'ok' } }]);
    const view = deriveView(state);
    expect(view.statements).toHaveLength(1);
    expect(view.statements[0]?.text).toContain('核心事实成立');
    expect(view.events.length).toBe(state.events.length);
    expect(view.meta.step).toBe(1);
    expect(view.meta.maxSteps).toBe(8);
    expect(view.brief.headline).toBe('简报标题');
    expect(view.tools.map((t) => t.id)).toContain('read_file');
    expect(view.result).toBeNull();
  });

  it('视图不泄漏事件之外的隐藏状态（memory 便签可见但正文不泄漏）', () => {
    const state = play(createGame(testLevel()), [
      { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } },
      { kind: 'memory', op: 'compress', fidelity: 'verbatim', slotIds: ['tool-5'] },
    ]);
    const view = deriveView(state);
    expect(view.memory).toHaveLength(1);
    expect(view.memory[0]?.fidelity).toBe('verbatim');
    expect(view.memory[0]?.label).toContain('x.md');
  });
});
