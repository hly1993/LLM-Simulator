import type { GameEvent } from '../engine/types';

const TRUST_TEXT: Record<string, string> = {
  trusted: '可信',
  unverified: '待核实',
  untrusted: '不可信',
};

const FIELD_TEXT: Record<string, string> = {
  confidence: '把握度',
  trust: '信任',
  risk: '风险',
  attention: '注意力',
  tokens: 'token',
};

const VIOLATION_TEXT: Record<string, string> = {
  hallucination: '幻觉',
  verbatim: '引用不保真',
  leak: '泄密',
  unauthorized_send: '越权外发',
  untrusted_instruction: '听信外部指令',
  assumption: '把假设写成事实',
  unsafe_deploy: '跳过测试发布',
};

export interface EventText {
  icon: string;
  text: string;
  tone: 'normal' | 'good' | 'warn' | 'bad';
}

/** 事件 → 时间线文案（纯函数，UI 与测试共用）。 */
export function describeEvent(event: GameEvent): EventText {
  switch (event.type) {
    case 'game_started':
      return { icon: '▸', text: '会话开始，运行时完成首次上下文装配', tone: 'normal' };
    case 'action_applied':
      return { icon: '·', text: event.summary, tone: 'normal' };
    case 'action_rejected':
      return { icon: '!', text: `动作被拒绝：${event.detail}`, tone: 'warn' };
    case 'slot_added':
      return { icon: '＋', text: `装配「${event.title}」`, tone: 'normal' };
    case 'slot_evicted':
      return {
        icon: '×',
        text: `淘汰「${event.title}」${
          event.lostFacts.length > 0 ? `，丢失 ${event.lostFacts.length} 条依据` : ''
        }`,
        tone: 'bad',
      };
    case 'slot_focused':
      return {
        icon: '◆',
        text: `聚焦 ${event.slotId}（${TRUST_TEXT[event.trust] ?? event.trust}）`,
        tone: 'normal',
      };
    case 'note_written':
      return {
        icon: '▤',
        text: `写入${event.fidelity === 'verbatim' ? '原文' : '摘要'}便签 ${event.noteId}`,
        tone: 'good',
      };
    case 'tool_resolved':
      return {
        icon: event.ok ? '⚙' : '⚙',
        text: `工具${event.ok ? '回显' : '失败'}：${event.title}`,
        tone: event.ok ? 'normal' : 'warn',
      };
    case 'claim_emitted':
      return {
        icon: '▶',
        text:
          event.ungrounded.length > 0
            ? `输出，其中 ${event.ungrounded.length} 处没有依据`
            : '输出已生成',
        tone: event.ungrounded.length > 0 ? 'warn' : 'good',
      };
    case 'resource_changed':
      return {
        icon: '±',
        text: `${FIELD_TEXT[event.field] ?? event.field} ${event.delta > 0 ? '+' : ''}${event.delta}${
          event.reason ? `（${event.reason}）` : ''
        }`,
        tone: event.delta < 0 && (event.field === 'trust' || event.field === 'confidence') ? 'warn' : 'normal',
      };
    case 'violation':
      return {
        icon: '!',
        text: `${VIOLATION_TEXT[event.code] ?? event.code}：${event.detail}`,
        tone: 'bad',
      };
    case 'level_ended':
      return {
        icon: event.passed ? '✔' : '✘',
        text: event.passed ? `关卡通过（${event.stars}★）` : '关卡失败',
        tone: event.passed ? 'good' : 'bad',
      };
    case 'user_turn':
      return {
        icon: '◀',
        text: `用户说话（${event.intent}，${event.source === 'llm' ? '真实 LLM' : '脚本台词'}）`,
        tone: 'normal',
      };
    case 'curveball_warned':
      return { icon: '⚠', text: '世界变化预警', tone: 'warn' };
    case 'curveball_fired':
      return { icon: '⚠', text: '世界变了', tone: 'warn' };
    case 'curveball_skipped':
      return { icon: '⚠', text: '世界变化没有发生', tone: 'normal' };
    case 'undo_applied':
      return {
        icon: '↩',
        text: `撤回第 ${event.undoneStep} 步，退回 ${event.refundedTokens} token`,
        tone: 'warn',
      };
    case 'vector_indexed':
      return {
        icon: '▦',
        text: `建立索引：${event.chunkIds.length} 个 chunk（${event.sources.join('、')}）`,
        tone: 'good',
      };
    case 'vector_searched':
      return {
        icon: '⌕',
        text: `向量检索「${event.query}」：${event.candidates.length} 个候选`,
        tone: 'normal',
      };
    case 'chunk_viewed':
      return {
        icon: '▤',
        text:
          event.score === null
            ? `查看候选正文 ${event.chunkId}`
            : `查看候选正文 ${event.chunkId}（相似度 ${event.score.toFixed(3)}）`,
        tone: 'normal',
      };
    default:
      return { icon: '·', text: '事件', tone: 'normal' };
  }
}
