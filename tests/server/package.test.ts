import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function readRepoFile(relative: string): string {
  return readFileSync(path.join(repoRoot, relative), 'utf8');
}

interface PackageJson {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: Record<string, string>;
}

const pkg = JSON.parse(readRepoFile('package.json')) as PackageJson;

describe('工程约束（规格 §15.3 / §15.4 / AC-V2-G-08）', () => {
  it('12 个 scripts 齐全（含两个 test/typecheck 分轨与 start）', () => {
    const required = [
      'dev',
      'dev:client',
      'dev:server',
      'test',
      'test:client',
      'test:server',
      'typecheck',
      'typecheck:client',
      'typecheck:server',
      'build',
      'build:client',
      'preview',
      'start',
    ];
    for (const name of required) {
      expect(pkg.scripts?.[name]).toBeTruthy();
    }
    expect(pkg.scripts?.['test']).toContain('test:client');
    expect(pkg.scripts?.['test']).toContain('test:server');
    expect(pkg.scripts?.['typecheck']).toContain('typecheck:client');
    expect(pkg.scripts?.['typecheck']).toContain('typecheck:server');
    expect(pkg.scripts?.['dev:server']).toContain('server/index.ts');
    expect(pkg.scripts?.['test:server']).toContain('vitest.server.config.ts');
  });

  it('依赖全部精确锁定（无 ^ / ~），engines.node >= 20.6', () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    const loose = Object.entries(all).filter(([, version]) => /[\^~]/.test(version) || version.startsWith('>'));
    expect(loose).toEqual([]);
    expect(pkg.engines?.node).toBe('>=20.6');
    expect(pkg.dependencies?.zod).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.devDependencies?.tsx).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.devDependencies?.['@types/node']).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('vite dev proxy：/api → 本地服务端口', () => {
    const viteConfig = readRepoFile('vite.config.ts');
    expect(viteConfig).toContain("'/api'");
    expect(viteConfig).toContain('127.0.0.1');
    expect(viteConfig).toContain('8787');
  });

  it('三个 tsconfig / 两个 vitest config / scripts/dev.mjs 都在位', () => {
    for (const file of [
      'tsconfig.server.json',
      'vitest.server.config.ts',
      'vitest.config.ts',
      'scripts/dev.mjs',
      '.env.example',
    ]) {
      expect(existsSync(path.join(repoRoot, file))).toBe(true);
    }
    expect(readRepoFile('tsconfig.json')).toContain('tests/server');
    expect(readRepoFile('vitest.server.config.ts')).toContain("environment: 'node'");
    expect(readRepoFile('vitest.config.ts')).toContain("tests/server/**");
  });

  it('.env.example 键集合与规格 §12.2 一致', () => {
    const example = readRepoFile('.env.example');
    const keys = example
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => line.split('=')[0]?.trim())
      .filter((key): key is string => Boolean(key));
    expect(keys.sort()).toEqual(
      [
        'HOST',
        'PORT',
        'LLM_BASE_URL',
        'LLM_API_KEY',
        'LLM_MODEL',
        'LLM_TIMEOUT_MS',
        'LLM_MAX_RETRIES',
        'LLM_MAX_INPUT_CHARS',
        'LLM_MAX_OUTPUT_TOKENS',
        'LLM_TEMPERATURE_USER',
        'LLM_TEMPERATURE_SUGGEST',
        'RATE_LIMIT_WINDOW_MS',
        'RATE_LIMIT_MAX',
        'LOG_LEVEL',
      ].sort(),
    );
  });
});
