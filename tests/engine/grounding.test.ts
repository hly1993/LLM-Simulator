import { collectGrounding, findSecretFact, resolveClaim } from '../../src/engine/grounding';
import { testLevel } from '../helpers/fixtures';
import { makeContext, makeMemory, makeNote, makeSlot } from '../helpers/fixtures';

describe('collectGrounding', () => {
  it('上下文槽提供 verbatim；deferred 只有聚焦后才算', () => {
    const context = makeContext([
      makeSlot({ id: 'a', factIds: ['x'] }),
      makeSlot({ id: 'b', deferredFactIds: ['y'] }),
    ]);
    const ground = collectGrounding(context, makeMemory());
    expect(ground.get('x')).toBe('verbatim');
    expect(ground.has('y')).toBe(false);

    const focused = makeContext([
      makeSlot({ id: 'a', factIds: ['x'] }),
      makeSlot({ id: 'b', deferredFactIds: ['y'], focused: true }),
    ]);
    expect(collectGrounding(focused, makeMemory()).get('y')).toBe('verbatim');
  });

  it('记忆便签：verbatim 优先，summary 不降级', () => {
    const memory = makeMemory([
      makeNote({ id: 'n1', fidelity: 'summary', factIds: ['a'] }),
      makeNote({ id: 'n2', fidelity: 'verbatim', factIds: ['a', 'b'] }),
    ]);
    const ground = collectGrounding(makeContext([]), memory);
    expect(ground.get('a')).toBe('verbatim');
    expect(ground.get('b')).toBe('verbatim');

    const onlySummary = collectGrounding(
      makeContext([]),
      makeMemory([makeNote({ id: 'n1', fidelity: 'summary', factIds: ['c'] })]),
    );
    expect(onlySummary.get('c')).toBe('summary');
  });

  it('过期槽与失效事实不再提供依据（A1）', () => {
    const context = makeContext([
      makeSlot({ id: 'a', factIds: ['x'] }),
      makeSlot({ id: 'b', factIds: ['y'], stale: true }),
    ]);
    const ground = collectGrounding(context, makeMemory(), ['x']);
    expect(ground.has('x')).toBe(false);
    expect(ground.has('y')).toBe(false);
  });
});

describe('resolveClaim / findSecretFact', () => {
  it('未接地与保真违规分别返回', () => {
    const ground = collectGrounding(makeContext([makeSlot({ factIds: ['a'] })]), makeMemory());
    const memoryGround = new Map(ground);
    memoryGround.set('b', 'summary');
    expect(resolveClaim(memoryGround, ['a', 'c'], ['b'])).toEqual({
      ungrounded: ['c'],
      verbatimViolations: ['b'],
    });
  });

  it('找到第一条 secret 事实', () => {
    expect(findSecretFact(testLevel(), ['f.core', 'f.secret'])).toBe('f.secret');
    expect(findSecretFact(testLevel(), ['f.core'])).toBeNull();
  });
});
