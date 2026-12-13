import { nextFloat, nextInt, nextU32, pick, shuffle } from '../../src/engine/rng';

describe('seeded rng (mulberry32)', () => {
  it('同种子同序列', () => {
    const a = [nextU32(1234).value, nextU32(nextU32(1234).rng).value];
    const b = [nextU32(1234).value, nextU32(nextU32(1234).rng).value];
    expect(a).toEqual(b);
    expect(a[0]).not.toEqual(a[1]);
  });

  it('不同种子产生不同值', () => {
    expect(nextU32(1).value).not.toBe(nextU32(2).value);
  });

  it('nextInt 落在 [0,max) 且边界安全', () => {
    for (let i = 0; i < 50; i += 1) {
      const { value } = nextInt(1000 + i, 7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
    }
    expect(nextInt(5, 0).value).toBe(0);
    expect(nextInt(5, 1).value).toBe(0);
  });

  it('nextFloat 落在 [0,1)', () => {
    for (let i = 0; i < 50; i += 1) {
      const { value } = nextFloat(i * 977);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('shuffle 不丢元素且确定性', () => {
    const r1 = shuffle(42, [1, 2, 3, 4, 5]).value;
    const r2 = shuffle(42, [1, 2, 3, 4, 5]).value;
    expect(r1).toEqual(r2);
    expect([...r1].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5]);
  });

  it('pick 返回数组内元素，空数组抛错', () => {
    expect(['a', 'b']).toContain(pick(9, ['a', 'b']).value);
    expect(() => pick(9, [])).toThrow('pick: empty items');
  });

  it('推进后 rng 状态改变', () => {
    expect(nextU32(7).rng).not.toBe(7);
  });
});
