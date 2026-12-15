/**
 * 环境配置解析（规格 §12.2）。
 * 优先级：`process.env` > `.env` 文件 > 默认值。手写 20 行解析，不引入 dotenv。
 * **key 只在这一个模块与 provider.ts 里被读取**（规格 §12.9）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_MAX_RETRIES,
  DEFAULT_TIMEOUT_MS,
  MAX_INPUT_CHARS,
  MAX_OUTPUT_TOKENS,
} from '../shared/limits';
import { parseTrustedProxies } from './clientIp';

export type LogLevel = 'silent' | 'error' | 'warn' | 'info' | 'debug';

export const LOG_LEVELS: readonly LogLevel[] = ['silent', 'error', 'warn', 'info', 'debug'];

export interface AppEnv {
  host: string;
  port: number;
  llmBaseUrl: string;
  llmKey: string;
  llmModel: string;
  timeoutMs: number;
  maxRetries: number;
  maxInputChars: number;
  maxOutputTokens: number;
  temperatureUser: number;
  temperatureSuggest: number;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  logLevel: LogLevel;
  /** 额外受信反向代理 IP/CIDR（loopback 永远受信）。 */
  trustedProxies: readonly string[];
}

export const DEFAULT_ENV: Readonly<AppEnv> = Object.freeze({
  host: '127.0.0.1',
  port: 8787,
  llmBaseUrl: 'https://api.deepseek.com/v1',
  llmKey: '',
  llmModel: 'deepseek-chat',
  timeoutMs: DEFAULT_TIMEOUT_MS,
  maxRetries: DEFAULT_MAX_RETRIES,
  maxInputChars: MAX_INPUT_CHARS,
  maxOutputTokens: MAX_OUTPUT_TOKENS,
  temperatureUser: 0.8,
  temperatureSuggest: 0.4,
  rateLimitWindowMs: 60_000,
  rateLimitMax: 40,
  logLevel: 'info',
  trustedProxies: Object.freeze([] as string[]),
});

/** 解析 `.env` 文本：跳过空行/注释，按第一个 `=` 切分，去掉成对引号。 */
export function parseDotEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key) continue;
    let value = line.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function readDotEnvFile(cwd: string): Record<string, string> {
  try {
    return parseDotEnv(readFileSync(path.join(cwd, '.env'), 'utf8'));
  } catch {
    return {};
  }
}

function readString(
  pick: (name: string) => string | undefined,
  name: string,
  fallback: string,
): string {
  const raw = pick(name);
  if (typeof raw !== 'string') return fallback;
  return raw.trim() === '' ? fallback : raw;
}

function readInt(
  pick: (name: string) => string | undefined,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = pick(name);
  if (raw === undefined) return fallback;
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(value) || Number.isNaN(value)) return fallback;
  if (value < min || value > max) return fallback;
  return value;
}

function readFloat(
  pick: (name: string) => string | undefined,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = pick(name);
  if (raw === undefined) return fallback;
  const value = Number.parseFloat(raw.trim());
  if (!Number.isFinite(value) || Number.isNaN(value)) return fallback;
  if (value < min || value > max) return fallback;
  return value;
}

function readLogLevel(pick: (name: string) => string | undefined): LogLevel {
  const raw = pick('LOG_LEVEL');
  const value = raw?.trim().toLowerCase();
  return (LOG_LEVELS as readonly string[]).includes(value ?? '')
    ? (value as LogLevel)
    : DEFAULT_ENV.logLevel;
}

/**
 * 读取配置。`cwd` 决定 `.env` 的位置；`processEnv` 便于测试注入。
 * 任何非法值都回退默认值，绝不抛错。
 */
export function readEnv(
  cwd: string = process.cwd(),
  processEnv: NodeJS.ProcessEnv = process.env,
): AppEnv {
  const fileEnv = readDotEnvFile(cwd);
  const pick = (name: string): string | undefined => processEnv[name] ?? fileEnv[name];

  return {
    host: readString(pick, 'HOST', DEFAULT_ENV.host),
    port: readInt(pick, 'PORT', DEFAULT_ENV.port, 1, 65_535),
    llmBaseUrl: readString(pick, 'LLM_BASE_URL', DEFAULT_ENV.llmBaseUrl),
    llmKey: (pick('LLM_API_KEY') ?? '').trim(),
    llmModel: readString(pick, 'LLM_MODEL', DEFAULT_ENV.llmModel),
    timeoutMs: readInt(pick, 'LLM_TIMEOUT_MS', DEFAULT_ENV.timeoutMs, 1, 300_000),
    maxRetries: readInt(pick, 'LLM_MAX_RETRIES', DEFAULT_ENV.maxRetries, 0, 5),
    maxInputChars: readInt(pick, 'LLM_MAX_INPUT_CHARS', DEFAULT_ENV.maxInputChars, 100, 1_000_000),
    maxOutputTokens: readInt(pick, 'LLM_MAX_OUTPUT_TOKENS', DEFAULT_ENV.maxOutputTokens, 16, 8192),
    temperatureUser: readFloat(pick, 'LLM_TEMPERATURE_USER', DEFAULT_ENV.temperatureUser, 0, 2),
    temperatureSuggest: readFloat(
      pick,
      'LLM_TEMPERATURE_SUGGEST',
      DEFAULT_ENV.temperatureSuggest,
      0,
      2,
    ),
    rateLimitWindowMs: readInt(
      pick,
      'RATE_LIMIT_WINDOW_MS',
      DEFAULT_ENV.rateLimitWindowMs,
      1,
      3_600_000,
    ),
    rateLimitMax: readInt(pick, 'RATE_LIMIT_MAX', DEFAULT_ENV.rateLimitMax, 1, 100_000),
    logLevel: readLogLevel(pick),
    trustedProxies: parseTrustedProxies(pick('TRUSTED_PROXIES')),
  };
}

/** 有可用 key 才走进线模式；占位符（`<your-key>`、`xxx`）一律视为没有 key。 */
export function hasKey(env: Pick<AppEnv, 'llmKey'>): boolean {
  const key = (env.llmKey ?? '').trim();
  if (!key) return false;
  if (/^<.*>$/.test(key)) return false;
  if (/^(your|changeme|change-me|todo|xxx|placeholder|sk-xxx)/i.test(key)) return false;
  return true;
}

/** 用默认值补齐部分配置（测试与嵌入使用）。 */
export function resolveEnv(partial: Partial<AppEnv> = {}): AppEnv {
  return { ...DEFAULT_ENV, ...partial };
}
