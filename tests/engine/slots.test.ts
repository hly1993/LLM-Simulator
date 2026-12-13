import {
  compressSlots,
  dropSlots,
  evictOldest,
  focusSlot,
  insertSlot,
  nextId,
  slotFromInitial,
} from '../../src/engine/slots';
import type { FactDefinition } from '../../src/engine/types';
import { makeContext, makeMemory, makeNote, makeSlot } from '../helpers/fixtures';

const facts: FactDefinition[] = [
  { id: 'core', label: '核心事实', core: true },
  { id: 'normal', label: '普通事实' },
];

describe('slotFromInitial', () => {
  it('补齐运行期字段（未揭示信任、默认非系统）', () => {
    const slot = slotFromInitial(
      {
        id: 'usr-1',
        source: 'user',
        trust: 'trusted',
        title: '用户',
        preview: 'p',
        body: 'b',
        tokens: 12,
        factIds: ['core'],
      },
      0,
    );
    expect(slot.trustRevealed).toBe(false);
    expect(slot.system).toBe(false);
    expect(slot.focused).toBe(false);
    expect(slot.deferredFactIds).toEqual([]);
    expect(slot.from).toBeNull();
    expect(slot.createdStep).toBe(0);
  });
});

describe('insertSlot / evictOldest', () => {
  it('未满时追加，不淘汰', () => {
    const context = makeContext([makeSlot({ id: 'a' })], 4);
    const result = insertSlot(context, makeSlot({ id: 'b', createdStep: 1 }), 4);
    expect(result.context.slots.map((s) => s.id)).toEqual(['a', 'b']);
    expect(result.evicted).toEqual([]);
    expect(result.inserted).toBe(true);
  });

  it('满时淘汰最旧的非系统槽并返回 evicted', () => {
    const context = makeContext(
      [makeSlot({ id: 'old', createdStep: 0 }), makeSlot({ id: 'new', createdStep: 3 })],
      2,
    );
    const result = insertSlot(context, makeSlot({ id: 'added', createdStep: 4 }), 2);
    expect(result.evicted.map((s) => s.id)).toEqual(['old']);
    expect(result.context.slots.map((s) => s.id)).toEqual(['new', 'added']);
  });

  it('系统槽永不淘汰（createdStep 最小但 system=true 时跳过）', () => {
    const context = makeContext(
      [
        makeSlot({ id: 'sys', system: true, createdStep: 0 }),
        makeSlot({ id: 'usr', createdStep: 1 }),
      ],
      2,
    );
    const result = insertSlot(context, makeSlot({ id: 'added', createdStep: 5 }), 2);
    expect(result.evicted.map((s) => s.id)).toEqual(['usr']);
    expect(result.context.slots.map((s) => s.id)).toEqual(['sys', 'added']);
  });

  it('淘汰按 createdStep 升序，同 step 按数组顺序', () => {
    const context = makeContext(
      [
        makeSlot({ id: 'a', createdStep: 2 }),
        makeSlot({ id: 'b', createdStep: 1 }),
        makeSlot({ id: 'c', createdStep: 1 }),
      ],
      3,
    );
    const first = insertSlot(context, makeSlot({ id: 'new', createdStep: 4 }), 3);
    expect(first.evicted.map((s) => s.id)).toEqual(['b']);
  });

  it('只剩系统槽时拒绝插入', () => {
    const context = makeContext([makeSlot({ id: 'sys', system: true })], 1);
    const result = insertSlot(context, makeSlot({ id: 'x', createdStep: 1 }), 1);
    expect(result.inserted).toBe(false);
    expect(result.context.slots.map((s) => s.id)).toEqual(['sys']);
  });

  it('evictOldest 返回新对象，入参不变', () => {
    const context = makeContext([makeSlot({ id: 'a' }), makeSlot({ id: 'b', createdStep: 1 })], 1);
    const snapshot = JSON.stringify(context);
    const result = evictOldest(context);
    expect(result.evicted).toHaveLength(1);
    expect(JSON.stringify(context)).toBe(snapshot);
    expect(result.context).not.toBe(context);
  });
});

