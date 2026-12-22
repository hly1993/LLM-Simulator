import type { Action, ToolId } from './types';

/**
 * 响应时间单一来源（规格 §5.3 / §6.3）：
 * 基础秒数按动作/工具固定；真实等待（UI）与结算统计（引擎）共用本表。
 */
export const ACTION_RESPONSE_SECONDS: Record<Exclude<Action['kind'], 'tool'>, number> = {
  focus: 0,
  think: 0.9,
  speak: 0.6,
  memory: 0,
  submit: 0,
};

export const TOOL_RESPONSE_SECONDS: Record<ToolId, number> = {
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
};

/** 动作的基础响应秒数：focus/memory/submit -> 0；speak -> 0.6；think -> 0.9；tool -> 工具表值。 */
export function responseBaseSecondsForAction(action: Action): number {
  if (action.kind === 'tool') return TOOL_RESPONSE_SECONDS[action.tool] ?? 0;
  return ACTION_RESPONSE_SECONDS[action.kind];
}

/** 只有说话/思考/工具（含子 Agent）属于需要真实等待的延迟动作；聚焦/记忆/提交即时。 */
export function isDelayedAction(
  action: Action,
): action is Extract<Action, { kind: 'speak' | 'think' | 'tool' }> {
  return action.kind === 'speak' || action.kind === 'think' || action.kind === 'tool';
}

/** 等待秒数 = base / reasoningSpeed；快速模式只压缩真实等待，不改变引擎统计。 */
export function waitSecondsForAction(
  action: Action,
  reasoningSpeed: number,
  quickMode = false,
): number {
  const speed = reasoningSpeed > 0 ? reasoningSpeed : 1;
  const seconds = responseBaseSecondsForAction(action) / speed;
  return quickMode ? seconds * 0.25 : seconds;
}
