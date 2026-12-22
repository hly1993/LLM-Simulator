/**
 * 客户端 LLM 超时/缓存预算常量（无 DOM / Vite 依赖，服务端测试可直接导入校验）。
 *
 * 与服务端预算对齐（server/env.ts + .env.example）：
 * - 服务端默认 12000ms × (1 + 1) + 250ms = 24250ms；
 * - .env.example / 本地部署 60000ms × (1 + 0) = 60000ms；
 * - 客户端建议回复超时取 65000ms 覆盖两者，默认不重试非幂等业务 POST；
 * - 用户模拟轮独立 8s 硬上限（玩法节奏），超时立即回退脚本台词，不受 timeoutMs 放宽。
 */
export const CLIENT_DEFAULT_TIMEOUT_MS = 65_000;
export const CLIENT_DEFAULT_RETRIES = 0;
export const SIMULATE_USER_TIMEOUT_MS = 8000;
export const HEALTH_CACHE_TTL_MS = 10000;
export const HEALTH_TIMEOUT_MS = 3000;
