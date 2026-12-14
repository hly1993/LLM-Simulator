import type { AddressInfo } from 'node:net';
import { createHttpServer } from '../../server/http';
import type { Provider } from '../../server/provider';
import { makeEnv, sampleSimulateUserRequest } from './fixtures';

describe('server/http 内部异常兜底（F-03）', () => {
  it('抛错 provider → 500 internal_error 固定文案，服务仍可 health，不泄漏堆栈/key/prompt', async () => {
    const logs: string[] = [];
    const throwingProvider: Provider = {
      configured: true,
      chat: async () => {
        throw new Error('boom sk-secret PROMPT=完整提示词\n    at secret.stack');
      },
    };
    const { server } = createHttpServer({
      env: makeEnv({ llmKey: 'sk-test-123', logLevel: 'debug' }),
      provider: throwingProvider,
      logSink: (_level, line) => logs.push(line),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/simulate-user`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(sampleSimulateUserRequest()),
      });
      expect(response.status).toBe(500);
      const body = (await response.json()) as { ok: boolean; code: string; message: string };
      expect(body).toEqual({ ok: false, code: 'internal_error', message: '服务内部错误。' });
      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain('boom');
      expect(serialized).not.toContain('sk-secret');
      expect(serialized).not.toContain('PROMPT');
      expect(serialized).not.toContain('at secret.stack');

      const health = await fetch(`http://127.0.0.1:${port}/api/health`);
      expect(health.status).toBe(200);
      expect(((await health.json()) as { ok: boolean }).ok).toBe(true);

      const logText = logs.join('\n');
      expect(logText).toContain('http.internal_error');
      expect(logText).not.toContain('boom');
      expect(logText).not.toContain('sk-secret');
      expect(logText).not.toContain('PROMPT');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
