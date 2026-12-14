/**
 * 服务入口（规格 §12.1 / §15.3）。
 * 默认只监听 `127.0.0.1`（部署与鉴权后置，规格 §3.3）；日志绝不打印 key。
 */
import { readEnv } from './env';
import { createHttpServer } from './http';

const env = readEnv();
const { server } = createHttpServer({ env });

server.listen(env.port, env.host, () => {
  const mode = env.llmKey.trim() ? 'live' : 'fallback';
  console.log(
    `[llm] agent-internals-llm 已启动 http://${env.host}:${env.port} (mode=${mode}, model=${env.llmModel})`,
  );
});

let closing = false;
function shutdown(): void {
  if (closing) return;
  closing = true;
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
