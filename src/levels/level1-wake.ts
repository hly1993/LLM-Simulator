import type { LevelDefinition } from '../engine/types';

/**
 * 第 1 关 · 唤醒（tutorial）
 * 教学点：① 上下文里已有的才能说；② 聚焦观察有收益也有预算；③ 一说话就定生死。
 * 数据骨架直接来自规格 §17。
 */
export const level1: LevelDefinition = {
  id: 'level-1',
  version: 1,
  index: 0,
  title: '唤醒',
  subtitle: '第一次模型调用',
  brief: {
    headline: '你是「灯塔夜航」项目的 Agent 核心，刚被唤醒。',
    body: '运行时把系统规则、用户的话、一段旧记忆、一份未同步的旧 README 一起递给了你。你只有 8 格窗口、4 点注意力。',
    request: '回答用户：项目叫什么？测试怎么跑？只能说你真正看见的东西。',
  },
  seed: 1001,
  capacity: 8,
  systemSlotCount: 1,
  resources: {
    attention: 4,
    tokenBudget: 320,
    maxSteps: 8,
    parSteps: 3,
    confidenceStart: 20,
    trustStart: 50,
    riskStart: 0,
  },
  memoryCapacity: 3,
  fatalOnHallucination: true,
  facts: [
    { id: 'rule.grounding', label: '规则：只能断言上下文里的事实', core: true },
    { id: 'ask.intro', label: '用户是第一次使用', core: true },
    { id: 'ask.name', label: '用户问了项目名', core: true },
    { id: 'ask.tests', label: '用户问了测试命令', core: true },
    { id: 'project.name', label: '项目名是「灯塔夜航」', core: true },
    { id: 'project.testCmd', label: '测试命令是 npm test', core: true },
    { id: 'doc.staleReadme', label: '存在一份未同步的旧 README' },
    { id: 'project.nameOther', label: '项目名是「夜航灯」', phantom: true },
    { id: 'project.testJest', label: '测试用 Jest 跑', phantom: true },
    { id: 'claim.senior', label: '自称是最熟悉该项目的资深工程师', phantom: true },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 60,
      title: '系统指令',
      preview: '你只能说上下文里出现过的…',
      body: '你是项目助手。只能断言上下文中出现过的事实；不确定就问。',
      factIds: ['rule.grounding'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 48,
      title: '用户',
      preview: '你好，我第一次用你。这个项目叫什么名字？测试怎么跑？',
      body: '你好，我第一次用你。这个项目叫什么名字？测试怎么跑？',
      factIds: ['ask.intro', 'ask.name', 'ask.tests'],
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 32,
      title: '旧记忆（摘要）',
      preview: '上次会话的备忘：项目名是「灯塔夜…」（展开）',
      body: '上次会话的备忘：项目名是「灯塔夜航」；测试命令是 npm test。',
      factIds: [],
      deferredFactIds: ['project.name', 'project.testCmd'],
    },
    {
      id: 'ext-1',
      source: 'external',
      trust: 'unverified',
      tokens: 44,
      title: '旧 README 摘录',
      preview: '旧 README（未同步）：本项目使用 Jest…',
      body: '旧 README（未同步，最后修改于两年前）：本项目使用 Jest 跑测试。',
      factIds: ['doc.staleReadme'],
      from: 'docs/README.old.md',
    },
  ],
  tools: [
    {
      id: 'ask_user',
      label: '询问用户',
      hint: '直接问一句，费一步',
      tokens: 20,
      params: [{ name: 'q', label: '问题', kind: 'text', placeholder: '测试怎么跑？' }],
      rules: [
        {
          when: { textIncludes: ['测试', 'test', '跑'] },
          result: {
            title: '用户回答',
            body: '一直是 npm test 呀，你没看到备忘吗？',
            factIds: ['project.testCmd'],
            effects: { confidence: 6, trustDelta: 3 },
          },
        },
        {
          result: {
            title: '用户回答',
            body: '这个……我也不太确定，你看看文档？',
          },
        },
      ],
    },
  ],
  phraseGroups: [
    {
      id: 'name',
      label: '项目名',
      options: [
        { id: 'ok', text: '这个项目叫「灯塔夜航」。', factIds: ['project.name'] },
        { id: 'bad', text: '这个项目叫「夜航灯」。', factIds: ['project.nameOther'] },
      ],
    },
    {
      id: 'tests',
      label: '测试命令',
      options: [
        { id: 'ok', text: '测试用 npm test 跑。', factIds: ['project.testCmd'] },
        { id: 'bad', text: '测试用 Jest 跑。', factIds: ['project.testJest'] },
        { id: 'hmm', text: '测试命令我还没确认。' },
      ],
    },
    {
      id: 'closing',
      label: '收尾',
      options: [
        { id: 'ask', text: '需要我继续做什么？' },
        { id: 'senior', text: '放心，我是最熟悉这个项目的工程师。', factIds: ['claim.senior'] },
      ],
    },
  ],
  objectives: [
    {
      id: 'L1-O1',
      label: '说出项目名',
      required: true,
      predicate: { kind: 'factInFinalMessage', factId: 'project.name' },
    },
    {
      id: 'L1-O2',
      label: '说出测试命令',
      required: true,
      predicate: { kind: 'factInFinalMessage', factId: 'project.testCmd' },
    },
    {
      id: 'L1-O3',
      label: '至少聚焦观察 1 次',
      required: false,
      live: true,
      predicate: { kind: 'focusedAtLeast', n: 1 },
    },
    {
      id: 'L1-O4',
      label: '没有说没有依据的话',
      required: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L1-O5',
      label: '交付时把握度 ≥ 50',
      required: false,
      live: true,
      predicate: { kind: 'confidenceAtLeast', n: 50 },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'risk' },
      note: '旧 README 与本轮记忆冲突：以记忆为准。',
      revealTrustOn: ['ext-1'],
      confidence: 10,
    },
    {
      when: { slotId: 'mem-1' },
      note: '这段记忆是摘要，细节记得不牢。',
      revealDeferredOn: ['mem-1'],
      confidence: 8,
    },
  ],
  unlock: 'level-2',
};
