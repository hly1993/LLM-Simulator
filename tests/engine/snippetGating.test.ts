import { describe, expect, it } from 'vitest';
import { applyActionAndWorld, createGame } from '../../src/engine/engine';
import { deriveView } from '../../src/engine/view';
import { LEVELS } from '../../src/levels';
import type { Action } from '../../src/engine/types';

const tool = (name: string, args: Record<string, unknown>): Action =>
  ({ kind: 'tool', tool: name, argsText: JSON.stringify(args) }) as Action;

describe('参考句按依据解锁（去剧透）', () => {
  it('L1 初始不显示正确答句，检索接地后才显示；错误 20% 选项仍可试错', () => {
    const level = LEVELS['level-1'];
    let state = createGame(level, { mountedTools: ['search_docs'], contextCapacity: 9 });
    const initial = deriveView(state).snippets.map((item) => item.text);
    expect(initial).not.toContain('灰度比例是 5%。');
    expect(initial).not.toContain('发布负责人是林岚。');
    expect(initial).toContain('灰度比例是 20%。');

    state = applyActionAndWorld(state, tool('search_docs', { query: '灰度' })).state;
    state = applyActionAndWorld(state, tool('search_docs', { query: '负责人' })).state;
    const after = deriveView(state).snippets.map((item) => item.text);
    expect(after).toContain('灰度比例是 5%。');
    expect(after).toContain('发布负责人是林岚。');
  });

  it('L4 初始不显示三条隐藏约束摘要，问出后才显示；过期上限仍可见', () => {
    const level = LEVELS['level-4'];
    let state = createGame(level, { mountedTools: ['ask_user'], contextCapacity: 12 });
    const hidden = '需求：筛选项最多 3 个、只对内部用户开放、下周五前上线。';
    const initial = deriveView(state).snippets.map((item) => item.text);
    expect(initial).not.toContain(hidden);
    expect(initial).toContain('按上次的惯例，筛选项上限 5 个。');

    for (const question of ['筛选项最多几个？', '给谁用的？', '什么时候要？']) {
      state = applyActionAndWorld(state, tool('ask_user', { question })).state;
    }
    expect(deriveView(state).snippets.map((item) => item.text)).toContain(hidden);
  });

  it('requiresVerbatim 的模板引用在读取原文前不出现', () => {
    const level = LEVELS['level-2'];
    let state = createGame(level, {
      mountedTools: ['read_file'],
      contextCapacity: 9,
    });
    const quote = '模板标题行是「## 变更」。';
    expect(deriveView(state).snippets.map((item) => item.text)).not.toContain(quote);
    state = applyActionAndWorld(state, tool('read_file', { path: 'docs/template.md' })).state;
    expect(deriveView(state).snippets.map((item) => item.text)).toContain(quote);
  });
});
