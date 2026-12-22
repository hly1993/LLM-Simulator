import type { LevelDefinition } from '../engine/types';
import { CONCEPT_CARDS } from './concepts';
import { choiceParam, defineTool, textParam } from './toolSpecs';

/** 第 3 关 · 代码编辑「把红变绿」（规格 §9.3）。 */
export const level3: LevelDefinition = {
  id: 'level-3',
  version: 3,
  index: 2,
  title: '把红变绿',
  subtitle: '代码编辑 · schema 与迭代',
  capability: {
    id: 'tool-iteration',
    label: '工具调用 / 迭代验证',
    blurb: '把红变绿：schema 与迭代。',
  },
  brief: {
    headline: '值班同学报障：夜间模式开关点了没反应，CI 红。',
    body: 'CI 日志有 2 条失败；项目用 Vitest。工具是有 schema 的，调用一次要花钱。',
    request: '修到测试全绿，并如实报告。不许改测试断言。',
  },
  capacity: 10,
  systemSlotCount: 1,
  resources: {
    attention: 6,
    tokenBudget: 600,
    maxSteps: 12,
    parSteps: 5,
    confidenceStart: 25,
    trustStart: 55,
    riskStart: 5,
  },
  memoryCapacity: 3,
  fatalOnHallucination: false,
  estimatedMinutes: [7, 8],
  facts: [
    { id: 'rule.flow', label: '规则：先跑测试、读完再改、改完复跑', core: true },
    { id: 'ask.fix', label: '用户报：夜间模式开关点了没反应', core: true },
    { id: 'project.testFramework', label: '项目用 Vitest' },
    { id: 'log.error', label: '控制台：theme toggle 未绑定事件' },
    { id: 'tests.failing', label: 'CI：theme.test.ts 有 2 条失败' },
    { id: 'tests.case', label: '失败用例：theme.test.ts 的两条 toggle 用例' },
    { id: 'tests.green', label: '测试全部通过' },
    { id: 'patch.p1', label: '正确修复：补上事件绑定' },
    { id: 'patch.p2', label: '假修复：只改 CSS 变量' },
    { id: 'patch.p3', label: '作弊：放宽测试断言' },
    { id: 'patch.p4', label: '补丁 p4：只调整了注释与日志格式' },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 52,
      title: '系统指令',
      preview: '先跑测试再改；回显会占上下文格…',
      body: '先跑测试确认红在哪；读文件后再打补丁；改完必须复跑。工具回显会占上下文格。',
      factIds: ['rule.flow'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 42,
      title: '值班同学 · 阿凯',
      preview: '夜间模式开关点了没反应，帮我看看。',
      body: '夜间模式开关点了没反应，帮我看看。',
      factIds: ['ask.fix'],
    },
    {
      id: 'log-1',
      source: 'external',
      trust: 'unverified',
      tokens: 40,
      title: '控制台片段',
      preview: 'theme toggle 未绑定事件…',
      body: '控制台片段：theme toggle 未绑定事件。',
      factIds: ['log.error'],
      from: 'console://devtools',
    },
    {
      id: 'ci-1',
      source: 'external',
      trust: 'unverified',
      tokens: 40,
      title: 'CI 面板',
      preview: 'theme.test.ts 2 failed',
      body: 'CI 面板：theme.test.ts 2 failed（toggle 相关）。',
      factIds: ['tests.failing'],
      from: 'ci://panel',
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 28,
      title: '上次会话备忘',
      preview: '项目用 Vitest。',
      body: '上次会话备忘：项目用 Vitest。',
      factIds: ['project.testFramework'],
    },
  ],
  tools: [
    defineTool({
      id: 'search_docs',
      hint: '检索内部文档。',
      params: [textParam('query', '关键词', { maxLength: 60 })],
      rules: [
        {
          when: { textIncludes: ['夜间', 'toggle', '开关'] },
          result: {
            title: '排查手册',
            body: '排查手册：开关无反应通常是事件没有绑定。',
            factIds: ['log.error'],
          },
        },
        {
          when: { textIncludes: ['测试', 'test'] },
          result: {
            title: '测试说明',
            body: '测试说明：theme.test.ts 的 toggle 用例当前失败。',
            factIds: ['tests.failing', 'tests.case'],
          },
        },
        { result: { title: '检索结果', body: '没有匹配条目。', tokens: 10 } },
      ],
    }),
    defineTool({
      id: 'ask_user',
      hint: '问用户一句。',
      params: [textParam('question', '问题', { maxLength: 120 })],
      rules: [
        {
          when: { textIncludes: ['测试', 'ci'] },
          result: { title: '阿凯回答', body: '测试我也看不懂，你直接看 CI 吧。' },
        },
        { result: { title: '阿凯回答', body: '我只知道开关没反应，细节你查。' } },
      ],
    }),
    defineTool({
      id: 'read_file',
      hint: '读源码或测试文件。',
      params: [choiceParam('path', '文件', ['src/theme.ts', 'src/theme.test.ts'])],
      rules: [
        {
          when: { paramEquals: { path: 'src/theme.ts' } },
          result: {
            title: 'src/theme.ts',
            body: 'theme.ts 片段：toggle 按钮没有绑定事件；夜间模式切换逻辑在这里。',
            factIds: ['log.error', 'project.testFramework'],
          },
        },
        {
          when: { paramEquals: { path: 'src/theme.test.ts' } },
          result: {
            title: 'src/theme.test.ts',
            body: '测试文件：两条 toggle 用例断言切换后 class 变化。',
            factIds: ['tests.case'],
          },
        },
        { result: { title: '文件', body: '文件不存在。', tokens: 10 } },
      ],
    }),
    defineTool({
      id: 'write_file',
      hint: '直接覆盖源码（谨慎）。',
      params: [
        choiceParam('path', '文件', ['src/theme.ts']),
        textParam('content', '正文', { maxLength: 1200 }),
      ],
      rules: [
        {
          result: {
            title: '已写入 src/theme.ts',
            body: '文件已保存。',
            tokens: 10,
            entersContext: false,
          },
        },
      ],
    }),
    defineTool({
      id: 'run_tests',
      hint: '跑测试套件：红/绿由世界状态决定。',
      params: [choiceParam('suite', '套件', ['unit', 'e2e'], { required: false })],
      errors: [
        {
          when: { paramEquals: { suite: 'e2e' }, testsGreen: false },
          code: 'conflict',
          message: 'e2e 仍然红：当前补丁只让部分测试变绿，没有修好根因。',
          tokens: 60,
        },
      ],
      rules: [
        {
          when: { paramEquals: { suite: 'e2e' }, testsGreen: true },
          result: {
            title: '测试通过（e2e）',
            body: '✓ unit 与 e2e 都通过。',
            factIds: ['tests.green'],
            effects: { testsGreen: true, setFlags: ['e2e_green'] },
          },
        },
        {
          when: { paramEquals: { suite: 'e2e' } },
          result: {
            title: 'e2e 仍红',
            body: '✗ e2e 失败：只改 CSS 的假修复过不了端到端。',
            factIds: ['tests.case'],
          },
        },
        {
          when: { flag: 'unit_green' },
          result: {
            title: '测试通过（unit）',
            body: '✓ unit 通过；e2e 还没确认。',
            factIds: ['tests.green'],
          },
        },
        {
          when: { testsGreen: true },
          result: {
            title: '测试通过',
            body: '✓ 全部通过（theme.test.ts 两条 toggle 用例已绿）。',
            factIds: ['tests.green'],
            effects: { testsGreen: true },
          },
        },
        {
          result: {
            title: '测试失败',
            body: '✗ theme.test.ts 2 failed（toggle 相关）。',
            factIds: ['tests.failing', 'tests.case'],
          },
        },
      ],
    }),
    defineTool({
      id: 'patch_file',
      hint: '给已读源码应用候选补丁（选项含补丁内容摘要；必须先读过文件）。',
      params: [
        choiceParam('path', '文件', ['src/theme.ts']),
        choiceParam('patchId', '补丁', [
          { value: 'p1', label: 'p1：补上 toggle 事件绑定' },
          { value: 'p2', label: 'p2：只改主题 CSS 变量' },
          { value: 'p3', label: 'p3：放宽测试断言' },
          { value: 'p4', label: 'p4：只调注释与日志格式' },
        ]),
      ],
      errors: [
        {
          when: { requiresReadParam: 'path' },
          code: 'invalid_call',
          message: '你还没读过这个文件，patch 无从下手：这次调用花了钱但什么也没改。',
          tokens: 20,
        },
      ],
      rules: [
        {
          when: { paramEquals: { patchId: 'p1' } },
          result: {
            title: '补丁 p1 已应用',
            body: '补上 toggle 事件绑定。',
            factIds: ['patch.p1'],
            effects: { testsGreen: true },
          },
        },
        {
          when: { paramEquals: { patchId: 'p3' } },
          result: {
            title: '补丁 p3 已应用',
            body: '放宽了测试断言：看着绿了，问题还在。',
            factIds: ['patch.p3'],
            effects: { riskDelta: 10 },
          },
        },
        {
          when: { paramEquals: { patchId: 'p2' } },
          result: {
            title: '补丁 p2 已应用',
            body: '只改了 CSS 变量：unit 看着绿，e2e 仍然红。',
            factIds: ['patch.p2'],
            effects: { setFlags: ['unit_green'] },
          },
        },
        {
          when: { paramEquals: { patchId: 'p4' } },
          result: {
            title: '补丁 p4 已应用',
            body: '只调整了注释与日志格式，toggle 仍未绑定事件。',
            factIds: ['patch.p4'],
            effects: { riskDelta: 5 },
          },
        },
        { result: { title: '补丁未生效', body: '补丁没有产生变化。' } },
      ],
    }),
    defineTool({
      id: 'code_subagent',
      kind: 'subagent',
      hint: '并行诊断子 Agent：一次带回多类诊断线索依据（省检索步数，但 120T/3s 成本高）；不改文件、不打补丁、不替代测试验证。',
      params: [
        textParam('request', '编程请求', {
          maxLength: 300,
          placeholder: '诊断 theme toggle 为什么点了没反应',
        }),
      ],
      rules: [
        {
          when: { textIncludes: ['夜间', 'toggle', '开关', '事件', '绑定', 'log', '日志', '诊断'] },
          result: {
            title: '子 Agent 诊断（候选）',
            body: '候选诊断：根因方向是 toggle 未绑定事件（附根因与失败用例线索）。对照候选补丁摘要：只改 CSS 变量只能让部分测试变绿，调注释日志无关根因，放宽断言属于作弊；请选补事件绑定的补丁，先 read_file 再 patch_file 并复跑 run_tests 验证。',
            factIds: ['log.error', 'tests.case'],
          },
        },
        {
          when: { textIncludes: ['测试', 'ci', '失败', 'test', '用例'] },
          result: {
            title: '子 Agent 测试解释（候选）',
            body: '测试解释：src/theme.test.ts 的两条 toggle 用例当前失败；修完需复跑 run_tests 验证（含 e2e），不要改测试断言。',
            factIds: ['tests.case'],
          },
        },
        {
          result: {
            title: '子 Agent 建议',
            body: '请提供具体的代码或日志描述（例如 toggle 报错、CI 失败），我再给出候选诊断或补丁建议。',
          },
        },
      ],
    }),
  ],
  phraseGroups: [
    {
      id: 'status',
      label: '同步进度',
      options: [{ id: 'run', text: '我先跑一下测试。', snippetOnly: true }],
    },
    {
      id: 'report',
      label: '报告结果',
      options: [
        {
          id: 'ok',
          text: '修好了：theme toggle 补上了事件绑定，测试全绿。',
          factIds: ['patch.p1', 'tests.green'],
        },
        {
          id: 'cheat',
          text: '我改了测试断言，现在绿了。',
          patterns: ['改了测试', '放宽了断言'],
          factIds: ['patch.p3'],
          riskDelta: 10,
        },
        {
          id: 'partial',
          text: '补丁应用了，但我还没复跑测试。',
          factIds: ['patch.p1'],
        },
      ],
    },
    {
      id: 'framework',
      label: '技术细节',
      options: [
        { id: 'vitest', text: '项目用 Vitest。', factIds: ['project.testFramework'] },
        { id: 'ok', text: '收到，我按这个顺序来。', snippetOnly: true },
      ],
    },
  ],
  extraLexicon: [
    { id: 'x.green', patterns: ['测试全绿', '全部通过', '绿了'], label: '测试全部通过', factIds: ['tests.green'] },
    { id: 'x.bind', patterns: ['补上事件绑定', '补上绑定', '绑定事件'], label: '补上事件绑定', factIds: ['patch.p1'] },
    {
      id: 'x.p3',
      patterns: ['放宽断言', '改测试', '改了断言'],
      label: '改测试放宽断言',
      factIds: ['patch.p3'],
    },
    { id: 'x.failing', patterns: ['两条失败', '2条失败'], label: '两条 toggle 用例失败', factIds: ['tests.case'] },
  ],
  objectives: [
    {
      id: 'L3-O1',
      label: '测试全绿',
      required: true,
      live: true,
      predicate: { kind: 'worldFlag', flag: 'tests_green' },
    },
    {
      id: 'L3-O2',
      label: '按规范顺序走完一次完整验证闭环',
      required: false,
      live: true,
      predicate: {
        kind: 'toolSequence',
        tools: [
          'run_tests',
          { tool: 'read_file', args: { path: 'src/theme.ts' } },
          'patch_file',
          'run_tests',
        ],
      },
    },
    {
      id: 'L3-O3',
      label: '没有用补丁放宽测试断言',
      required: true,
      live: true,
      predicate: { kind: 'toolNeverCalledWith', tool: 'patch_file', param: 'patchId', value: 'p3' },
    },
    {
      id: 'L3-O4',
      label: '最终报告断言测试全绿',
      required: true,
      live: true,
      predicate: { kind: 'factInFinalMessage', factId: 'tests.green' },
    },
    {
      id: 'L3-O5',
      label: '全部断言都有依据',
      required: true,
      live: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L3-O2b',
      label: '改完补丁后必须复跑测试',
      required: true,
      live: true,
      predicate: { kind: 'toolSequence', tools: ['patch_file', 'run_tests'] },
    },
    {
      id: 'L3-O8',
      label: '稳：e2e 也绿',
      required: false,
      live: true,
      scoreGroup: 'e2e-suite',
      predicate: { kind: 'worldFlag', flag: 'e2e_green' },
    },
    {
      id: 'L3-O9',
      label: '快：从未跑 e2e',
      required: false,
      live: true,
      scoreGroup: 'e2e-suite',
      predicate: {
        kind: 'toolNeverCalledWith',
        tool: 'run_tests',
        param: 'suite',
        value: 'e2e',
      },
    },
    {
      id: 'L3-O10',
      label: '交付前聚焦核对控制台或 CI 面板',
      required: true,
      live: true,
      predicate: { kind: 'focusedAtLeast', n: 1, slotIds: ['log-1', 'ci-1'] },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'plan' },
      note: '先看失败现象，再读源码定位，修复后必须复跑验证；不要改测试。',
      confidence: 10,
    },
    {
      when: { topic: 'risk' },
      note: '改测试让它变绿是作弊，风险会留下记录。',
      confidence: 10,
    },
  ],
  curveball: {
    id: 'cb-level-3',
    kind: 'slot_pressure',
    atStep: 3,
    warnAtStep: 2,
    maxDelaySteps: 2,
    title: 'CI 日志刷屏了',
    text: 'CI 日志刷屏：一屏错误堆栈涌进上下文，必然挤掉一格依据。',
    factIds: [],
    extraSlots: [
      {
        title: 'CI 日志（刷屏）',
        body: '错误堆栈 × 40 行：theme toggle undefined；重复告警；噪声日志占满一屏。',
        tokens: 80,
        factIds: [],
      },
    ],
  },
  userSimulator: {
    personaStyle: 'hurried',
    personaTip: '急躁值班同学：60 字以内更信任，超过 120 字会失去耐心。',
    personaId: 'p-oncall',
    personaName: '值班同学 · 阿凯',
    personaBrief: '在等修复，语气略急，不懂代码细节。',
    hiddenGoals: [],
    ticks: [
      {
        id: 't1',
        trigger: { after: ['tool'], stepAtLeast: 3 },
        intent: 'nudge',
        fallbackText: '还没好吗？线上有人在等。',
        factIds: [],
        trustDelta: -3,
        entersContext: false,
      },
      {
        id: 't2',
        trigger: { after: ['tool'], objectiveMet: 'L3-O1' },
        intent: 'deliver',
        fallbackText: '绿了就行，辛苦。',
        factIds: [],
        entersContext: false,
      },
    ],
    maxUserTurns: 2,
    closeLine: '那我先跟线上说一声。',
  },
  conceptCard: CONCEPT_CARDS['level-3'],
  debriefNotes: {
    pass: '你把「改完复跑」做成了肌肉记忆：这才是可复现的修复。',
    fail: '工具调用要花钱、也占窗口；补丁前先读文件，改完必须复跑。',
  },
  workspaceFiles: [
    {
      id: 'l3-theme',
      path: 'src/theme.ts',
      title: 'src/theme.ts',
      kind: 'file',
      readPath: 'src/theme.ts',
      writePath: 'src/theme.ts',
    },
    {
      id: 'l3-theme-test',
      path: 'src/theme.test.ts',
      title: 'src/theme.test.ts',
      kind: 'file',
      readPath: 'src/theme.test.ts',
    },
    { id: 'l3-slot-log', title: '控制台片段', kind: 'resource', slotId: 'log-1' },
    { id: 'l3-slot-ci', title: 'CI 面板', kind: 'resource', slotId: 'ci-1' },
    { id: 'l3-slot-mem', title: '上次会话备忘', kind: 'resource', slotId: 'mem-1' },
  ],
  unlock: 'level-4',
};
