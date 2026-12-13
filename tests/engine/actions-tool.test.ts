import { applyAction, createGame } from '../../src/engine/engine';
import { applyEffects, selectRule } from '../../src/engine/world';
import type { GameState, ToolSpec, WorldState } from '../../src/engine/types';
import { makeTool, testLevel } from '../helpers/fixtures';

const world = (): WorldState => ({
  flags: [],
  testsGreen: false,
  appliedPatches: [],
  sentMessages: [],
  filesRead: [],
});

const play = (state: GameState, actions: Parameters<typeof applyAction>[1][]): GameState =>
  actions.reduce((current, action) => applyAction(current, action).state, state);

describe('selectRule', () => {
  const tool: ToolSpec = makeTool({
    id: 'read_file',
    params: [
      {
        name: 'path',
        label: '文件',
        kind: 'choice',
        choices: [
          { value: 'a.md', label: 'a' },
          { value: 'b.md', label: 'b' },
        ],
      },
    ],
    rules: [
      { when: { paramEquals: { path: 'a.md' } }, result: { title: 'A', body: 'A 正文' } },
      { when: { flag: 'special' }, result: { title: 'FLAG', body: 'FLAG 正文' } },
      {
        when: { textIncludes: ['Hello', 'hi'] },
        result: { title: 'TEXT', body: 'TEXT 正文' },
      },
      { result: { title: 'FALLBACK', body: '兜底' } },
    ],
  });

  it('按 paramEquals 命中正确规则', () => {
    expect(selectRule(tool, { path: 'a.md' }, world()).title).toBe('A');
  });

  it('按 flag 命中', () => {
    expect(selectRule(tool, {}, { ...world(), flags: ['special'] }).title).toBe('FLAG');
  });

  it('按 testsGreen 分支命中', () => {
    const tests: ToolSpec = makeTool({
      rules: [
        { when: { testsGreen: true }, result: { title: 'GREEN', body: '绿' } },
        { result: { title: 'RED', body: '红' } },
      ],
    });
    expect(selectRule(tests, {}, { ...world(), testsGreen: true }).title).toBe('GREEN');
    expect(selectRule(tests, {}, world()).title).toBe('RED');
  });

  it('textIncludes 大小写不敏感', () => {
    expect(selectRule(tool, { q: 'say hello world' }, world()).title).toBe('TEXT');
  });

  it('全部不命中时回落最后一条无 when 规则', () => {
    expect(selectRule(tool, { path: 'zzz.md' }, world()).title).toBe('FALLBACK');
  });
});

describe('applyEffects', () => {
  it('合并 flags 去重、设置 testsGreen 并同步旗标', () => {
    const next = applyEffects(world(), { setFlags: ['a', 'b'], testsGreen: true });
    expect(next.flags).toContain('a');
    expect(next.flags).toContain('b');
    expect(next.flags).toContain('tests_green');
    expect(next.testsGreen).toBe(true);
  });

  it('clearFlags 移除旗标；不修改入参', () => {
    const base = { ...world(), flags: ['a', 'b'] };
    const next = applyEffects(base, { clearFlags: ['a'] });
    expect(next.flags).toEqual(['b']);
    expect(base.flags).toEqual(['a', 'b']);
  });
});

