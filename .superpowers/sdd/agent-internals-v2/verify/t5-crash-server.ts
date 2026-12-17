/**
 * T5 审阅探针（服务端崩溃面）：用 createHttpServer + 抛异常的 provider 起真实监听，
 * 验证未捕获异常是否会让进程退出（规格 §12.7 要求「业务层永不抛错给 UI」）。
 *   node --import tsx .superpowers/sdd/agent-internals-v2/verify/t5-crash-server.ts <port>
 */
import { createHttpServer } from '../../../../server/http';

const port = Number(process.argv[2] ?? 8797);
const { server } = createHttpServer({
  env: { llmKey: 'sk-test-probe', logLevel: 'silent' },
  provider: {
    configured: true,
    chat: async () => {
      throw new Error('boom: unexpected internal failure');
    },
  },
});

server.listen(port, '127.0.0.1', () => {
  console.log(`CRASH_SERVER_READY port=${port}`);
});

process.on('exit', (code) => {
  console.log(`CRASH_SERVER_EXIT code=${code}`);
});
