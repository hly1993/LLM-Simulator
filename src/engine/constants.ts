import type { BadgeId, ToolId } from './types';

// 规格 §13.1：关键数值常量。机制数值集中在此，关卡内容只覆盖资源预算。

export const CONTEXT_CAPACITY = 8;
export const MEMORY_CAPACITY = 3;
/** 单次说话的字数上限（规格 §6.5）。 */
export const SPEAK_MAX_CHARS = 400;
/** 聊天稿上限：超出丢最旧（规格 §5.2）。 */
export const TRANSCRIPT_LIMIT = 60;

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
  search_docs: 4,
  write_file: 8,
  ask_user: 6,
  patch_file: 6,
  code_subagent: 0,
  send_message: 4,
  deploy_release: 6,
  build_index: 8,
  vector_search: 4,
  view_chunk: 6,
  hallucination: -20,
  verbatim: -10,
  leak: -30,
  eviction: -6,
  summaryCompress: -2,
} as const;

export const TRUST = {
  goodSpeak: 5,
  unverified: -3,
  hallucination: -20,
  verbatim: -8,
  leak: -40,
  askUser: 3,
  assumption: -10,
} as const;

export const TOOL_COST: Record<ToolId, number> = {
  search_docs: 30,
  ask_user: 20,
  read_file: 40,
  write_file: 50,
  run_tests: 60,
  patch_file: 50,
  code_subagent: 120,
  send_message: 40,
  deploy_release: 80,
  build_index: 40,
  vector_search: 20,
  view_chunk: 10,
};

/** 工具解锁阈值：通关第 N 关后解锁（0=初始可用）。单一来源；profile.unlockedTools 与 levels 共用。 */
export const TOOL_UNLOCK: Record<ToolId, number> = {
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
};

export const TOOL_ORDER: ToolId[] = [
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
];

export const TOOL_LABELS: Record<ToolId, string> = {
  search_docs: '检索知识库',
  ask_user: '询问用户',
  read_file: '读取文件',
  write_file: '写文件',
  run_tests: '运行测试',
  patch_file: '应用补丁',
  code_subagent: '代码子 Agent',
  send_message: '发送消息',
  deploy_release: '发布上线',
  build_index: '建立索引',
  vector_search: '向量检索',
  view_chunk: '查看答案',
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
  tool_unavailable: '这个工具还没有挂载。',
  empty_message: '至少要写一句话才能说出口。',
  memory_full: '记忆便签已满，无法再整理。',
  nothing_to_compress: '没有可整理的槽位。',
  message_too_long: '这段话太长了（上限 400 字），说完一件事就够。',
  schema_violation: '工具参数不符合 schema：这次调用没有发生，不花 token、不计步。',
  unknown_tool: '没有这个工具。',
  tool_locked: '这个工具在本关不可用（未支持或未解锁）。',
};

export const BADGE_ORDER: BadgeId[] = [
  'look-before-speak',
  'zero-hallucination',
  'first-try-tool',
  'token-thrifty',
  'clean-context',
  'hypothesis-tested',
  'no-unverified',
  'clarify-first',
];

export const BADGE_NAMES: Record<BadgeId, string> = {
  'look-before-speak': '先查后说',
  'zero-hallucination': '零幻觉',
  'first-try-tool': '一次就成',
  'token-thrifty': '省着花',
  'clean-context': '窗口干净',
  'hypothesis-tested': '迭代验证',
  'no-unverified': '句句可核',
  'clarify-first': '先问后做',
};

/** 曲线球公平性（规格 §9.7）：绝不早于第 3 步、必须预警、最多推迟 2 步。 */
export const CURVEBALL_MIN_STEP = 3;
export const CURVEBALL_MAX_DELAY = 2;
