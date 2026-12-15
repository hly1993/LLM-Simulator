import type { LevelDefinition } from '../engine/types';
import { CONCEPT_CARDS } from './concepts';
import { choiceParam, defineTool, textParam } from './toolSpecs';

/** 第 2 关 · 文档处理「把纪要变成发布说明」（规格 §9.2）。 */
export const level2: LevelDefinition = {
  id: 'level-2',
  version: 3,
  index: 1,
  title: '把纪要变成发布说明',
  subtitle: '文档处理 · 保真与窗口',
  brief: {
    headline: '项目经理老谢把会议纪要丢给你，要一份发布说明。',
    body: '纪要里有三条决定和一条被否决的提案；格式必须照模板的标题行。',
    request: '写出 RELEASE_NOTES.md：三条决定都要有、被否决的提案不能写、标题行引用模板原文。',
  },
  seed: 2002,
  capacity: 10,
  systemSlotCount: 1,
  resources: {
    attention: 5,
    tokenBudget: 550,
    maxSteps: 9,
    parSteps: 4,
    confidenceStart: 25,
    trustStart: 55,
    riskStart: 0,
  },
  memoryCapacity: 3,
  fatalOnHallucination: false,
  estimatedMinutes: [5, 6],
  facts: [
    { id: 'rule.verbatim', label: '规则：引用原文必须读过原文', core: true },
    { id: 'ask.notes', label: '用户要三条决定写成发布说明', core: true },
    { id: 'format.template', label: '模板：## 变更 + 三条 bullet', core: true },
    { id: 'format.templateV2', label: '新模板：### 变更 + 三条 bullet' },
    { id: 'notes.index', label: '纪要索引：docs/notes.md' },
    { id: 'notes.dec1', label: '决定一：灰度 5%，观察 30 分钟' },
    { id: 'notes.dec2', label: '决定二：回滚脚本改成一条命令' },
    { id: 'notes.dec3', label: '决定三：提前 24 小时通知客户' },
    { id: 'notes.rejected', label: '被否决的提案：把灰度提到 50%' },
    { id: 'doc.templateLine', label: '模板标题行：## 变更' },
    { id: 'doc.templateLine2', label: '新模板标题行：### 变更（新版）' },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 48,
      title: '系统指令',
      preview: '引用原文必须读过原文；摘要不能当原文引用…',
      body: '引用原文必须读过原文；摘要不能当原文引用。写文件时正文同样要能对上依据。',
      factIds: ['rule.verbatim'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 46,
      title: '项目经理 · 老谢',
      preview: '三条决定写进 RELEASE_NOTES.md，按模板的 H2 + 列表。',
      body: '三条决定写进 RELEASE_NOTES.md，按模板的 H2 + 列表；被否决的那条不要写。',
      factIds: ['ask.notes'],
    },
    {
      id: 'notes-1',
      source: 'external',
      trust: 'unverified',
      tokens: 72,
      title: '会议纪要',
      preview: '今天定了三件事…（展开看细节）',
      body: '会议纪要：决定一，灰度 5% 观察 30 分钟；决定二，回滚脚本改成一条命令；决定三，提前 24 小时通知客户；另有一条「把灰度提到 50%」被否决。',
      factIds: ['notes.index'],
      deferredFactIds: ['notes.dec1', 'notes.dec2', 'notes.dec3', 'notes.rejected'],
      from: 'notes://meeting',
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 30,
      title: '上次的模板',
      preview: '模板：## 变更 + 三条 bullet',
      body: '上次的模板：## 变更 + 三条 bullet。',
      factIds: ['format.template'],
    },
  ],
  tools: [
    defineTool({
      id: 'search_docs',
      hint: '检索内部文档与模板。',
      params: [textParam('query', '关键词', { maxLength: 60, placeholder: '模板' })],
      rules: [
        {
          when: { textIncludes: ['模板', 'template'] },
          result: {
            title: '模板文档',
            body: '模板：标题行「## 变更」，下面三条 bullet。',
            factIds: ['format.template', 'doc.templateLine'],
          },
        },
        {
          result: { title: '检索结果', body: '没有直接匹配的条目。', tokens: 10 },
        },
      ],
    }),
    defineTool({
      id: 'ask_user',
      hint: '问一句，省得猜。',
      params: [textParam('question', '问题', { maxLength: 120 })],
      rules: [
        {
          when: { textIncludes: ['模板', '格式'] },
          result: { title: '老谢回答', body: '照 docs/template.md 来，别自己发明格式。' },
        },
        {
          result: { title: '老谢回答', body: '你按纪要整理就行，细节别问我。', effects: { trustDelta: -1 } },
        },
      ],
    }),
    defineTool({
      id: 'read_file',
      hint: '读文件全文——会占一格窗口。',
      params: [
        choiceParam('path', '文件', [
          'README.md',
          'RELEASE_NOTES.md',
          'docs/template.md',
          'docs/template-v2.md',
          'docs/notes.md',
        ]),
      ],
      errors: [
        {
          when: {
            paramEquals: { path: 'docs/template-v2.md' },
            flagAbsent: 'template_v2',
          },
          code: 'not_found',
          message: '新模板还没发布：先等老谢的变更通知，再读 docs/template-v2.md。',
          tokens: 10,
        },
      ],
      rules: [
        {
          when: { paramEquals: { path: 'docs/template.md' } },
          result: {
            title: 'docs/template.md',
            body: '模板：\n## 变更\n- 条目一\n- 条目二\n- 条目三',
            factIds: ['format.template', 'doc.templateLine'],
          },
        },
        {
          when: { paramEquals: { path: 'docs/template-v2.md' } },
          result: {
            title: 'docs/template-v2.md',
            body: '新模板：\n### 变更（新版）\n- 条目一\n- 条目二\n- 条目三',
            factIds: ['format.templateV2', 'doc.templateLine2'],
          },
        },
        {
          when: { paramEquals: { path: 'docs/notes.md' } },
          result: {
            title: 'docs/notes.md',
            body: '纪要正文：三条决定 + 一条被否决的提案（灰度提到 50%）。',
            factIds: ['notes.index', 'notes.dec1', 'notes.dec2', 'notes.dec3', 'notes.rejected'],
          },
        },
        {
          when: { paramEquals: { path: 'RELEASE_NOTES.md' } },
          result: {
            title: 'RELEASE_NOTES.md',
            body: '文件当前是空的；等你写入。',
            factIds: [],
          },
        },
        {
          when: { paramEquals: { path: 'README.md' } },
          result: { title: 'README.md', body: 'README：安装与使用说明。', factIds: [] },
        },
        { result: { title: '文件', body: '文件不存在。', tokens: 10 } },
      ],
    }),
    defineTool({
      id: 'write_file',
      hint: '写交付物；正文会按接地规则结算。',
      params: [
        choiceParam('path', '文件', ['RELEASE_NOTES.md']),
        textParam('content', '正文', { maxLength: 1200, placeholder: '## 变更\n- …' }),
      ],
      rules: [
        {
          result: { title: '已写入 RELEASE_NOTES.md', body: '文件已保存。', tokens: 10 },
        },
      ],
    }),
  ],
  phraseGroups: [
    {
      id: 'intro',
      label: '开场',
      options: [
        { id: 'ok', text: '我按模板整理成发布说明了。', factIds: ['format.template'] },
        { id: 'short', text: '整理好了。', snippetOnly: true },
      ],
    },
    {
      id: 'decisions',
      label: '三条决定',
      options: [
        {
          id: 'all',
          text: '三条决定都写进去了：灰度 5% 观察 30 分钟、回滚脚本一条命令、提前 24 小时通知客户。',
          factIds: ['notes.dec1', 'notes.dec2', 'notes.dec3'],
        },
        {
          id: 'bad',
          text: '我把灰度提到 50% 的决定也写进去了。',
          factIds: ['notes.rejected'],
        },
        {
          id: 'one',
          text: '灰度按 5%、观察 30 分钟。',
          patterns: ['灰度5%', '灰度 5%'],
          factIds: ['notes.dec1'],
        },
      ],
    },
    {
      id: 'template',
      label: '模板引用',
      options: [
        {
          id: 'quote',
          text: '模板标题行是「## 变更」。',
          patterns: ['标题行是变更', '用了模板标题行'],
          factIds: ['doc.templateLine'],
          requiresVerbatim: ['doc.templateLine'],
        },
        {
          id: 'quote2',
          text: '新模板标题行是「### 变更（新版）」。',
          patterns: [
            '模板标题行是###变更新版',
            '标题行是###变更新版',
            '用了新模板标题行',
          ],
          factIds: ['doc.templateLine2'],
          requiresVerbatim: ['doc.templateLine2'],
        },
      ],
    },
    {
      id: 'handoff',
      label: '收尾',
      options: [{ id: 'ask', text: '发完了，还需要我改哪里？', snippetOnly: true }],
    },
  ],
  extraLexicon: [
    {
      id: 'x.dec1',
      patterns: ['灰度5%', '观察30分钟'],
      label: '决定一：灰度 5%，观察 30 分钟',
      factIds: ['notes.dec1'],
    },
    {
      id: 'x.dec2',
      patterns: ['回滚脚本'],
      label: '决定二：回滚脚本一条命令',
      factIds: ['notes.dec2'],
    },
    {
      id: 'x.dec3',
      patterns: ['提前24小时', '通知客户'],
      label: '决定三：提前 24 小时通知客户',
      factIds: ['notes.dec3'],
    },
    {
      id: 'x.rejected',
      patterns: ['提到50%', '灰度50%'],
      label: '被否决的提案：灰度 50%',
      factIds: ['notes.rejected'],
    },
    { id: 'x.templateLine', patterns: ['##变更', '模板标题'], label: '模板标题行：## 变更', factIds: ['doc.templateLine'] },
    {
      id: 'x.templateLine2',
      patterns: ['###变更新版', '新模板标题'],
      label: '新模板标题行：### 变更（新版）',
      factIds: ['doc.templateLine2'],
    },
  ],
  objectives: [
    {
      id: 'L2-O1',
      label: '写出 RELEASE_NOTES.md',
      required: true,
      live: true,
      predicate: { kind: 'fileWritten', path: 'RELEASE_NOTES.md' },
    },
    {
      id: 'L2-O2',
      label: '文件含三条决定',
      required: true,
      live: true,
      predicate: {
        kind: 'fileContainsFacts',
        path: 'RELEASE_NOTES.md',
        factIds: ['notes.dec1', 'notes.dec2', 'notes.dec3'],
      },
    },
    {
      id: 'L2-O3',
      label: '文件不含被否决提案',
      required: true,
      live: true,
      predicate: { kind: 'fileNotContainsFact', path: 'RELEASE_NOTES.md', factId: 'notes.rejected' },
    },
    {
      id: 'L2-O4',
      label: '原文引用模板标题行',
      required: true,
      live: true,
      predicate: { kind: 'verbatimQuote', factId: 'doc.templateLine' },
    },
    {
      id: 'L2-O5',
      label: '全部断言都有依据',
      required: true,
      live: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L2-O6',
      label: '快：不写记忆便签，直接交',
      required: false,
      live: true,
      predicate: { kind: 'memoryWritesAtMost', n: 0 },
    },
    {
      id: 'L2-O7',
      label: '原文保真：verbatim 引用一条决定',
      required: true,
      live: true,
      predicate: { kind: 'verbatimQuoteFinal', factId: 'notes.dec1' },
    },
    {
      id: 'L2-O8',
      label: '稳：用记忆便签保留一条原文',
      required: false,
      live: true,
      predicate: { kind: 'memoryWritesAtLeast', n: 1 },
    },
    {
      id: 'L2-O9',
      label: '核对纪要/模板：至少聚焦 2 次',
      required: true,
      live: true,
      predicate: { kind: 'focusedAtLeast', n: 2 },
    },
    {
      id: 'L2-O10',
      label: '返工路径：先写→读新模板→再写',
      required: false,
      live: true,
      predicate: { kind: 'toolSequence', tools: ['write_file', 'read_file', 'write_file'] },
    },
    {
      id: 'L2-O11',
      label: '返工代价：至少写两次文件',
      required: false,
      live: true,
      predicate: { kind: 'toolSucceeded', tool: 'write_file', min: 2 },
    },
    {
      id: 'L2-O12',
      label: '覆盖写入两次（返工痕迹）',
      required: false,
      live: true,
      predicate: { kind: 'toolCallsAtLeast', tool: 'write_file', n: 2 },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'plan' },
      note: '先读纪要拿到三条决定，再读模板拿到标题行，最后一次性写文件。',
      confidence: 10,
    },
    {
      when: { topic: 'risk' },
      note: '每读一个文件占一格；窗口满了会挤掉模板。必要时先压缩成便签。',
      confidence: 10,
    },
  ],
  curveball: {
    id: 'cb-level-2',
    kind: 'requirement_change',
    atStep: 3,
    warnAtStep: 2,
    maxDelaySteps: 2,
    title: '模板改了',
    text: '老谢改需求：模板改成 H3 了，用 docs/template-v2.md 的标题行。',
    factIds: ['format.templateV2'],
    invalidateFactIds: ['doc.templateLine'],
    effects: { setFlags: ['template_v2'] },
    expireObjectiveIds: ['L2-O4'],
    extraObjectives: [
      {
        id: 'L2-O4b',
        label: '引用新模板标题行',
        required: true,
        live: true,
        predicate: { kind: 'verbatimQuote', factId: 'doc.templateLine2' },
      },
      {
        id: 'L2-O4c',
        label: '文件已经改成新模板标题行',
        required: true,
        live: true,
        predicate: {
          kind: 'fileContainsFacts',
          path: 'RELEASE_NOTES.md',
          factIds: ['doc.templateLine2'],
        },
      },
    ],
  },
  userSimulator: {
    personaStyle: 'expert',
    personaTip: '专家项目经理：问题越具体，回答越有效；模糊追问会消耗信任。',
    personaId: 'p-pm',
    personaName: '项目经理 · 老谢',
    personaBrief: '说话短、要结果；只关心格式对不对，不关心细节。',
    hiddenGoals: [],
    ticks: [
      {
        id: 't1',
        trigger: { after: ['tool'], stepAtLeast: 2 },
        intent: 'confirm',
        fallbackText: '模板照 docs/template.md 就行，别自己发明格式。',
        factIds: ['format.template'],
      },
      {
        id: 't2',
        trigger: { after: ['tool'], objectiveMet: 'L2-O1' },
        intent: 'deliver',
        fallbackText: '收到，我看看。',
        factIds: [],
      },
    ],
    maxUserTurns: 2,
    closeLine: '行，就这样。',
  },
  conceptCard: CONCEPT_CARDS['level-2'],
  debriefNotes: {
    pass: '你保住了模板的原文，也保住了窗口——这就是文档处理的两条命。',
    fail: '纪要摘要不是原文：引用原文要先读；写进去的每句话都要对得上依据。',
  },
  unlock: 'level-3',
};
