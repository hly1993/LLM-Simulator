/**
 * 滑动窗口限流：来源 IP 与 `sessionId` 分别计桶，任一桶超限即回退；
 * 超限不返回 429，而是由路由返回 **200 + fallback + `code:'rate_limited'` + `Retry-After`**。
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
  /** 当前保留的桶总数（测试与观测用：必须始终有界）。 */
  size(): number;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  maxBuckets?: number;
  now?: () => number;
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const windowMs = Math.max(1, Math.floor(options.windowMs));
  const max = Math.max(1, Math.floor(options.max));
  const maxBuckets = Math.max(1, Math.floor(options.maxBuckets ?? 5000));
  const now = options.now ?? (() => Date.now());
  // IP 桶与 session/兼容桶分池，容量各自 maxBuckets，互不挤出。
  const ipBuckets = new Map<string, number[]>();
  const sessionBuckets = new Map<string, number[]>();

  function familyOf(bucket: string): Map<string, number[]> {
    return bucket.startsWith('ip:') ? ipBuckets : sessionBuckets;
  }

  function evictOldest(map: Map<string, number[]>): void {
    const oldest = map.keys().next();
    if (!oldest.done) map.delete(oldest.value);
  }

  return {
    check(bucket: string): RateLimitDecision {
      const current = now();
      const cutoff = current - windowMs;
      const map = familyOf(bucket);
      let list = map.get(bucket);
      if (list) {
        // Map 插入顺序即 LRU：命中后删除重插，O(1) 刷新。
        map.delete(bucket);
        map.set(bucket, list);
      } else {
        while (map.size >= maxBuckets) evictOldest(map);
        list = [];
        map.set(bucket, list);
      }
      while (list.length > 0 && (list[0] ?? Number.POSITIVE_INFINITY) <= cutoff) list.shift();

      if (list.length >= max) {
        const oldest = list[0] ?? current;
        const waitMs = Math.max(0, oldest + windowMs - current);
        return { ok: false, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)) };
      }

      list.push(current);
      return { ok: true };
    },
    reset(): void {
      ipBuckets.clear();
      sessionBuckets.clear();
    },
    size(): number {
      return ipBuckets.size + sessionBuckets.size;
    },
  };
}

/** 兼容旧调用：单桶键；新路由使用 `rateLimitBuckets` 同时约束 IP 与会话。 */
export function bucketKey(sessionId?: string, remoteAddress?: string): string {
  const session = (sessionId ?? '').trim();
  if (session) return session;
  const address = (remoteAddress ?? '').trim();
  if (address) return address;
  return 'unknown';
}

export function rateLimitBuckets(sessionId?: string, remoteAddress?: string): string[] {
  const ip = `ip:${bucketKey(undefined, remoteAddress)}`;
  const session = (sessionId ?? '').trim();
  return session ? [ip, `session:${session}`] : [ip];
}
