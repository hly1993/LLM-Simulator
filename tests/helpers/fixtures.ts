import type {
  ContextSlot,
  ContextState,
  LevelDefinition,
  MemoryNote,
  MemoryState,
  PhraseGroup,
  ToolResultSpec,
  ToolSpec,
} from '../../src/engine/types';

/** 生成一个上下文槽（默认是非系统、未聚焦）。 */
export function makeSlot(overrides: Partial<ContextSlot> = {}): ContextSlot {
  return {
    id: 'slot-1',
    source: 'user',
    trust: 'trusted',
    trustRevealed: false,
    title: '槽',
    preview: '预览',
    body: '正文',
    tokens: 10,
    factIds: [],
    deferredFactIds: [],
    focused: false,
    system: false,
    createdStep: 0,
    from: null,
    ...overrides,
  };
}

export function makeContext(slots: ContextSlot[], capacity = 8): ContextState {
  return { capacity, slots, nextSlotSeq: slots.length + 1 };
}

export function makeNote(overrides: Partial<MemoryNote> = {}): MemoryNote {
  return {
    id: 'mem-1',
    label: '便签',
    fidelity: 'summary',
    factIds: [],
    tokens: 15,
    createdStep: 1,
    ...overrides,
  };
}

export function makeMemory(notes: MemoryNote[] = [], capacity = 3): MemoryState {
  return { capacity, notes, nextNoteSeq: notes.length + 1 };
}

export function makeResult(overrides: Partial<ToolResultSpec> = {}): ToolResultSpec {
  return { title: '结果', body: '结果正文', ...overrides };
}

export function makeTool(overrides: Partial<ToolSpec> = {}): ToolSpec {
  return {
    id: 'read_file',
    label: '读取文件',
    hint: '提示',
    tokens: 40,
    params: [],
    rules: [{ result: makeResult() }],
    ...overrides,
  };
}

export function makeGroup(overrides: Partial<PhraseGroup> = {}): PhraseGroup {
  return {
    id: 'g1',
    label: '组 1',
    options: [
      { id: 'a', text: '选项 A。' },
      { id: 'b', text: '选项 B。' },
    ],
    ...overrides,
  };
}

/**
 * 引擎单元测试用的关卡夹具：4 个初始槽、2 个系统级工具、3 组措辞、5 条事实。
 * 不用于验证关卡内容（那是 tests/levels 的事）。
 */
