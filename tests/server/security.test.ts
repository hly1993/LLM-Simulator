import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasKey, parseDotEnv } from '../../server/env';
import {
  SimulateUserResponseSchema,
  SuggestReplyResponseSchema,
} from '../../shared/api';
import { makeApp, postJson, sampleSimulateUserRequest, sampleSuggestReplyRequest } from './fixtures';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const serverDir = path.join(repoRoot, 'server');
const testsServerDir = path.join(repoRoot, 'tests', 'server');
const sharedDir = path.join(repoRoot, 'shared');
const srcDir = path.join(repoRoot, 'src');

function tsFilesIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) out.push(...tsFilesIn(full));
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx') || entry.endsWith('.mjs')) out.push(full);
  }
  return out;
}

function rel(file: string): string {
  return path.relative(repoRoot, file).replace(/\\/g, '/');
}

describe('安全：key 只在服务端、只在 env/provider 读取（AC-V2-LLM-12）', () => {
  it('源码里 LLM_API_KEY 只允许出现在 env.ts / provider.ts', () => {
    const offenders: string[] = [];
    for (const file of tsFilesIn(serverDir)) {
      const source = readFileSync(file, 'utf8');
      if (!source.includes('LLM_API_KEY')) continue;
      const name = path.basename(file);
      if (name !== 'env.ts' && name !== 'provider.ts') offenders.push(rel(file));
    }
    expect(offenders).toEqual([]);
  });

  it('shared/ 与客户端 src/ 不读取密钥（只有服务端 env/provider 碰 key）', () => {
    const offenders: string[] = [];
    for (const file of [...tsFilesIn(sharedDir), ...tsFilesIn(srcDir)]) {
      const source = readFileSync(file, 'utf8');
      if (source.includes('LLM_API_KEY') || source.includes('LLM_API_KEY'.replace('_', '-'))) {
        offenders.push(rel(file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('console.* 调用不包含 apiKey / authorization / prompt 字样', () => {
    const offenders: string[] = [];
    for (const file of tsFilesIn(serverDir)) {
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, index) => {
        if (!/console\.(log|error|warn|info|debug)/.test(line)) return;
        if (/apiKey|authorization|prompt/i.test(line)) {
          offenders.push(`${rel(file)}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it('端点响应与日志里都不出现真实 key', async () => {
    const key = 'sk-test-super-secret-key-123456';
    const logLines: string[] = [];
    const { app } = await makeApp({
      env: { llmKey: key },
      logSink: (_level, line) => logLines.push(line),
      fetchSpecs: [
        { kind: 'chat', content: JSON.stringify({ text: '好的，我这边还在等。' }) },
        {
          kind: 'chat',
          content: JSON.stringify({
            suggestions: [
              { id: 's1', text: '我按模板整理成发布说明了。', factIds: ['format.template'] },
            ],
          }),
        },
      ],
    });
    const simulate = await postJson(app, '/api/simulate-user', sampleSimulateUserRequest());
    const suggest = await postJson(app, '/api/suggest-reply', sampleSuggestReplyRequest());
    const health = await app.fetch('/api/health');
    const all = JSON.stringify([simulate.body, suggest.body, health.body]);
    expect(all).not.toContain(key);
    expect(all).not.toContain('sk-test');
    expect(all).not.toContain('Authorization');
    // 日志里不能有 key，也不能有完整 prompt 内容。
    const logs = logLines.join('\n');
    expect(logs).not.toContain(key);
    expect(logs).not.toContain('<data>');
    expect(logs).not.toContain('值班同学');
    expect(SimulateUserResponseSchema.safeParse(simulate.body).success).toBe(true);
    expect(SuggestReplyResponseSchema.safeParse(suggest.body).success).toBe(true);
  });

  it('.gitignore 忽略 .env / .env.*，但保留 .env.example', () => {
    const ignore = readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
    expect(ignore).toMatch(/^\.env$/m);
    expect(ignore).toMatch(/^\.env\.\*$/m);
    expect(ignore).toMatch(/^!\.env\.example$/m);
  });

  it('.env.example 的 LLM_API_KEY 为空占位符（hasKey 判为 fallback），不含真实 key 形状', () => {
    const exampleText = readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
    const parsed = parseDotEnv(exampleText);
    expect(parsed.LLM_API_KEY ?? '').toBe('');
    expect(hasKey({ llmKey: parsed.LLM_API_KEY ?? '' })).toBe(false);
    expect(exampleText).not.toMatch(/sk-[A-Za-z0-9]{16,}/);
  });

  it('tests/server 里不出现真实外部域名（测试不得联网）', () => {
    const forbidden = [/api\.deepseek\.com/, /api\.openai\.com/, /openrouter\.ai/];
    const offenders: string[] = [];
    for (const file of tsFilesIn(testsServerDir)) {
      // 扫描器自身的域名正则不算「测试里出现域名」。
      if (path.basename(file) === 'security.test.ts') continue;
      const source = readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        if (pattern.test(source)) offenders.push(`${rel(file)}: ${pattern}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('服务端源码没有 @ts-ignore / as any（AC-V2-G-07）', () => {
    const offenders: string[] = [];
    for (const file of tsFilesIn(serverDir)) {
      const source = readFileSync(file, 'utf8');
      if (/@ts-ignore|@ts-expect-error|as any/.test(source)) offenders.push(rel(file));
    }
    expect(offenders).toEqual([]);
  });

  it('dist 构建产物（若存在）不含 key 字面量 / provider 域名 / LLM_API_KEY', () => {
    const assetsDir = path.join(repoRoot, 'dist', 'assets');
    if (!existsSync(assetsDir)) return;
    const jsFiles = readdirSync(assetsDir).filter((name) => name.endsWith('.js'));
    for (const name of jsFiles) {
      const source = readFileSync(path.join(assetsDir, name), 'utf8');
      expect(source).not.toMatch(/sk-[A-Za-z0-9]{8,}/);
      expect(source).not.toContain('api.deepseek.com');
      expect(source).not.toContain('LLM_API_KEY');
    }
  });
});
