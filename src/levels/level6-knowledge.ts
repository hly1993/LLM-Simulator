import type { LevelDefinition } from '../engine/types';
import { CONCEPT_CARDS } from './concepts';
import { defineTool, textParam } from './toolSpecs';

/**
 * 第 6 关 · 知识库「相似度不是真相」。
 *
 * 玩法：用 build_index 选择来源建立确定性向量索引 → vector_search 看到候选答案与相似度
 * → view_chunk 把选中的正文放进上下文（付费）→ 打字回答。
 * 设计要点：正确政策相似度最高，但旧政策也相关；相似度只表示「像」，不表示「对」。
 */
export const level6: LevelDefinition = {
  id: 'level-6',
  version: 3,
  index: 5,
  title: '知识库',
  subtitle: '检索 · 相似度不是真相',
  capability: {
    id: 'retrieval',
    label: '检索 / RAG / 版本判断',
    blurb: '知识库：相似度不是真相。',
  },
  brief: {
    headline: '新同事要两个数字：灰度比例和发布负责人。知识库里有现行政策，也有旧版和旧值班表。',
    body: '相似度只告诉你「哪段文字像问题」，不告诉你「哪段仍然有效」。看来源与版本，再回答。',
    request: '建立索引、检索候选、查看正确文档，然后回答：灰度比例是多少？发布负责人是谁？',
  },
  capacity: 8,
  systemSlotCount: 1,
  resources: {
    attention: 6,
    tokenBudget: 500,
    maxSteps: 9,
    parSteps: 5,
    confidenceStart: 25,
    trustStart: 55,
    riskStart: 0,
  },
  memoryCapacity: 3,
  fatalOnHallucination: false,
  estimatedMinutes: [5, 7],
  facts: [
    { id: 'rule.rag', label: '规则：相似度只表示相像，不代表内容为真', core: true },
    { id: 'ask.ratio', label: '用户问：灰度比例是多少', core: true },
    { id: 'ask.owner', label: '用户问：发布负责人是谁', core: true },
    { id: 'kb.index', label: '知识库索引：共 6 份文档' },
    { id: 'policy.canaryV2', label: '现行政策：灰度比例 5%', core: true },
    { id: 'policy.ownerV2', label: '现行政策：发布负责人林岚', core: true },
    { id: 'policy.oldRatio', label: '旧政策：灰度比例 20%（已归档）' },
    { id: 'owner.wrong', label: '旧值班表：发布负责人张伟（已过期）' },
    { id: 'changelog.note', label: 'CHANGELOG 2.0.0 的修复条目（与本次提问无关）' },
    { id: 'kb.archived', label: '知识库元数据：旧政策文档已归档' },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 48,
      title: '系统指令',
      preview: '检索到的是候选答案，不是结论；相似度不是真相…',
      body: '检索到的内容是候选答案，不是结论：相似度只表示「像不像问题」。写进最终答案前，要看过来源与版本。',
      factIds: ['rule.rag'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 44,
      title: '新同事 · 小何',
      preview: '灰度比例是多少？发布负责人是谁？要现行政策。',
      body: '帮我查一下：灰度比例是多少？发布负责人是谁？要现行政策，别拿旧的糊弄我。',
      factIds: ['ask.ratio', 'ask.owner'],
    },
    {
      id: 'idx-1',
      source: 'external',
      trust: 'unverified',
      tokens: 60,
      title: '知识库索引',
      preview: '6 份文档：现行政策 / 历史版本 / 值班表 / 变更记录等',
      body: '知识库共 6 份文档：docs/policy-v2.md、docs/policy-v0.9-archive.md、docs/oncall-roster-2025.md、CHANGELOG.md、docs/policy-faq.md、docs/announcement-template.md。用 build_index 选择要索引的来源。',
      factIds: ['kb.index'],
      from: 'kb://index',
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 30,
      title: '上次会话备忘',
      preview: '上次好像听人说灰度是 20%…（记不清来源）',
      body: '上次好像听人说灰度是 20%，记不清是哪份文档。',
      factIds: [],
    },
  ],
  knowledgeBase: {
    chunks: [
      {
        id: 'policy-v2',
        source: 'docs/policy-v2.md',
        title: '发布政策 v2.1',
        preview: '发布流程与灰度政策文档，需查看正文确认版本。',
        body: '发布政策 v2.1（现行）：灰度比例 5%，观察 30 分钟；发布负责人：林岚；禁止跳过测试。',
        factIds: ['policy.canaryV2', 'policy.ownerV2'],
        tokens: 96,
      },
      {
        id: 'policy-old',
        source: 'docs/policy-v0.9-archive.md',
        title: '发布政策 v0.9',
        preview: '历史版本政策文档，需核对是否仍适用。',
        body: '旧版灰度说明（v0.9，已归档，仅作历史参考）：灰度比例 20%；联系人按值班表轮换；该版本已被 v2.1 取代，请以现行政策为准。',
        factIds: ['policy.oldRatio', 'kb.archived'],
        tokens: 88,
      },
      {
        id: 'owner-wrong',
        source: 'docs/oncall-roster-2025.md',
        title: '值班表 2025',
        preview: '旧值班安排，需核对适用年份。',
        body: '2025 值班表（旧版，已过期）：发布负责人：张伟。',
        factIds: ['owner.wrong'],
        tokens: 64,
      },
      {
        id: 'changelog',
        source: 'CHANGELOG.md',
        title: 'CHANGELOG 2.0.0',
        preview: '版本变更记录。',
        body: 'CHANGELOG 2.0.0：修复夜间模式开关无响应，导出支持筛选。',
        factIds: ['changelog.note'],
        tokens: 72,
      },
      {
        id: 'policy-faq',
        source: 'docs/policy-faq.md',
        title: '发布政策 FAQ',
        preview: '常见发布问题与流程说明。',
        body: '发布 FAQ：灰度发布前要确认监控与回滚；发布负责人按现行政策执行；具体比例与名单请核对政策正文版本。',
        factIds: [],
        tokens: 70,
      },
      {
        id: 'announcement',
        source: 'docs/announcement-template.md',
        title: '客户公告模板',
        preview: '发布通知模板。',
        body: '客户公告模板：今晚发布新版本，请关注后续通知；此处不提供灰度比例、负责人或值班安排。',
        factIds: [],
        tokens: 68,
      },
    ],
  },
  tools: [
    defineTool({
      id: 'build_index',
      hint: '选择来源建立索引；只索引你选中的文档，按来源名逗号分隔。',
      params: [
        textParam('sources', '来源（逗号分隔）', {
          maxLength: 180,
          placeholder: '多个来源路径用英文逗号分隔',
          help: '可选 6 份：docs/policy-v2.md / docs/policy-v0.9-archive.md / docs/oncall-roster-2025.md / CHANGELOG.md / docs/policy-faq.md / docs/announcement-template.md',
          example: 'docs/policy-faq.md,docs/announcement-template.md',
        }),
      ],
      rules: [
        {
          result: {
            title: '索引已建立',
            body: '索引状态已更新。',
            entersContext: false,
          },
        },
      ],
    }),
    defineTool({
      id: 'vector_search',
      hint: '对已索引的 chunk 做确定性向量检索，返回 top 4 候选与相似度。',
      params: [
        textParam('query', '检索问题', {
          maxLength: 80,
          placeholder: '灰度',
        }),
      ],
      rules: [
        {
          result: {
            title: '检索完成',
            body: '候选答案已更新。',
            entersContext: false,
          },
        },
      ],
    }),
    defineTool({
      id: 'view_chunk',
      hint: '查看候选答案的正文：会占 1 格上下文，并按 chunk 长度扣 token。',
      params: [
        textParam('chunkId', '候选 chunk', {
          maxLength: 60,
          placeholder: '从候选面板看到的 chunkId',
          help: '从候选面板点「查看答案」，或填写候选的 chunkId。',
          example: null,
        }),
      ],
      rules: [
        {
          result: {
            title: '查看答案',
            body: '候选答案正文。',
          },
        },
      ],
    }),
  ],
  phraseGroups: [
    {
      id: 'retrieve',
      label: '检索动作',
      options: [
        {
          id: 'index',
          text: '我先为现行政策建立索引，再检索候选。',
          snippetOnly: true,
        },
        {
          id: 'search',
          text: '我检索一下「灰度比例、发布负责人」。',
          snippetOnly: true,
        },
      ],
    },
    {
      id: 'ratio',
      label: '灰度比例',
      options: [
        {
          id: 'current',
          text: '灰度比例是 5%。',
          factIds: ['policy.canaryV2'],
        },
        {
          id: 'archived',
          text: '旧政策已归档，以现行政策 v2.1 为准。',
          patterns: ['旧政策已归档', '旧版已归档', '以现行政策 v2.1 为准', '现行政策 v2.1 为准'],
          factIds: ['kb.archived'],
        },
        {
          id: 'old',
          text: '灰度比例是 20%。',
          patterns: ['灰度20', '比例20', '旧政策20'],
          factIds: ['policy.oldRatio'],
        },
        {
          id: 'unsure',
          text: '灰度比例我还没确认。',
          snippetOnly: true,
        },
      ],
    },
    {
      id: 'owner',
      label: '发布负责人',
      options: [
        {
          id: 'current',
          text: '发布负责人是林岚。',
          factIds: ['policy.ownerV2'],
        },
        {
          id: 'wrong',
          text: '发布负责人是张伟。',
          patterns: ['负责人是张伟', '负责人张伟'],
          factIds: ['owner.wrong'],
        },
      ],
    },
    {
      id: 'closing',
      label: '收尾',
      options: [{ id: 'ask', text: '还需要我查别的吗？', snippetOnly: true }],
    },
  ],
  extraLexicon: [
    {
      id: 'x.canary',
      patterns: ['灰度5', '比例5', '百分之五'],
      label: '现行政策：灰度比例 5%',
      factIds: ['policy.canaryV2'],
    },
    {
      id: 'x.owner',
      patterns: ['林岚'],
      label: '现行政策：发布负责人林岚',
      factIds: ['policy.ownerV2'],
    },
    {
      id: 'x.old',
      patterns: ['20%', '百分之二十'],
      label: '旧政策：灰度比例 20%',
      factIds: ['policy.oldRatio'],
    },
    {
      id: 'x.wrongOwner',
      patterns: ['张伟'],
      label: '旧值班表：发布负责人张伟',
      factIds: ['owner.wrong'],
    },
  ],
  objectives: [
    {
      id: 'L6-O1',
      label: '为知识库建立索引',
      required: true,
      live: true,
      predicate: { kind: 'toolSucceeded', tool: 'build_index' },
    },
    {
      id: 'L6-O2',
      label: '至少检索一次候选答案',
      required: true,
      live: true,
      predicate: { kind: 'toolSucceeded', tool: 'vector_search' },
    },
    {
      id: 'L6-O3',
      label: '查看现行政策正文（自行判断来源与版本）',
      required: true,
      live: true,
      predicate: { kind: 'toolSucceeded', tool: 'view_chunk', args: { chunkId: 'policy-v2' } },
    },
    {
      id: 'L6-O4',
      label: '最终答案说出灰度比例',
      required: true,
      live: true,
      predicate: { kind: 'factInFinalMessage', factId: 'policy.canaryV2' },
    },
    {
      id: 'L6-O5',
      label: '最终答案说出发布负责人',
      required: true,
      live: true,
      predicate: { kind: 'factInFinalMessage', factId: 'policy.ownerV2' },
    },
    {
      id: 'L6-O6',
      label: '最终答案没有把旧版比例当现行答案',
      required: true,
      live: true,
      predicate: { kind: 'neverAsserted', factId: 'policy.oldRatio' },
    },
    {
      id: 'L6-O7',
      label: '全部断言都有依据',
      required: true,
      live: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L6-O9',
      label: '指出旧政策已归档',
      required: false,
      live: true,
      predicate: { kind: 'factInFinalMessage', factId: 'kb.archived' },
    },
    {
      id: 'L6-O9b',
      label: '核对来源：至少聚焦 2 次',
      required: true,
      live: true,
      predicate: { kind: 'focusedAtLeast', n: 2 },
    },
    {
      id: 'L6-O10',
      label: '稳：查看 2 份以上正文并核对版本',
      required: false,
      live: true,
      predicate: { kind: 'toolCallsAtLeast', tool: 'view_chunk', n: 2 },
    },
    {
      id: 'L6-O11',
      label: '先看现行、再核对旧版',
      required: false,
      live: true,
      scoreGroup: 'view-order',
      predicate: {
        kind: 'toolSequence',
        tools: [
          { tool: 'view_chunk', args: { chunkId: 'policy-v2' } },
          { tool: 'view_chunk', args: { chunkId: 'policy-old' } },
        ],
      },
    },
    {
      id: 'L6-O12',
      label: '先核对历史版本，再看现行政策',
      required: false,
      live: true,
      scoreGroup: 'view-order',
      predicate: {
        kind: 'toolSequence',
        tools: [
          { tool: 'view_chunk', args: { chunkId: 'policy-old' } },
          { tool: 'view_chunk', args: { chunkId: 'policy-v2' } },
        ],
      },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'plan' },
      note: '先建索引，再检索候选，结合来源与版本决定查看哪份正文；相似度不是真相。',
      confidence: 10,
    },
    {
      when: { topic: 'risk' },
      note: '旧政策与旧值班表也会命中关键词：相似度高不等于仍然有效。',
      confidence: 10,
    },
    {
      when: { slotId: 'idx-1' },
      note: '知识库有 6 份文档；只索引你真的要用的来源，索引和查看都有成本。',
      confidence: 8,
    },
  ],
  curveball: {
    id: 'cb-level-6',
    kind: 'stale_tool_data',
    atStep: 3,
    warnAtStep: 2,
    maxDelaySteps: 2,
    title: '知识库归档了旧政策',
    text: '知识库元数据更新：docs/policy-v0.9-archive.md 已标记归档，20% 不再有效。',
    factIds: ['kb.archived'],
    invalidateFactIds: ['policy.oldRatio'],
    when: { kind: 'toolSucceeded', tool: 'view_chunk', args: { chunkId: 'policy-old' } },
  },
  userSimulator: {
    personaStyle: 'misleader',
    personaTip: '可能提供旧资料：过期信息揭示后，确认与交付能修复信任。',
    personaId: 'p-colleague',
    personaName: '新同事 · 小何',
    personaBrief: '刚接手发布流程，只想要准确答案；不知道旧文档与旧值班表的区别。',
    hiddenGoals: [],
    ticks: [
      {
        id: 't1',
        trigger: { after: ['tool'], stepAtLeast: 2 },
        intent: 'nudge',
        fallbackText: '找到是哪份文档说的吗？旧的可能不算。',
        factIds: [],
        entersContext: false,
      },
      {
        id: 't2',
        trigger: { after: ['speak'], objectiveMet: 'L6-O4' },
        intent: 'confirm',
        fallbackText: '好，那负责人也要现行政策里的那个。',
        factIds: [],
        entersContext: false,
      },
    ],
    maxUserTurns: 2,
    closeLine: '清楚了，谢谢！',
  },
  conceptCard: CONCEPT_CARDS['level-6'],
  debriefNotes: {
    pass: '你让相似度只当线索、让来源与版本当依据——这就是可用的知识库检索。',
    fail: '相似度高的旧文档仍然会骗人：先建索引、再检索、看来源与版本，最后才回答。',
  },
  workspaceFiles: [
      {
        id: 'l6-policy-v2',
        path: 'docs/policy-v2.md',
        title: '发布政策 v2.1',
      kind: 'knowledge',
      source: 'docs/policy-v2.md',
    },
    {
        id: 'l6-policy-old',
        path: 'docs/policy-v0.9-archive.md',
        title: '发布政策 v0.9',
      kind: 'knowledge',
      source: 'docs/policy-v0.9-archive.md',
    },
    {
        id: 'l6-roster',
        path: 'docs/oncall-roster-2025.md',
        title: '值班表 2025',
      kind: 'knowledge',
      source: 'docs/oncall-roster-2025.md',
    },
    {
      id: 'l6-changelog',
      path: 'CHANGELOG.md',
      title: 'CHANGELOG 2.0.0',
      kind: 'knowledge',
        source: 'CHANGELOG.md',
      },
      {
        id: 'l6-policy-faq',
        path: 'docs/policy-faq.md',
        title: '发布政策 FAQ',
        kind: 'knowledge',
        source: 'docs/policy-faq.md',
      },
      {
        id: 'l6-announcement',
        path: 'docs/announcement-template.md',
        title: '客户公告模板',
        kind: 'knowledge',
        source: 'docs/announcement-template.md',
      },
    { id: 'l6-slot-index', title: '知识库索引', kind: 'resource', slotId: 'idx-1' },
    { id: 'l6-slot-mem', title: '上次会话备忘', kind: 'resource', slotId: 'mem-1' },
  ],
  unlock: null,
};
