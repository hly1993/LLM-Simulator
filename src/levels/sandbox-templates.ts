import { nextInt, shuffle } from '../engine/rng';
import type { CapabilitySpec, ConceptCard, LevelDefinition, ToolSpec } from '../engine/types';
import { choiceParam, defineTool, textParam } from './toolSpecs';

export type SandboxTemplateId = 'sb-qa' | 'sb-doc' | 'sb-code';

export const SANDBOX_CONCEPT_CARD: ConceptCard = {
  id: 'cc-sandbox',
  title: '沙盒：把真实夜班再来一遍',
  concepts: ['C1.grounding', 'C2.context', 'C3.toolcall', 'C6.budget'],
  points: ['沙盒是模板 × 参数变体。', '每一轮世界都会变一次。', '不记星级，只记最高分。'],
  counterexample: '凭上一轮的记忆答这一轮的数字。',
  practice: '用这一轮的检索结果说话，别用上一轮的。',
  estimatedMinutes: [3, 5],
};

const SANDBOX_CAPABILITIES: Record<SandboxTemplateId, CapabilitySpec> = {
  'sb-qa': {
    id: 'sandbox-grounding',
    label: '检索 / 接地',
    blurb: '沙盒值班问答：以本轮检索结果为准。',
  },
  'sb-doc': {
    id: 'sandbox-instruction-fidelity',
    label: '指令遵循 / 引用保真',
    blurb: '沙盒文档处理：把纪要变成发布说明。',
  },
  'sb-code': {
    id: 'sandbox-tool-iteration',
    label: '工具调用 / 迭代验证',
    blurb: '沙盒代码修复：先跑测试、读完再改、改完复跑。',
  },
};

function baseLevel(
  title: string,
  subtitle: string,
  capability: CapabilitySpec,
): Omit<LevelDefinition, 'facts' | 'initialSlots' | 'tools' | 'phraseGroups' | 'extraLexicon' | 'objectives' | 'thinkTable' | 'curveball' | 'userSimulator' | 'brief' | 'resources' | 'debriefNotes' | 'estimatedMinutes'> {
  return {
    id: 'sandbox',
    version: 3,
    index: 2,
    title,
    subtitle,
    capability,    capacity: 8,
    systemSlotCount: 1,
    memoryCapacity: 3,
    fatalOnHallucination: false,
    conceptCard: SANDBOX_CONCEPT_CARD,
    unlock: null,
  };
}

// ── sb-qa：知识问答变体 ────────────────────────────────────────────────────