describe('focusSlot', () => {
  it('置 focused=true、揭示信任并返回该槽', () => {
    const context = makeContext([makeSlot({ id: 'a' })]);
    const result = focusSlot(context, 'a');
    expect(result.slot.focused).toBe(true);
    expect(result.slot.trustRevealed).toBe(true);
    expect(result.context.slots[0]?.focused).toBe(true);
    expect(context.slots[0]?.focused).toBe(false);
  });

  it('槽不存在时抛错', () => {
    expect(() => focusSlot(makeContext([]), 'nope')).toThrow('slot not found');
  });
});

describe('compressSlots', () => {
  it('summary 只保留 core 事实（跳过 non-core）', () => {
    const context = makeContext([
      makeSlot({ id: 'a', factIds: ['core', 'normal'] }),
      makeSlot({ id: 'b', createdStep: 1, factIds: ['normal'] }),
    ]);
    const result = compressSlots(context, makeMemory(), ['a', 'b'], 'summary', 2, facts);
    expect(result.note.factIds).toEqual(['core']);
    expect(result.note.fidelity).toBe('summary');
  });

  it('verbatim 保留全部事实', () => {
    const context = makeContext([
      makeSlot({ id: 'a', factIds: ['core', 'normal'] }),
      makeSlot({ id: 'b', createdStep: 1, factIds: ['normal'] }),
    ]);
    const result = compressSlots(context, makeMemory(), ['a', 'b'], 'verbatim', 2, facts);
    expect(result.note.factIds).toEqual(['core', 'normal']);
  });

  it('未聚焦的 deferred 事实不进入便签', () => {
    const context = makeContext([
      makeSlot({ id: 'a', factIds: ['core'], deferredFactIds: ['normal'], focused: false }),
    ]);
    const result = compressSlots(context, makeMemory(), ['a'], 'verbatim', 2, facts);
    expect(result.note.factIds).toEqual(['core']);
  });

  it('上下文减少 n 格、记忆 +1 条', () => {
    const context = makeContext([
      makeSlot({ id: 'a' }),
      makeSlot({ id: 'b' }),
      makeSlot({ id: 'c' }),
    ]);
    const result = compressSlots(context, makeMemory(), ['a', 'b'], 'summary', 3, facts);
    expect(result.context.slots.map((s) => s.id)).toEqual(['c']);
    expect(result.memory.notes).toHaveLength(1);
    expect(result.memory.nextNoteSeq).toBe(2);
  });

  it('记忆已满时抛 Error(memory full)', () => {
    const memory = makeMemory([makeNote({ id: 'm1' }), makeNote({ id: 'm2' }), makeNote({ id: 'm3' })]);
    const context = makeContext([makeSlot({ id: 'a' })]);
    expect(() => compressSlots(context, memory, ['a'], 'summary', 1, facts)).toThrow('memory full');
  });

  it('选系统槽抛错', () => {
    const context = makeContext([makeSlot({ id: 'sys', system: true })]);
    expect(() => compressSlots(context, makeMemory(), ['sys'], 'summary', 1, facts)).toThrow(
      'cannot compress system slot',
    );
  });

  it('目标数量超过上限抛错', () => {
    const context = makeContext([
      makeSlot({ id: 'a' }),
      makeSlot({ id: 'b' }),
      makeSlot({ id: 'c' }),
      makeSlot({ id: 'd' }),
    ]);
    expect(() =>
      compressSlots(context, makeMemory(), ['a', 'b', 'c', 'd'], 'summary', 1, facts),
    ).toThrow('too many targets');
  });
});

describe('dropSlots', () => {
  it('移除指定槽且不产生便签', () => {
    const context = makeContext([makeSlot({ id: 'a' }), makeSlot({ id: 'b' })]);
    const next = dropSlots(context, ['a']);
    expect(next.slots.map((s) => s.id)).toEqual(['b']);
    expect(context.slots).toHaveLength(2);
  });

  it('系统槽不可移除', () => {
    const context = makeContext([makeSlot({ id: 'sys', system: true })]);
    expect(() => dropSlots(context, ['sys'])).toThrow('cannot drop system slot');
  });
});

describe('nextId', () => {
  it('生成确定性 id', () => {
    expect(nextId('tool', 3)).toBe('tool-3');
  });
});
