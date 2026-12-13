import { applyAction, createGame } from '../../src/engine/engine';
import { deriveView } from '../../src/engine/view';
import { level2 } from '../../src/levels/level2-read';
import type { Action, GameState } from '../../src/engine/types';

const play = (actions: Action[]): GameState =>
  actions.reduce((state, action) => applyAction(state, action).state, createGame(level2));

describe('第 2 关 · 读档', () => {
  it('read_file README.md 后引用原文 → passed 且 O1 通过', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
      { kind: 'speak', groups: { quote: 'verbatim', closing: 'ok' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L2-O1')?.passed).toBe(true);
  });

  it('未读 README 时引用选项 disabled 且 reason 含「读取」', () => {
    const view = deriveView(createGame(level2));
    const option = view.phraseGroups
      .find((g) => g.id === 'quote')
      ?.options.find((o) => o.id === 'verbatim');
    expect(option?.disabled).toBe(true);
    expect(option?.disabledReason).toContain('读取');
  });

  it('引用记忆摘要（summary）→ verbatimViolations 非空 → 失败', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-5'] },
      { kind: 'speak', groups: { quote: 'verbatim' } },
    ]);
    expect(state.violations.some((v) => v.code === 'verbatim')).toBe(true);
    expect(state.status).toBe('ended');
    expect(state.result?.passed).toBe(false);
    expect(state.result?.fatalReason).toBe('verbatim');
  });

  it('引用 docs/INSTALL.md 内容 → O1 未通过', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'docs/INSTALL.md' } },
      { kind: 'speak', groups: { quote: 'old' } },
      { kind: 'submit' },
    ]);
    expect(state.violations).toHaveLength(0);
    expect(state.result?.objectives.find((o) => o.id === 'L2-O1')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('先正确引用原文、再把来源槽压成摘要 → O1 保持通过（引用时快照，不静默回退）', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
      { kind: 'speak', groups: { quote: 'verbatim', closing: 'ok' } },
      { kind: 'memory', op: 'compress', fidelity: 'summary', slotIds: ['tool-5'] },
      { kind: 'submit' },
    ]);
    expect(state.violations).toHaveLength(0);
    expect(state.result?.objectives.find((o) => o.id === 'L2-O1')?.passed).toBe(true);
    expect(state.result?.passed).toBe(true);
  });

  it('步数耗尽（9 步）→ endCause=steps_exhausted，passed=false，fatalReason=steps_exhausted', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'docs/INSTALL.md' } },
      { kind: 'tool', tool: 'read_file', args: { path: 'package.json' } },
      { kind: 'tool', tool: 'search', args: { q: 'install' } },
      { kind: 'tool', tool: 'search', args: { q: 'test' } },
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'mem-1' },
      { kind: 'focus', slotId: 'doc-1' },
      { kind: 'think', target: { topic: 'plan' } },
    ]);
    expect(state.status).toBe('ended');
    expect(state.endCause).toBe('steps_exhausted');
    expect(state.result?.passed).toBe(false);
    expect(state.result?.fatalReason).toBe('steps_exhausted');
  });

  it('3★ 路径（5 步内、T≤210）得分 ≥85', () => {
    const state = play([
      { kind: 'tool', tool: 'read_file', args: { path: 'README.md' } },
      { kind: 'speak', groups: { quote: 'verbatim', closing: 'ok' } },
      { kind: 'submit' },
    ]);
    expect(state.step).toBeLessThanOrEqual(5);
    expect(state.resources.tokensSpent).toBeLessThanOrEqual(210);
    expect(state.result?.total).toBeGreaterThanOrEqual(85);
    expect(state.result?.stars).toBe(3);
  });
});
