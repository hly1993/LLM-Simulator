import { validateLevel } from '../../src/engine/levelValidation';
import type { ToolSpec, WorkspaceFileSpec } from '../../src/engine/types';
import { makeTool, testLevel } from '../helpers/fixtures';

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

  it('解锁阈值新语义：unlockLevel 是“通关第 N 关后解锁”，不得超过本关 index', () => {
    // 夹具 index=3：阈值 3（到达本关时已通关 3 关）合法；阈值 4 报错。
    const atBoundary = testLevel().tools.map((tool) =>
      tool.id === 'read_file' ? { ...tool, unlockLevel: 3 } : tool,
    );
    expect(validateLevel(testLevel({ tools: atBoundary }))).toEqual([]);
    const beyond = testLevel().tools.map((tool) =>
      tool.id === 'read_file' ? { ...tool, unlockLevel: 4 } : tool,
    );
    expect(validateLevel(testLevel({ tools: beyond }))).toEqual(
      expect.arrayContaining([expect.stringContaining('tool unlock')]),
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

const writeFileTool: ToolSpec = makeTool({
  id: 'write_file',
  label: '写文件',
  hint: '写文件',
  tokens: 50,
  unlockLevel: 1,
  params: [
    {
      name: 'path',
      label: '文件',
      kind: 'choice',
      required: true,
      choices: [{ value: 'out.md', label: 'out.md' }],
    },
  ],
  rules: [{ result: { title: '已写入', body: '文件已保存。' } }],
});

function withWriteFile() {
  return testLevel({ tools: [...testLevel().tools, writeFileTool] });
}

describe('validateLevel：子 Agent / 能力标签 / 工作区文件（§5.4）', () => {
  it('subagent 结果规则不得声明 effects', () => {
    const tools = testLevel().tools.map((tool) =>
      tool.id === 'code_subagent'
        ? {
            ...tool,
            rules: tool.rules.map((rule, index) =>
              index === 0
                ? {
                    ...rule,
                    result: {
                      ...rule.result,
                      effects: { testsGreen: true, riskDelta: 10, setFlags: ['bad'] },
                    },
                  }
                : rule,
            ),
          }
        : tool,
    );
    expect(validateLevel(testLevel({ tools }))).toEqual(
      expect.arrayContaining([expect.stringContaining('subagent effects')]),
    );
  });

  it('subagent 错误规则不得声明 effects / violation / fatal=true', () => {
    const cases = [
      { effects: { riskDelta: 5 } },
      { violation: 'unsafe_deploy' as const },
      { fatal: true },
    ];
    for (const extra of cases) {
      const tools = testLevel().tools.map((tool) =>
        tool.id === 'code_subagent'
          ? {
              ...tool,
              errors: [
                {
                  when: { textIncludes: ['boom'] },
                  code: 'timeout' as const,
                  message: '子 Agent 超时。',
                  ...extra,
                },
              ],
            }
          : tool,
      );
      expect(validateLevel(testLevel({ tools })), JSON.stringify(extra)).toEqual(
        expect.arrayContaining([expect.stringContaining('subagent effects')]),
      );
    }
  });

  it('subagent 干净规则合法（夹具默认无问题）', () => {
    expect(validateLevel(testLevel())).toEqual([]);
  });

  it('capability 声明须 id / label / blurb 非空', () => {
    const valid = { id: 'grounding', label: '幻觉抑制 / 接地', blurb: '查了再说：先找依据，再回答。' };
    expect(validateLevel(testLevel({ capability: valid }))).toEqual([]);
    expect(validateLevel(testLevel({ capability: { ...valid, id: '' } }))).toEqual(
      expect.arrayContaining([expect.stringContaining('capability')]),
    );
    expect(validateLevel(testLevel({ capability: { ...valid, label: '  ' } }))).toEqual(
      expect.arrayContaining([expect.stringContaining('capability')]),
    );
    expect(validateLevel(testLevel({ capability: { ...valid, blurb: '' } }))).toEqual(
      expect.arrayContaining([expect.stringContaining('capability')]),
    );
  });

  it('workspaceFiles 合法声明：file/deliverable/knowledge/resource 均可通过', () => {
    const workspaceFiles: WorkspaceFileSpec[] = [
      { id: 'w-x', path: 'x.md', title: 'x.md', kind: 'file', readPath: 'x.md' },
      { id: 'w-out', path: 'out.md', title: 'out.md', kind: 'deliverable', writePath: 'out.md' },
      { id: 'w-k', title: '知识文档', kind: 'knowledge', source: 'docs/k.md' },
      { id: 'w-mem', title: '旧记忆', kind: 'resource', slotId: 'mem-1' },
      { id: 'w-ext', title: '外部资料', kind: 'resource', slotId: 'ext-1', path: 'mail@evil.example' },
    ];
    expect(validateLevel({ ...withWriteFile(), workspaceFiles })).toEqual([]);
  });

  it('workspaceFiles 非法声明：重复 id / 空 title / 缺 locator / resource 无 slotId 或 path', () => {
    const valid: WorkspaceFileSpec = { id: 'w-x', path: 'x.md', title: 'x.md', kind: 'file', readPath: 'x.md' };
    const problems = (files: WorkspaceFileSpec[]) =>
      validateLevel(testLevel({ workspaceFiles: files }));

    expect(problems([valid, { ...valid, title: '重复' }])).toEqual(
      expect.arrayContaining([expect.stringContaining('workspaceFiles')]),
    );
    expect(problems([{ ...valid, title: '  ' }])).toEqual(
      expect.arrayContaining([expect.stringContaining('workspaceFiles')]),
    );
    expect(problems([{ id: 'w-empty', title: '空定位', kind: 'file' }])).toEqual(
      expect.arrayContaining([expect.stringContaining('workspaceFiles')]),
    );
    expect(problems([{ id: 'w-res', title: '无槽资料', kind: 'resource' }])).toEqual(
      expect.arrayContaining([expect.stringContaining('workspaceFiles')]),
    );
    expect(problems([{ id: 'w-blank', title: '空路径', kind: 'file', path: '   ' }])).toEqual(
      expect.arrayContaining([expect.stringContaining('workspaceFiles')]),
    );
  });

  it('workspaceFiles 引用校验：slotId 必须存在、readPath/writePath 必须匹配工具 path choice', () => {
    const base = withWriteFile();
    const problems = (files: WorkspaceFileSpec[]) =>
      validateLevel({ ...base, workspaceFiles: files });

    expect(problems([{ id: 'w-slot', title: '坏槽', kind: 'resource', slotId: 'nope-1' }])).toEqual(
      expect.arrayContaining([expect.stringContaining('workspaceFiles')]),
    );
    expect(
      problems([{ id: 'w-read', title: '坏读', kind: 'file', path: 'z.md', readPath: 'z.md' }]),
    ).toEqual(expect.arrayContaining([expect.stringContaining('workspaceFiles')]));
    expect(
      problems([{ id: 'w-write', title: '坏写', kind: 'deliverable', path: 'z.md', writePath: 'z.md' }]),
    ).toEqual(expect.arrayContaining([expect.stringContaining('workspaceFiles')]));
    // testLevel 没有 write_file 工具：声明 writePath 同样非法（除非本关支持 write_file）。
    expect(
      validateLevel(
        testLevel({
          workspaceFiles: [
            { id: 'w-write', title: '无工具写', kind: 'deliverable', path: 'out.md', writePath: 'out.md' },
          ],
        }),
      ),
    ).toEqual(expect.arrayContaining([expect.stringContaining('workspaceFiles')]));

    expect(
      problems([
        { id: 'w-x', path: 'x.md', title: 'x.md', kind: 'file', readPath: 'x.md' },
        { id: 'w-mem', title: '旧记忆', kind: 'resource', slotId: 'mem-1' },
      ]),
    ).toEqual([]);
  });
});
