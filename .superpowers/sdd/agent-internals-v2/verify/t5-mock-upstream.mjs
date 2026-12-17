/**
 * T5 审阅用本地假上游（OpenAI 兼容），只监听 127.0.0.1，绝不访问外网。
 * 用途：验证 provider 的 live 路径、超时、Authorization、prompt 包裹与日志脱敏。
 *   node .superpowers/sdd/agent-internals-v2/verify/t5-mock-upstream.mjs <port>
 * - POST /v1/chat/completions        → 返回合法 chat 信封（按 prompt 判断 simulate/suggest）
 * - POST /slow/v1/chat/completions   → 永不响应（触发 provider 超时）
 * - GET  /records                    → 返回收到的请求记录（url/auth/body）
 */
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8794);
const records = [];

const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/records') {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(records));
    return;
  }
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    records.push({
      url: req.url,
      method: req.method,
      authorization: req.headers.authorization ?? null,
      contentType: req.headers['content-type'] ?? null,
      body,
    });
    if (String(req.url).startsWith('/slow/')) return; // 永不响应，交给客户端超时
    let content;
    if (body.includes('扮演「用户」')) {
      content = JSON.stringify({ text: '我这边还在等，辛苦你抓紧。' });
    } else {
      content = JSON.stringify({
        suggestions: [
          { id: 's1', text: '我按模板整理成发布说明了。', factIds: ['format.template'] },
        ],
      });
    }
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        id: 'chatcmpl-t5',
        model: 'mock-model',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      }),
    );
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[mock-upstream] listening http://127.0.0.1:${port}`);
});
