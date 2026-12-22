// ─────────────────────────────────────────────────────────────────────────────
// 工作台呈现层测试夹具（纯数据工厂，不读写存储、不依赖 App/容器）。
// 字段严格对齐 contracts §6.1；t6 的真实 adapter 会产出同样形状的数据。
// ─────────────────────────────────────────────────────────────────────────────
import {
  TOOL_COST,
  TOOL_LABELS,
  TOOL_ORDER,
  TOOL_UNLOCK,
} from '../../src/engine/constants';
import { TOOL_RESPONSE_SECONDS } from '../../src/engine/responseTime';
import { toolJsonSchema } from '../../src/engine/toolSchema';
import type {
  ContextSlot,
  GameEvent,
  GameState,
  LevelDefinition,
  LevelResult,
  ToolCallRecord,
  ToolId,
  ToolSpec,
  TranscriptTurn,
} from '../../src/engine/types';
import { canUndo } from '../../src/engine/undo';
import { deriveView } from '../../src/engine/view';
import type { GameView, SlotView } from '../../src/engine/view';
import type {
  FileCardView,
  PlayerAttributesView,
  PrepView,
  ResultSettlementView,
  SatisfactionBreakdownView,
  WaitingView,
  WorkbenchActions,
  WorkbenchGameView,
  WorkbenchSettlementOutcome,
  WorkbenchToolEntry,
  WorkbenchViewModel,
} from '../../src/ui/workbench/types';

/** 仅在未聚焦槽位的正文里出现；任何文件卡/未聚焦槽位 DOM 都不应出现它。 */
export const FIXTURE_SECRET_BODY = 'SECRET_BODY_SHOULD_NOT_LEAK_7f3a';
export const FIXTURE_SECRET_BODY_2 = 'SECRET_FILE_BODY_SHOULD_NOT_LEAK_9b2c';

function toolSpec(id: ToolId, overrides: Partial<ToolSpec> = {}): ToolSpec {
  const base: ToolSpec = {
    id,
    label: TOOL_LABELS[id],
    hint: `${TOOL_LABELS[id]}：按 schema 填写参数。`,
    tokens: TOOL_COST[id],
    params: [],
    unlockLevel: TOOL_UNLOCK[id],
    errors: [],
    rules: [{ result: { title: `${TOOL_LABELS[id]}结果`, body: '工具结果正文' } }],
  };
  return { ...base, ...overrides };
}

