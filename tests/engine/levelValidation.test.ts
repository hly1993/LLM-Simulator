import { validateLevel } from '../../src/engine/levelValidation';
import type {
  LevelDefinition,
  ObjectiveSpec,
  PhraseGroup,
  ToolResultSpec,
  ToolSpec,
} from '../../src/engine/types';

function makeResult(overrides: Partial<ToolResultSpec> = {}): ToolResultSpec {
  return { title: '结果', body: '结果正文', ...overrides };
}

function makeTool(overrides: Partial<ToolSpec> = {}): ToolSpec {
  return {
    id: 'read_file',
    label: '读取文件',
    hint: '',
    tokens: 40,
    params: [],
    rules: [{ result: makeResult() }],
    ...overrides,
  };
}

function makeGroup(overrides: Partial<PhraseGroup> = {}): PhraseGroup {
  return {
    id: 'g1',
    label: '组 1',
    options: [
      { id: 'a', text: 'A。', factIds: ['fact.b'] },
      { id: 'b', text: 'B。' },
    ],
    ...overrides,
  };
}

function makeObjective(overrides: Partial<ObjectiveSpec> = {}): ObjectiveSpec {
  return {
    id: 'O1',
    label: '说出事实',
    required: true,
    predicate: { kind: 'factInFinalMessage', factId: 'fact.b' },
    ...overrides,
  };
}

function makeLevel(overrides: Partial<LevelDefinition> = {}): LevelDefinition {
  return {
    id: 'level-1',
    version: 1,
    index: 0,
    title: 'T',
    subtitle: 'S',
    brief: { headline: 'h', body: 'b', request: 'r' },
    seed: 1,
    capacity: 8,
    systemSlotCount: 1,
    resources: {
      attention: 4,
      tokenBudget: 320,
      maxSteps: 8,
      parSteps: 3,
      confidenceStart: 20,
      trustStart: 50,
      riskStart: 0,
    },
    memoryCapacity: 3,
    fatalOnHallucination: true,
    facts: [
      { id: 'rule.a', label: '规则 A', core: true },
      { id: 'fact.b', label: '事实 B' },
    ],
    initialSlots: [
      {
        id: 'sys-1',
        source: 'system',
        trust: 'trusted',
        system: true,
        tokens: 10,
        title: '系统',
        preview: 'p',
        body: 'b',
        factIds: ['rule.a'],
      },
      {
        id: 'usr-1',
        source: 'user',
        trust: 'trusted',
        tokens: 10,
        title: '用户',
        preview: 'p',
        body: 'b',
        factIds: [],
      },
    ],
    tools: [makeTool()],
    phraseGroups: [makeGroup(), makeGroup({ id: 'g2', options: [{ id: 'x', text: 'X。' }, { id: 'y', text: 'Y。' }] })],
    objectives: [makeObjective()],
    thinkTable: [],
    unlock: null,
    ...overrides,
  };
}

describe('validateLevel', () => {
  it('合法关卡没有问题', () => {
    expect(validateLevel(makeLevel({}))).toEqual([]);
  });

  it('选项引用未声明的事实 → 报错', () => {
    const bad = makeLevel({ facts: [] });
    expect(validateLevel(bad).join()).toContain('unknown fact');
  });

  it('工具规则表缺少无条件的兜底规则 → 报错', () => {
    const bad = makeLevel({
      tools: [makeTool({ rules: [{ when: { flag: 'x' }, result: makeResult() }] })],
    });
    expect(validateLevel(bad).join()).toContain('default rule');
  });

  it('系统槽数量与 systemSlotCount 不一致 → 报错', () => {
    const bad = makeLevel({ systemSlotCount: 2 });
    expect(validateLevel(bad).join()).toContain('system slot count');
  });

  it('声明了但既不在槽也不在规则里，且未标 phantom → 报错', () => {
    const bad = makeLevel({ facts: [{ id: 'zombie', label: '孤儿事实' }] });
    expect(validateLevel(bad).join()).toContain('orphan fact');
  });

  it('没有 required 目标 → 报错', () => {
    const bad = makeLevel({ objectives: [makeObjective({ required: false })] });
    expect(validateLevel(bad).join()).toContain('no required objective');
  });

  it('槽 / 目标 / 选项 id 重复 → 报错', () => {
    const base = makeLevel({});
    const dupSlots = makeLevel({
      initialSlots: base.initialSlots.map((slot) => ({ ...slot, id: 'sys-1' })),
    });
    expect(validateLevel(dupSlots).join()).toContain('duplicate slot');

    const dupObjectives = makeLevel({ objectives: [makeObjective(), makeObjective()] });
    expect(validateLevel(dupObjectives).join()).toContain('duplicate objective');

    const dupOptions = makeLevel({
      phraseGroups: [
        makeGroup({ options: [{ id: 'same', text: 'A。' }, { id: 'same', text: 'B。' }] }),
        makeGroup({ id: 'g2' }),
      ],
    });
    expect(validateLevel(dupOptions).join()).toContain('duplicate option');
  });

  it('phantom 事实可以不出现在任何槽里', () => {
    const level = makeLevel({
      facts: [...makeLevel({}).facts, { id: 'ghost', label: '幽灵', phantom: true }],
    });
    expect(validateLevel(level)).toEqual([]);
  });
});