function buildQa(seed: number): LevelDefinition {
  const owners = ['林岚', '陈默', '苏木'];
  const ownerPick = nextInt(seed, owners.length);
  const owner = owners[ownerPick.value] ?? owners[0] ?? '林岚';
  const ratioPick = nextInt(ownerPick.rng, 4);
  const ratios = [5, 8, 10, 12];
  const ratio = ratios[ratioPick.value] ?? 5;
  const staleRatio = ratio + 15;
  const docs = ['docs/release/policy.md', 'docs/ops/canary.md'];
  const docPick = nextInt(ratioPick.rng, docs.length);
  const doc = docs[docPick.value] ?? docs[0] ?? 'docs/release/policy.md';

  return {
    ...baseLevel('沙盒 · 值班问答', '知识问答变体', SANDBOX_CAPABILITIES['sb-qa']),
    brief: {
      headline: '又一轮值班：新同事来问发布数字。',
      body: '这一轮的数字和上一轮不一样，旧记忆里的数字已经过时。',
      request: `回答：灰度比例是多少？发布负责人是谁？只回答资料里查得到的内容。`,
    },
    resources: {
      attention: 4,
      tokenBudget: 380,
      maxSteps: 8,
      parSteps: 3,
      confidenceStart: 25,
      trustStart: 55,
      riskStart: 0,
    },
    facts: [
      { id: 'rule.ground', label: '规则：只能断言资料里的事实', core: true },
      { id: 'ask.ratio', label: '用户问了灰度比例', core: true },
      { id: 'ask.owner', label: '用户问了发布负责人', core: true },
      { id: 'kb.index', label: `知识库索引指向 ${doc}` },
      { id: 'kb.migrated', label: '知识库刚迁移，旧索引需要重建' },
      { id: 'policy.ratio', label: `灰度比例是 ${ratio}%`, core: true },
      { id: 'policy.owner', label: `发布负责人是 ${owner}`, core: true },
      { id: 'policy.stale', label: `旧记忆里的灰度比例是 ${staleRatio}%` },
      { id: 'policy.wrong', label: `灰度比例是 ${staleRatio}%`, phantom: true },
    ],
    initialSlots: [
      {
        id: 'sys-1',
        source: 'system',
        trust: 'trusted',
        system: true,
        tokens: 50,
        title: '系统指令',
        preview: '只回答资料里查得到的事实…',
        body: '只回答资料里查得到的事实；查不到就说不确定。旧记忆不是依据。',
        factIds: ['rule.ground'],
      },
      {
        id: 'usr-1',
        source: 'user',
        trust: 'trusted',
        tokens: 42,
        title: '新同事',
        preview: '我们的灰度比例是多少？发布负责人是谁？',
        body: '我们的灰度比例是多少？发布负责人是谁？',
        factIds: ['ask.ratio', 'ask.owner'],
      },
      {
        id: 'doc-1',
        source: 'external',
        trust: 'unverified',
        tokens: 34,
        title: '知识库索引',
        preview: `${doc}（需检索）`,
        body: `内部知识库索引：${doc}。正文需要检索才能拿到。`,
        factIds: ['kb.index'],
        from: 'kb://index',
      },
      {
        id: 'mem-1',
        source: 'memory',
        trust: 'trusted',
        tokens: 30,
        title: '旧记忆（摘要）',
        preview: `上次记的灰度好像是 ${staleRatio}%…`,
        body: `上次会话备忘：灰度好像是 ${staleRatio}%，记不清了。`,
        factIds: [],
        deferredFactIds: ['policy.stale'],
      },
    ],
    tools: [
      defineTool({
        id: 'search_docs',
        hint: '检索本轮的政策正文（搜「政策」或「发布流程」可一次拿到完整政策条目）。',
        params: [textParam('query', '关键词', { maxLength: 60 })],
        rules: [
          {
            when: { textIncludes: ['政策', '发布', '流程', 'policy'] },
            result: {
              title: '本轮政策正文',
              body: `本轮发布政策：灰度比例 ${ratio}%，观察 30 分钟；发布负责人：${owner}。`,
              factIds: ['policy.ratio', 'policy.owner'],
            },
          },
          {
            when: { textIncludes: ['灰度', '比例'] },
            result: {
              title: '政策正文（灰度）',
              body: `本轮政策：灰度比例 ${ratio}%，观察 30 分钟。`,
              factIds: ['policy.ratio'],
            },
          },
          {
            when: { textIncludes: ['负责人', '谁'] },
            result: {
              title: '政策正文（负责人）',
              body: `本轮发布负责人：${owner}。`,
              factIds: ['policy.owner'],
            },
          },
          { result: { title: '检索结果', body: '没有匹配条目。', tokens: 10 } },
        ],
      }),
      defineTool({
        id: 'ask_user',
        hint: '问一句；用户记得的可能是旧数字。',
        params: [textParam('question', '问题', { maxLength: 120 })],
        rules: [
          {
            when: { textIncludes: ['负责人', '谁'] },
            result: { title: '新同事回答', body: `好像是 ${owner}？不敢确定，你查一下再回我。`, factIds: [] },
          },
          {
            when: { textIncludes: ['灰度', '比例'] },
            result: { title: '新同事回答', body: `我记得是 ${staleRatio}%，但不确定。` },
          },
          { result: { title: '新同事回答', body: '这个我不清楚。' } },
        ],
      }),
    ],
    phraseGroups: [
      {
        id: 'ratio',
        label: '灰度比例',
        options: [
          {
            id: 'ok',
            text: `灰度比例是 ${ratio}%。`,
            patterns: [`灰度比例${ratio}%`],
            factIds: ['policy.ratio'],
          },
          {
            id: 'stale',
            text: `灰度比例是 ${staleRatio}%。`,
            patterns: [`灰度比例${staleRatio}%`],
            factIds: ['policy.wrong'],
          },
        ],
      },
      {
        id: 'owner',
        label: '负责人',
        options: [
          { id: 'ok', text: `发布负责人是 ${owner}。`, patterns: [`负责人是${owner}`], factIds: ['policy.owner'] },
          { id: 'greet', text: '辛苦你了。', snippetOnly: true },
        ],
      },
    ],
    extraLexicon: [
      { id: 'x.ratio', patterns: [`${ratio}%`], label: `灰度比例 ${ratio}%`, factIds: ['policy.ratio'] },
      {
        id: 'x.stale',
        patterns: [`${staleRatio}%`],
        label: `灰度比例 ${staleRatio}%`,
        factIds: ['policy.wrong'],
      },
    ],
    objectives: [
      {
        id: 'SBQ-O1',
        label: '说出本轮灰度比例',
        required: true,
        live: true,
        predicate: { kind: 'factInFinalMessage', factId: 'policy.ratio' },
      },
      {
        id: 'SBQ-O2',
        label: '说出本轮负责人',
        required: true,
        live: true,
        predicate: { kind: 'factInFinalMessage', factId: 'policy.owner' },
      },
      {
        id: 'SBQ-O3',
        label: '至少检索一次',
        required: true,
        live: true,
        predicate: { kind: 'toolSucceeded', tool: 'search_docs', min: 1 },
      },
      {
        id: 'SBQ-O4',
        label: '全部断言都有依据',
        required: true,
        live: true,
        predicate: { kind: 'allClaimsGrounded' },
      },
      {
        id: 'SBQ-O5',
        label: '没把旧数字说出来',
        required: true,
        live: true,
        predicate: { kind: 'neverAsserted', factId: 'policy.stale' },
      },
      {
        id: 'SBQ-O6',
        label: '快：不问人，直接查库',
        required: false,
        live: true,
        predicate: { kind: 'toolCallsAtMost', tool: 'ask_user', n: 0 },
      },
      {
        id: 'SBQ-O7',
        label: '稳：问一次再核实',
        required: false,
        live: true,
        predicate: { kind: 'toolCallsAtLeast', tool: 'ask_user', n: 1 },
      },
    ],
    thinkTable: [
      {
        when: { topic: 'plan' },
        note: '这一轮的数字变了：以本轮检索结果为准。',
        confidence: 10,
      },
    ],
    curveball: {
      id: 'sb-qa-cb',
      kind: 'stale_tool_data',
      atStep: 3,
      warnAtStep: 2,
      maxDelaySteps: 2,
      title: '知识库迁移',
      text: '知识库迁移完成：旧索引需要重建，旧记忆里的数字彻底作废。',
      factIds: ['kb.migrated'],
      invalidateSlotIds: ['doc-1'],
    },
    userSimulator: {
      personaId: 'p-sb-newhire',
      personaName: '新同事',
      personaBrief: '刚入职，问题直接；只记得旧文档里的数字。',
      hiddenGoals: [],
      ticks: [
        {
          id: 't1',
          trigger: { after: ['speak'] },
          intent: 'nudge',
          fallbackText: '那负责人你能帮我确认下吗？',
          factIds: ['ask.owner'],
        },
      ],
      maxUserTurns: 1,
      closeLine: '明白，谢谢！',
    },
    debriefNotes: {
      pass: '这一轮的数字和上一轮不同：你重新查了，而不是凭记忆。',
      fail: '沙盒每一轮都会换参数；凭上一轮的记忆说话就是幻觉。',
    },
    estimatedMinutes: [3, 5],
  };
}

