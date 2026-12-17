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

  it('lint 门禁：脚本、React Hooks 规则与动画渲染器类型检查边界', () => {
    expect(pkg.scripts?.lint).toBe('eslint .');
    expect(pkg.devDependencies?.eslint).toMatch(/^\d+\.\d+\.\d+$/);
    const eslintConfig = readRepoFile('eslint.config.js');
    expect(eslintConfig).toContain('eslint-plugin-react-hooks');
    expect(eslintConfig).toContain('react-hooks');
    for (const file of [
      'src/features/llm-animation/renderer.ts',
      'src/features/llm-animation/appGraphRenderer.ts',
      'src/features/animation-series/conceptRenderer.ts',
    ]) {
      const source = readRepoFile(file);
      expect(source, file).not.toContain('@ts-nocheck');
      expect(source, file).not.toContain('@ts-ignore');
    }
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

  it('QA 文字证据与脚本纳入版本控制，截图与原始日志保留本地', () => {
    const rootIgnore = readRepoFile('.gitignore');
    expect(rootIgnore).toContain('.superpowers/*');
    expect(rootIgnore).toContain('!.superpowers/sdd/');
    expect(rootIgnore).not.toMatch(/^\.superpowers\/\s*$/m);
    const evidenceIgnore = readRepoFile('.superpowers/sdd/.gitignore');
    for (const pattern of ['!*/', '!*.md', '!*.json', '!*.mjs']) {
      expect(evidenceIgnore).toContain(pattern);
    }
    expect(evidenceIgnore).not.toContain('!*.png');
    expect(evidenceIgnore).not.toContain('!*.log');
    const readme = readRepoFile('README.md');
    expect(readme).toContain('截图与原始日志仅保留本地');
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
        'TRUSTED_PROXIES',
      ].sort(),
    );
  });
});


describe('云部署发布安全', () => {
  it('发布先暂存校验，保留 .env，并能在健康检查失败时回滚', () => {
    const script = readRepoFile('deploy/cloud/deploy.sh');
    expect(script).not.toMatch(/rm -rf[^\n]*\$BASE\/\.env/);
    expect(script).toContain('mktemp -d');
    expect(script).toContain('dist.previous');
    expect(script).toContain('server.mjs.previous');
    expect(script).toContain('rollback');
    expect(script).toContain('dist.new');
    expect(script).toContain('htpasswd_agent_internals.previous');
    expect(script).toContain('agent-internals.conf.previous');
    expect(script).toContain('agent-internals.service.previous');
    const readme = readRepoFile('deploy/cloud/README.md');
    expect(readme).toContain('先预置');
  });

  it('切换步骤纳入 trap 事务；本次运行清理并记录 .previous；回滚内部容错', () => {
    const script = readRepoFile('deploy/cloud/deploy.sh');
    // 事务化：EXIT trap 调用清理/回滚函数，成功才置 COMMITTED。
    expect(script).toMatch(/trap\s+[A-Za-z_][A-Za-z0-9_]*\s+EXIT/);
    expect(script).toContain('COMMITTED=1');
    expect(script).toContain('IN_TXN=1');
    // 本次运行先清理旧 .previous，再按当前文件是否存在决定是否备份。
    expect(script).toMatch(/rm -f[^\n]*AUTH_PREVIOUS/);
    expect(script).toMatch(/rm -f[^\n]*SNIPPET_PREVIOUS/);
    expect(script).toMatch(/rm -f[^\n]*UNIT_PREVIOUS/);
    expect(script).toContain('AUTH_HAD_PREVIOUS');
    expect(script).toContain('SNIPPET_HAD_PREVIOUS');
    expect(script).toContain('UNIT_HAD_PREVIOUS');
    // 回滚容错：关闭 errexit 且关键恢复步骤不会因单步失败中断。
    expect(script).toMatch(/rollback\(\)\s*\{[\s\S]*?set \+e/);
    expect(script).toMatch(/rollback\(\)\s*\{[\s\S]*?\|\| true/);
  });

  it('Nginx 反代保留客户端 Host 端口；README 固定 esbuild 版本并说明非直接依赖', () => {
    const nginx = readRepoFile('deploy/cloud/nginx-agent-internals.conf');
    expect(nginx).toContain('proxy_set_header Host $http_host;');
    expect(nginx).toContain('X-Real-IP $remote_addr');
    expect(nginx).toContain('X-Forwarded-For $proxy_add_x_forwarded_for');
    expect(nginx).toContain('X-Forwarded-Proto $scheme');
    const readme = readRepoFile('deploy/cloud/README.md');
    expect(readme).not.toContain('npx esbuild server/index.ts');
    expect(readme).toContain('esbuild@0.28.2');
    expect(readme).toMatch(/非直接依赖|传递依赖/);
    expect(readme).toContain('.previous');
  });
});
