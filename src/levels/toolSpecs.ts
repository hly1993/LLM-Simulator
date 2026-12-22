import { TOOL_COST, TOOL_LABELS, TOOL_UNLOCK } from '../engine/constants';
import type { ParamSpec, ToolErrorRule, ToolResultRule, ToolId, ToolSpec } from '../engine/types';

export interface ToolInput {
  id: ToolId;
  hint: string;
  params: ParamSpec[];
  rules: ToolResultRule[];
  errors?: ToolErrorRule[];
  /** 缺省普通工具；'subagent' 表示子 Agent（不可写世界/不可自动通关）。 */
  kind?: 'subagent';
}

/** 8 个工具的价格与解锁关卡是全局常量（规格 §7.1）；关卡只写参数与结果。 */
export function defineTool(input: ToolInput): ToolSpec {
  return {
    id: input.id,
    label: TOOL_LABELS[input.id],
    hint: input.hint,
    tokens: TOOL_COST[input.id],
    params: input.params,
    unlockLevel: TOOL_UNLOCK[input.id],
    ...(input.kind !== undefined ? { kind: input.kind } : {}),
    errors: input.errors ?? [],
    rules: input.rules,
  };
}

export function textParam(
  name: string,
  label: string,
  options: {
    maxLength: number;
    placeholder?: string;
    help?: string;
    required?: boolean;
    example?: ParamSpec['example'];
  },
): ParamSpec {
  return {
    name,
    label,
    kind: 'text',
    maxLength: options.maxLength,
    ...(options.placeholder !== undefined ? { placeholder: options.placeholder } : {}),
    ...(options.help !== undefined ? { help: options.help } : {}),
    ...(options.required !== undefined ? { required: options.required } : {}),
    ...(options.example !== undefined ? { example: options.example } : {}),
  };
}

export function choiceParam(
  name: string,
  label: string,
  choices: Array<string | { value: string; label: string }>,
  options: { help?: string; required?: boolean } = {},
): ParamSpec {
  return {
    name,
    label,
    kind: 'choice',
    choices: choices.map((choice) =>
      typeof choice === 'string' ? { value: choice, label: choice } : choice,
    ),
    ...(options.help !== undefined ? { help: options.help } : {}),
    ...(options.required !== undefined ? { required: options.required } : {}),
  };
}