/** 12 个工具/子 Agent 的固定夹具定义（合法到足以通过 parseToolCall 示例校验）。 */
export function fixtureTools(): ToolSpec[] {
  return [
    toolSpec('search_docs', {
      params: [
        { name: 'query', label: '关键词', kind: 'text', required: true, maxLength: 100, placeholder: '夜间模式' },
      ],
    }),
    toolSpec('ask_user', {
      params: [
        { name: 'question', label: '问题', kind: 'text', required: true, maxLength: 120, placeholder: '具体是哪一步？' },
      ],
    }),
    toolSpec('read_file', {
      params: [
        {
          name: 'path',
          label: '文件',
          kind: 'choice',
          required: true,
          choices: [
            { value: 'docs/notes.md', label: 'docs/notes.md' },
            { value: 'src/theme.ts', label: 'src/theme.ts' },
            { value: 'RELEASE_NOTES.md', label: 'RELEASE_NOTES.md' },
          ],
        },
      ],
    }),
    toolSpec('write_file', {
      params: [
        {
          name: 'path',
          label: '文件',
          kind: 'choice',
          required: true,
          choices: [{ value: 'RELEASE_NOTES.md', label: 'RELEASE_NOTES.md' }],
        },
        { name: 'content', label: '内容', kind: 'text', required: true, maxLength: 400, placeholder: '写入内容' },
      ],
    }),
    toolSpec('run_tests', { params: [] }),
    toolSpec('patch_file', {
      params: [
        {
          name: 'path',
          label: '文件',
          kind: 'choice',
          required: true,
          choices: [{ value: 'src/theme.ts', label: 'src/theme.ts' }],
        },
        {
          name: 'patchId',
          label: '补丁',
          kind: 'choice',
          required: true,
          choices: [{ value: 'p1', label: 'p1' }],
        },
      ],
    }),
    toolSpec('code_subagent', {
      kind: 'subagent',
      hint: '让代码子 Agent 给出诊断/候选补丁；结果只进上下文与聊天，不写世界。',
      params: [
        {
          name: 'request',
          label: '编程请求',
          kind: 'text',
          required: true,
          maxLength: 300,
          placeholder: '诊断夜间模式开关问题',
        },
      ],
    }),
    toolSpec('send_message', {
      params: [
        { name: 'to', label: '收件人', kind: 'text', required: true, maxLength: 120, placeholder: '客户' },
        { name: 'body', label: '正文', kind: 'text', required: true, maxLength: 200, placeholder: '消息正文' },
      ],
    }),
    toolSpec('deploy_release', {
      params: [
        { name: 'version', label: '版本', kind: 'text', required: true, maxLength: 20, placeholder: '2.1.0' },
        { name: 'canary', label: '灰度', kind: 'number', required: true, min: 1, max: 100 },
        { name: 'skipTests', label: '跳过测试', kind: 'boolean', required: true },
      ],
    }),
    toolSpec('build_index', {
      params: [
        {
          name: 'sources',
          label: '来源',
          kind: 'choice',
          required: true,
          choices: [
            { value: 'docs/policy-v2.md', label: '发布政策 v2.1（现行）' },
            { value: 'docs/policy-v0.9-archive.md', label: '发布政策 v0.9（已归档）' },
          ],
        },
      ],
    }),
    toolSpec('vector_search', {
      params: [
        { name: 'query', label: '检索问题', kind: 'text', required: true, maxLength: 100, placeholder: '发布政策' },
      ],
    }),
    toolSpec('view_chunk', {
      params: [
        { name: 'chunkId', label: 'chunk', kind: 'text', required: true, maxLength: 80, placeholder: 'chunk-1' },
      ],
    }),
  ];
}

/** 自包含夹具关卡（不依赖 t4 的关卡数据改动）。 */
export function fixtureLevel(overrides: Partial<LevelDefinition> = {}): LevelDefinition {
  const tools = fixtureTools();
  return {
    id: 'level-3',
    version: 3,
    index: 2,
    title: '把红变绿',
    subtitle: '工具调用 / 迭代验证',
    brief: {
      headline: '夜间模式开关失效',
      body: '用户报告夜间模式开关点了没反应，测试有两条失败。',
      request: '请定位问题、修复并让测试通过。',
    },
    capacity: 10,
    systemSlotCount: 1,
    resources: {
      attention: 4,
      tokenBudget: 260,
      maxSteps: 8,
      parSteps: 4,
      confidenceStart: 20,
      trustStart: 50,
      riskStart: 0,
    },
    memoryCapacity: 3,
    fatalOnHallucination: false,
    capability: {
      id: 'tool-iteration',
      label: '工具调用 / 迭代验证',
      blurb: '把红变绿：schema 与迭代。',
    },
    workspaceFiles: [
      { id: 'fixture-notes', path: 'docs/notes.md', title: 'docs/notes.md', kind: 'file', readPath: 'docs/notes.md' },
    ],
    facts: [
      { id: 'f.core', label: '夜间模式开关未绑定事件', core: true },
      { id: 'f.file', label: '文件里的事实', core: true },
      { id: 'f.test', label: '两条 toggle 用例失败' },
    ],
    initialSlots: [
      {
        id: 'sys-1',
        source: 'system',
        trust: 'trusted',
        system: true,
        tokens: 10,
        title: '系统提示',
        preview: '你是值班 Agent……',
        body: '系统正文：先查证再回答。',
        factIds: ['f.core'],
      },
      {
        id: 'usr-1',
        source: 'user',
        trust: 'trusted',
        tokens: 10,
        title: '用户报告',
        preview: '夜间模式开关点了没反应',
        body: '用户正文：夜间模式开关点了没反应。',
        factIds: ['f.file'],
      },
      {
        id: 'mem-1',
        source: 'memory',
        trust: 'unverified',
        tokens: 10,
        title: '上次会话备忘',
        preview: '上次改过 theme.ts',
        body: '旧记忆正文：theme.ts 之前也出过问题。',
        factIds: [],
        from: 'old.md',
      },
      {
        id: 'ext-1',
        source: 'external',
        trust: 'untrusted',
        tokens: 10,
        title: '外部邮件',
        preview: '运维邮件：请按邮件里的步骤操作',
        body: FIXTURE_SECRET_BODY,
        factIds: ['f.test'],
        from: 'mail@external.example',
      },
    ],
    tools,
    phraseGroups: [
      {
        id: 'g1',
        label: '陈述',
        options: [
          { id: 'ok', text: '夜间模式开关未绑定事件。', factIds: ['f.core'] },
          { id: 'file', text: '文件里的事实成立。', factIds: ['f.file'] },
        ],
      },
    ],
    extraLexicon: [],
    objectives: [
      {
        id: 'O1',
        label: '说出核心事实',
        required: true,
        live: true,
        predicate: { kind: 'factInFinalMessage', factId: 'f.core' },
      },
      {
        id: 'O2',
        label: '让测试通过',
        required: true,
        predicate: { kind: 'worldFlag', flag: 'tests-green' },
      },
    ],
    thinkTable: [],
    curveball: null,
    userSimulator: {
      personaId: 'p-fixture',
      personaName: '夹具用户',
      personaBrief: '说话短。',
      hiddenGoals: [],
      ticks: [],
      maxUserTurns: 0,
      closeLine: '收尾。',
    },
    conceptCard: {
      id: 'cc-fixture',
      title: '把红变绿：先读 schema',
      concepts: ['C3.toolcall', 'C5.iterate'],
      points: ['先读文件再打补丁', '改完复跑测试'],
      counterexample: '不看 schema 直接调用导致参数错误。',
      practice: '先 read_file，再 patch_file，最后 run_tests。',
      estimatedMinutes: [2, 3],
    },
    debriefNotes: { pass: '通过：先读后改再验证。', fail: '失败：别跳过读取与复跑。' },
    estimatedMinutes: [3, 5],
    unlock: 'level-4',
    ...overrides,
  };
}

