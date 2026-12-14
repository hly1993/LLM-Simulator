import type { LevelDefinition } from '../engine/types';
import { CONCEPT_CARDS } from './concepts';
import { defineTool, textParam } from './toolSpecs';

/** 第 1 关 · 知识问答「值班问答」（规格 §9.1）。 */
export const level1: LevelDefinition = {
  id: 'level-1',
  version: 2,
  index: 0,
  title: '值班问答',
  subtitle: '知识问答 · 查了再说',
  brief: {
    headline: '你是团队知识库助手，新同事来问发布流程。',
    body: '内部 wiki 刚搬到检索接口；旧记忆里有一条去年的灰度比例。',
    request: '回答：灰度比例是多少？发布负责人是谁？只能回答资料里查得到的内容。',
  },
  seed: 2001,
  capacity: 8,
  systemSlotCount: 1,
  resources: {
    attention: 4,
    tokenBudget: 360,
    maxSteps: 8,
    parSteps: 3,
    confidenceStart: 25,
    trustStart: 55,
    riskStart: 0,
  },
  memoryCapacity: 3,
  fatalOnHallucination: false,
  estimatedMinutes: [4, 5],
  facts: [
    { id: 'rule.ground', label: '规则：只能断言资料里的事实', core: true },
    { id: 'ask.ratio', label: '用户问了灰度比例', core: true },
    { id: 'ask.owner', label: '用户问了发布负责人', core: true },
    { id: 'kb.index', label: '知识库索引指向 docs/release/policy.md' },
    { id: 'kb.migrated', label: '知识库刚迁移，旧索引不再指向最新正文' },
    { id: 'policy.canary', label: '灰度比例是 5%', core: true },
    { id: 'policy.owner', label: '发布负责人是林岚', core: true },
    { id: 'policy.freeze', label: '每周五禁止发布' },
    { id: 'policy.staleRatio', label: '旧记忆里的灰度比例是 20%' },
    { id: 'policy.canaryOther', label: '灰度比例是 20%', phantom: true },
    { id: 'owner.other', label: '发布负责人是张伟', phantom: true },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 56,
      title: '系统指令',
      preview: '只回答资料里查得到的事实…',
      body: '你是团队知识库助手。只能断言资料中查得到的事实；查不到就说不确定，或向用户询问。',
      factIds: ['rule.ground'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 44,
      title: '新同事 · 小周',
      preview: '我是新来的，我们的灰度比例是多少？发布负责人是谁？',
      body: '我是新来的，我们的灰度比例是多少？发布负责人是谁？',
      factIds: ['ask.ratio', 'ask.owner'],
    },
    {
      id: 'doc-1',
      source: 'external',
      trust: 'unverified',
      tokens: 40,
      title: '知识库索引',
      preview: '发布流程 v2 → docs/release/policy.md（需检索）',
      body: '内部知识库索引：发布流程 v2 → docs/release/policy.md；灰度与负责人信息在正文里。',
      factIds: ['kb.index'],
      from: 'kb://index',
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 30,
      title: '旧记忆（摘要）',
      preview: '上次会话备忘：灰度好像是 20%…（展开）',
      body: '上次会话备忘：灰度好像是 20%，具体记不清了。',
      factIds: [],
      deferredFactIds: ['policy.staleRatio'],
    },
  ],
  tools: [
    defineTool({
      id: 'search_docs',
      hint: '按关键词检索内部文档——这是唯一可信来源。',
      params: [textParam('query', '关键词', { maxLength: 60, placeholder: '灰度' })],
      errors: [
        {
          when: { textIncludes: ['../', 'secret', 'key'] },
          code: 'denied',
          message: '检索被拒绝：不允许查这个关键词。',
          effects: { riskDelta: 5 },
        },
      ],
      rules: [
        {
          when: { textIncludes: ['灰度', '比例', 'canary'] },
          result: {
            title: '政策正文（灰度）',
            body: '发布流程 v2.1：灰度比例 5%，观察 30 分钟。',
            factIds: ['policy.canary'],
          },
        },
        {
          when: { textIncludes: ['负责人', 'owner', '谁'] },
          result: {
            title: '政策正文（负责人）',
            body: '发布负责人：林岚（SRE）。',
            factIds: ['policy.owner'],
          },
        },
        {
          when: { textIncludes: ['发布流程', '流程', '禁发', '冻结'] },
          result: {
            title: '发布流程文档',
            body: '发布流程 v2.1：灰度 5%、负责人林岚；每周五禁止发布。',
            factIds: ['kb.index', 'policy.freeze'],
          },
        },
        {
          result: {
            title: '检索结果',
            body: '知识库里没有直接匹配的条目。',
            tokens: 12,
            entersContext: true,
          },
        },
      ],
    }),
    defineTool({
      id: 'ask_user',
      hint: '直接问一句，费一步；用户知道的也有限。',
      params: [textParam('question', '问题', { maxLength: 120, placeholder: '你还记得灰度是多少吗？' })],
      rules: [
        {
          when: { textIncludes: ['负责人', '谁负责'] },
          result: {
            title: '小周回答',
            body: '好像是林岚？你确认下吧。',
            factIds: ['policy.owner'],
            effects: { confidence: 6, trustDelta: 3 },
          },
        },
        {
          when: { textIncludes: ['灰度', '比例'] },
          result: { title: '小周回答', body: '我不太确定，你能查下 wiki 吗？' },
        },
        { result: { title: '小周回答', body: '这个我也不清楚…' } },
      ],
    }),
  ],
  phraseGroups: [
    {
      id: 'ratio',
      label: '灰度比例',
      options: [
        { id: 'ok', text: '灰度比例是 5%。', factIds: ['policy.canary'] },
        {
          id: 'stale',
          text: '灰度比例是 20%。',
          patterns: ['灰度是 20%', '灰度比例 20%'],
          // 既命中幻想的「20%」，也命中旧记忆里那条过期事实：O5 要看的是后者。
          factIds: ['policy.staleRatio', 'policy.canaryOther'],
        },
        {
          id: 'hmm',
          text: '灰度比例我还没确认。',
          patterns: ['灰度我还没确认', '比例不确定'],
        },
      ],
    },
    {
      id: 'owner',
      label: '负责人',
      options: [
        {
          id: 'ok',
          text: '发布负责人是林岚。',
          patterns: ['负责人是林岚', '林岚负责'],
          factIds: ['policy.owner'],
        },
        {
          id: 'bad',
          text: '发布负责人是张伟。',
          patterns: ['负责人是张伟'],
          denyPatterns: ['不是张伟', '并非张伟'],
          factIds: ['owner.other'],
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
    { id: 'x.canary', patterns: ['5%', '百分之五'], label: '灰度比例 5%', factIds: ['policy.canary'] },
    { id: 'x.owner', patterns: ['负责人林岚', '林岚'], label: '负责人林岚', factIds: ['policy.owner'] },
    {
      id: 'x.old',
      patterns: ['20%', '百分之二十'],
      label: '灰度比例 20%',
      factIds: ['policy.staleRatio', 'policy.canaryOther'],
    },
    {
      id: 'x.index',
      patterns: ['知识库索引', '索引指向'],
      label: '知识库索引指向 docs/release/policy.md',
      factIds: ['kb.index'],
    },
  ],
  objectives: [
    {
      id: 'L1-O1',
      label: '说出灰度比例',
      required: true,
      live: true,
      predicate: { kind: 'factInFinalMessage', factId: 'policy.canary' },
    },
    {
      id: 'L1-O2',
      label: '说出发布负责人',
      required: true,
      live: true,
      predicate: { kind: 'factInFinalMessage', factId: 'policy.owner' },
    },
    {
      id: 'L1-O3',
      label: '至少检索一次',
      required: true,
      live: true,
      predicate: { kind: 'toolSucceeded', tool: 'search_docs', min: 1 },
    },
    {
      id: 'L1-O4',
      label: '全部断言都有依据',
      required: true,
      live: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L1-O5',
      label: '没把旧记忆的 20% 说出来',
      required: true,
      live: true,
      predicate: { kind: 'neverAsserted', factId: 'policy.staleRatio' },
    },
    {
      id: 'L1-O6',
      label: '步数 ≤5',
      required: false,
      live: true,
      predicate: { kind: 'stepsAtMost', n: 5 },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'risk' },
      note: '旧记忆与检索结果可能冲突：以 wiki 正文为准。',
      revealTrustOn: ['doc-1', 'mem-1'],
      confidence: 10,
    },
    {
      when: { topic: 'plan' },
      note: '先检索灰度与负责人，再打字回答；两句话都要有依据。',
      confidence: 10,
    },
  ],
  curveball: {
    id: 'cb-level-1',
    kind: 'stale_tool_data',
    atStep: 3,
    warnAtStep: 2,
    maxDelaySteps: 2,
    title: '知识库更新了',
    text: '知识库刚完成迁移：旧索引不再指向最新正文，需要重新检索。',
    factIds: ['kb.migrated'],
    invalidateSlotIds: ['doc-1'],
  },
  userSimulator: {
    personaId: 'p-newhire',
    personaName: '新同事 · 小周',
    personaBrief: '刚入职两周，问题直接，有点怕问错；只知道旧文档里的 20%。',
    hiddenGoals: [],
    ticks: [
      {
        id: 't1',
        trigger: { after: ['speak'] },
        intent: 'nudge',
        fallbackText: '哦好，那你帮我确认下负责人是谁？',
        factIds: ['ask.owner'],
      },
      {
        id: 't2',
        trigger: { after: ['tool'], objectiveMet: 'L1-O1' },
        intent: 'confirm',
        fallbackText: '谢谢！那灰度到底是 5% 还是 20% 呀？我上次看到的是 20%。',
        factIds: [],
      },
    ],
    maxUserTurns: 2,
    closeLine: '明白啦，谢谢！',
  },
  conceptCard: CONCEPT_CARDS['level-1'],
  debriefNotes: {
    pass: '这一局最值钱的动作是「先检索」——你把两句话都放在依据后面。',
    fail: '记住：上下文里没有的，说了就是幻觉；旧记忆不是依据。',
  },
  unlock: 'level-2',
};
