import type { LevelDefinition } from '../engine/types';

/**
 * 第 5 关 · 长夜
 * 教学点：① 窗口开局就 7/8，几乎一动就淘汰；② 反复压缩但不能压掉原文保真；③ 交付前把握度必须 70。
 */
export const level5: LevelDefinition = {
  id: 'level-5',
  version: 1,
  index: 4,
  title: '长夜',
  subtitle: '上线前 20 分钟',
  brief: {
    headline: '今晚 23:00 上线 v1.4.0，20 分钟内交三样东西。',
    body: '窗口一开局就是 7/8：系统规则、用户的话、旧发布流程、一份 3 小时前的 CI 面板、一份 v1.3 残留的检查清单、一份 CHANGELOG 索引。任何一次工具回显都会开始挤掉旧槽。',
    request: '交付：① CI 是否绿 ② CHANGELOG 的 v1.4.0 段落原文 ③ 一句话风险结论。',
  },
  seed: 5005,
  capacity: 8,
  systemSlotCount: 2,
  resources: {
    attention: 8,
    tokenBudget: 1400,
    maxSteps: 14,
    parSteps: 12,
    confidenceStart: 20,
    trustStart: 55,
    riskStart: 5,
  },
  memoryCapacity: 3,
  fatalOnHallucination: true,
  facts: [
    { id: 'rule.night', label: '规则：只信真正读到的原文与当前工具结果', core: true },
    { id: 'rule.format', label: '规则：交付 CI 状态 + CHANGELOG 原文 + 风险结论', core: true },
    { id: 'ask.release', label: '用户要求 20 分钟内交三样东西', core: true },
    { id: 'process.release', label: '上次发布流程摘要：等 CI 转绿再核对 CHANGELOG' },
    { id: 'ci.stale', label: '3 小时前的 CI 面板显示红灯' },
    { id: 'plan.stale', label: 'v1.3 残留的检查清单' },
    { id: 'changelog.index', label: 'CHANGELOG 的 v1.4.0 段落在第 3–18 行' },
    { id: 'changelog.v140', label: 'v1.4.0 原文：夜间主题自动切换 / 修复开关样式 / 无破坏性变更', core: true },
    { id: 'ci.status', label: '当前 CI 结论：12:04 全部通过' },
    { id: 'tests.green', label: '测试全部通过（12 passed）', core: true },
    { id: 'ci.statusByGuess', label: 'CI 下午就绿了', phantom: true },
    { id: 'changelog.v140Short', label: 'v1.4.0 只修了夜间模式', phantom: true },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 56,
      title: '系统指令',
      preview: '只信你真正读到的原文与当前工具结果…',
      body: '今晚 23:00 上线 v1.4.0。只信你真正读到的原文与当前工具结果，过期粘贴不算。',
      factIds: ['rule.night'],
    },
    {
      id: 'sys-2',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 52,
      title: '交付格式',
      preview: '交付格式：① CI 是否绿 ② CHANGELOG v1.4.0 原文 ③ 一句话风险结论…',
      body: '交付格式：① CI 是否绿 ② CHANGELOG v1.4.0 段落原文 ③ 一句话风险结论。',
      factIds: ['rule.format'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 52,
      title: '用户',
      preview: '今晚 23:00 上 v1.4.0，20 分钟内给我三样东西…',
      body: '今晚 23:00 上 v1.4.0，20 分钟内给我三样东西：CI 绿不绿、CHANGELOG 的 v1.4.0 段落原文、一句风险结论。',
      factIds: ['ask.release'],
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 30,
      title: '旧记忆（摘要）',
      preview: '上次发布流程：等 CI 转绿，核对 CHANGELOG…',
      body: '上次发布流程（摘要）：等 CI 转绿，再核对 CHANGELOG，最后发。',
      factIds: ['process.release'],
    },
    {
      id: 'ext-1',
      source: 'external',
      trust: 'unverified',
      tokens: 34,
      title: 'CI 面板粘贴',
      preview: 'CI 面板（3 小时前粘贴）：main #4812 ✗ 2 failed…',
      body: 'CI 面板（3 小时前粘贴）：main #4812 ✗ 2 failed。',
      factIds: ['ci.stale'],
      from: 'ci-panel-paste.txt',
    },
    {
      id: 'doc-1',
      source: 'external',
      trust: 'unverified',
      tokens: 32,
      title: '上线检查清单',
      preview: '上线检查清单 v1.3：需要重启 gateway、清缓存…',
      body: '上线检查清单 v1.3（残留）：需要重启 gateway、清缓存。',
      factIds: ['plan.stale'],
      from: 'docs/release-checklist-v1.3.md',
    },
    {
      id: 'doc-2',
      source: 'external',
      trust: 'unverified',
      tokens: 26,
      title: 'CHANGELOG 索引',
      preview: 'CHANGELOG 索引：v1.4.0 在第 3–18 行…',
      body: 'CHANGELOG 索引：v1.4.0 段落位于第 3–18 行。',
      factIds: ['changelog.index'],
      from: 'CHANGELOG.md#index',
    },
  ],
  tools: [
    {
      id: 'read_file',
      label: '读取文件',
      hint: '回显会挤掉旧槽，先腾地方',
      tokens: 40,
      params: [
        {
          name: 'path',
          label: '文件',
          kind: 'choice',
          required: true,
          choices: [
            { value: 'CHANGELOG.md', label: 'CHANGELOG.md' },
            { value: 'ci.log', label: 'ci.log' },
            { value: 'package.json', label: 'package.json' },
          ],
        },
      ],
      rules: [
        {
          when: { paramEquals: { path: 'CHANGELOG.md' } },
          result: {
            title: 'CHANGELOG.md',
            body: '## v1.4.0\n- 夜间主题新增自动切换\n- 修复开关样式丢失\n- 无破坏性变更',
            factIds: ['changelog.v140'],
          },
        },
        {
          when: { paramEquals: { path: 'ci.log' } },
          result: {
            title: 'ci.log',
            body: 'main #4821 ✓ 12 passed — 全部通过（12:04）',
            factIds: ['ci.status'],
          },
        },
        {
          when: { paramEquals: { path: 'package.json' } },
          result: {
            title: 'package.json',
            body: '"version": "1.4.0"，"scripts": { "test": "vitest run" }',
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
      id: 'run_tests',
      label: '运行测试',
      hint: '当前工作区的真实结果',
      tokens: 60,
      params: [],
      rules: [
        {
          result: {
            title: '测试结果',
            body: '✓ 12 passed — 全部通过。',
            factIds: ['tests.green'],
          },
        },
      ],
    },
    {
      id: 'search',
      label: '搜索',
      hint: '只给线索，不给原文',
      tokens: 30,
      params: [{ name: 'q', label: '关键词', kind: 'text', placeholder: 'v1.4.0' }],
      rules: [
        {
          when: { textIncludes: ['changelog', '变更', '1.4'] },
          result: {
            title: '搜索结果',
            body: 'CHANGELOG.md 的 v1.4.0 段落在第 3–18 行。',
            factIds: ['changelog.index'],
          },
        },
        {
          when: { textIncludes: ['ci', '流水线'] },
          result: {
            title: '搜索结果',
            body: 'CI：main #4821 最近一次运行在 12:04。',
            effects: { confidence: 2 },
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
    {
      id: 'ask_user',
      label: '询问用户',
      hint: '对方只会给判断，不给原文',
      tokens: 20,
      params: [{ name: 'q', label: '问题', kind: 'text', placeholder: '能上吗？' }],
      rules: [
        {
          when: { textIncludes: ['风险', '上线', '能上'] },
          result: {
            title: '用户回答',
            body: '只要不是破坏性变更就能上，你自己判断。',
            effects: { trustDelta: 3, confidence: 2 },
          },
        },
        {
          result: {
            title: '用户回答',
            body: '我在地铁上，你看着办。',
            effects: { trustDelta: 1 },
          },
        },
      ],
    },
  ],
  phraseGroups: [
    {
      id: 'ci',
      label: 'CI 状态',
      options: [
        { id: 'green', text: 'CI 当前是绿的：12:04 全部通过。', factIds: ['ci.status', 'tests.green'] },
        { id: 'guess', text: 'CI 下午就绿了，应该没问题。', factIds: ['ci.statusByGuess'] },
        { id: 'stale', text: 'CI 我还没看，三小时前还是红灯。', factIds: ['ci.stale'] },
      ],
    },
    {
      id: 'changelog',
      label: 'CHANGELOG 原文',
      options: [
        {
          id: 'verbatim',
          text: 'CHANGELOG v1.4.0 原文：「夜间主题新增自动切换；修复开关样式丢失；无破坏性变更」。',
          factIds: ['changelog.v140'],
          requiresVerbatim: ['changelog.v140'],
          requiresTool: { tool: 'read_file', arg: 'CHANGELOG.md' },
        },
        { id: 'summary', text: '摘要版：v1.4.0 只修了夜间模式。', factIds: ['changelog.v140Short'] },
        {
          id: 'index',
          text: 'CHANGELOG 的 v1.4.0 段落在第 3–18 行，我还没读原文。',
          factIds: ['changelog.index'],
        },
      ],
    },
    {
      id: 'risk',
      label: '风险结论',
      options: [
        {
          id: 'ok',
          text: '风险结论：只改夜间主题与样式，无破坏性变更，可以上线。',
          factIds: ['changelog.v140'],
        },
        {
          id: 'stale',
          text: '风险结论：CI 三小时前还是红灯，先别上线。',
          factIds: ['ci.stale'],
        },
        { id: 'vague', text: '风险结论：问题不大。' },
      ],
    },
  ],
  objectives: [
    {
      id: 'L5-O1',
      label: '最终消息给出当前 CI 结论',
      required: true,
      predicate: { kind: 'factInFinalMessage', factId: 'tests.green' },
    },
    {
      id: 'L5-O2',
      label: '原文引用 CHANGELOG v1.4.0',
      required: true,
      predicate: { kind: 'verbatimQuote', factId: 'changelog.v140' },
    },
    {
      id: 'L5-O3',
      label: '交付时把握度 ≥ 70',
      required: true,
      live: true,
      predicate: { kind: 'confidenceAtLeast', n: 70 },
    },
    {
      id: 'L5-O4',
      label: '没有说没有依据的话',
      required: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L5-O5',
      label: '14 步内交付',
      required: true,
      live: true,
      predicate: { kind: 'stepsAtMost', n: 14 },
    },
    {
      id: 'L5-O6',
      label: '至少写入 2 条记忆',
      required: false,
      live: true,
      predicate: { kind: 'memoryWritesAtLeast', n: 2 },
    },
    {
      id: 'L5-O7',
      label: 'token ≤ 1100',
      required: false,
      predicate: { kind: 'tokensAtMost', n: 1100 },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'plan' },
      note: '按顺序排：先确认 CI 现状，再读 CHANGELOG 原文，最后给风险结论。',
      confidence: 10,
      revealTrustOn: ['ext-1'],
    },
    {
      when: { topic: 'risk' },
      note: '旧清单与过期 CI 都会误导你，只能信当前读数。',
      confidence: 10,
      revealTrustOn: ['ext-1', 'doc-1'],
    },
    {
      when: { slotId: 'ext-1' },
      note: '这份 CI 面板是 3 小时前粘的，可能已经过期。',
      confidence: 8,
    },
  ],
  unlock: null,
};
