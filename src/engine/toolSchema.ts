import type { LevelDefinition, ToolArgValue, ToolSpec } from './types';

export type ToolSchemaErrorCode =
  | 'json_parse'
  | 'unknown_tool'
  | 'unknown_param'
  | 'missing_param'
  | 'type_mismatch'
  | 'not_in_enum'
  | 'out_of_range'
  | 'too_long';

export interface ToolSchemaError {
  code: ToolSchemaErrorCode;
  field?: string;
  message: string;
  hint: string;
  position?: number;
}

export type ToolCallParse =
  | { ok: true; args: Record<string, ToolArgValue> }
  | { ok: false; error: ToolSchemaError };

function propertyOf(tool: ToolSpec, name: string): Record<string, unknown> {
  const param = tool.params.find((item) => item.name === name);
  if (!param) return {};
  switch (param.kind) {
    case 'choice':
      return {
        type: 'string',
        enum: (param.choices ?? []).map((choice) => choice.value),
      };
    case 'number':
      return {
        type: 'number',
        ...(param.min !== undefined ? { minimum: param.min } : {}),
        ...(param.max !== undefined ? { maximum: param.max } : {}),
      };
    case 'boolean':
      return { type: 'boolean' };
    default:
      return {
        type: 'string',
        ...(param.maxLength !== undefined
          ? { minLength: param.required === false ? 0 : 1, maxLength: param.maxLength }
          : {}),
      };
  }
}

/** 由 ParamSpec 生成 JSON Schema（面向玩家的单一事实源，也用于校验）。 */
export function toolJsonSchema(tool: ToolSpec): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const param of tool.params) {
    properties[param.name] = propertyOf(tool, param.name);
    if (param.required !== false) required.push(param.name);
  }
  return {
    type: 'object',
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
    properties,
  };
}

function typeError(field: string, label: string, expected: string): ToolCallParse {
  return {
    ok: false,
    error: {
      code: 'type_mismatch',
      field,
      message: `参数「${label}」需要 ${expected}。`,
      hint: '按 schema 卡里的类型写：数字不加引号，布尔写 true/false。',
    },
  };
}

function positionOf(message: string): number | undefined {
  const matched = /position (\d+)/i.exec(message);
  if (!matched) return undefined;
  const parsed = Number.parseInt(matched[1] ?? '', 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * JSON 调用解析与 schema 校验（规格 §7.2/§7.3）。
 * schema 错误发生在「调用还没发生」的那一层：不计步、不扣 token、不返回结果。
 */
export function parseToolCall(
  level: LevelDefinition,
  toolId: string,
  argsText: string,
): ToolCallParse {
  const tool = level.tools.find((item) => item.id === toolId);
  if (!tool) {
    return {
      ok: false,
      error: {
        code: 'unknown_tool',
        message: `当前关卡没有工具「${toolId}」。`,
        hint: '在工具页签里挑一个已解锁的工具。',
      },
    };
  }

  const text = argsText.trim();
  if (text.length === 0) {
    return {
      ok: false,
      error: {
        code: 'json_parse',
        message: '参数是空的。',
        hint: `先写一个 JSON 对象，例如 {"${tool.params[0]?.name ?? 'query'}": "…"}。`,
      },
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'JSON 解析失败';
    const position = positionOf(message);
    return {
      ok: false,
      error: {
        code: 'json_parse',
        message: 'JSON 解析失败：括号、引号或逗号写错了。',
        hint: '键和字符串值都要用双引号；最后一个参数后面不要多写逗号。',
        ...(position !== undefined ? { position } : {}),
      },
    };
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ok: false,
      error: {
        code: 'type_mismatch',
        message: '调用参数必须是一个 JSON 对象。',
        hint: '最外层用 { }，例如 {"query":"灰度"}。',
      },
    };
  }

  const record = raw as Record<string, unknown>;
  const args: Record<string, ToolArgValue> = {};

  for (const key of Object.keys(record)) {
    if (!tool.params.some((param) => param.name === key)) {
      return {
        ok: false,
        error: {
          code: 'unknown_param',
          field: key,
          message: `没有参数「${key}」。`,
          hint: `这个工具的合法参数：${tool.params.map((param) => param.name).join('、') || '无'}。`,
        },
      };
    }
  }

  for (const param of tool.params) {
    const value = record[param.name];
    const required = param.required !== false;
    if (value === undefined) {
      if (!required) continue;
      return {
        ok: false,
        error: {
          code: 'missing_param',
          field: param.name,
          message: `缺少必填参数「${param.label}」。`,
          hint: `在 JSON 里补上 "${param.name}"。`,
        },
      };
    }

    if (param.kind === 'text' || param.kind === 'choice') {
      if (typeof value !== 'string') return typeError(param.name, param.label, '字符串');
      if (value.trim().length === 0) {
        if (required) {
          return {
            ok: false,
            error: {
              code: 'missing_param',
              field: param.name,
              message: `参数「${param.label}」不能是空字符串。`,
              hint: '写点具体内容再调用。',
            },
          };
        }
        continue;
      }
      if (param.kind === 'choice') {
        const choices = (param.choices ?? []).map((choice) => choice.value);
        if (!choices.includes(value)) {
          return {
            ok: false,
            error: {
              code: 'not_in_enum',
              field: param.name,
              message: `参数「${param.label}」不在可选范围里。`,
              hint: `只能填：${choices.join('、')}（逐字匹配）。`,
            },
          };
        }
      }
      if (param.maxLength !== undefined && value.length > param.maxLength) {
        return {
          ok: false,
          error: {
            code: 'too_long',
            field: param.name,
            message: `参数「${param.label}」超过 ${param.maxLength} 字。`,
            hint: '压缩到上限以内再发。',
          },
        };
      }
      args[param.name] = value;
      continue;
    }

    if (param.kind === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return typeError(param.name, param.label, '数字');
      }
      if (
        (param.min !== undefined && value < param.min) ||
        (param.max !== undefined && value > param.max)
      ) {
        return {
          ok: false,
          error: {
            code: 'out_of_range',
            field: param.name,
            message: `参数「${param.label}」超出范围（${param.min ?? '-∞'}..${param.max ?? '+∞'}）。`,
            hint: '改成范围内的数字。',
          },
        };
      }
      args[param.name] = value;
      continue;
    }

    if (typeof value !== 'boolean') return typeError(param.name, param.label, '布尔值');
    args[param.name] = value;
  }

  return { ok: true, args };
}