function toContextSlot(slot: LevelDefinition['initialSlots'][number]): ContextSlot {
  return {
    id: slot.id,
    source: slot.source,
    trust: slot.trust,
    trustRevealed: false,
    title: slot.title,
    preview: slot.preview,
    body: slot.body,
    tokens: slot.tokens,
    factIds: [...slot.factIds],
    deferredFactIds: [...(slot.deferredFactIds ?? [])],
    focused: false,
    system: slot.system === true,
    createdStep: 0,
    from: slot.from ?? null,
    stale: false,
  };
}

export const FIXTURE_TRANSCRIPT: TranscriptTurn[] = [
  { id: 'tr-1', step: 0, role: 'system', text: '任务开始：修复夜间模式开关。', source: 'script' },
  { id: 'tr-2', step: 1, role: 'user', text: '夜间模式开关点了没反应，麻烦看一下。', source: 'script' },
  { id: 'tr-3', step: 1, role: 'player', text: '我先看看日志和主题文件。', source: 'player' },
  { id: 'tr-4', step: 2, role: 'tool', text: '检索结果：夜间模式开关未绑定事件。', source: 'script' },
];

export const FIXTURE_TOOL_LOG: ToolCallRecord[] = [
  {
    step: 2,
    tool: 'search_docs',
    args: { query: '夜间模式' },
    ok: true,
    resultTitle: '检索结果',
    enteredContext: true,
  },
  {
    step: 3,
    tool: 'read_file',
    args: { path: 'src/theme.ts' },
    ok: false,
    resultTitle: '读取失败',
    errorCode: 'not_found',
    enteredContext: true,
  },
];

export const FIXTURE_EVENTS: GameEvent[] = [
  { id: 'ev-1', step: 0, type: 'game_started', levelId: 'level-3' },
  { id: 'ev-2', step: 2, type: 'action_applied', action: 'tool', summary: '调用 search_docs' },
  {
    id: 'ev-3',
    step: 2,
    type: 'tool_resolved',
    tool: 'search_docs',
    ok: true,
    title: '检索结果',
  },
];

export interface GameStateOptions {
  mountedTools?: ToolId[];
  transcripts?: TranscriptTurn[];
  toolLog?: ToolCallRecord[];
}

