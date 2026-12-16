import {
  CONFIDENCE,
  REJECTION_TEXT,
  TOOL_COST,
  TOOL_LABELS,
  TOOL_ORDER,
  TOOL_UNLOCK,
} from '../../src/engine/constants';
import {
  ACTION_RESPONSE_SECONDS,
  TOOL_RESPONSE_SECONDS,
  isDelayedAction,
  responseBaseSecondsForAction,
  waitSecondsForAction,
} from '../../src/engine/responseTime';
import type { Action, ToolId } from '../../src/engine/types';

const toolAction = (tool: ToolId, argsText = '{}'): Action => ({ kind: 'tool', tool, argsText });

describe('响应时间单一来源', () => {
  it('ACTION_RESPONSE_SECONDS 精确值', () => {
    expect(ACTION_RESPONSE_SECONDS).toEqual({
      focus: 0,
      think: 0.9,
      speak: 0.6,
      memory: 0,
      submit: 0,
    });
  });

  it('TOOL_RESPONSE_SECONDS 12 项精确值（含 code_subagent=3.0）', () => {
    expect(TOOL_RESPONSE_SECONDS).toEqual({
      search_docs: 0.8,
      ask_user: 0.6,
      read_file: 1.0,
      write_file: 1.2,
      run_tests: 1.5,
      patch_file: 1.2,
      code_subagent: 3.0,
      send_message: 1.0,
      deploy_release: 2.0,
      build_index: 1.0,
      vector_search: 0.8,
      view_chunk: 0.5,
    });
    expect(Object.keys(TOOL_RESPONSE_SECONDS)).toHaveLength(12);
  });

  it('响应时间表覆盖 TOOL_ORDER 全部工具且都为正数', () => {
    expect([...TOOL_ORDER].sort()).toEqual(Object.keys(TOOL_RESPONSE_SECONDS).sort());
    for (const id of TOOL_ORDER) {
      expect(TOOL_RESPONSE_SECONDS[id], id).toBeGreaterThan(0);
    }
  });

  it('isDelayedAction：仅 speak/think/tool 延迟；focus/memory/submit 即时', () => {
    expect(isDelayedAction({ kind: 'speak', text: '核心事实成立。' })).toBe(true);
    expect(isDelayedAction({ kind: 'think', target: { topic: 'plan' } })).toBe(true);
    expect(isDelayedAction(toolAction('read_file', '{"path":"x.md"}'))).toBe(true);
    expect(isDelayedAction({ kind: 'focus', slotId: 'sys-1' })).toBe(false);
    expect(isDelayedAction({ kind: 'memory', op: 'drop', slotIds: ['usr-1'] })).toBe(false);
    expect(isDelayedAction({ kind: 'submit' })).toBe(false);
  });

  it('responseBaseSecondsForAction：说话 0.6 / 思考 0.9 / 工具表值 / 即时 0', () => {
    expect(responseBaseSecondsForAction({ kind: 'focus', slotId: 'sys-1' })).toBe(0);
    expect(responseBaseSecondsForAction({ kind: 'memory', op: 'drop', slotIds: ['usr-1'] })).toBe(0);
    expect(responseBaseSecondsForAction({ kind: 'submit' })).toBe(0);
    expect(responseBaseSecondsForAction({ kind: 'speak', text: 'hi' })).toBe(0.6);
    expect(responseBaseSecondsForAction({ kind: 'think', target: { topic: 'risk' } })).toBe(0.9);
    for (const id of TOOL_ORDER) {
      expect(responseBaseSecondsForAction(toolAction(id)), id).toBe(TOOL_RESPONSE_SECONDS[id]);
    }
    // 运行时未知工具回退 0（正常会被工具校验拒绝，不会进入等待）。
    expect(responseBaseSecondsForAction(toolAction('mystery' as ToolId))).toBe(0);
  });

  it('waitSecondsForAction = base / speed；速度非法/非正按 1 处理', () => {
    const speak: Action = { kind: 'speak', text: 'hi' };
    const think: Action = { kind: 'think', target: { topic: 'plan' } };
    const subagent = toolAction('code_subagent', '{"request":"诊断"}');
    expect(waitSecondsForAction(speak, 1.0)).toBeCloseTo(0.6, 10);
    expect(waitSecondsForAction(think, 1.0)).toBeCloseTo(0.9, 10);
    expect(waitSecondsForAction(subagent, 1.0)).toBeCloseTo(3.0, 10);
    expect(waitSecondsForAction(speak, 2)).toBeCloseTo(0.3, 10);
    expect(waitSecondsForAction(subagent, 0.5)).toBeCloseTo(6.0, 10);
    expect(waitSecondsForAction(speak, 0)).toBeCloseTo(0.6, 10);
    expect(waitSecondsForAction(speak, -2)).toBeCloseTo(0.6, 10);
    expect(waitSecondsForAction(speak, Number.NaN)).toBeCloseTo(0.6, 10);
    expect(waitSecondsForAction({ kind: 'focus', slotId: 'sys-1' }, 0.5)).toBe(0);
  });
});

describe('工具常量（t3 共享基座）', () => {
  it('TOOL_UNLOCK 新语义：通关第 N 关后解锁的阈值', () => {
    expect(TOOL_UNLOCK).toEqual({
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
  });

  it('TOOL_ORDER 12 项且 code_subagent 位于 patch_file 与 send_message 之间', () => {
    expect(TOOL_ORDER).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
      'send_message',
      'deploy_release',
      'build_index',
      'vector_search',
      'view_chunk',
    ]);
  });

  it('TOOL_COST / TOOL_LABELS / CONFIDENCE 含 code_subagent', () => {
    expect(TOOL_COST.code_subagent).toBe(120);
    expect(TOOL_LABELS.code_subagent).toBe('代码子 Agent');
    expect(CONFIDENCE.code_subagent).toBe(0);
    // 既有 11 个工具的成本与标签不变。
    expect(TOOL_COST.search_docs).toBe(30);
    expect(TOOL_COST.ask_user).toBe(20);
    expect(TOOL_COST.read_file).toBe(40);
    expect(TOOL_COST.write_file).toBe(50);
    expect(TOOL_COST.run_tests).toBe(60);
    expect(TOOL_COST.patch_file).toBe(50);
    expect(TOOL_COST.send_message).toBe(40);
    expect(TOOL_COST.deploy_release).toBe(80);
    expect(TOOL_COST.build_index).toBe(40);
    expect(TOOL_COST.vector_search).toBe(20);
    expect(TOOL_COST.view_chunk).toBe(10);
    for (const id of TOOL_ORDER) {
      expect(Number.isFinite(TOOL_COST[id]), id).toBe(true);
      expect(TOOL_LABELS[id]?.length, id).toBeGreaterThan(0);
      expect(Number.isFinite(TOOL_UNLOCK[id]), id).toBe(true);
    }
  });

  it('REJECTION_TEXT 更新 tool_unavailable / tool_locked，其余保持既有文案', () => {
    expect(REJECTION_TEXT.tool_unavailable).toBe('这个工具还没有挂载。');
    expect(REJECTION_TEXT.tool_locked).toBe('这个工具在本关不可用（未支持或未解锁）。');
    expect(REJECTION_TEXT.unknown_tool).toBe('没有这个工具。');
    expect(REJECTION_TEXT.insufficient_tokens).toBe('token 预算不够执行这个动作。');
    expect(REJECTION_TEXT.schema_violation).toContain('工具参数不符合 schema');
  });
});
