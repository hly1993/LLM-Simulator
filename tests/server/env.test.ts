import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DEFAULT_ENV, hasKey, readEnv, resolveEnv } from '../../server/env';
import { makeEnv } from './fixtures';

function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), 'agent-internals-env-'));
}

describe('server/env readEnv', () => {
  it('没有任何配置时返回规格 §12.2 的默认值', () => {
    const cwd = tempDir();
    const env = readEnv(cwd, {});
    expect(env.host).toBe('127.0.0.1');
    expect(env.port).toBe(8787);
    expect(env.llmBaseUrl).toBe(DEFAULT_ENV.llmBaseUrl);
    expect(env.llmKey).toBe('');
    expect(env.llmModel).toBe('deepseek-chat');
    expect(env.timeoutMs).toBe(12000);
    expect(env.maxRetries).toBe(1);
    expect(env.maxInputChars).toBe(8000);
    expect(env.maxOutputTokens).toBe(400);
    expect(env.temperatureUser).toBe(0.8);
    expect(env.temperatureSuggest).toBe(0.4);
    expect(env.rateLimitWindowMs).toBe(60000);
    expect(env.rateLimitMax).toBe(40);
    expect(env.logLevel).toBe('info');
    expect(env.trustedProxies).toEqual([]);
  });

  it('TRUSTED_PROXIES 解析逗号分隔的代理列表，空值回退为空数组', () => {
    const env = readEnv(tempDir(), { TRUSTED_PROXIES: ' 10.0.0.0/8 , 192.168.1.5 ,, ' });
    expect(env.trustedProxies).toEqual(['10.0.0.0/8', '192.168.1.5']);
    expect(readEnv(tempDir(), { TRUSTED_PROXIES: '   ' }).trustedProxies).toEqual([]);
  });

  it('解析 .env：注释、空行、带引号的值、等号在值里', () => {
    const cwd = tempDir();
    writeFileSync(
      path.join(cwd, '.env'),
      [
        '# 这是注释',
        '',
        'PORT=9001',
        'LLM_API_KEY="sk-from-dotenv"',
        "LLM_MODEL='deepseek-reasoner'",
        'LLM_BASE_URL=https://example.invalid/v1?x=a=b',
        'LOG_LEVEL=debug',
        '   ',
      ].join('\n'),
      'utf8',
    );
    const env = readEnv(cwd, {});
    expect(env.port).toBe(9001);
    expect(env.llmKey).toBe('sk-from-dotenv');
    expect(env.llmModel).toBe('deepseek-reasoner');
    expect(env.llmBaseUrl).toBe('https://example.invalid/v1?x=a=b');
    expect(env.logLevel).toBe('debug');
  });

  it('process.env 覆盖 .env，.env 覆盖默认值', () => {
    const cwd = tempDir();
    writeFileSync(path.join(cwd, '.env'), 'LLM_MODEL=from-file\nPORT=7000\n', 'utf8');
    const env = readEnv(cwd, { LLM_MODEL: 'from-proc', PORT: undefined });
    expect(env.llmModel).toBe('from-proc');
    expect(env.port).toBe(7000);
  });

  it('非法数字/非法日志级别回退默认值，绝不抛错', () => {
    const cwd = tempDir();
    const env = readEnv(cwd, {
      PORT: 'not-a-number',
      LLM_TIMEOUT_MS: '-5',
      LLM_MAX_RETRIES: '3.7',
      LLM_TEMPERATURE_USER: 'abc',
      RATE_LIMIT_MAX: '0',
      LOG_LEVEL: 'verbose',
    });
    expect(env.port).toBe(DEFAULT_ENV.port);
    expect(env.timeoutMs).toBe(DEFAULT_ENV.timeoutMs);
    expect(env.maxRetries).toBe(3);
    expect(env.temperatureUser).toBe(DEFAULT_ENV.temperatureUser);
    expect(env.rateLimitMax).toBe(DEFAULT_ENV.rateLimitMax);
    expect(env.logLevel).toBe(DEFAULT_ENV.logLevel);
  });

  it('.env 不存在时不报错；目录不存在也不报错', () => {
    const cwd = tempDir();
    expect(() => readEnv(cwd, {})).not.toThrow();
    expect(() => readEnv(path.join(cwd, 'nope', 'deeper'), {})).not.toThrow();
  });

  it('忽略 .env 里的裸 key 行与不含 = 的行', () => {
    const cwd = tempDir();
    mkdirSync(path.join(cwd, 'sub'), { recursive: true });
    writeFileSync(path.join(cwd, '.env'), 'JUSTAWORD\n=novalue\nPORT=8123\n', 'utf8');
    expect(readEnv(cwd, {}).port).toBe(8123);
  });
});

describe('server/env helpers', () => {
  it('hasKey：空 / 纯空白 / 占位符为 false，真实形状为 true', () => {
    expect(hasKey(makeEnv({ llmKey: '' }))).toBe(false);
    expect(hasKey(makeEnv({ llmKey: '   ' }))).toBe(false);
    expect(hasKey(makeEnv({ llmKey: '<your-key>' }))).toBe(false);
    expect(hasKey(makeEnv({ llmKey: 'sk-test-123' }))).toBe(true);
  });

  it('resolveEnv 只覆盖传入字段', () => {
    const env = resolveEnv({ llmKey: 'sk-test', port: 9999 });
    expect(env.llmKey).toBe('sk-test');
    expect(env.port).toBe(9999);
    expect(env.llmModel).toBe(DEFAULT_ENV.llmModel);
  });
});