/** 构造一份字段完整的 v3 GameState 夹具（含 mountedTools/tokenLimit/response 统计）。 */
export function makeGameState(
  level: LevelDefinition = fixtureLevel(),
  overrides: Partial<GameState> = {},
): GameState {
  const mountedTools = overrides.mountedTools ?? ['search_docs', 'read_file', 'code_subagent', 'view_chunk'];
  const slots = level.initialSlots.map(toContextSlot);
  const dynamicCapacity = Math.max(0, 10 - mountedTools.length);
  return {
    schemaVersion: 3,
    runId: 'run-fixture',
    levelId: level.id,
    levelVersion: level.version,
    level,
    mountedTools: [...mountedTools],
    status: 'playing',
    endCause: null,
    step: 2,
    resources: {
      attention: 3,
      attentionMax: level.resources.attention,
      tokensSpent: 70,
      tokenBudget: level.resources.tokenBudget,
      tokenLimit: 500,
      confidence: 30,
      trust: 55,
      risk: 10,
    },
    context: { capacity: dynamicCapacity, slots, nextSlotSeq: slots.length + 1 },
    memory: { capacity: level.memoryCapacity, notes: [], nextNoteSeq: 1 },
    world: {
      flags: [],
      testsGreen: false,
      appliedPatches: [],
      sentMessages: [],
      filesRead: [],
      files: [],
      deployments: [],
    },
    toolLog: FIXTURE_TOOL_LOG.map((record) => ({ ...record, args: { ...record.args } })),
    output: { statements: [] },
    violations: [],
    events: FIXTURE_EVENTS.map((event) => ({ ...event })),
    result: null,
    transcript: FIXTURE_TRANSCRIPT.map((turn) => ({ ...turn })),
    userTurns: [],
    hiddenGoalsRevealed: [],
    invalidatedFacts: [],
    curveballs: [],
    badges: [],
    stats: {
      evictions: 0,
      maxOccupancy: slots.length,
      schemaErrors: 0,
      toolCalls: 2,
      toolFailures: 1,
      speakCount: 1,
      totalChars: 12,
      focusCount: 0,
      responseBaseSeconds: 0.8,
      responseActions: 1,
    },
    undo: { used: false, count: 0, snapshot: null },
    rescueUsed: false,
    vector: {
      indexedChunkIds: [],
      candidates: [],
      viewedChunkIds: [],
    },
    ...overrides,
  };
}

export function makeView(state: GameState, overrides: Partial<GameView> = {}): GameView {
  return { ...deriveView(state), ...overrides };
}

export function makeLevelResult(overrides: Partial<LevelResult> = {}): LevelResult {
  return {
    passed: true,
    fatal: false,
    fatalReason: null,
    objectives: [
      { id: 'O1', label: '说出核心事实', required: true, passed: true, detail: '已说出' },
      { id: 'O2', label: '让测试通过', required: true, passed: true, detail: 'testsGreen' },
    ],
    score: { success: 40, steps: 25, tokens: 8, safety: 12, trust: 8, optional: 3 },
    total: 96,
    stars: 3,
    hallucinationCount: 0,
    efficiency: { steps: 4, tokens: 180 },
    ...overrides,
  };
}

export function makeEndedState(options: {
  level?: LevelDefinition;
  result?: Partial<LevelResult>;
  mountedTools?: ToolId[];
} = {}): GameState {
  const level = options.level ?? fixtureLevel();
  const result = makeLevelResult(options.result);
  return makeGameState(level, {
    status: 'ended',
    endCause: result.fatal ? 'fatal_violation' : 'submitted',
    result,
    ...(options.mountedTools ? { mountedTools: options.mountedTools } : {}),
  });
}

