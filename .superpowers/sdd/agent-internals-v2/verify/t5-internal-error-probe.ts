/**
 * T5 审阅探针：HTTP 层是否有内部错误兜底（规格 §12.7「业务层永不抛错给 UI」/ §12.9 错误信封）。
 * 只读运行，不改仓库：
 *   node --import tsx .superpowers/sdd/agent-internals-v2/verify/t5-internal-error-probe.ts
 * 期望（健康）：任何内部异常都被 HTTP 层捕获并返回 500 {ok:false, code:'internal_error', message}。
 * 当前实现观察：异常直接以 rejected Promise 冒泡（无统一信封），真实服务会触发 unhandledRejection。
 */
import { createApp } from '../../../../server/http';
import { API_GOLDEN } from '../../../../shared/api';

const app = createApp({
  env: { llmKey: 'sk-test-probe', logLevel: 'silent' },
  provider: {
    configured: true,
    chat: async () => {
      throw new Error('boom: unexpected internal failure');
    },
  },
});

try {
  const res = await app.fetch('/api/simulate-user', {
    method: 'POST',
    body: JSON.stringify(API_GOLDEN.simulateUserRequest),
  });
  console.log(
    `PROBE_RESULT=resolved status=${res.status} body=${JSON.stringify(res.body)}`,
  );
} catch (error) {
  console.log(
    `PROBE_RESULT=rejected name=${error instanceof Error ? error.name : 'unknown'} message=${
      error instanceof Error ? error.message : String(error)
    }`,
  );
}
