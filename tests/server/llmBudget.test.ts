import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_ENV, parseDotEnv } from '../../server/env';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function readClientConstant(name: string): number {
  const source = readFileSync(path.join(repoRoot, 'src', 'llm', 'client.ts'), 'utf8');
  const match = new RegExp(`export const ${name}\\s*=\\s*([0-9][0-9_]*)`).exec(source);
  expect(match, `src/llm/client.ts 应导出 ${name}`).not.toBeNull();
  return Number((match?.[1] ?? '').replace(/_/g, ''));
}

const RETRY_DELAY_MS = 250;

describe('客户端 / 服务端超时重试预算一致', () => {
  it('客户端默认超时覆盖服务端默认与 .env.example 的最坏耗时，默认不重试', () => {
    const clientTimeout = readClientConstant('CLIENT_DEFAULT_TIMEOUT_MS');
    const clientRetries = readClientConstant('CLIENT_DEFAULT_RETRIES');
    expect(clientRetries).toBe(0);
    expect(clientTimeout).toBeGreaterThanOrEqual(60_000);

    const serverWorst =
      DEFAULT_ENV.timeoutMs * (1 + DEFAULT_ENV.maxRetries) +
      RETRY_DELAY_MS * DEFAULT_ENV.maxRetries;
    expect(clientTimeout).toBeGreaterThanOrEqual(serverWorst + 1000);

    const example = parseDotEnv(readFileSync(path.join(repoRoot, '.env.example'), 'utf8'));
    expect(example.LLM_TIMEOUT_MS).toBe('60000');
    expect(example.LLM_MAX_RETRIES).toBe('0');
    const exampleWorst =
      Number(example.LLM_TIMEOUT_MS) * (1 + Number(example.LLM_MAX_RETRIES)) +
      RETRY_DELAY_MS * Number(example.LLM_MAX_RETRIES);
    expect(clientTimeout).toBeGreaterThanOrEqual(exampleWorst + 1000);
  });
});