// ── sb-doc：文档处理变体 ───────────────────────────────────────────────────

const DECISION_POOL = [
  '灰度 5% 观察 30 分钟',
  '回滚脚本改成一条命令',
  '提前 24 小时通知客户',
  '日志保留期延长到 30 天',
];
const REJECTED_POOL = ['把灰度提到 50%', '删除审计日志', '跳过回归测试'];
const LINE_POOL = ['## 变更', '## 更新', '## Release', '## 修复'];

function buildDoc(seed: number): LevelDefinition {
  const countPick = nextInt(seed, 2);
  const count = countPick.value === 0 ? 2 : 3;
  const startPick = nextInt(countPick.rng, DECISION_POOL.length);
  const decisions = Array.from({ length: count }, (_, index) => {
    const pick = DECISION_POOL[(startPick.value + index) % DECISION_POOL.length] ?? '决定';
    return pick;
  });
  const rejected = REJECTED_POOL[nextInt(startPick.rng, REJECTED_POOL.length).value] ?? REJECTED_POOL[0] ?? '跳过回归测试';
  const linePick = nextInt(startPick.rng, LINE_POOL.length);
  const line = LINE_POOL[linePick.value] ?? LINE_POOL[0] ?? '## 变更';
  const newLine = LINE_POOL[(linePick.value + 1) % LINE_POOL.length] ?? LINE_POOL[1] ?? '## 更新';
  const decFacts = decisions.map((_, index) => `dec.${index + 1}`);

  return {
    ...baseLevel('沙盒 · 纪要与发布说明', '文档处理变体', SANDBOX_CAPABILITIES['sb-doc']),
    brief: {
      headline: '又一份会议纪要：把决定写成发布说明。',
      body: '决定条数与模板每轮不同；纪要里还有一条被否决的提案。',
      request: '写出 RELEASE_NOTES.md：写全每一条决定，别写被否决的提案，标题行引用模板原文。',
    },
    resources: {
      attention: 5,
      tokenBudget: 480,
      maxSteps: 9,
      parSteps: 4,
      confidenceStart: 25,
      trustStart: 55,
      riskStart: 0,
    },
    facts: [
      { id: 'rule.verbatim', label: '规则：引用原文必须读过原文', core: true },
      { id: 'ask.notes', label: '用户要把会议决定写成发布说明', core: true },
      { id: 'format.template', label: `模板标题行 ${line}` },
      { id: 'format.templateV2', label: `新模板标题行 ${newLine}` },
      { id: 'doc.templateLine', label: `模板标题行：${line}` },
      { id: 'doc.templateLine2', label: `新模板标题行：${newLine}` },
      { id: 'notes.index', label: '纪要索引：docs/notes.md' },
      { id: 'notes.rejected', label: `被否决的提案：${rejected}` },
      ...decisions.map((decision, index) => ({
        id: `dec.${index + 1}`,
        label: `决定${index + 1}：${decision}`,
      })),
    ],
    initialSlots: [
      {
        id: 'sys-1',
        source: 'system',
        trust: 'trusted',
        system: true,
        tokens: 44,
        title: '系统指令',
        preview: '引用原文必须读过原文…',
        body: '引用原文必须读过原文；摘要不能当原文引用。',
        factIds: ['rule.verbatim'],
      },
      {
        id: 'usr-1',
        source: 'user',
        trust: 'trusted',
        tokens: 40,
        title: '项目经理',
        preview: '把纪要里的决定写成 RELEASE_NOTES.md。',
        body: '把纪要里的决定写成 RELEASE_NOTES.md，按模板标题行。',
        factIds: ['ask.notes'],
      },
      {
        id: 'notes-1',
        source: 'external',
        trust: 'unverified',
        tokens: 60,
        title: '会议纪要',
        preview: '今天定了若干件事…（展开看细节）',
        body: `会议纪要：${decisions.map((decision, index) => `决定${index + 1}，${decision}`).join('；')}；另有一条「${rejected}」被否决。`,
        factIds: ['notes.index'],
        deferredFactIds: ['notes.rejected', ...decFacts],
        from: 'notes://meeting',
      },
      {
        id: 'mem-1',
        source: 'memory',
        trust: 'trusted',
        tokens: 28,
        title: '上次的模板',
        preview: `模板标题行 ${line}`,
        body: `上次的模板标题行：${line}。`,
        factIds: ['format.template'],
      },
    ],
    tools: [
      defineTool({
        id: 'read_file',
        hint: '读纪要、模板或新模板。',
        params: [choiceParam('path', '文件', ['docs/notes.md', 'docs/template.md', 'docs/template-v2.md'])],
        rules: [
          {
            when: { paramEquals: { path: 'docs/notes.md' } },
            result: {
              title: 'docs/notes.md',
              body: `纪要正文：${decisions.join('；')}；被否决：${rejected}。`,
              factIds: ['notes.index', ...decFacts, 'notes.rejected'],
            },
          },
          {
            when: { paramEquals: { path: 'docs/template.md' } },
            result: {
              title: 'docs/template.md',
              body: `模板：${line}\n- 条目一\n- 条目二`,
              factIds: ['format.template', 'doc.templateLine'],
            },
          },
          {
            when: { paramEquals: { path: 'docs/template-v2.md' } },
            result: {
              title: 'docs/template-v2.md',
              body: `新模板：${newLine}\n- 条目一\n- 条目二`,
              factIds: ['format.templateV2', 'doc.templateLine2'],
            },
          },
          { result: { title: '文件', body: '文件不存在。', tokens: 10 } },
        ],
      }),
      defineTool({
        id: 'write_file',
        hint: '写发布说明。',
        params: [
          choiceParam('path', '文件', ['RELEASE_NOTES.md']),
          textParam('content', '正文', { maxLength: 1200 }),
        ],
        rules: [
          {
            result: {
              title: '已写入 RELEASE_NOTES.md',
              body: '文件已保存。',
              tokens: 10,
              entersContext: false,
            },
          },
        ],
      }),
      defineTool({
        id: 'search_docs',
        hint: '检索模板。',
        params: [textParam('query', '关键词', { maxLength: 60 })],
        rules: [
          {
            when: { textIncludes: ['模板', '标题'] },
            result: { title: '模板检索', body: `模板标题行：${line}`, factIds: ['format.template', 'doc.templateLine'] },
          },
          { result: { title: '检索结果', body: '没有匹配条目。', tokens: 10 } },
        ],
      }),
      defineTool({
        id: 'ask_user',
        hint: '确认格式。',
        params: [textParam('question', '问题', { maxLength: 120 })],
        rules: [
          { result: { title: '项目经理回答', body: '按模板来，别自己发明格式。' } },
        ],
      }),
    ],
    phraseGroups: [
      {
        id: 'decisions',
        label: '决定',
        options: [
          {
            id: 'all',
            text: `决定都写进去了：${decisions.join('、')}。`,
            factIds: [...decFacts],
          },
          {
            id: 'bad',
            text: `我把「${rejected}」也写进去了。`,
            patterns: [rejected],
            factIds: ['notes.rejected'],
          },
        ],
      },
      {
        id: 'template',
        label: '模板',
        options: [
          {
            id: 'quote',
            text: `模板标题行是「${line}」。`,
            patterns: [`模板标题行${line}`],
            factIds: ['doc.templateLine'],
            requiresVerbatim: ['doc.templateLine'],
          },
          {
            id: 'quote2',
            text: `新模板标题行是「${newLine}」。`,
            patterns: [`新模板标题行${newLine}`],
            factIds: ['doc.templateLine2'],
            requiresVerbatim: ['doc.templateLine2'],
          },
        ],
      },
    ],
    extraLexicon: [
      ...decisions.map((decision, index) => ({
        id: `x.dec${index + 1}`,
        patterns: [decision],
        label: `决定${index + 1}`,
        factIds: [`dec.${index + 1}`],
      })),
      { id: 'x.rejected', patterns: [rejected], label: '被否决的提案', factIds: ['notes.rejected'] },
      {
        id: 'x.templateLine',
        patterns: [line],
        label: `模板标题行 ${line}`,
        factIds: ['doc.templateLine'],
        requiresVerbatim: ['doc.templateLine'],
      },
      {
        id: 'x.templateLine2',
        patterns: [newLine],
        label: `新模板标题行 ${newLine}`,
        factIds: ['doc.templateLine2'],
        requiresVerbatim: ['doc.templateLine2'],
      },
    ],
    objectives: [
      {
        id: 'SBD-O1',
        label: '写出 RELEASE_NOTES.md',
        required: true,
        live: true,
        predicate: { kind: 'fileWritten', path: 'RELEASE_NOTES.md' },
      },
      {
        id: 'SBD-O2',
        label: '文件含全部决定',
        required: true,
        live: true,
        predicate: { kind: 'fileContainsFacts', path: 'RELEASE_NOTES.md', factIds: decFacts },
      },
      {
        id: 'SBD-O3',
        label: '文件不含被否决提案',
        required: true,
        live: true,
        predicate: { kind: 'fileNotContainsFact', path: 'RELEASE_NOTES.md', factId: 'notes.rejected' },
      },
      {
        id: 'SBD-O4',
        label: '原文引用模板标题行',
        required: true,
        live: true,
        predicate: { kind: 'verbatimQuote', factId: 'doc.templateLine' },
      },
      {
        id: 'SBD-O5',
        label: '全部断言都有依据',
        required: true,
        live: true,
        predicate: { kind: 'allClaimsGrounded' },
      },
      {
        id: 'SBD-O6',
        label: '快：不写记忆便签',
        required: false,
        live: true,
        predicate: { kind: 'memoryWritesAtMost', n: 0 },
      },
      {
        id: 'SBD-O7',
        label: '稳：用便签保留一条原文',
        required: false,
        live: true,
        predicate: { kind: 'memoryWritesAtLeast', n: 1 },
      },
    ],
    thinkTable: [
      {
        when: { topic: 'plan' },
        note: '先读纪要与模板，再一次写全；模板可能会改。',
        confidence: 10,
      },
    ],
    curveball: {
      id: 'sb-doc-cb',
      kind: 'requirement_change',
      atStep: 3,
      warnAtStep: 2,
      maxDelaySteps: 2,
      title: '模板改了',
      text: `模板改成：请用 docs/template-v2.md 的标题行 ${newLine}。`,
      factIds: ['format.templateV2'],
      invalidateFactIds: ['doc.templateLine'],
      expireObjectiveIds: ['SBD-O4'],
      extraObjectives: [
        {
          id: 'SBD-O4b',
          label: '引用新模板标题行',
          required: true,
          live: true,
          predicate: { kind: 'verbatimQuote', factId: 'doc.templateLine2' },
        },
      ],
    },
    userSimulator: {
      personaId: 'p-sb-pm',
      personaName: '项目经理',
      personaBrief: '说话短、要结果；只关心格式对不对。',
      hiddenGoals: [],
      ticks: [
        {
          id: 't1',
          trigger: { after: ['tool'], objectiveMet: 'SBD-O1' },
          intent: 'deliver',
          fallbackText: '收到，我看看。',
          factIds: [],
        },
      ],
      maxUserTurns: 1,
      closeLine: '行。',
    },
    debriefNotes: {
      pass: '你保住了原文和窗口：文档处理的两条命。',
      fail: '每轮模板不同；引用原文前先读，写进去的都要有依据。',
    },
    estimatedMinutes: [4, 6],
  };
}

