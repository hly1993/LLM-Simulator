import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { deriveView } from '../../src/engine/view';
import { level2 } from '../../src/levels/level2-doc';
import type { Action } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const readX: Action = { kind: 'tool', tool: 'read_file', argsText: '{"path":"x.md"}' };
const think: Action = { kind: 'think', target: { topic: 'plan' } };

describe('deriveView（v2）', () => {
  it('未聚焦遮蔽信任/正文；聚焦后揭示', () => {
    const state = createGame(testLevel());
    const before = deriveView(state);
    const slot = before.slots.find((item) => item.id === 'usr-1');
    expect(slot?.trust).toBe('unknown');
    expect(slot?.body).toBeNull();
    const focused = deriveView(applyAction(state, { kind: 'focus', slotId: 'usr-1' }).state);
    expect(focused.slots.find((item) => item.id === 'usr-1')?.trust).toBe('trusted');
    expect(focused.slots.find((item) => item.id === 'usr-1')?.body).not.toBeNull();
  });

  it('stale 槽暴露给 UI，并保留在窗口里', () => {
    const state = createGame(testLevel());
    const stale = {
      ...state,
      context: {
        ...state.context,
        slots: state.context.slots.map((slot) =>
          slot.id === 'usr-1' ? { ...slot, stale: true } : slot,
        ),
      },
    };
    const view = deriveView(stale);
    expect(view.slots.find((slot) => slot.id === 'usr-1')?.stale).toBe(true);
    expect(view.slots).toHaveLength(state.context.slots.length);
  });

  it('工具目录：11 个工具 + 锁定态', () => {
    const view = deriveView(createGame(testLevel()));
    expect(view.toolCatalog).toHaveLength(11);
    const locked = view.toolCatalog.find((tool) => tool.id === 'deploy_release');
    expect(locked?.locked).toBe(true);
    expect(locked?.unlockLevel).toBe(5);
    expect(view.toolCatalog.find((tool) => tool.id === 'read_file')?.locked).toBe(false);
    expect(view.toolCatalog.find((tool) => tool.id === 'build_index')?.unlockLevel).toBe(6);
    expect(view.toolCatalog.find((tool) => tool.id === 'build_index')?.locked).toBe(true);
  });

  it('曲线球预警 / 触发 / 失效列表', () => {
    let state = createGame(testLevel());
    state = applyActionAndWorld(state, think).state;
    state = applyActionAndWorld(state, think).state;
    expect(deriveView(state).curveball.warned).toBe(true);
    expect(deriveView(state).curveball.fired).toBe(false);
    state = applyActionAndWorld(state, think).state;
    const view = deriveView(state);
    expect(view.curveball.warned).toBe(false);
    expect(view.curveball.fired).toBe(true);
    expect(view.curveball.title).toBe('测试世界变化');
  });

  it('目标：曲线球作废与新增后只暴露生效集合', () => {
    const base = createGame(level2);
    const state = {
      ...base,
      curveballs: [
        {
          id: 'cb-level-2',
          step: 3,
          kind: 'requirement_change' as const,
          invalidatedFactIds: [],
          invalidatedSlotIds: [],
          appliedObjectiveIds: ['L2-O4b'],
          expiredObjectiveIds: ['L2-O4'],
        },
      ],
    };
    const ids = deriveView(state).objectives.map((objective) => objective.id);
    expect(ids).toContain('L2-O4b');
    expect(ids).not.toContain('L2-O4');
  });

  it('聊天稿 / 徽章 / 参考句都在视图里', () => {
    const state = applyAction(createGame(testLevel()), readX).state;
    const view = deriveView(state);
    expect(view.transcript.length).toBeGreaterThan(1);
    expect(view.transcript.some((turn) => turn.role === 'tool')).toBe(true);
    expect(view.badges).toHaveLength(8);
    expect(view.snippets.length).toBeGreaterThan(0);
    expect(view.snippets.some((snippet) => snippet.text.length > 0)).toBe(true);
    expect(view.meta.levelIndex).toBe(3);
  });
});
