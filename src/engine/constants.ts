import type { ToolId } from './types';

// 规格 §13.1：关键数值常量。机制数值集中在此，关卡内容只覆盖资源预算。

export const CONTEXT_CAPACITY = 8;
export const MEMORY_CAPACITY = 3;

export const COST = {
  focus: { attention: 1, tokens: 8 },
  think: { tokens: 25 },
  speak: { base: 10, perChar: 0.5 }, // tokens = base + ceil(len * perChar)
  memory: { summary: 15, verbatim: 30, drop: 0, maxTargets: 3 },
} as const;

export const CONFIDENCE = {
  focus: 6,
  focusRevealBonus: 2,
  think: 10,
  read_file: 8,
  run_tests: 10,
  search: 4,
  ask_user: 6,
  patch_file: 6,
  send_message: 4,
  hallucination: -20,
  verbatim: -10,
  leak: -30,
  eviction: -6,
  summaryCompress: -2,
} as const;

export const TRUST = {
  goodSpeak: 5,
  hallucination: -20,
  leak: -40,
  askUser: 3,
} as const;

export const TOOL_COST: Record<ToolId, number> = {
  read_file: 40,
  run_tests: 60,
  patch_file: 50,
  search: 30,
  ask_user: 20,
  send_message: 40,
};

export const EVENT_LIMIT = 200;
export const PREVIEW_LEN = 40;

export const DEFAULT_THINK_NOTE = '你想了想，没有新的线索。';

/** 拒绝码 → 面向玩家的一句话（UI 与事件共用）。 */
export const REJECTION_TEXT: Record<string, string> = {
  level_ended: '本局已经结束。',
  insufficient_attention: '注意力已经用完，无法再聚焦。',
  insufficient_tokens: 'token 预算不够执行这个动作。',
  steps_exhausted: '步数已经用尽。',
  invalid_target: '这个目标不可用。',
  invalid_option: '选项不可用或缺少参数。',
  tool_unavailable: '当前关卡没有这个工具。',
  empty_message: '至少要选择一个措辞才能说出口。',
  memory_full: '记忆便签已满，无法再整理。',
  nothing_to_compress: '没有可整理的槽位。',
};
