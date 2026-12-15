/**
 * 每局 runId / session 标识生成。
 *
 * 只有这个模块允许使用 Web Crypto：runId 用于服务端 session 限流桶与日志关联，
 * 必须每局唯一且不可由关卡 seed 预测；它不参与 rng、计分、事件 id 或任何回放判定。
 */
interface CryptoLike {
  randomUUID?: () => string;
  getRandomValues?: (array: Uint8Array) => Uint8Array;
}

let fallbackCounter = 0;

function uuidFromBytes(bytes: Uint8Array): string {
  const copy = new Uint8Array(bytes);
  copy[6] = ((copy[6] ?? 0) & 0x0f) | 0x40;
  copy[8] = ((copy[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(copy, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 生成 `run-<uuid>`；环境缺少安全随机源时退回进程内唯一的匿名 id（仍不与 seed 绑定）。 */
export function createRunId(levelId: string): string {
  const cryptoApi = (globalThis as { crypto?: CryptoLike }).crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `run-${cryptoApi.randomUUID()}`;
  }
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    return `run-${uuidFromBytes(bytes)}`;
  }
  fallbackCounter += 1;
  return `run-${levelId}-anon-${fallbackCounter.toString(16)}`;
}
