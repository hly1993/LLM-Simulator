// mulberry32：32-bit 状态的内联 PRNG。引擎所有随机性都从这里来，
// 状态存在 GameState.rng 里，因此 (level, seed, actionSeq) 决定一切。

/** 单步推进 PRNG，返回 32-bit 无符号值与新状态。 */
export function nextU32(rng: number): { value: number; rng: number } {
  const a = (rng + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = (t ^ (t >>> 14)) >>> 0;
  return { value, rng: a };
}

/** [0, 1) 均匀浮点。 */
export function nextFloat(rng: number): { value: number; rng: number } {
  const r = nextU32(rng);
  return { value: r.value / 4294967296, rng: r.rng };
}

/** [0, maxExclusive) 均匀整数；maxExclusive <= 0 时返回 0。 */
export function nextInt(rng: number, maxExclusive: number): { value: number; rng: number } {
  if (!Number.isFinite(maxExclusive) || maxExclusive <= 1) {
    return { value: 0, rng };
  }
  const r = nextFloat(rng);
  const value = Math.min(maxExclusive - 1, Math.floor(r.value * maxExclusive));
  return { value, rng: r.rng };
}

/** 从数组中取一个元素；空数组抛错（调用方保证非空）。 */
export function pick<T>(rng: number, items: readonly T[]): { value: T; rng: number } {
  if (items.length === 0) throw new Error('pick: empty items');
  const r = nextInt(rng, items.length);
  const value = items[r.value] as T;
  return { value, rng: r.rng };
}

/** Fisher–Yates 洗牌，返回新数组，不修改入参。 */
export function shuffle<T>(rng: number, items: readonly T[]): { value: T[]; rng: number } {
  const out = [...items];
  let r = rng;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const step = nextInt(r, i + 1);
    r = step.rng;
    const j = step.value;
    const a = out[i] as T;
    const b = out[j] as T;
    out[i] = b;
    out[j] = a;
  }
  return { value: out, rng: r };
}
