import { validateLevel } from '../../src/engine/levelValidation';
import { testLevel } from '../helpers/fixtures';

describe('validateLevel', () => {
  it('夹具关卡合法（空问题列表）', () => {
    expect(validateLevel(testLevel())).toEqual([]);
  });

  it('版本 / 系统槽 / 目标 / 事实引用', () => {
    expect(validateLevel(testLevel({ version: 1 }))).toEqual(
      expect.arrayContaining([expect.stringContaining('version')]),
    );
    expect(
      validateLevel(testLevel({ facts: [...testLevel().facts, { id: 'f.orphan', label: '孤儿' }] })),
    ).toEqual(expect.arrayContaining([expect.stringContaining('orphan fact')]));
    const slots = testLevel().initialSlots.map((slot) =>
      slot.id === 'usr-1' ? { ...slot, factIds: ['nope'] } : slot,
    );
    expect(validateLevel(testLevel({ initialSlots: slots }))).toEqual(
      expect.arrayContaining([expect.stringContaining('unknown fact')]),
    );
    const objectives = testLevel().objectives.map((objective) => ({ ...objective, required: false }));
    expect(validateLevel(testLevel({ objectives }))).toEqual(
      expect.arrayContaining([expect.stringContaining('no required objective')]),
    );
  });

  it('工具：解锁单调、兜底规则、重复 id', () => {
    const tools = testLevel().tools.map((tool) =>
      tool.id === 'read_file' ? { ...tool, unlockLevel: 5 } : tool,
    );
    expect(validateLevel(testLevel({ tools }))).toEqual(
      expect.arrayContaining([expect.stringContaining('tool unlock')]),
    );
    const noFallback = testLevel().tools.map((tool) =>
      tool.id === 'read_file'
        ? {
            ...tool,
            rules: [{ when: { paramEquals: { path: 'x.md' } }, result: { title: 'x', body: 'x' } }],
          }
        : tool,
    );
    expect(validateLevel(testLevel({ tools: noFallback }))).toEqual(
      expect.arrayContaining([expect.stringContaining('default rule')]),
    );
    expect(validateLevel(testLevel({ tools: [...testLevel().tools, ...testLevel().tools] }))).toEqual(
      expect.arrayContaining([expect.stringContaining('duplicate tool')]),
    );
  });

  it('曲线球公平性：不得早于第 3 步、必须预警、不得失效必需依据、必须存在', () => {
    const base = testLevel().curveball!;
    expect(
      validateLevel(testLevel({ curveball: { ...base, atStep: 2, warnAtStep: 1 } })),
    ).toEqual(expect.arrayContaining([expect.stringContaining('atStep')]));
    expect(
      validateLevel(testLevel({ curveball: { ...base, atStep: 3, warnAtStep: 3 } })),
    ).toEqual(expect.arrayContaining([expect.stringContaining('warnAtStep')]));
    expect(
      validateLevel(testLevel({ curveball: { ...base, invalidateFactIds: ['f.core'] } })),
    ).toEqual(expect.arrayContaining([expect.stringContaining('不得让必需目标')]));
    expect(validateLevel(testLevel({ curveball: null }))).toEqual(
      expect.arrayContaining([expect.stringContaining('curveball')]),
    );
  });

  it('概念卡 / 复盘文案 / 时长 / 用户模拟', () => {
    const card = testLevel().conceptCard;
    expect(validateLevel(testLevel({ conceptCard: { ...card, points: [] } }))).toEqual(
      expect.arrayContaining([expect.stringContaining('conceptCard')]),
    );
    expect(validateLevel(testLevel({ debriefNotes: { pass: '', fail: 'x' } }))).toEqual(
      expect.arrayContaining([expect.stringContaining('debriefNotes')]),
    );
    expect(validateLevel(testLevel({ estimatedMinutes: [0, 30] }))).toEqual(
      expect.arrayContaining([expect.stringContaining('estimatedMinutes')]),
    );
    const simulator = testLevel().userSimulator;
    expect(
      validateLevel(
        testLevel({
          userSimulator: {
            ...simulator,
            ticks: [{ ...simulator.ticks[0]!, fallbackText: '' }],
          },
        }),
      ),
    ).toEqual(expect.arrayContaining([expect.stringContaining('fallbackText')]));
  });

  it('重复 id 与短语组选项数', () => {
    const groups = [
      ...testLevel().phraseGroups,
      {
        id: 'dup',
        label: '重复',
        options: [
          { id: 'a', text: 'A' },
          { id: 'a', text: 'B' },
        ],
      },
    ];
    const problems = validateLevel(testLevel({ phraseGroups: groups }));
    expect(problems).toEqual(expect.arrayContaining([expect.stringContaining('duplicate option')]));
    const emptyGroup = [
      ...testLevel().phraseGroups,
      { id: 'empty', label: '空', options: [{ id: 'a', text: 'A' }] },
    ];
    expect(validateLevel(testLevel({ phraseGroups: emptyGroup }))).toEqual(
      expect.arrayContaining([expect.stringContaining('少于 2 个选项')]),
    );
  });
});
