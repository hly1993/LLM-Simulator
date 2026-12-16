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
    expect(before.mountedTools).toEqual(state.mountedTools);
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

  it('工具目录：12 个工具、新解锁阈值 + 锁定态（locked = 本关未提供）', () => {
    const view = deriveView(createGame(testLevel()));
    expect(view.toolCatalog).toHaveLength(12);

    const deploy = view.toolCatalog.find((tool) => tool.id === 'deploy_release');
    expect(deploy?.locked).toBe(true);
    expect(deploy?.unlockLevel).toBe(4);

    const read = view.toolCatalog.find((tool) => tool.id === 'read_file');
    expect(read?.locked).toBe(false);
    expect(read?.unlockLevel).toBe(1);

    const build = view.toolCatalog.find((tool) => tool.id === 'build_index');
    expect(build?.unlockLevel).toBe(5);
    expect(build?.locked).toBe(true);

    // TOOL_UNLOCK 新阈值（通关第 N 关后解锁）全表。
    const unlock = Object.fromEntries(
      view.toolCatalog.map((tool) => [tool.id, tool.unlockLevel]),
    );
    expect(unlock).toEqual({
      search_docs: 0,
      ask_user: 0,
      read_file: 1,
      write_file: 1,
      run_tests: 2,
      patch_file: 2,
      code_subagent: 2,
      send_message: 3,
      deploy_release: 4,
      build_index: 5,
      vector_search: 5,
      view_chunk: 5,
    });

    // 夹具支持 read_file/run_tests/patch_file/code_subagent/send_message。
    const subagent = view.toolCatalog.find((tool) => tool.id === 'code_subagent');
    expect(subagent).toMatchObject({
      label: '代码子 Agent',
      tokens: 120,
      locked: false,
      unlockLevel: 2,
    });
    expect(view.toolCatalog.find((tool) => tool.id === 'send_message')?.locked).toBe(false);
    expect(view.toolCatalog.find((tool) => tool.id === 'search_docs')?.locked).toBe(true);
  });

  it('GameView.mountedTools 反映本局挂载（显式 loadout）', () => {
    const state = createGame(testLevel(), { mountedTools: ['read_file', 'code_subagent'] });
    const view = deriveView(state);
    expect(view.mountedTools).toEqual(['read_file', 'code_subagent']);
    // 视图是拷贝：改视图不影响状态。
    view.mountedTools.push('send_message');
    expect(state.mountedTools).toEqual(['read_file', 'code_subagent']);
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