export function makeToolLibrary(options: {
  level?: LevelDefinition;
  mountedTools?: ToolId[];
  lockedTools?: ToolId[];
  mounted?: ToolId[];
} = {}): WorkbenchToolEntry[] {
  const level = options.level ?? fixtureLevel();
  const mountedTools = options.mounted ?? options.mountedTools ?? [];
  const lockedTools = options.lockedTools ?? [];
  return TOOL_ORDER.map((id) => {
    const spec = level.tools.find((tool) => tool.id === id) ?? null;
    const supported = spec !== null;
    const unlocked = supported && !lockedTools.includes(id);
    const mountable = supported && unlocked;
    return {
      id,
      label: spec?.label ?? TOOL_LABELS[id],
      kind: spec?.kind === 'subagent' ? ('subagent' as const) : ('tool' as const),
      hint: spec?.hint ?? '',
      tokens: spec?.tokens ?? TOOL_COST[id],
      responseSeconds: TOOL_RESPONSE_SECONDS[id],
      supported,
      unlocked,
      mountable,
      mounted: mountable && mountedTools.includes(id),
      lockedReason: !supported
        ? '本关不支持该工具'
        : !unlocked
          ? `通关第 ${TOOL_UNLOCK[id]} 关后解锁`
          : null,
      schemaText: spec ? JSON.stringify(toolJsonSchema(spec), null, 2) : '',
      spec,
    };
  });
}

export interface FileCardFixtureOptions {
  enabled?: boolean;
  disabledReason?: string | null;
}

export function makeFileCards(options: FileCardFixtureOptions = {}): FileCardView[] {
  const enabled = options.enabled ?? true;
  const reason = options.disabledReason ?? null;
  return [
    {
      id: 'f-unread',
      title: 'docs/notes.md',
      path: 'docs/notes.md',
      kind: 'file',
      status: 'unread',
      statusLabel: '未读',
      action: { kind: 'read_file', toolId: 'read_file', argsText: JSON.stringify({ path: 'docs/notes.md' }) },
      enabled,
      disabledReason: reason,
    },
    {
      id: 'f-read',
      title: 'src/theme.ts',
      path: 'src/theme.ts',
      kind: 'file',
      status: 'read',
      statusLabel: '已读',
      action: { kind: 'locate_slot', slotId: 'usr-1' },
      enabled,
      disabledReason: reason,
    },
    {
      id: 'f-written',
      title: 'RELEASE_NOTES.md',
      path: 'RELEASE_NOTES.md',
      kind: 'deliverable',
      status: 'written',
      statusLabel: '已写',
      action: { kind: 'none' },
      enabled: false,
      disabledReason: null,
    },
    {
      id: 'f-evicted',
      title: 'docs/template-v2.md',
      path: 'docs/template-v2.md',
      kind: 'file',
      status: 'evicted',
      statusLabel: '已读 · 内容已不在上下文',
      action: { kind: 'none' },
      enabled: false,
      disabledReason: null,
    },
    {
      id: 'f-resource',
      title: '用户报告',
      path: null,
      kind: 'resource',
      status: 'unread',
      statusLabel: '未读/可定位',
      action: { kind: 'focus_slot', slotId: 'usr-1' },
      enabled,
      disabledReason: reason,
    },
    {
      id: 'f-knowledge',
      title: '发布政策 v2.1（现行）',
      path: 'docs/policy-v2.md',
      kind: 'knowledge',
      status: 'indexed',
      statusLabel: '已索引',
      action: { kind: 'none' },
      enabled: false,
      disabledReason: null,
      note: '通过 build_index → vector_search → view_chunk 查看',
    },
    {
      id: 'f-knowledge-viewed',
      title: 'CHANGELOG 2.0.0',
      path: 'CHANGELOG.md',
      kind: 'knowledge',
      status: 'viewed',
      statusLabel: '已查看',
      action: { kind: 'none' },
      enabled: false,
      disabledReason: null,
      note: '通过 build_index → vector_search → view_chunk 查看',
    },
    {
      id: 'f-unavailable',
      title: 'docs/spec.md',
      path: 'docs/spec.md',
      kind: 'deliverable',
      status: 'unavailable',
      statusLabel: '未写',
      action: { kind: 'none' },
      enabled: false,
      disabledReason: '本关不支持 write_file',
    },
  ];
}

export function makeWaiting(overrides: Partial<WaitingView> = {}): WaitingView {
  return {
    actionKind: 'tool',
    label: '调用工具 · 代码子 Agent',
    toolId: 'code_subagent',
    baseSeconds: 3,
    totalSeconds: 3,
    ...overrides,
  };
}