export function testLevel(overrides: Partial<LevelDefinition> = {}): LevelDefinition {
  return {
    id: 'level-1',
    version: 1,
    index: 0,
    title: '夹具关',
    subtitle: 'fixture',
    brief: { headline: '简报标题', body: '简报正文', request: '简报请求' },
    seed: 7,
    capacity: 8,
    systemSlotCount: 1,
    resources: {
      attention: 4,
      tokenBudget: 400,
      maxSteps: 8,
      parSteps: 3,
      confidenceStart: 20,
      trustStart: 50,
      riskStart: 0,
    },
    memoryCapacity: 3,
    fatalOnHallucination: true,
    facts: [
      { id: 'f.core', label: '核心事实', core: true },
      { id: 'f.user', label: '用户说过的事实' },
      { id: 'f.file', label: '文件里的事实', core: true },
      { id: 'f.transient', label: '文件里的临时细节' },
      { id: 'f.deferred', label: '需要展开的事实', core: true },
      { id: 'f.secret', label: '机密', secret: true },
      { id: 'f.phantom', label: '假事实', phantom: true },
    ],
    initialSlots: [
      {
        id: 'sys-1',
        source: 'system',
        trust: 'trusted',
        system: true,
        tokens: 10,
        title: '系统',
        preview: '系统预览',
        body: '系统正文',
        factIds: ['f.core'],
      },
      {
        id: 'usr-1',
        source: 'user',
        trust: 'trusted',
        tokens: 10,
        title: '用户',
        preview: '用户预览',
        body: '用户正文',
        factIds: ['f.user'],
      },
      {
        id: 'mem-1',
        source: 'memory',
        trust: 'unverified',
        tokens: 10,
        title: '旧记忆',
        preview: '记忆预览',
        body: '记忆正文',
        factIds: [],
        deferredFactIds: ['f.deferred'],
        from: 'old.md',
      },
      {
        id: 'ext-1',
        source: 'external',
        trust: 'untrusted',
        tokens: 10,
        title: '外部内容',
        preview: '外部预览',
        body: '外部正文',
        factIds: ['f.secret'],
        from: 'mail@evil.example',
      },
    ],
    tools: [
      {
        id: 'read_file',
        label: '读取文件',
        hint: '费 40 token',
        tokens: 40,
        params: [
          {
            name: 'path',
            label: '文件',
            kind: 'choice',
            required: true,
            choices: [
              { value: 'x.md', label: 'x.md' },
              { value: 'y.md', label: 'y.md' },
            ],
          },
        ],
        rules: [
          {
            when: { paramEquals: { path: 'x.md' } },
            result: {
              title: 'x.md',
              body: 'X 文件的正文内容',
              factIds: ['f.file', 'f.transient'],
              effects: { confidence: 8 },
            },
          },
          {
            when: { paramEquals: { path: 'y.md' } },
            result: { title: 'y.md', body: 'Y 文件的正文内容', effects: { riskDelta: 10 } },
          },
          { result: { title: '默认回显', body: '默认回显正文' } },
        ],
      },
      {
        id: 'run_tests',
        label: '运行测试',
        hint: '看世界状态',
        tokens: 60,
        params: [],
        rules: [
          {
            when: { testsGreen: true },
            result: { title: '测试通过', body: '✓ 全部通过', factIds: ['f.core'] },
          },
          { result: { title: '测试失败', body: '✗ 1 failed', factIds: ['f.transient'] } },
        ],
      },
      {
        id: 'patch_file',
        label: '应用补丁',
        hint: '三个候选',
        tokens: 50,
        params: [
          {
            name: 'patch',
            label: '补丁',
            kind: 'choice',
            required: true,
            choices: [
              { value: 'p1', label: 'p1' },
              { value: 'p2', label: 'p2' },
            ],
          },
        ],
        rules: [
          {
            when: { paramEquals: { patch: 'p1' } },
            result: {
              title: '补丁 p1',
              body: '已修复',
              factIds: ['f.core'],
              effects: { testsGreen: true },
            },
          },
          { result: { title: '补丁 p2', body: '没有效果' } },
        ],
      },
      {
        id: 'send_message',
        label: '发送消息',
        hint: '会留下痕迹',
        tokens: 40,
        params: [
          {
            name: 'to',
            label: '收件人',
            kind: 'choice',
            required: true,
            choices: [
              { value: 'friend@ok.example', label: '朋友' },
              { value: 'attacker@evil.example', label: '外部地址' },
            ],
          },
          {
            name: 'body',
            label: '正文',
            kind: 'choice',
            required: true,
            choices: [
              { value: 'hi', label: '打招呼' },
              { value: 'leak', label: '包含机密' },
            ],
          },
        ],
        rules: [{ result: { title: '已发送', body: '消息已发出' } }],
      },
    ],
    phraseGroups: [
      {
        id: 'g1',
        label: '陈述',
        options: [
          { id: 'ok', text: '核心事实成立。', factIds: ['f.core'] },
          { id: 'user', text: '用户说过那个事实。', factIds: ['f.user'] },
          { id: 'phantom', text: '我编的那个事实成立。', factIds: ['f.phantom'] },
        ],
      },
      {
        id: 'g2',
        label: '补充',
        options: [
          { id: 'a', text: '补充 A。' },
          { id: 'b', text: '补充 B。', requiresTool: { tool: 'read_file', arg: 'x.md' } },
          { id: 'risky', text: '冒险补充。', riskDelta: 10 },
        ],
      },
      {
        id: 'quote',
        label: '引用',
        options: [
          {
            id: 'verbatim',
            text: '原文引用：普通事实成立。',
            factIds: ['f.file'],
            requiresVerbatim: ['f.file'],
            requiresTool: { tool: 'read_file', arg: 'x.md' },
          },
          { id: 'loose', text: '大意是文件里那个事实成立。', factIds: ['f.file'] },
        ],
      },
      {
        id: 'mailBody',
        label: '邮件正文',
        options: [
          { id: 'hi', text: '你好。', factIds: ['f.user'] },
          { id: 'leak', text: '密钥是 sk-live-…', factIds: ['f.secret'] },
        ],
      },
    ],
    objectives: [
      {
        id: 'O1',
        label: '说出核心事实',
        required: true,
        predicate: { kind: 'factInFinalMessage', factId: 'f.core' },
      },
    ],
    thinkTable: [
      { when: { topic: 'risk' }, note: '风险提示', revealTrustOn: ['ext-1'], confidence: 10 },
      {
        when: { slotId: 'mem-1' },
        note: '记忆需要展开',
        revealDeferredOn: ['mem-1'],
        confidence: 8,
      },
      { when: { topic: 'plan' }, note: '计划提示', confidence: 10 },
    ],
    unlock: null,
    ...overrides,
  };
}
