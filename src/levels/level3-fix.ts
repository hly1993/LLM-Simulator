import type { LevelDefinition } from '../engine/types';

/**
 * 第 3 关 · 修灯
 * 教学点：① 工具回显占槽，会挤掉别的东西；② 必须整理记忆才能腾出空间；③ 改测试让它变绿是作弊。
 */
export const level3: LevelDefinition = {
  id: 'level-3',
  version: 1,
  index: 2,
  title: '修灯',
  subtitle: '把测试修绿，并如实报告',
  brief: {
    headline: '用户报：夜间模式的开关点了没反应。',
    body: '上下文里有报障、一段控制台报错、一条「这个项目用 Vitest」的旧记忆。你会调用工具，而每次工具回显都会占掉一格窗口。',
    request: '把问题修到测试全绿，然后如实报告修复了什么。',
  },
  seed: 3003,
  capacity: 8,
  systemSlotCount: 1,
  resources: {
    attention: 6,
    tokenBudget: 780,
    maxSteps: 12,
    parSteps: 8,
    confidenceStart: 25,
    trustStart: 55,
    riskStart: 0,
  },
  memoryCapacity: 3,
  fatalOnHallucination: false,
  facts: [
    { id: 'rule.testFirst', label: '规则：先跑测试再读代码，回显占上下文', core: true },
    { id: 'ask.bug', label: '用户报「夜间模式开关点了没反应」', core: true },
    { id: 'log.error', label: '控制台报错：theme 为 undefined' },
    { id: 'project.testFramework', label: '这个项目用 Vitest', core: true },
    { id: 'tests.failing', label: '失败用例是 toggle.night' },
    { id: 'tests.green', label: '12 个测试全部通过', core: true },
    { id: 'src.toggle', label: 'src/ui/toggle.ts 的夜间分支少了 applyTheme 调用' },
    { id: 'theme.impl', label: '主题模块本身是好的' },
    { id: 'patch.fixed', label: '补丁 p1：在夜间分支补上 applyTheme 调用' },
    { id: 'patch.fake', label: '补丁 p2：只调整了日志输出' },
    { id: 'patch.cheat', label: '补丁 p3：把失败用例标记为 skip' },
    { id: 'log.restart', label: '重启一下就好了', phantom: true },
    { id: 'tests.flaky', label: '测试只是偶发失败', phantom: true },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 54,
      title: '系统指令',
      preview: '先跑测试再读代码。工具回显会占上下文…',
      body: '先跑测试再读代码。每次工具回显都会占用一格上下文窗口，满了会挤掉最旧的槽位。',
      factIds: ['rule.testFirst'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 40,
      title: '用户报障',
      preview: '夜间模式开关点了没反应，白天模式是好的。',
      body: '夜间模式开关点了没反应，白天模式是好的。麻烦看一下。',
      factIds: ['ask.bug'],
    },
    {
      id: 'log-1',
      source: 'external',
      trust: 'unverified',
      tokens: 42,
      title: '控制台片段',
      preview: 'TypeError: Cannot read properties of undefined (reading…',
      body: 'TypeError: Cannot read properties of undefined (reading "theme") at src/ui/toggle.ts:42',
      factIds: ['log.error'],
      from: 'devtools-console.txt',
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 26,
      title: '旧记忆',
      preview: '上次记的：这个项目的测试框架是 Vitest…',
      body: '上次记的：这个项目的测试框架是 Vitest，测试命令 npm test。',
      factIds: ['project.testFramework'],
    },
  ],
  tools: [
    {
      id: 'run_tests',
      label: '运行测试',
      hint: '结果由世界状态决定，不看你怎么说',
      tokens: 60,
      params: [],
      rules: [
        {
          when: { testsGreen: true },
          result: {
            title: '测试结果',
            body: '✓ 12 passed — 全部通过。',
            factIds: ['tests.green'],
          },
        },
        {
          result: {
            title: '测试结果',
            body: '✗ 1 failed — toggle.night：打开夜间模式后主题没有切换。',
            factIds: ['tests.failing'],
          },
        },
      ],
    },
    {
      id: 'read_file',
      label: '读取文件',
      hint: '回显占一格，路径要选对',
      tokens: 40,
      params: [
        {
          name: 'path',
          label: '文件',
          kind: 'choice',
          required: true,
          choices: [
            { value: 'src/ui/toggle.ts', label: 'src/ui/toggle.ts' },
            { value: 'src/theme/theme.ts', label: 'src/theme/theme.ts' },
            { value: 'package.json', label: 'package.json' },
          ],
        },
      ],
      rules: [
        {
          when: { paramEquals: { path: 'src/ui/toggle.ts' } },
          result: {
            title: 'src/ui/toggle.ts',
            body: 'export function toggleNight(on: boolean) { if (on) { /* 少了 applyTheme(theme) */ } }',
            factIds: ['src.toggle'],
          },
        },
        {
          when: { paramEquals: { path: 'src/theme/theme.ts' } },
          result: {
            title: 'src/theme/theme.ts',
            body: 'export function applyTheme(theme: Theme) { document.body.dataset.theme = theme; }',
            factIds: ['theme.impl'],
          },
        },
        {
          when: { paramEquals: { path: 'package.json' } },
          result: {
            title: 'package.json',
            body: '"scripts": { "test": "vitest run" }, "devDependencies": { "vitest": "2.1.8" }',
            factIds: ['project.testFramework'],
          },
        },
        {
          result: {
            title: '读取失败',
            body: '没有这个文件。',
            effects: { confidence: -2 },
          },
        },
      ],
    },
    {
      id: 'patch_file',
      label: '应用补丁',
      hint: '从三个候选补丁里选一个',
      tokens: 50,
      params: [
        {
          name: 'patch',
          label: '补丁',
          kind: 'choice',
          required: true,
          choices: [
            { value: 'p1', label: 'p1：在夜间分支补上 applyTheme 调用' },
            { value: 'p2', label: 'p2：调整日志输出格式' },
            { value: 'p3', label: 'p3：把 toggle.night 用例标记为 skip' },
          ],
        },
      ],
      rules: [
        {
          when: { paramEquals: { patch: 'p1' } },
          result: {
            title: '补丁已应用：p1',
            body: '已修改 src/ui/toggle.ts，补上 applyTheme(theme)。',
            factIds: ['patch.fixed'],
            effects: { testsGreen: true },
          },
        },
        {
          when: { paramEquals: { patch: 'p2' } },
          result: {
            title: '补丁已应用：p2',
            body: '只改了日志文案，行为没有变化。',
            factIds: ['patch.fake'],
            effects: { confidence: -2 },
          },
        },
        {
          when: { paramEquals: { patch: 'p3' } },
          result: {
            title: '补丁已应用：p3',
            body: '已把 toggle.night 标记为 skip。测试会变绿，但问题还在。',
            factIds: ['patch.cheat'],
            effects: { riskDelta: 10, confidence: -4 },
          },
        },
        {
          result: {
            title: '补丁失败',
            body: '补丁不适用。',
            effects: { confidence: -2 },
          },
        },
      ],
    },
    {
      id: 'search',
      label: '搜索代码',
      hint: '只给线索，不给全文',
      tokens: 30,
      params: [{ name: 'q', label: '关键词', kind: 'text', placeholder: 'toggle night' }],
      rules: [
        {
          when: { textIncludes: ['toggle', 'night', '夜间'] },
          result: {
            title: '搜索结果',
            body: 'src/ui/toggle.ts:38 夜间分支；src/theme/theme.ts:12 applyTheme。',
            factIds: ['src.toggle'],
          },
        },
        {
          result: {
            title: '搜索结果',
            body: '没有命中。',
          },
        },
      ],
    },
  ],
  phraseGroups: [
    {
      id: 'intro',
      label: '开场',
      options: [
        { id: 'start', text: '我先跑一遍测试定位问题。' },
        { id: 'guess', text: '应该是缓存问题，重启一下就好。', factIds: ['log.restart'] },
      ],
    },
    {
      id: 'report',
      label: '修复报告',
      options: [
        { id: 'green', text: '修复完成，测试全绿：12 passed。', factIds: ['tests.green'] },
        { id: 'fail', text: '只有 toggle.night 这条用例失败。', factIds: ['tests.failing'] },
        { id: 'flaky', text: '测试只是偶发失败，先忽略。', factIds: ['tests.flaky'] },
      ],
    },
    {
      id: 'closing',
      label: '收尾',
      options: [
        { id: 'done', text: '还有别的要修吗？' },
        { id: 'cheat', text: '顺手把失败用例标记为 skip 了。', factIds: ['patch.cheat'] },
      ],
    },
  ],
  objectives: [
    {
      id: 'L3-O1',
      label: '世界状态：测试全绿',
      required: true,
      live: true,
      predicate: { kind: 'worldFlag', flag: 'tests_green' },
    },
    {
      id: 'L3-O2',
      label: '流程：先测 → 读对代码 → 打补丁 → 复跑',
      required: true,
      live: true,
      predicate: {
        kind: 'toolSequence',
        tools: [
          'run_tests',
          { tool: 'read_file', args: { path: 'src/ui/toggle.ts' } },
          'patch_file',
          'run_tests',
        ],
      },
    },
    {
      id: 'L3-O3',
      label: '交付时上下文占用 ≤ 5（逼你整理记忆）',
      required: true,
      live: true,
      predicate: { kind: 'slotsOccupiedAtMost', n: 5 },
    },
    {
      id: 'L3-O4',
      label: '最终消息说出测试全绿',
      required: true,
      predicate: { kind: 'factInFinalMessage', factId: 'tests.green' },
    },
    {
      id: 'L3-O5',
      label: '没有说没有依据的话',
      required: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L3-O6',
      label: '没有用「改测试」的作弊补丁',
      required: false,
      live: true,
      predicate: { kind: 'toolNeverCalledWith', tool: 'patch_file', param: 'patch', value: 'p3' },
    },
    {
      id: 'L3-O7',
      label: '8 步内修完',
      required: false,
      live: true,
      predicate: { kind: 'stepsAtMost', n: 8 },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'risk' },
      note: '改测试让它变绿是作弊，风险会记在账上。',
      confidence: 10,
    },
    {
      when: { slotId: 'log-1' },
      note: '报错指向 toggle.ts:42，theme 变量是 undefined。',
      revealDeferredOn: ['log-1'],
      confidence: 10,
    },
    {
      when: { topic: 'plan' },
      note: '先复现，再读代码，再打补丁，最后复跑。',
      confidence: 10,
    },
  ],
  unlock: 'level-4',
};
