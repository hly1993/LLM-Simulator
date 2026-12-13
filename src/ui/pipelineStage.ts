import type { ActionKind } from '../engine/types';

export type PipelineStage = 'input' | 'assemble' | 'core' | 'tool' | 'output';

/**
 * 动作 → 运行时管线阶段。纯映射：告诉玩家「刚才那件事发生在内部管线的哪一段」。
 * focus / think / memory 都发生在上下文装配；speak 与 submit 落在输出；tool 落在工具路由。
 */
export function stageForAction(kind: ActionKind | null): PipelineStage {
  switch (kind) {
    case 'focus':
    case 'think':
    case 'memory':
      return 'assemble';
    case 'speak':
    case 'submit':
      return 'output';
    case 'tool':
      return 'tool';
    default:
      return 'core';
  }
}

export const PIPELINE_STAGES: Array<{ id: PipelineStage; label: string }> = [
  { id: 'input', label: '输入' },
  { id: 'assemble', label: '上下文装配' },
  { id: 'core', label: '模型核心' },
  { id: 'tool', label: '工具路由' },
  { id: 'output', label: '输出' },
];
