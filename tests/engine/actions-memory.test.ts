import { applyAction, createGame } from '../../src/engine/engine';
import { collectGrounding } from '../../src/engine/grounding';
import type { GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const play = (state: GameState, actions: Parameters<typeof applyAction>[1][]): GameState =>
  actions.reduce((current, action) => applyAction(current, action).state, state);

function readThenCompress(fidelity: 'summary' | 'verbatim'): GameState {
  return play(createGame(testLevel()), [
    { kind: 'tool', tool: 'read_file', argsText: '{"path":"x.md"}' },
    { kind: 'memory', op: 'compress', fidelity, slotIds: ['tool-5'] },
  ]);
}

describe('memory', () => {
  it('compress 1..3 槽为一条 summary 便签', () => {
    const state = readThenCompress('summary');
    expect(state.memory.notes).toHaveLength(1);
    expect(state.memory.notes[0]?.fidelity).toBe('summary');
    expect(state.context.slots.some((s) => s.id === 'tool-5')).toBe(false);
  });

  it('compress 超过 3 个目标 → invalid_target', () => {
    const state = play(createGame(testLevel()), [
      { kind: 'tool', tool: 'read_file', argsText: '{"path":"x.md"}' },
      { kind: 'tool', tool: 'read_file', argsText: '{"path":"y.md"}' },
    ]);
    const result = applyAction(state, {
      kind: 'memory',
      op: 'compress',
      fidelity: 'summary',
      slotIds: ['usr-1', 'mem-1', 'ext-1', 'tool-5'],
    });
    expect(result.rejection).toBe('invalid_target');
  });

  it('选择系统槽 → invalid_target', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'memory',
      op: 'compress',
      fidelity: 'summary',
      slotIds: ['sys-1'],
    });
    expect(result.rejection).toBe('invalid_target');
  });

  it('记忆已满（3 条）→ memory_full', () => {
    let state = createGame(testLevel());
    for (const path of ['x.md', 'y.md', 'x.md']) {
      state = applyAction(state, {
        kind: 'tool',
        tool: 'read_file',
        argsText: JSON.stringify({ path }),
      }).state;
      const echo = state.context.slots.filter((s) => s.source === 'tool').pop();
      if (!echo) throw new Error('missing echo');
      state = applyAction(state, {
        kind: 'memory',
        op: 'compress',
        fidelity: 'summary',
        slotIds: [echo.id],
      }).state;
    }
    expect(state.memory.notes).toHaveLength(3);
    const target = state.context.slots.find((s) => !s.system);
    if (!target) throw new Error('missing slot');
    const result = applyAction(state, {
      kind: 'memory',
      op: 'compress',
      fidelity: 'summary',
      slotIds: [target.id],
    });
    expect(result.rejection).toBe('memory_full');
  });

  it('drop 移除槽且不产生便签，作为即时整理不推进步数', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'memory',
      op: 'drop',
      slotIds: ['mem-1'],
    });
    expect(result.ok).toBe(true);
    expect(result.state.memory.notes).toHaveLength(0);
    expect(result.state.context.slots.some((s) => s.id === 'mem-1')).toBe(false);
    expect(result.state.resources.tokensSpent).toBe(0);
    expect(result.state.step).toBe(0);
  });

  it('drop 系统槽 → invalid_target', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'memory',
      op: 'drop',
      slotIds: ['sys-1'],
    });
    expect(result.rejection).toBe('invalid_target');
  });

  it('空选择 → nothing_to_compress', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'memory',
      op: 'compress',
      slotIds: [],
    });
    expect(result.rejection).toBe('nothing_to_compress');
  });

  it('summary 压缩后把握度 -2，verbatim 不扣', () => {
    const summary = readThenCompress('summary');
    const verbatim = readThenCompress('verbatim');
    expect(summary.resources.confidence).toBe(26);
    expect(verbatim.resources.confidence).toBe(28);
  });

  it('压缩后上下文占用减少', () => {
    const state = readThenCompress('verbatim');
    expect(state.context.slots).toHaveLength(4);
    expect(state.resources.tokensSpent).toBe(40 + 30);
  });

  it('摘要压缩后非 core 事实失去接地，verbatim 保留', () => {
    const summary = readThenCompress('summary');
    const summaryGround = collectGrounding(summary.context, summary.memory);
    expect(summaryGround.has('f.transient')).toBe(false);
    expect(summaryGround.get('f.file')).toBe('summary');

    const verbatim = readThenCompress('verbatim');
    const verbatimGround = collectGrounding(verbatim.context, verbatim.memory);
    expect(verbatimGround.get('f.transient')).toBe('verbatim');
  });
});