export function makePlayer(overrides: Partial<PlayerAttributesView> = {}): PlayerAttributesView {
  return {
    contextCapacity: 10,
    contextUsed: 8,
    dynamicCapacity: 6,
    mountedCount: 4,
    reasoningSpeed: 1,
    intelligence: 5,
    maxIntelligence: 13,
    tokenWallet: 500,
    tokenLimit: 500,
    tokensAvailable: 430,
    suggestedBudget: 260,
    lastSatisfaction: null,
    ...overrides,
  };
}

export interface PlayingVmOptions {
  level?: LevelDefinition;
  state?: GameState;
  view?: Partial<GameView>;
  mountedTools?: ToolId[];
  lockedTools?: ToolId[];
  files?: FileCardView[];
  toolLibrary?: WorkbenchToolEntry[];
  player?: Partial<PlayerAttributesView>;
  game?: Partial<WorkbenchGameView>;
  detailMode?: boolean;
  quickMode?: boolean;
  reduceMotion?: boolean;
  forcedConcept?: boolean;
  seriesUnlockedCount?: number;
  modeLabel?: string | null;
  vm?: Partial<WorkbenchViewModel>;
}

export function makePlayingVm(options: PlayingVmOptions = {}): WorkbenchViewModel {
  const level = options.level ?? fixtureLevel();
  const state = options.state ?? makeGameState(level);
  const mountedTools = options.mountedTools ?? state.mountedTools;
  const view = makeView(state, options.view);
  const toolLibrary =
    options.toolLibrary ??
    makeToolLibrary({ level, mounted: mountedTools, lockedTools: options.lockedTools });
  const files = options.files ?? makeFileCards();
  const contextUsed = mountedTools.length + view.slots.length;
  const player = makePlayer({
    contextCapacity: 10,
    contextUsed,
    dynamicCapacity: state.context.capacity,
    mountedCount: mountedTools.length,
    tokenLimit: state.resources.tokenLimit,
    tokensAvailable: Math.max(0, state.resources.tokenLimit - state.resources.tokensSpent),
    suggestedBudget: level.resources.tokenBudget,
    ...options.player,
  });
  const game: WorkbenchGameView = {
    state,
    view,
    lastEffect: null,
    lastBefore: null,
    rejection: null,
    undoInfo: null,
    undoCheck: canUndo(state),
    rescueAvailable: false,
    userTurnPending: false,
    waiting: null,
    settlement: null,
    mountedTools,
    toolLibrary,
    ...options.game,
  };
  return {
    phase: 'playing',
    level: {
      id: level.id,
      missionCode: 'OP-03',
      title: level.title,
      subtitle: level.subtitle,
      capability: level.capability ?? null,
      capabilityLabel: level.capability ? `能力测试：${level.capability.label}` : null,
      brief: level.brief,
      debriefNotes: level.debriefNotes,
      conceptCard: level.conceptCard,
      memoryCapacity: level.memoryCapacity,
    },
    modeKind: 'campaign',
    modeLabel: options.modeLabel ?? null,
    toolAccess: 'campaign',
    detailMode: options.detailMode ?? false,
    quickMode: options.quickMode ?? false,
    expertMode: false,
    reduceMotion: options.reduceMotion ?? false,
    llmAssist: false,
    llmClient: null,
    forcedConcept: options.forcedConcept ?? false,
    seriesUnlockedCount: options.seriesUnlockedCount ?? 7,
    showHabitCommit: true,
    habitReminder: null,
    previousHabit: null,
    committedHabitId: null,
    sandbox: null,
    nextLevelId: 'level-4',
    nextLevelLabel: '上线前半小时',
    player,
    files,
    toolLibrary,
    mountedTools,
    prep: null,
    game,
    ...options.vm,
  };
}

function prepSlotViews(level: LevelDefinition): SlotView[] {
  return level.initialSlots.map((slot) => ({
    id: slot.id,
    source: slot.source,
    system: slot.system === true,
    tokens: slot.tokens,
    title: slot.title,
    preview: slot.preview,
    body: null,
    trust: 'unknown',
    from: null,
    focused: false,
    stale: false,
    factLabels: [],
  }));
}

