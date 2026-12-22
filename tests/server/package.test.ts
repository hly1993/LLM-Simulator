import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDotEnv } from '../../server/env';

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
  it('scripts 齐全（含双端 test/typecheck 分轨、lint、typecheck:node 与 start）', () => {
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
      'typecheck:node',
      'lint',
      'build',
      'build:client',
      'build:linux',
      'smoke:linux',
      'preview',
      'start',
    ];
    for (const name of required) {
      expect(pkg.scripts?.[name], name).toBeTruthy();
    }
    expect(pkg.scripts?.['test']).toContain('test:client');
    expect(pkg.scripts?.['test']).toContain('test:server');
    expect(pkg.scripts?.['typecheck']).toContain('typecheck:client');
    expect(pkg.scripts?.['typecheck']).toContain('typecheck:server');
    expect(pkg.scripts?.['typecheck']).toContain('typecheck:node');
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
    expect(pkg.devDependencies?.esbuild).toBe('0.28.2');
    expect(pkg.devDependencies?.['@types/node']).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('三个 tsconfig / 两个 vitest config / 构建与工具脚本都在位', () => {
    for (const file of [
      'tsconfig.json',
      'tsconfig.server.json',
      'tsconfig.node.json',
      'vitest.server.config.ts',
      'vitest.config.ts',
      'eslint.config.js',
      'scripts/dev.mjs',
      'scripts/build-win7-singlefile.mjs',
      'scripts/build-linux-release.mjs',
      'scripts/smoke-linux-package.mjs',
      'scripts/build-all-animations.mjs',
      'packaging/linux/installer-header.sh',
      'packaging/linux/start.sh',
      'packaging/linux/install_desktop.sh',
      'packaging/linux/app_logo.png',
      'packaging/linux/README-linux.md',
      '.env.example',
    ]) {
      expect(existsSync(path.join(repoRoot, file)), file).toBe(true);
    }
  });

  it('Linux .run 安装器模板含载荷标记与替换占位符且为 LF', () => {
    const header = readRepoFile('packaging/linux/installer-header.sh');
    expect(header.startsWith('#!/bin/sh\n')).toBe(true);
    expect(header.includes('\r')).toBe(false);
    expect(header.split('\n').filter((line) => line === '#__PAYLOAD_BELOW__')).toHaveLength(1);
    expect(header.trimEnd().endsWith('#__PAYLOAD_BELOW__')).toBe(true);
    for (const placeholder of ['@APP_VERSION@', '@PAYLOAD_SHA256@', '@INSTALL_SIZE@']) {
      expect(header).toContain(placeholder);
    }
    for (const script of ['packaging/linux/start.sh', 'packaging/linux/install_desktop.sh']) {
      expect(readRepoFile(script).includes('\r'), script).toBe(false);
    }
  });

  it('.env.example 键集合与服务端配置解析一致', () => {
    const parsed = parseDotEnv(readRepoFile('.env.example'));
    expect(Object.keys(parsed).sort()).toEqual(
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
        'TRUSTED_PROXIES',
      ].sort(),
    );
  });
});

describe('云部署脚本与配置在位', () => {
  it('部署脚本、回滚验证脚本、Nginx snippet 与 systemd unit 存在', () => {
    for (const file of [
      'deploy/cloud/deploy.sh',
      'deploy/cloud/verify-rollback.sh',
      'deploy/cloud/agent-internals.service',
      'deploy/cloud/nginx-agent-internals.conf',
      'deploy/cloud/README.md',
    ]) {
      expect(existsSync(path.join(repoRoot, file)), file).toBe(true);
    }
  });
});
