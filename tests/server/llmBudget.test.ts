import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_ENV, parseDotEnv } from '../../server/env';
import {
  CLIENT_DEFAULT_RETRIES,
  CLIENT_DEFAULT_TIMEOUT_MS,
  SIMULATE_USER_TIMEOUT_MS,
} from '../../src/llm/limits';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const RETRY_DELAY_MS = 250;

describe('客户端 / 服务端超时重试预算一致', () => {
  it('建议回复：客户端默认超时覆盖服务端默认与 .env.example 的最坏耗时，默认不重试', () => {
    expect(CLIENT_DEFAULT_RETRIES).toBe(0);
    expect(CLIENT_DEFAULT_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);

    const serverWorst =
      DEFAULT_ENV.timeoutMs * (1 + DEFAULT_ENV.maxRetries) +
      RETRY_DELAY_MS * DEFAULT_ENV.maxRetries;
    expect(CLIENT_DEFAULT_TIMEOUT_MS).toBeGreaterThanOrEqual(serverWorst + 1000);

    const example = parseDotEnv(readFileSync(path.join(repoRoot, '.env.example'), 'utf8'));
    expect(example.LLM_TIMEOUT_MS).toBe('60000');
    expect(example.LLM_MAX_RETRIES).toBe('0');
    const exampleWorst =
      Number(example.LLM_TIMEOUT_MS) * (1 + Number(example.LLM_MAX_RETRIES)) +
      RETRY_DELAY_MS * Number(example.LLM_MAX_RETRIES);
    expect(CLIENT_DEFAULT_TIMEOUT_MS).toBeGreaterThanOrEqual(exampleWorst + 1000);
  });

  it('用户模拟轮独立为 8s 硬上限（玩法节奏），不受 LLM_TIMEOUT_MS / suggest 超时放宽', () => {
    expect(SIMULATE_USER_TIMEOUT_MS).toBe(8000);
    expect(SIMULATE_USER_TIMEOUT_MS).toBeLessThanOrEqual(CLIENT_DEFAULT_TIMEOUT_MS);
    // .env.example 必须明确提示 8s 上限，避免把 LLM_TIMEOUT_MS 调大后误以为用户轮也会等满。
    const exampleText = readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
    expect(exampleText).toContain('8s');
    expect(exampleText).toContain('simulate-user');
  });
});