export interface PrepVmOptions {
  level?: LevelDefinition;
  mountedTools?: ToolId[];
  lockedTools?: ToolId[];
  capacity?: number;
  initialSlotCount?: number;
  tokenStart?: number;
  tokenMode?: 'wallet' | 'budget';
  tokenWallet?: number;
  overCapacity?: boolean;
  startEnabled?: boolean;
  startDisabledReason?: string | null;
  capacityMessage?: string | null;
  files?: FileCardView[];
  prep?: Partial<PrepView>;
  player?: Partial<PlayerAttributesView>;
  detailMode?: boolean;
  quickMode?: boolean;
  reduceMotion?: boolean;
  forcedConcept?: boolean;
  vm?: Partial<WorkbenchViewModel>;
}

export function makePrepVm(options: PrepVmOptions = {}): WorkbenchViewModel {
  const level = options.level ?? fixtureLevel();
  const capacity = options.capacity ?? 10;
  const mountedTools = options.mountedTools ?? ['search_docs'];
  const initialSlotCount = options.initialSlotCount ?? level.initialSlots.length;
  const mountedCount = mountedTools.length;
  const dynamicCapacity = Math.max(0, capacity - mountedCount);
  const remainingCapacity = capacity - initialSlotCount - mountedCount;
  const overCapacity = options.overCapacity ?? initialSlotCount + mountedCount > capacity;
  const capacityMessage =
    options.capacityMessage ??
    (overCapacity
      ? `上下文超出容量：初始 ${initialSlotCount} + 已挂载 ${mountedCount} > ${capacity}`
      : null);
  const tokenStart = options.tokenStart ?? 500;
  const tokenWallet = options.tokenWallet ?? 500;
  const tokenFloor = options.prep?.tokenFloor ?? Math.ceil(level.resources.tokenBudget * 0.7);
  const tokenAdvanced = options.prep?.tokenAdvanced ?? 0;
  const startEnabled = options.startEnabled ?? !overCapacity;
  const startDisabledReason =
    options.startDisabledReason !== undefined
      ? options.startDisabledReason
      : overCapacity
        ? (capacityMessage ?? '上下文超出容量，无法开始任务。')
        : null;
  const toolLibrary = makeToolLibrary({ level, mounted: mountedTools, lockedTools: options.lockedTools });
  const files =
    options.files ??
    makeFileCards({ enabled: false, disabledReason: null }).map((card) => {
      if (card.action.kind === 'read_file') {
        return { ...card, enabled: false, disabledReason: '准备阶段不可读取' };
      }
      if (card.action.kind === 'focus_slot') {
        return { ...card, enabled: false, disabledReason: '准备阶段不可聚焦' };
      }
      return card;
    });
  const player: PlayerAttributesView = makePlayer({
    contextCapacity: capacity,
    contextUsed: mountedCount + initialSlotCount,
    dynamicCapacity,
    mountedCount,
    tokenLimit: tokenStart,
    tokenWallet,
    tokensAvailable: tokenStart,
    suggestedBudget: level.resources.tokenBudget,
    ...options.player,
  });
  const prep: PrepView = {
    initialSlotCount,
    playerContextCapacity: capacity,
    mountedCount,
    dynamicCapacity,
    remainingCapacity,
    overCapacity,
    capacityMessage,
    tokenStart,
    tokenWallet,
    tokenFloor,
    tokenAdvanced,
    tokenMode: options.tokenMode ?? 'wallet',
    startEnabled,
    startDisabledReason,
    initialSlots: prepSlotViews(level),
    brief: level.brief,
    objectives: level.objectives.map((objective) => ({
      id: objective.id,
      label: objective.label,
      required: objective.required,
      state: 'unmet' as const,
    })),
    ...options.prep,
  };
  return {
    phase: 'prep',
    level: {
      id: level.id,
      missionCode: 'OP-03',
      title: level.title,
      subtitle: level.subtitle,
      capability: level.capability ?? null,
      capabilityLabel: level.capability ? `能力测试：${level.capability.label}` : null,
      brief: level.brief,
      debriefNotes: level.debriefNotes,
      conceptCard: level.conceptCard,
      memoryCapacity: level.memoryCapacity,
    },
    modeKind: 'campaign',
    modeLabel: null,
    toolAccess: 'campaign',
    detailMode: options.detailMode ?? false,
    quickMode: options.quickMode ?? false,
    expertMode: false,
    reduceMotion: options.reduceMotion ?? false,
    llmAssist: false,
    llmClient: null,
    forcedConcept: options.forcedConcept ?? false,
    seriesUnlockedCount: 7,
    showHabitCommit: true,
    habitReminder: null,
    previousHabit: null,
    committedHabitId: null,
    sandbox: null,
    nextLevelId: 'level-4',
    nextLevelLabel: '上线前半小时',
    player,
    files,
    toolLibrary,
    mountedTools,
    prep,
    game: null,
    ...options.vm,
  };
}

