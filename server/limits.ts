/**
 * 滑动窗口限流（规格 §12.7）。
 * 桶键 = `sessionId`（不可信，仅用于分桶）→ 缺失时按来源 IP；超限不返回 429，
 * 而是由路由返回 **200 + fallback + `code:'rate_limited'` + `Retry-After`**。
 */

export interface RateLimitOk {
  ok: true;
}

export interface RateLimitDenied {
  ok: false;
  retryAfterSec: number;
}

export type RateLimitDecision = RateLimitOk | RateLimitDenied;

export interface RateLimiter {
  check(bucket: string): RateLimitDecision;
  reset(): void;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  now?: () => number;
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const windowMs = Math.max(1, Math.floor(options.windowMs));
  const max = Math.max(1, Math.floor(options.max));
  const now = options.now ?? (() => Date.now());
  const hits = new Map<string, number[]>();

  return {
    check(bucket: string): RateLimitDecision {
      const current = now();
      const cutoff = current - windowMs;
      let list = hits.get(bucket);
      if (!list) {
        list = [];
        hits.set(bucket, list);
      }
      while (list.length > 0 && (list[0] ?? Number.POSITIVE_INFINITY) <= cutoff) list.shift();

      if (list.length >= max) {
        const oldest = list[0] ?? current;
        const waitMs = Math.max(0, oldest + windowMs - current);
        return { ok: false, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)) };
      }

      list.push(current);

      // 简单的过期清理：桶太多时只保留最近仍在窗口内的记录。
      if (hits.size > 5000) {
        for (const [key, times] of hits) {
          if (times.length === 0 || (times[times.length - 1] ?? 0) <= cutoff) hits.delete(key);
        }
      }

      return { ok: true };
    },
    reset(): void {
      hits.clear();
    },
  };
}

/** 桶键：`sessionId` 优先，其次来源 IP，最后 `unknown`。 */
export function bucketKey(sessionId?: string, remoteAddress?: string): string {
  const session = (sessionId ?? '').trim();
  if (session) return session;
  const address = (remoteAddress ?? '').trim();
  if (address) return address;
  return 'unknown';
}
