/**
 * t24 独立探针：F-03 / F-05 / F-06 / F-10（不 import 产品测试）。
 * 运行：npx tsx .superpowers/sdd/agent-internals-v2/verify/t24-closeout.ts
 */
import { createApp, createHttpServer, startupMode } from '../../../../server/http';
import { createLogger, redactFields } from '../../../../server/log';
import type { AppEnv } from '../../../../server/env';
import type { Provider } from '../../../../server/provider';
import { buildTurnEffect } from '../../../../src/engine/effect';
import { applyActionAndWorld, createGame } from '../../../../src/engine/engine';
import { LEVELS } from '../../../../src/levels/index';

type Check = { id: string; ok: boolean; detail: string };
const checks: Check[] = [];
function ck(id: string, ok: boolean, detail = ''): void {
  checks.push({ id, ok, detail });
}
async function safe(label: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
  } catch (error) {
    checks.push({ id: label, ok: false, detail: `抛错: ${error instanceof Error ? error.message : String(error)}` });
  }
}

const SECRET = 'sk-secret-key-123456';
const PROMPT = 'PROMPT-DO-NOT-LEAK <data>persona</data>';
const STACK = 'STACK-TRACE-BOOM';

const simulateBody = {
  sessionId: 't24-session',
  levelId: 'level-3',
  plan: { id: 'level-3/t1', intent: 'nudge', fallbackText: '还没好吗？线上有人在等。', factIds: [] },
  persona: { name: '值班同学', brief: '在等修复' },
  facts: [],
  transcript: [{ role: 'user', text: '夜间模式没反应' }],
  constraints: { maxChars: 90, locale: 'zh-CN' },
};

function throwingProvider(): Provider {
  return {
    configured: true,
    chat: async () => {
      throw new Error(`${SECRET} ${PROMPT} ${STACK}`);
    },
  };
}

