/**
 * 脱敏日志（规格 §12.9）。
 * 只允许白名单字段：`event` / `code` / `model` / `latencyMs` / `chars` / `sessionPrefix`。
 * **永不输出**：Authorization、key、完整 prompt、完整响应体、堆栈。
 */
import type { LogLevel } from './env';

export interface LogFields {
  event: string;
  code?: string;
  model?: string;
  latencyMs?: number;
  chars?: number;
  sessionPrefix?: string;
}

export type Logger = (
  level: Exclude<LogLevel, 'silent'>,
  event: string,
  fields?: Omit<LogFields, 'event'>,
) => void;

const ALLOWED_FIELDS = ['code', 'model', 'latencyMs', 'chars', 'sessionPrefix'] as const;

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

export function redactFields(fields: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of ALLOWED_FIELDS) {
    const value = fields[key];
    if (value === undefined) continue;
    if (typeof value === 'string') {
      // 只留前 8 个字符：sessionId 只用于关联，不需要完整值。
      out[key] = key === 'sessionPrefix' ? value.slice(0, 8) : value.slice(0, 80);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = value;
    }
  }
  return out;
}

/** 创建 logger；`sink` 只接收已脱敏的单行字符串（测试可注入）。 */
export function createLogger(options: {
  level: LogLevel;
  sink?: (level: Exclude<LogLevel, 'silent'>, line: string) => void;
}): Logger {
  const threshold = LEVEL_WEIGHT[options.level];
  const sink =
    options.sink ??
    ((level: Exclude<LogLevel, 'silent'>, line: string): void => {
      if (level === 'error' || level === 'warn') {
        console.error(line);
      } else {
        console.log(line);
      }
    });

  return (level, event, fields = {}) => {
    if (LEVEL_WEIGHT[level] > threshold) return;
    const safeEvent = event.replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 60);
    const payload = redactFields(fields);
    const parts = Object.entries(payload)
      .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
      .join(' ');
    sink(level, `[llm] ${safeEvent}${parts ? ` ${parts}` : ''}`);
  };
}