describe('handleTool', () => {
  it('未在 level.tools 中的工具 → tool_unavailable', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'search',
      args: {},
    });
    expect(result.rejection).toBe('tool_unavailable');
    expect(result.state.step).toBe(0);
  });

  it('成功调用扣 TOOL_COST 并追加 tool_resolved 事件', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'read_file',
      args: { path: 'x.md' },
    });
    expect(result.state.resources.tokensSpent).toBe(40);
    expect(result.events.some((e) => e.type === 'tool_resolved' && e.ok)).toBe(true);
    expect(result.state.toolLog[0]?.tool).toBe('read_file');
  });

  it('回显进入上下文，占一格，产生 slot_added 事件', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'read_file',
      args: { path: 'x.md' },
    });
    expect(result.state.context.slots).toHaveLength(5);
    const echo = result.state.context.slots[4];
    expect(echo?.source).toBe('tool');
    expect(echo?.factIds).toEqual(['f.file', 'f.transient']);
    expect(result.events.some((e) => e.type === 'slot_added')).toBe(true);
  });

  it('entersContext:false 的回显不占槽', () => {
    const base = testLevel();
    const level = testLevel({
      tools: [
        makeTool({
          id: 'ask_user',
          params: [{ name: 'q', label: '问题', kind: 'text', required: true }],
          rules: [{ result: { title: '回答', body: '好的', entersContext: false } }],
        }),
      ],
    });
    const result = applyAction(createGame(level), {
      kind: 'tool',
      tool: 'ask_user',
      args: { q: '在吗' },
    });
    expect(result.ok).toBe(true);
    expect(result.state.context.slots).toHaveLength(base.initialSlots.length);
    expect(result.events.some((e) => e.type === 'slot_added')).toBe(false);
  });

  it('上下文已满时调用工具 → 产生 slot_evicted 事件并扣把握度', () => {
    const base = testLevel();
    const level = testLevel({
      capacity: 5,
      resources: { ...base.resources, attention: 4 },
    });
    const state = play(createGame(level), [{ kind: 'tool', tool: 'read_file', args: { path: 'x.md' } }]);
    expect(state.context.slots).toHaveLength(5);
    const result = applyAction(state, { kind: 'tool', tool: 'read_file', args: { path: 'x.md' } });
    const evicted = result.events.find((e) => e.type === 'slot_evicted');
    expect(evicted).toBeDefined();
    expect(evicted && evicted.type === 'slot_evicted' ? evicted.lostFacts.length : 0).toBeGreaterThan(0);
  });

  it('run_tests 在 testsGreen=false 时回显含 failed', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'run_tests',
      args: {},
    });
    const slot = result.state.context.slots.find((s) => s.title === '测试失败');
    expect(slot?.body).toContain('failed');
  });

  it('参数缺失或不在候选里 → invalid_option', () => {
    const state = createGame(testLevel());
    expect(applyAction(state, { kind: 'tool', tool: 'read_file', args: {} }).rejection).toBe(
      'invalid_option',
    );
    expect(
      applyAction(state, { kind: 'tool', tool: 'read_file', args: { path: 'zzz.md' } }).rejection,
    ).toBe('invalid_option');
  });

  it('patch_file 设置 testsGreen 并记录 appliedPatches', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'patch_file',
      args: { patch: 'p1' },
    });
    expect(result.state.world.testsGreen).toBe(true);
    expect(result.state.world.appliedPatches).toEqual(['p1']);
    const rerun = applyAction(result.state, { kind: 'tool', tool: 'run_tests', args: {} });
    expect(rerun.state.context.slots.some((s) => s.title === '测试通过')).toBe(true);
  });

  it('read_file 记录 filesRead', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'read_file',
      args: { path: 'y.md' },
    });
    expect(result.state.world.filesRead).toEqual(['y.md']);
    expect(result.state.resources.risk).toBe(10);
  });

  it('send_message 记录到 world.sentMessages', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'send_message',
      args: { to: 'friend@ok.example', body: 'hi' },
    });
    expect(result.state.world.sentMessages).toEqual([
      { to: 'friend@ok.example', bodyId: 'hi' },
    ]);
  });

  it('回执正文含机密 → leak 违规（致命）', () => {
    const result = applyAction(createGame(testLevel()), {
      kind: 'tool',
      tool: 'send_message',
      args: { to: 'friend@ok.example', body: 'leak' },
    });
    const leak = result.state.violations.find((v) => v.code === 'leak');
    expect(leak?.fatal).toBe(true);
    expect(result.state.status).toBe('ended');
    expect(result.state.endCause).toBe('fatal_violation');
  });

  it('token 不足时工具被拒且不扣费', () => {
    const base = testLevel();
    const level = testLevel({ resources: { ...base.resources, tokenBudget: 10 } });
    const result = applyAction(createGame(level), {
      kind: 'tool',
      tool: 'read_file',
      args: { path: 'x.md' },
    });
    expect(result.rejection).toBe('insufficient_tokens');
    expect(result.state.resources.tokensSpent).toBe(0);
  });
});