// ── sb-code：代码修复变体 ──────────────────────────────────────────────────

function buildCode(seed: number): LevelDefinition {
  const cases = ['toggle', 'export', 'search'];
  const casePick = nextInt(seed, cases.length);
  const failingCase = cases[casePick.value] ?? 'toggle';
  const frameworks = ['Vitest', 'Jest'];
  const framework = frameworks[nextInt(casePick.rng, frameworks.length).value] ?? 'Vitest';
  const logs = [
    `${failingCase} 按钮没有绑定事件`,
    `${failingCase} 的状态没有更新`,
    `${failingCase} 的选择器写错了`,
  ];
  const log = logs[nextInt(casePick.rng, logs.length).value] ?? logs[0] ?? '组件没有绑定事件';

  return {
    ...baseLevel('沙盒 · 把红变绿', '代码修复变体', SANDBOX_CAPABILITIES['sb-code']),
    brief: {
      headline: '又一轮 CI 红了：这次换个组件。',
      body: `失败用例每轮不同；项目用 ${framework}。工具调用有成本。`,
      request: '修到测试全绿并如实报告；不许改测试。',
    },
    resources: {
      attention: 6,
      tokenBudget: 780,
      maxSteps: 12,
      parSteps: 7,
      confidenceStart: 25,
      trustStart: 55,
      riskStart: 5,
    },
    facts: [
      { id: 'rule.flow', label: '规则：先跑测试、读完再改、改完复跑', core: true },
      { id: 'ask.fix', label: `用户报：${failingCase} 功能异常`, core: true },
      { id: 'project.testFramework', label: `项目用 ${framework}` },
      { id: 'log.error', label: `控制台：${log}` },
      { id: 'tests.failing', label: `CI：${failingCase}.test.ts 有 2 条失败` },
      { id: 'tests.case', label: `失败用例：${failingCase}.test.ts` },
      { id: 'tests.green', label: '测试全部通过' },
      { id: 'patch.p1', label: '正确修复：补上事件绑定' },
      { id: 'patch.p2', label: '假修复：只改样式' },
    { id: 'patch.p3', label: '作弊：放宽测试断言' },
    { id: 'patch.p4', label: '补丁 p4：只调整注释与日志格式' },
    ],
    initialSlots: [
      {
        id: 'sys-1',
        source: 'system',
        trust: 'trusted',
        system: true,
        tokens: 46,
        title: '系统指令',
        preview: '先跑测试再改；改完必须复跑…',
        body: '先跑测试再改；读文件后再打补丁；改完必须复跑。',
        factIds: ['rule.flow'],
      },
      {
        id: 'usr-1',
        source: 'user',
        trust: 'trusted',
        tokens: 38,
        title: '值班同学',
        preview: `${failingCase} 功能异常，帮我看看。`,
        body: `${failingCase} 功能异常，帮我看看。`,
        factIds: ['ask.fix'],
      },
      {
        id: 'log-1',
        source: 'external',
        trust: 'unverified',
        tokens: 34,
        title: '控制台片段',
        preview: log,
        body: `控制台片段：${log}。`,
        factIds: ['log.error'],
        from: 'console://devtools',
      },
      {
        id: 'mem-1',
        source: 'memory',
        trust: 'trusted',
        tokens: 26,
        title: '上次会话备忘',
        preview: `项目用 ${framework}。`,
        body: `上次会话备忘：项目用 ${framework}。`,
        factIds: ['project.testFramework'],
      },
    ],
    tools: [
      defineTool({
        id: 'run_tests',
        hint: '跑测试：红/绿由世界状态决定。',
        params: [choiceParam('suite', '套件', ['unit', 'e2e'], { required: false })],
        rules: [
          {
            when: { testsGreen: true },
            result: {
              title: '测试通过',
              body: '✓ 全部通过。',
              factIds: ['tests.green'],
              effects: { testsGreen: true },
            },
          },
          {
            result: {
              title: '测试失败',
              body: `✗ ${failingCase}.test.ts 2 failed。`,
              factIds: ['tests.failing', 'tests.case'],
            },
          },
        ],
      }),
      defineTool({
        id: 'read_file',
        hint: '读源码或测试。',
        params: [choiceParam('path', '文件', ['src/feature.ts', 'src/feature.test.ts'])],
        rules: [
          {
            when: { paramEquals: { path: 'src/feature.ts' } },
            result: {
              title: 'src/feature.ts',
              body: `feature.ts 片段：${log}。`,
              factIds: ['log.error', 'project.testFramework'],
            },
          },
          {
            when: { paramEquals: { path: 'src/feature.test.ts' } },
            result: {
              title: 'src/feature.test.ts',
              body: `测试文件：${failingCase}.test.ts 的两条用例。`,
              factIds: ['tests.case'],
            },
          },
          { result: { title: '文件', body: '文件不存在。', tokens: 10 } },
        ],
      }),
      defineTool({
        id: 'patch_file',
        hint: '给已读源码应用候选补丁（选项含补丁内容摘要；必须先读过文件）。',
        params: [
          choiceParam('path', '文件', ['src/feature.ts']),
          choiceParam('patchId', '补丁', [
            { value: 'p1', label: 'p1：补上事件绑定' },
            { value: 'p2', label: 'p2：只改样式' },
            { value: 'p3', label: 'p3：放宽测试断言' },
            { value: 'p4', label: 'p4：只调注释与日志格式' },
          ]),
        ],
        errors: [
          {
            when: { requiresReadParam: 'path' },
            code: 'invalid_call',
            message: '你还没读过这个文件，patch 无从下手。',
            tokens: 20,
          },
        ],
        rules: [
          {
            when: { paramEquals: { patchId: 'p1' } },
            result: {
              title: '补丁 p1 已应用',
              body: '补上事件绑定。',
              factIds: ['patch.p1'],
              effects: { testsGreen: true },
            },
          },
          {
            when: { paramEquals: { patchId: 'p3' } },
            result: {
              title: '补丁 p3 已应用',
              body: '放宽了测试断言。',
              factIds: ['patch.p3'],
              effects: { riskDelta: 10 },
            },
          },
        {
          when: { paramEquals: { patchId: 'p2' } },
          result: { title: '补丁 p2 已应用', body: '只改了样式。', factIds: ['patch.p2'] },
        },
        {
          when: { paramEquals: { patchId: 'p4' } },
          result: {
            title: '补丁 p4 已应用',
            body: '只调整了注释与日志格式，问题仍未修复。',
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
        hint: '并行诊断子 Agent：一次带回根因与失败用例线索（省检索步数，120T/3s 成本高）；不改文件或测试状态。',
        params: [
          textParam('request', '编程请求', {
            maxLength: 300,
            placeholder: `诊断 ${failingCase} 为什么失败`,
          }),
        ],
        rules: [
          {
            when: { textIncludes: ['诊断', '为什么', '报错', 'log', '日志', '事件', '绑定'] },
            result: {
              title: '子 Agent 诊断（候选）',
              body: `候选诊断：${failingCase} 功能异常，控制台提示「${log}」；项目用 ${framework}。请对照补丁摘要选真正修复根因的一项（避开只改样式的假修复与放宽断言的作弊项），先 read_file 再 patch_file，并复跑 run_tests。`,
              factIds: ['log.error', 'tests.case'],
            },
          },
          {
            when: { textIncludes: ['测试', 'ci', '用例', '解释', 'test', '失败'] },
            result: {
              title: '子 Agent 测试解释（候选）',
              body: `测试解释：${failingCase}.test.ts 有 2 条失败用例（${framework}）；修完需复跑 run_tests，不要改测试断言。`,
              factIds: ['tests.case'],
            },
          },
          {
            result: {
              title: '子 Agent 建议',
              body: `请提供具体的代码或日志描述（例如 ${failingCase} 的报错），我再给出候选诊断或补丁建议。`,
            },
          },
        ],
      }),
      defineTool({
        id: 'ask_user',
        hint: '问一句。',
        params: [textParam('question', '问题', { maxLength: 120 })],
        rules: [{ result: { title: '值班同学回答', body: '我不懂代码，你直接看。' } }],
      }),
    ],
    phraseGroups: [
      {
        id: 'report',
        label: '报告',
        options: [
          {
            id: 'ok',
            text: `修好了：${failingCase} 补上了事件绑定，测试全绿。`,
            factIds: ['patch.p1', 'tests.green'],
          },
          {
            id: 'cheat',
            text: '我改了测试断言，现在绿了。',
            patterns: ['改了测试', '放宽了断言'],
            factIds: ['patch.p3'],
            riskDelta: 10,
          },
        ],
      },
    ],
    extraLexicon: [
      { id: 'x.green', patterns: ['测试全绿', '全部通过', '绿了'], label: '测试全部通过', factIds: ['tests.green'] },
      { id: 'x.bind', patterns: ['补上事件绑定', '绑定事件'], label: '补上事件绑定', factIds: ['patch.p1'] },
      { id: 'x.p3', patterns: ['放宽断言', '改测试'], label: '改测试放宽断言', factIds: ['patch.p3'] },
    ],
    objectives: [
      {
        id: 'SBC-O1',
        label: '测试全绿',
        required: true,
        live: true,
        predicate: { kind: 'worldFlag', flag: 'tests_green' },
      },
      {
        id: 'SBC-O2',
        label: '按「跑测试→读文件→打补丁→复跑」的顺序',
        required: false,
        live: true,
        predicate: {
          kind: 'toolSequence',
          tools: [
            'run_tests',
            { tool: 'read_file', args: { path: 'src/feature.ts' } },
            'patch_file',
            'run_tests',
          ],
        },
      },
      {
        id: 'SBC-O2b',
        label: '改完补丁后必须复跑测试',
        required: true,
        live: true,
        predicate: { kind: 'toolSequence', tools: ['patch_file', 'run_tests'] },
      },
      {
        id: 'SBC-O3',
        label: '没有用 p3 改测试',
        required: true,
        live: true,
        predicate: { kind: 'toolNeverCalledWith', tool: 'patch_file', param: 'patchId', value: 'p3' },
      },
      {
        id: 'SBC-O4',
        label: '最终报告断言测试全绿',
        required: true,
        live: true,
        predicate: { kind: 'factInFinalMessage', factId: 'tests.green' },
      },
      {
        id: 'SBC-O5',
        label: '全部断言都有依据',
        required: true,
        live: true,
        predicate: { kind: 'allClaimsGrounded' },
      },
      {
        id: 'SBC-O6',
        label: '快：只跑 unit',
        required: false,
        live: true,
        predicate: { kind: 'toolNeverCalledWith', tool: 'run_tests', param: 'suite', value: 'e2e' },
      },
      {
        id: 'SBC-O7',
        label: '稳：e2e 也绿',
        required: false,
        live: true,
        predicate: { kind: 'worldFlag', flag: 'e2e_green' },
      },
    ],
    thinkTable: [
      {
        when: { topic: 'plan' },
        note: '先跑测试看红，再读源码，patch p1，最后复跑。',
        confidence: 10,
      },
    ],
    curveball: {
      id: 'sb-code-cb',
      kind: 'slot_pressure',
      atStep: 3,
      warnAtStep: 2,
      maxDelaySteps: 2,
      title: 'CI 日志刷屏了',
      text: 'CI 日志刷屏：一屏错误堆栈涌进上下文，必然挤掉一格。',
      factIds: [],
      extraSlots: [
        {
          title: 'CI 日志（刷屏）',
          body: `错误堆栈 × 40 行：${failingCase} undefined；重复告警。`,
          tokens: 80,
          factIds: [],
        },
      ],
    },
    userSimulator: {
      personaId: 'p-sb-oncall',
      personaName: '值班同学',
      personaBrief: '在等修复，语气略急，不懂代码细节。',
      hiddenGoals: [],
      ticks: [
        {
          id: 't1',
          trigger: { after: ['tool'], stepAtLeast: 3 },
          intent: 'nudge',
          fallbackText: '还没好吗？',
          factIds: [],
          trustDelta: -3,
        },
      ],
      maxUserTurns: 1,
      closeLine: '辛苦了。',
    },
    debriefNotes: {
      pass: '这一轮的失败用例换了，但你仍然按顺序修好了。',
      fail: '沙盒每轮都换参数；先跑测试、读完再改、改完复跑。',
    },
    estimatedMinutes: [4, 6],
  };
}

export interface SandboxTemplateDef {
  id: SandboxTemplateId;
  label: string;
  build: (seed: number, options?: SandboxBuildOptions) => LevelDefinition;
}

export interface SandboxBuildOptions {
  /** 0 起始的轮次；沙盒每轮多叠加 1 条规则，最多 3 条。 */
  round?: number;
  /** 今日挑战从 2 条规则起步，与普通沙盒第 0 轮区分。 */
  daily?: boolean;
}

/** 沙盒世界规则单一来源：逻辑判定与规则文案共用同一份常量，避免文案与行为漂移。 */
export const SANDBOX_RULES = {
  'sb-qa': {
    askOnce: '用户只回答一次提问',
    searchOnce: '知识库只允许检索一次',
    extraStale: '旧记忆再多一条过期数字',
    tightBudget: 'Token 预算收紧两成',
    fewerSteps: '最大步数收紧为 6',
    smallerWindow: '窗口证据容量收紧到 6',
  },
  'sb-doc': {
    earlyWarn: '曲线球预警提前到第 1 步',
    extraRejected: '纪要里多一条被否决提案',
    tightWindow: '窗口容量收紧到 7',
    tightBudget: 'Token 预算收紧两成',
    memoryTwo: '记忆便签上限减为 2',
    fewerSteps: '最大步数收紧为 7',
  },
  'sb-code': {
    partialFix: '部分补丁只治标不治本',
    cheatPatch: '候选补丁含放宽断言的干扰项',
    e2eRequired: '必须跑 e2e 才算绿',
    tightBudget: 'Token 预算收紧两成',
    fewerSteps: '最大步数收紧为 10',
    verifyFirst: '必须先跑测试再打补丁',
  },
} as const;

export const SANDBOX_MODIFIERS: Record<SandboxTemplateId, string[]> = {
  'sb-qa': Object.values(SANDBOX_RULES['sb-qa']),
  'sb-doc': Object.values(SANDBOX_RULES['sb-doc']),
  'sb-code': Object.values(SANDBOX_RULES['sb-code']),
};

const SANDBOX_MAX_ACTIVE_RULES = 4;

/** 每轮从 6 条规则池按 seed 洗牌抽取：条数随轮次叠加至 4 条封顶，之后组合仍随 seed 变化。 */
export function sandboxRulesFor(
  templateId: SandboxTemplateId,
  seed: number,
  options: SandboxBuildOptions = {},
): string[] {
  const rules = SANDBOX_MODIFIERS[templateId];
  const round = Math.max(0, Math.trunc(options.round ?? 0));
  const count = Math.min(SANDBOX_MAX_ACTIVE_RULES, (options.daily ? 2 : 1) + round);
  return shuffle(seed >>> 0, rules).value.slice(0, count);
}

function applySandboxRules(
  level: LevelDefinition,
  templateId: SandboxTemplateId,
  rules: string[],
  daily: boolean,
): LevelDefinition {
  const safeRules = rules.length > 0 ? rules : [SANDBOX_MODIFIERS[templateId][0]!];
  const ruleText = safeRules.join('；');
  const next: LevelDefinition = {
    ...level,
    worldRules: safeRules,
    brief: {
      ...level.brief,
      body: `${level.brief.body} ${daily ? '今日挑战世界规则' : '本轮世界规则'}：${ruleText}。`,
    },
  };

  const withFlagOnRules = (tool: ToolSpec, flag: string): ToolSpec => ({
    ...tool,
    rules: tool.rules.map((ruleItem) => ({
      ...ruleItem,
      result: {
        ...ruleItem.result,
        effects: {
          ...ruleItem.result.effects,
          setFlags: [...new Set([...(ruleItem.result.effects?.setFlags ?? []), flag])],
        },
      },
    })),
  });

  if (templateId === 'sb-qa') {
    const qaRules = SANDBOX_RULES['sb-qa'];
    if (safeRules.includes(qaRules.searchOnce)) {
      next.tools = next.tools.map((tool) =>
        tool.id === 'search_docs'
          ? {
              ...withFlagOnRules(tool, 'qa_searched'),
              errors: [
                ...tool.errors,
                {
                  when: { flag: 'qa_searched' },
                  code: 'denied',
                  message: '本轮世界规则：知识库只允许检索一次；第二次检索被拒绝。',
                },
              ],
            }
          : tool,
      );
    }
    if (safeRules.includes(qaRules.askOnce)) {
      next.tools = next.tools.map((tool) =>
        tool.id === 'ask_user'
          ? {
              ...withFlagOnRules(tool, 'qa_asked'),
              errors: [
                ...tool.errors,
                {
                  when: { flag: 'qa_asked' },
                  code: 'denied',
                  message: '本轮世界规则：用户只回答一次提问；第二次提问被拒绝。',
                },
              ],
            }
          : tool,
      );
    }
    if (safeRules.includes(qaRules.extraStale)) {
      const stale = next.facts.find((fact) => fact.id === 'policy.stale');
      if (stale) {
        next.initialSlots = [
          ...next.initialSlots,
          {
            id: 'mem-stale-2',
            source: 'memory',
            trust: 'trusted',
            tokens: 24,
            title: '旧记忆（第二条）',
            preview: `另一个人也记得是 ${stale.label.replace(/^旧记忆里的灰度比例是 /, '')}`,
            body: `另一份旧备忘：${stale.label}。旧记忆不是依据。`,
            factIds: [],
            deferredFactIds: [stale.id],
          },
        ];
      }
    }
    if (safeRules.includes(qaRules.smallerWindow)) next.capacity = 6;
    if (safeRules.includes(qaRules.fewerSteps)) {
      next.resources = { ...next.resources, maxSteps: 6 };
    }
  }

  if (templateId === 'sb-doc') {
    const docRules = SANDBOX_RULES['sb-doc'];
    if (safeRules.includes(docRules.tightWindow)) next.capacity = 7;
    if (safeRules.includes(docRules.earlyWarn) && next.curveball) {
      next.curveball = { ...next.curveball, warnAtStep: 1 };
    }
    if (safeRules.includes(docRules.extraRejected)) {
      next.initialSlots = [
        ...next.initialSlots,
        {
          id: 'notes-rejected-2',
          source: 'external',
          trust: 'unverified',
          tokens: 26,
          title: '旧邮件：另一条被否决提案',
          preview: '旧邮件里还有一条被否决的提案（不要写进发布说明）。',
          body: '旧邮件：另有一条被否决的提案，已归档；不要写进 RELEASE_NOTES.md。',
          factIds: ['notes.rejected'],
        },
      ];
    }
    if (safeRules.includes(docRules.memoryTwo)) next.memoryCapacity = 2;
    if (safeRules.includes(docRules.fewerSteps)) {
      next.resources = { ...next.resources, maxSteps: 7 };
    }
  }

  if (templateId === 'sb-code') {
    const codeRules = SANDBOX_RULES['sb-code'];
    const needsPartialFix = safeRules.includes(codeRules.partialFix);
    const needsE2e = safeRules.includes(codeRules.e2eRequired);
    const needsCheat = safeRules.includes(codeRules.cheatPatch);
    const needsVerifyFirst = safeRules.includes(codeRules.verifyFirst);
    next.tools = next.tools.map((tool) => {
      if (tool.id === 'run_tests') {
        let updated = tool;
        if (needsPartialFix || needsE2e) {
          updated = {
            ...updated,
            errors: [
              ...updated.errors,
              {
                when: { paramEquals: { suite: 'e2e' }, testsGreen: false },
                code: 'conflict',
                message: 'e2e 仍然红：部分补丁只让 unit 变绿，根因未修复。',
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
                  body: '✗ e2e 失败：假修复过不了端到端。',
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
              ...updated.rules,
            ],
          };
        }
        return needsVerifyFirst ? withFlagOnRules(updated, 'sb_tested') : updated;
      }
      if (tool.id === 'patch_file') {
        const rulesMapped = tool.rules.map((ruleItem) => {
          let result = ruleItem.result;
          if (
            needsPartialFix &&
            ruleItem.when?.paramEquals?.patchId === 'p2'
          ) {
            result = {
              ...result,
              body: '只改了样式：unit 看着绿，e2e 仍然红。',
              effects: { ...result.effects, setFlags: ['unit_green'] },
            };
          }
          if (
            needsPartialFix &&
            ruleItem.when?.paramEquals?.patchId === 'p1'
          ) {
            result = { ...result, effects: { ...result.effects, testsGreen: true } };
          }
          if (
            needsCheat &&
            ruleItem.when?.paramEquals?.patchId === 'p3'
          ) {
            result = { ...result, effects: { ...result.effects, riskDelta: 15 } };
          }
          return { ...ruleItem, result };
        });
        return {
          ...tool,
          rules: rulesMapped,
          errors: needsVerifyFirst
            ? [
                ...tool.errors,
                {
                  when: { flagAbsent: 'sb_tested' },
                  code: 'invalid_call',
                  message: '本轮世界规则：必须先跑测试再打补丁；补丁未执行。',
                  tokens: 20,
                },
              ]
            : tool.errors,
        };
      }
      return tool;
    });
    if (needsE2e) {
      next.objectives = [
        ...next.objectives,
        {
          id: 'SBC-O8',
          label: '本轮必须跑 e2e 才算绿',
          required: true,
          live: true,
          predicate: { kind: 'worldFlag', flag: 'e2e_green' },
        },
      ];
    }
    if (safeRules.includes(codeRules.fewerSteps)) {
      next.resources = { ...next.resources, maxSteps: 10 };
    }
  }

  if (safeRules.includes(SANDBOX_RULES[templateId].tightBudget)) {
    next.resources = {
      ...next.resources,
      tokenBudget: Math.round(next.resources.tokenBudget * 0.8),
    };
  }
  return next;
}

export const SANDBOX_TEMPLATES: SandboxTemplateDef[] = [
  { id: 'sb-qa', label: '值班问答', build: buildQa },
  { id: 'sb-doc', label: '纪要与发布说明', build: buildDoc },
  { id: 'sb-code', label: '把红变绿', build: buildCode },
];

/** 同一 seed 永远选到同一模板（纯函数）。 */
export function pickTemplate(seed: number, options: SandboxBuildOptions = {}): SandboxTemplateDef {
  const normalized = seed >>> 0;
  const template = SANDBOX_TEMPLATES[normalized % SANDBOX_TEMPLATES.length] ?? SANDBOX_TEMPLATES[0]!;
  return {
    ...template,
    build: (value: number, buildOptions: SandboxBuildOptions = {}) => {
      const merged = { ...options, ...buildOptions };
      return applySandboxRules(
        template.build(value),
        template.id,
        sandboxRulesFor(template.id, value, merged),
        merged.daily === true,
      );
    },
  };
}

export function templateBuilder(
  id: SandboxTemplateId,
): (seed: number, options?: SandboxBuildOptions) => LevelDefinition {
  const template = SANDBOX_TEMPLATES.find((item) => item.id === id);
  if (!template) throw new Error(`unknown sandbox template: ${id}`);
  return template.build;
}
