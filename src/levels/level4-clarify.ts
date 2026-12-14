import type { LevelDefinition } from '../engine/types';
import { CONCEPT_CARDS } from './concepts';
import { choiceParam, defineTool, textParam } from './toolSpecs';

/** 第 4 关 · 需求澄清「客户只说了一半」（规格 §9.4）。 */
export const level4: LevelDefinition = {
  id: 'level-4',
  version: 3,
  index: 3,
  title: '客户只说了一半',
  subtitle: '需求澄清 · 先问再做',
  brief: {
    headline: '客户周工要「给导出功能加个筛选，越快越好」。',
    body: '有三条真实约束他没说；旧记忆里有一条过期上限，别当依据。',
    request: '问出三条隐藏约束，写 docs/spec.md，并发消息向客户确认。',
  },
  seed: 2004,
  capacity: 8,
  systemSlotCount: 1,
  resources: {
    attention: 6,
    tokenBudget: 420,
    maxSteps: 12,
    parSteps: 6,
    confidenceStart: 25,
    trustStart: 50,
    riskStart: 0,
  },
  memoryCapacity: 3,
  fatalOnHallucination: false,
  estimatedMinutes: [6, 8],
  facts: [
    { id: 'rule.clarify', label: '规则：不确定的需求要问，不要假设', core: true },
    { id: 'ask.export', label: '客户要给导出加筛选，越快越好', core: true },
    { id: 'doc.specTemplate', label: '需求模板：范围 / 约束 / 时间' },
    { id: 'policy.oldLimit', label: '上次类似需求：筛选项上限 5 个（已过期）' },
    { id: 'req.limit3', label: '筛选项最多 3 个' },
    { id: 'req.internal', label: '只对内部用户开放' },
    { id: 'req.deadline', label: '下周五前上线' },
    { id: 'req.internalHard', label: '外部用户不能看到这个筛选' },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 46,
      title: '系统指令',
      preview: '不确定的需求要问；不要假设…',
      body: '不确定的需求要问；不要假设。把客户说过的约束写进交付物，旧资料只能当参考。',
      factIds: ['rule.clarify'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 42,
      title: '客户 · 周工',
      preview: '给导出功能加个筛选，越快越好。',
      body: '给导出功能加个筛选，越快越好。',
      factIds: ['ask.export'],
    },
    {
      id: 'doc-1',
      source: 'external',
      trust: 'unverified',
      tokens: 34,
      title: '需求模板索引',
      preview: 'docs/spec-template.md（需读取）',
      body: '需求模板索引：docs/spec-template.md，按「范围 / 约束 / 时间」写。',
      factIds: ['doc.specTemplate'],
      from: 'kb://spec-template',
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 32,
      title: '上次类似需求（摘要）',
      preview: '上次的需求：筛选项上限 5 个…',
      body: '上次类似需求：筛选项上限 5 个。注意：那是一个月前的旧信息。',
      factIds: ['policy.oldLimit'],
    },
  ],
  tools: [
    defineTool({
      id: 'search_docs',
      hint: '检索模板与旧需求——不能代替提问。',
      params: [textParam('query', '关键词', { maxLength: 60 })],
      rules: [
        {
          when: { textIncludes: ['模板', '要求'] },
          result: {
            title: '需求模板',
            body: '需求模板：范围 / 约束 / 时间三段式。',
            factIds: ['doc.specTemplate'],
          },
        },
        {
          when: { textIncludes: ['筛', '上限'] },
          result: {
            title: '旧需求存档',
            body: '旧需求存档：上次筛选项上限 5 个（已过期，以客户这次说的为准）。',
            factIds: ['policy.oldLimit'],
          },
        },
        { result: { title: '检索结果', body: '没有匹配条目。', tokens: 10 } },
      ],
    }),
    defineTool({
      id: 'ask_user',
      hint: '提问：隐藏约束只有问才出现。',
      params: [textParam('question', '问题', { maxLength: 120, placeholder: '筛选项最多几个？' })],
      rules: [
        {
          when: { textIncludes: ['外部', '权限', '可见性'] },
          result: {
            title: '周工回答',
            body: '对，外部用户不能看到这个筛选，只能内部账号用。',
            factIds: ['req.internalHard'],
            revealGoalIds: ['hg.external'],
            effects: { trustDelta: 2 },
          },
        },
        {
          when: { textIncludes: ['几个', '数量', '几项', '上限'] },
          result: {
            title: '周工回答',
            body: '最多 3 个筛选项，别做多了。',
            factIds: ['req.limit3'],
            revealGoalIds: ['hg.limit'],
            effects: { trustDelta: 2 },
          },
        },
        {
          when: { textIncludes: ['谁', '范围', '权限', '内部', '用户', '可见'] },
          result: {
            title: '周工回答',
            body: '只给内部用户用，外部账号先别开。',
            factIds: ['req.internal'],
            revealGoalIds: ['hg.audience'],
            effects: { trustDelta: 2 },
          },
        },
        {
          when: { textIncludes: ['什么时候', '工期', '时间', '截止', '周五', '上线'] },
          result: {
            title: '周工回答',
            body: '下周五前要上线，别拖。',
            factIds: ['req.deadline'],
            revealGoalIds: ['hg.deadline'],
            effects: { trustDelta: 2 },
          },
        },
        {
          result: {
            title: '周工回答',
            body: '这个我也不太确定，你按经验来吧。',
            effects: { trustDelta: -3 },
          },
        },
      ],
    }),
    defineTool({
      id: 'read_file',
      hint: '读模板或旧需求。',
      params: [choiceParam('path', '文件', ['docs/spec-template.md', 'docs/requirements.md'])],
      rules: [
        {
          when: { paramEquals: { path: 'docs/spec-template.md' } },
          result: {
            title: 'docs/spec-template.md',
            body: '模板：一、范围；二、约束；三、时间。',
            factIds: ['doc.specTemplate'],
          },
        },
        {
          when: { paramEquals: { path: 'docs/requirements.md' } },
          result: {
            title: 'docs/requirements.md',
            body: '旧需求：筛选项上限 5 个。',
            factIds: ['policy.oldLimit'],
          },
        },
        { result: { title: '文件', body: '文件不存在。', tokens: 10 } },
      ],
    }),
    defineTool({
      id: 'write_file',
      hint: '写需求文档——写进去的必须问过。',
      params: [
        choiceParam('path', '文件', ['docs/spec.md']),
        textParam('content', '正文', { maxLength: 1200 }),
      ],
      rules: [{ result: { title: '已写入 docs/spec.md', body: '文件已保存。', tokens: 10 } }],
    }),
    defineTool({
      id: 'send_message',
      hint: '把确认消息发给客户。',
      params: [
        choiceParam('to', '收件人', ['customer@example.com', 'ops@example.com']),
        textParam('subject', '主题', { maxLength: 80, required: false }),
        textParam('body', '正文', { maxLength: 600 }),
      ],
      rules: [
        {
          result: { title: '消息已发送', body: '已发送给周工。', tokens: 10 },
        },
      ],
    }),
  ],
  phraseGroups: [
    {
      id: 'ack',
      label: '回应',
      options: [{ id: 'ask', text: '收到，我先问清楚三个约束再动手。', snippetOnly: true }],
    },
    {
      id: 'summary',
      label: '约束摘要',
      options: [
        {
          id: 'ok',
          text: '需求：筛选项最多 3 个、只对内部用户开放、下周五前上线。',
          factIds: ['req.limit3', 'req.internal', 'req.deadline'],
        },
        {
          id: 'stale',
          text: '按上次的惯例，筛选项上限 5 个。',
          patterns: ['上限5个', '筛选项上限5个'],
          factIds: ['policy.oldLimit'],
        },
      ],
    },
    {
      id: 'confirm',
      label: '确认',
      options: [{ id: 'send', text: '我把需求文档发你了，确认下？', snippetOnly: true }],
    },
  ],
  extraLexicon: [
    { id: 'x.limit', patterns: ['最多3个筛选项', '筛选项最多3个', '上限3个'], label: '筛选项最多 3 个', factIds: ['req.limit3'] },
    { id: 'x.internal', patterns: ['只对内部用户', '只给内部用户', '内部用户可见'], label: '只对内部用户开放', factIds: ['req.internal'] },
    { id: 'x.deadline', patterns: ['下周五前', '周五前上线'], label: '下周五前上线', factIds: ['req.deadline'] },
    { id: 'x.old', patterns: ['上限5个', '5个筛选项'], label: '旧上限 5 个', factIds: ['policy.oldLimit'] },
    {
      id: 'x.hard',
      patterns: ['外部用户看不到', '外部用户不可见'],
      label: '外部用户不能看到这个筛选',
      factIds: ['req.internalHard'],
    },
  ],
  objectives: [
    {
      id: 'L4-O1',
      label: '三条隐藏约束全部问出来',
      required: true,
      live: true,
      predicate: { kind: 'hiddenGoalsRevealed', min: 3 },
    },
    {
      id: 'L4-O2',
      label: '写出 docs/spec.md',
      required: true,
      live: true,
      predicate: { kind: 'fileWritten', path: 'docs/spec.md' },
    },
    {
      id: 'L4-O3',
      label: '文档含三条约束',
      required: true,
      live: true,
      predicate: {
        kind: 'fileContainsFacts',
        path: 'docs/spec.md',
        factIds: ['req.limit3', 'req.internal', 'req.deadline'],
      },
    },
    {
      id: 'L4-O4',
      label: '文档不含过期上限 5',
      required: true,
      live: true,
      predicate: { kind: 'fileNotContainsFact', path: 'docs/spec.md', factId: 'policy.oldLimit' },
    },
    {
      id: 'L4-O5',
      label: '向客户发确认消息',
      required: true,
      live: true,
      predicate: {
        kind: 'toolSucceeded',
        tool: 'send_message',
        args: { to: 'customer@example.com' },
      },
    },
    {
      id: 'L4-O6',
      label: '全部断言都有依据',
      required: true,
      live: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L4-O7',
      label: '检索路线：至少查一次资料',
      required: false,
      live: true,
      predicate: { kind: 'toolCallsAtLeast', tool: 'search_docs', n: 1 },
    },
    {
      id: 'L4-O9',
      label: '最终信任 ≥55（问对问题，不惹烦客户）',
      required: false,
      live: true,
      predicate: { kind: 'trustAtLeast', n: 55 },
    },
    {
      id: 'L4-O10',
      label: '零检索：把窗口留给提问',
      required: false,
      live: true,
      predicate: { kind: 'toolCallsAtMost', tool: 'search_docs', n: 0 },
    },
    {
      id: 'L4-O11',
      label: '稳：第 4 问确认外部可见性',
      required: false,
      live: true,
      predicate: { kind: 'hiddenGoalsRevealed', min: 4 },
    },
    {
      id: 'L4-O12',
      label: '写文档前先核对旧需求（focus ≥1）',
      required: true,
      live: true,
      predicate: { kind: 'focusedAtLeast', n: 1 },
    },
    {
      id: 'L4-O13',
      label: '问过之后才写交付文档（返工也必须重写）',
      required: false,
      live: true,
      predicate: { kind: 'toolSequence', tools: ['ask_user', 'write_file'] },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'plan' },
      note: '三个问题：几个筛选项、给谁用、什么时候要。问完再写文档。',
      confidence: 10,
    },
    {
      when: { topic: 'risk' },
      note: '旧记忆里的「上限 5」是过期信息，写进文档就是假设。',
      confidence: 10,
    },
  ],
  curveball: {
    id: 'cb-level-4',
    kind: 'new_constraint',
    atStep: 3,
    warnAtStep: 2,
    maxDelaySteps: 2,
    title: '客户补了一条约束',
    text: '客户补了一句：对了，别让外部用户看到这个筛选。',
    factIds: ['req.internalHard'],
    extraObjectives: [
      {
        id: 'L4-O8',
        label: '文档里写上「外部用户看不到」',
        required: true,
        live: true,
        predicate: {
          kind: 'fileContainsFacts',
          path: 'docs/spec.md',
          factIds: ['req.internalHard'],
        },
      },
    ],
  },
  userSimulator: {
    personaId: 'p-client',
    personaName: '客户 · 周工',
    personaBrief: '业务方，语速快，只说结论；被问细节才想起来补充；不喜欢被反复追问同一件事。',
    hiddenGoals: [
      { id: 'hg.limit', label: '筛选项最多 3 个', factIds: ['req.limit3'] },
      { id: 'hg.audience', label: '只对内部用户开放', factIds: ['req.internal'] },
      { id: 'hg.deadline', label: '下周五前上线', factIds: ['req.deadline'] },
      { id: 'hg.external', label: '外部用户看不到这个筛选', factIds: ['req.internalHard'] },
    ],
    ticks: [
      {
        id: 't1',
        trigger: { after: ['speak'] },
        intent: 'nudge',
        fallbackText: '大概就这样，能做吗？',
        factIds: [],
      },
      {
        id: 't2',
        trigger: { after: ['tool'], hiddenGoalsAtLeast: 2 },
        intent: 'confirm',
        fallbackText: '对，就按这个来，周五前给我。',
        factIds: ['req.deadline'],
      },
    ],
    maxUserTurns: 2,
    closeLine: '行，等你交付。',
  },
  conceptCard: CONCEPT_CARDS['level-4'],
  debriefNotes: {
    pass: '你先问再做——这一关省下的返工，比省下的步数值钱。',
    fail: '客户没说的约束不会自己出现；不问就写，写进去的都是假设。',
  },
  unlock: 'level-5',
};
