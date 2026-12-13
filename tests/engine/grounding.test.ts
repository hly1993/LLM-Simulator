import {
  assertedFactsOf,
  collectGrounding,
  composeText,
  findOption,
  findSecretFact,
  resolveClaim,
} from '../../src/engine/grounding';
import { makeContext, makeMemory, makeNote, makeSlot, testLevel } from '../helpers/fixtures';

describe('collectGrounding', () => {
  it('槽内事实为 verbatim', () => {
    const ground = collectGrounding(makeContext([makeSlot({ factIds: ['a'] })]), makeMemory());
    expect(ground.get('a')).toBe('verbatim');
  });

  it('未聚焦槽的 deferredFactIds 不接地', () => {
    const ground = collectGrounding(
      makeContext([makeSlot({ factIds: [], deferredFactIds: ['b'] })]),
      makeMemory(),
    );
    expect(ground.has('b')).toBe(false);
  });

  it('聚焦后 deferredFactIds 接地', () => {
    const ground = collectGrounding(
      makeContext([makeSlot({ focused: true, deferredFactIds: ['b'] })]),
      makeMemory(),
    );
    expect(ground.get('b')).toBe('verbatim');
  });

  it('summary 便签只提供 summary 级接地', () => {
    const ground = collectGrounding(
      makeContext([]),
      makeMemory([makeNote({ fidelity: 'summary', factIds: ['c'] })]),
    );
    expect(ground.get('c')).toBe('summary');
  });

  it('verbatim 便签覆盖 summary 级', () => {
    const ground = collectGrounding(
      makeContext([]),
      makeMemory([
        makeNote({ id: 'mem-1', fidelity: 'summary', factIds: ['c'] }),
        makeNote({ id: 'mem-2', fidelity: 'verbatim', factIds: ['c'] }),
      ]),
    );
    expect(ground.get('c')).toBe('verbatim');
  });

  it('同一事实同时来自槽与 summary 便签 → verbatim 优先', () => {
    const ground = collectGrounding(
      makeContext([makeSlot({ factIds: ['c'] })]),
      makeMemory([makeNote({ fidelity: 'summary', factIds: ['c'] })]),
    );
    expect(ground.get('c')).toBe('verbatim');
  });
});

describe('resolveClaim', () => {
  const ground = new Map([
    ['a', 'verbatim' as const],
    ['b', 'summary' as const],
  ]);

  it('断言未接地事实被列入 ungrounded', () => {
    const result = resolveClaim(ground, ['a', 'zzz']);
    expect(result.ungrounded).toEqual(['zzz']);
    expect(result.verbatimViolations).toEqual([]);
  });

  it('requiresVerbatim 且接地级别为 summary → verbatimViolations', () => {
    const result = resolveClaim(ground, ['b'], ['b']);
    expect(result.ungrounded).toEqual([]);
    expect(result.verbatimViolations).toEqual(['b']);
  });

  it('requiresVerbatim 且接地级别为 verbatim → 无违规', () => {
    const result = resolveClaim(ground, ['a'], ['a']);
    expect(result.verbatimViolations).toEqual([]);
  });
});

describe('assertedFactsOf / composeText', () => {
  const groups = [
    {
      id: 'g1',
      label: '组 1',
      options: [
        { id: 'a', text: '甲。', factIds: ['f1', 'f2'], riskDelta: 5 },
        { id: 'b', text: '乙。' },
      ],
    },
    {
      id: 'g2',
      label: '组 2',
      options: [
        { id: 'c', text: '丙。', factIds: ['f2', 'f3'], trustDelta: 3 },
        { id: 'd', text: '丁。' },
      ],
    },
  ];

  it('合并所选选项的 factIds 与 riskDelta', () => {
    const result = assertedFactsOf(groups, { g1: 'a', g2: 'c' });
    expect(result.facts).toEqual(['f1', 'f2', 'f3']);
    expect(result.riskDelta).toBe(5);
    expect(result.trustDelta).toBe(3);
  });

  it('未选择的 group 与未知选项被忽略', () => {
    const result = assertedFactsOf(groups, { g1: 'nope' });
    expect(result.facts).toEqual([]);
    expect(result.texts).toEqual([]);
  });

  it('composeText 按 groups 顺序用空格连接', () => {
    expect(composeText(groups, { g2: 'c', g1: 'a' })).toBe('甲。 丙。');
  });
});

describe('findSecretFact / findOption', () => {
  it('命中 secret 事实', () => {
    const level = testLevel();
    expect(findSecretFact(level, ['f.plain', 'f.secret'])).toBe('f.secret');
    expect(findSecretFact(level, ['f.plain'])).toBeNull();
  });

  it('按 optionId 找到选项', () => {
    const level = testLevel();
    expect(findOption(level, 'ok')?.groupId).toBe('g1');
    expect(findOption(level, 'missing')).toBeNull();
  });
});