async function main(): Promise<void> {
  // F-03：fetchApp 与真实 HTTP 都返回 500 internal_error，服务不崩、不泄密
  await safe('F-03.fetchApp', async () => {
    const logs: string[] = [];
    const app = createApp({
      env: { llmKey: SECRET, logLevel: 'debug' },
      provider: throwingProvider(),
      logSink: (level, line) => logs.push(`${level}:${line}`),
    });
    const response = await app.fetch('/api/simulate-user', { method: 'POST', body: JSON.stringify(simulateBody) });
    ck('F-03.fetchApp.status', response.status === 500, `status=${response.status}`);
    ck(
      'F-03.fetchApp.envelope',
      JSON.stringify(response.body) === JSON.stringify({ ok: false, code: 'internal_error', message: '服务内部错误。' }),
      JSON.stringify(response.body),
    );
    const health = await app.fetch('/api/health');
    ck('F-03.fetchApp.alive', health.status === 200 && JSON.stringify(health.body).includes('agent-internals-llm'), `health=${health.status}`);
    const all = JSON.stringify(response.body) + logs.join('\n');
    ck(
      'F-03.fetchApp.noSecrets',
      !all.includes(SECRET) && !all.includes('PROMPT-DO-NOT-LEAK') && !all.includes(STACK) && !all.includes('<data>'),
      all.slice(0, 300),
    );
    ck('F-03.fetchApp.loggedError', logs.some((line) => line.includes('http.internal_error') && line.includes('internal_error')), logs.join('|').slice(0, 300));
  });

  await safe('F-03.http', async () => {
    const logs: string[] = [];
    const { server } = createHttpServer({
      env: { llmKey: SECRET, logLevel: 'debug' },
      provider: throwingProvider(),
      logSink: (level, line) => logs.push(`${level}:${line}`),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/simulate-user`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(simulateBody),
      });
      const body = await response.text();
      ck('F-03.http.status', response.status === 500, `status=${response.status}`);
      ck('F-03.http.envelope', body.includes('"code":"internal_error"') && body.includes('服务内部错误。'), body);
      ck('F-03.http.stillListening', server.listening === true, `listening=${server.listening}`);
      const health = await fetch(`http://127.0.0.1:${port}/api/health`);
      ck('F-03.http.healthAfter', health.status === 200, `health=${health.status}`);
      const all = body + logs.join('\n');
      ck(
        'F-03.http.noSecrets',
        !all.includes(SECRET) && !all.includes('PROMPT-DO-NOT-LEAK') && !all.includes(STACK) && !all.includes('<data>'),
        all.slice(0, 300),
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  // F-05：日志白名单 / sessionPrefix 截 8 / 级别过滤 / 单行
  await safe('F-05.log', async () => {
    const redacted = redactFields({
      code: 'c1',
      model: 'deepseek-chat',
      latencyMs: 12,
      chars: 3,
      sessionPrefix: '1234567890abcdef',
      apiKey: SECRET,
      prompt: PROMPT,
      stack: STACK,
      event: 'hidden',
    });
    ck(
      'F-05.redactFields',
      JSON.stringify(redacted) ===
        JSON.stringify({ code: 'c1', model: 'deepseek-chat', latencyMs: 12, chars: 3, sessionPrefix: '12345678' }),
      JSON.stringify(redacted),
    );
    const lines: string[] = [];
    const logger = createLogger({ level: 'info', sink: (_level, line) => lines.push(line) });
    logger('debug', 'should.drop', { code: 'd' });
    logger('info', 'visible', { code: 'ok', sessionPrefix: '1234567890', apiKey: SECRET, prompt: PROMPT, stack: STACK });
    ck('F-05.levelFilter', lines.length === 1 && lines[0]!.includes('visible'), JSON.stringify(lines));
    ck('F-05.singleLine', lines.every((line) => !line.includes('\n')), JSON.stringify(lines));
    ck(
      'F-05.noSensitive',
      lines.every((line) => !line.includes(SECRET) && !line.includes('PROMPT-DO-NOT-LEAK') && !line.includes(STACK)),
      lines.join('|').slice(0, 300),
    );
    ck('F-05.sessionPrefix8', lines.some((line) => line.includes('sessionPrefix="12345678"')), lines.join('|'));
  });

  // F-06：占位符 key 启动 mode = fallback，与 health 一致；真实 key = live
  await safe('F-06.startupMode', async () => {
    const placeholderEnv = { llmKey: '<your-key>' } as Pick<AppEnv, 'llmKey'>;
    ck('F-06.placeholder.angle', startupMode(placeholderEnv) === 'fallback', startupMode(placeholderEnv));
    ck('F-06.placeholder.skxxx', startupMode({ llmKey: 'sk-xxx' }) === 'fallback', startupMode({ llmKey: 'sk-xxx' }));
    ck('F-06.real.live', startupMode({ llmKey: `sk-${'a'.repeat(32)}` }) === 'live', startupMode({ llmKey: `sk-${'a'.repeat(32)}` }));
    const app = createApp({ env: { llmKey: '<your-key>' }, fetchImpl: (async () => { throw new Error('network should not be called'); }) as unknown as typeof fetch });
    const health = await app.fetch('/api/health');
    const body = health.body as { llm?: { mode?: string; enabled?: boolean } };
    ck('F-06.health.consistent', body.llm?.mode === 'fallback' && body.llm?.enabled === false, JSON.stringify(body.llm));
  });

  // F-10：objective 行有 sourceEventId（同 step 因事件）且 raw 存在
  await safe('F-10.objectiveSourceEvent', async () => {
    const before = createGame(LEVELS['level-1']);
    const after = applyActionAndWorld(before, {
      kind: 'tool',
      tool: 'search_docs',
      argsText: JSON.stringify({ query: '灰度' }),
    }).state;
    const report = buildTurnEffect(before, after, { action: 'tool', detailMode: true });
    const rows = report.rows.filter((row) => row.id.startsWith('objective:'));
    ck('F-10.objectiveRowsPresent', rows.length > 0, JSON.stringify(report.rows.map((row) => row.id)));
    const changed = rows.find((row) => row.before !== row.after);
    ck(
      'F-10.sourceEventId',
      changed !== undefined &&
        typeof changed.sourceEventId === 'string' &&
        changed.sourceEventId.startsWith('evt-') &&
        after.events.some((event) => event.id === changed.sourceEventId && event.step === after.step),
      JSON.stringify(changed),
    );
    ck('F-10.raw', changed !== undefined && changed.raw !== undefined && changed.raw.before !== undefined && changed.raw.after !== undefined, JSON.stringify(changed?.raw));
    const sections = report.sections.find((section) => section.field === 'objectives');
    ck(
      'F-10.detailSection',
      sections !== undefined && sections.rows.every((row) => typeof row.sourceEventId === 'string' && row.sourceEventId.startsWith('evt-')),
      JSON.stringify(sections?.rows.map((row) => ({ id: row.id, src: row.sourceEventId }))),
    );
  });

  for (const check of checks) console.log(`${check.ok ? 'PASS' : 'FAIL'}\t${check.id}\t${check.detail}`);
  const failed = checks.filter((check) => !check.ok);
  console.log('---');
  console.log(JSON.stringify({ total: checks.length, failed: failed.length, failedIds: failed.map((check) => check.id) }, null, 2));
  process.exit(failed.length === 0 ? 0 : 1);
}

void main();