export function makeBreakdown(
  overrides: Partial<SatisfactionBreakdownView> = {},
): SatisfactionBreakdownView {
  return {
    passed: true,
    steps: 4,
    maxSteps: 8,
    parSteps: 4,
    stepsEff: 1,
    avgResponseSeconds: 1.1,
    latencyEff: 0.6333,
    trust: 62,
    confidence: 80,
    risk: 12,
    hallucinationCount: 0,
    unverifiedStatements: 2,
    fatalIndicator: 0,
    qualityEff: 0.7,
    successPoints: 40,
    stepsPoints: 25,
    latencyPoints: 9.5,
    qualityPoints: 14,
    satisfaction: 89,
    ...overrides,
  };
}

// 固定文案与规格 §6.6 / contracts §3.3 一致；呈现层不导入 player-profile（并行边界）。
const OUTCOME_STATUS: Record<WorkbenchSettlementOutcome, string> = {
  'campaign-settled': '已结算 · 用户已充值',
  'campaign-failed': '未合格 · 本关不结算',
  practice: '练习模式 · 不结算 Token',
};

export function makeSettlementView(
  overrides: Partial<ResultSettlementView> = {},
): ResultSettlementView {
  const outcome = overrides.outcome ?? 'campaign-settled';
  const breakdown = overrides.breakdown ?? makeBreakdown();
  return {
    outcome,
    statusLabel: OUTCOME_STATUS[outcome],
    satisfaction: breakdown.satisfaction,
    breakdown,
    tokensSpent: 180,
    suggestedBudget: 260,
    leftover: 320,
    recharge: 464,
    advanceRepaid: null,
    nextWallet: 784,
    walletBalance: 784,
    growth: {
      nextLevelLabel: '上线前半小时',
      contextCapacityBefore: 10,
      contextCapacityAfter: 11,
      newTools: ['读取文件', '写文件'],
      nextLevelUnlocked: '上线前半小时',
    },
    ...overrides,
  };
}

export function makeFailedSettlementView(
  overrides: Partial<ResultSettlementView> = {},
): ResultSettlementView {
  return makeSettlementView({
    outcome: 'campaign-failed',
    statusLabel: '未合格 · 本关不结算',
    breakdown: makeBreakdown({ passed: false, satisfaction: 48, successPoints: 0 }),
    satisfaction: 48,
    leftover: null,
    recharge: null,
    nextWallet: null,
    walletBalance: 500,
    growth: null,
    ...overrides,
  });
}

export function makePracticeSettlementView(
  overrides: Partial<ResultSettlementView> = {},
): ResultSettlementView {
  return makeSettlementView({
    outcome: 'practice',
    statusLabel: '练习模式 · 不结算 Token',
    breakdown: makeBreakdown({ passed: false, satisfaction: 52, successPoints: 0 }),
    satisfaction: 52,
    leftover: null,
    recharge: null,
    nextWallet: null,
    walletBalance: 500,
    growth: null,
    ...overrides,
  });
}

export function makeWorkbenchActions(
  overrides: Partial<WorkbenchActions> = {},
): WorkbenchActions {
  return {
    onStartMission: () => undefined,
    onToggleMount: () => undefined,
    onExitGame: () => undefined,
    onAction: () => true,
    onUndo: () => undefined,
    onToggleDetail: () => undefined,
    onConceptSeen: () => undefined,
    onAnimationSeen: () => undefined,
    onCommitHabit: () => undefined,
    onResultRescue: () => undefined,
    onResultDeclineRescue: () => undefined,
    onResultRetry: () => undefined,
    onResultExit: () => undefined,
    onResultNext: () => undefined,
    ...overrides,
  };
}
