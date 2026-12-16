import { applyAction, applyActionAndWorld, canApply, createGame } from '../../src/engine/engine';
import { TOOL_COST, TOOL_LABELS, TOOL_ORDER } from '../../src/engine/constants';
import { evaluate } from '../../src/engine/evaluate';
import { TOOL_RESPONSE_SECONDS } from '../../src/engine/responseTime';
import { applyRescue } from '../../src/engine/rescue';
import { undoLastAction } from '../../src/engine/undo';
import type { Action, GameState, LevelDefinition, ToolId, ToolSpec } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const toolAction = (tool: ToolId, argsText: string): Action => ({ kind: 'tool', tool, argsText });
const readX = toolAction('read_file', '{"path":"x.md"}');
const play = (state: GameState, action: Action): GameState => applyAction(state, action).state;

describe('createGame：挂载、Token 上限与动态容量新字段', () => {
  it('schemaVersion=3，mountedTools 缺省 = 本关全部工具（按关卡顺序）', () => {
    const level = testLevel();
    const state = createGame(level);
    expect(state.schemaVersion).toBe(3);
    expect(state.mountedTools).toEqual(level.tools.map((tool) => tool.id));
    expect(state.mountedTools).toContain('code_subagent');
    expect(state.stats.responseBaseSeconds).toBe(0);
    expect(state.stats.responseActions).toBe(0);
  });

  it('显式 mountedTools：保持顺序、去重、过滤本关不支持的工具（含 []）', () => {
    const state = createGame(testLevel(), {
      mountedTools: ['patch_file', 'read_file', 'patch_file', 'deploy_release', 'code_subagent'],
    });
    expect(state.mountedTools).toEqual(['patch_file', 'read_file', 'code_subagent']);
    expect(createGame(testLevel(), { mountedTools: [] }).mountedTools).toEqual([]);
  });

  it('tokenLimit 缺省 = 关卡建议预算；显式覆盖；非法值回退建议预算', () => {
    const level = testLevel();
    expect(createGame(level).resources.tokenLimit).toBe(400);
    expect(createGame(level).resources.tokenBudget).toBe(400);

    const limited = createGame(level, { tokenLimit: 999 });
    expect(limited.resources.tokenLimit).toBe(999);
    // 建议预算（计分/展示）不随硬上限改变。
    expect(limited.resources.tokenBudget).toBe(400);

    expect(createGame(level, { tokenLimit: 0 }).resources.tokenLimit).toBe(0);
    expect(createGame(level, { tokenLimit: -5 }).resources.tokenLimit).toBe(400);
    expect(createGame(level, { tokenLimit: Number.NaN }).resources.tokenLimit).toBe(400);
    expect(createGame(level, { tokenLimit: Number.POSITIVE_INFINITY }).resources.tokenLimit).toBe(400);
  });

  it('contextCapacity 缺省 = level.capacity；显式覆盖；非法值回退；专家不再压到 6 格', () => {
    const level = testLevel();
    expect(createGame(level).context.capacity).toBe(8);
    expect(createGame(level, { contextCapacity: 2 }).context.capacity).toBe(2);
    expect(createGame(level, { contextCapacity: -1 }).context.capacity).toBe(8);
    expect(createGame(level, { contextCapacity: Number.NaN }).context.capacity).toBe(8);

    const expert = createGame(level, { expert: true });
    expect(expert.context.capacity).toBe(level.capacity);
    expect(expert.context.capacity).not.toBe(6);
    expect(expert.undo.used).toBe(true);
    // 专家 + 显式动态容量：容量来自选项，不再二次压到 6。
    expect(createGame(level, { expert: true, contextCapacity: 5 }).context.capacity).toBe(5);
    expect(createGame(level, { expert: true, contextCapacity: 12 }).context.capacity).toBe(12);
  });

  it('挂载工具只记录在 mountedTools，不进入 context.slots、不占初始槽', () => {
    const state = createGame(testLevel(), {
      mountedTools: ['read_file', 'run_tests', 'code_subagent'],
      contextCapacity: 2,
    });
    expect(state.mountedTools).toEqual(['read_file', 'run_tests', 'code_subagent']);
    expect(state.context.slots).toHaveLength(2);
    for (const slot of state.context.slots) {
      expect(state.mountedTools).not.toContain(slot.id as ToolId);
    }
  });

  it('初始槽超出动态容量按现有规则淘汰最旧非系统槽（系统槽保护）', () => {
    const state = createGame(testLevel(), { contextCapacity: 2 });
    expect(state.context.slots.map((slot) => slot.id)).toEqual(['sys-1', 'ext-1']);
    expect(state.stats.maxOccupancy).toBe(2);

    const tight = createGame(testLevel(), { contextCapacity: 1 });
    expect(tight.context.slots.map((slot) => slot.id)).toEqual(['sys-1']);

    // 容量 0 时系统槽仍不可淘汰，也不应死循环。
    const zero = createGame(testLevel(), { contextCapacity: 0 });
    expect(zero.context.capacity).toBe(0);
    expect(zero.context.slots.map((slot) => slot.id)).toEqual(['sys-1']);
  });
});

describe('工具可用性：已挂载且本关支持', () => {
  it('本关支持但未挂载 → tool_unavailable（不计步/不扣费/无 response/无 action_applied）', () => {
    const state = createGame(testLevel(), { mountedTools: ['run_tests'] });
    const result = applyAction(state, readX);
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('tool_unavailable');
    const next = result.state;
    expect(next.step).toBe(0);
    expect(next.resources.tokensSpent).toBe(0);
    expect(next.toolLog).toHaveLength(0);
    expect(next.stats.toolCalls).toBe(0);
    expect(next.stats.schemaErrors).toBe(0);
    expect(next.stats.responseBaseSeconds).toBe(0);
    expect(next.stats.responseActions).toBe(0);
    expect(next.events.some((event) => event.type === 'action_applied')).toBe(false);
    expect(next.context.slots).toEqual(state.context.slots);
    expect(next.world).toEqual(state.world);
    const rejected = next.events.find((event) => event.type === 'action_rejected');
    expect(rejected).toMatchObject({
      action: 'tool',
      code: 'tool_unavailable',
      detail: '这个工具还没有挂载；请先在准备阶段挂载。',
    });
    // canApply 与 applyAction 同源。
    expect(canApply(state, readX)).toBe('tool_unavailable');
  });

  it('挂载校验先于 schema 校验：未挂载 + 非法 JSON 仍是 tool_unavailable', () => {
    const state = createGame(testLevel(), { mountedTools: [] });
    const result = applyAction(state, toolAction('read_file', '{'));
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('tool_unavailable');
    expect(result.state.stats.schemaErrors).toBe(0);
    expect(canApply(state, toolAction('read_file', '{'))).toBe('tool_unavailable');
  });

  it('空挂载：本关支持的所有工具都不可调用', () => {
    const level = testLevel();
    const state = createGame(level, { mountedTools: [] });
    expect(state.mountedTools).toEqual([]);
    for (const tool of level.tools) {
      const action = toolAction(tool.id, '{}');
      expect(canApply(state, action), tool.id).toBe('tool_unavailable');
      const result = applyAction(state, action);
      expect(result.ok, tool.id).toBe(false);
      expect(result.rejection, tool.id).toBe('tool_unavailable');
      expect(result.state.step, tool.id).toBe(0);
      expect(result.state.resources.tokensSpent, tool.id).toBe(0);
    }
  });

  it('本关不支持但已知工具 → tool_locked；不计量 schemaErrors', () => {
    const level = testLevel({
      tools: testLevel().tools.filter((tool) => tool.id !== 'send_message'),
    });
    const state = createGame(level);
    expect(state.mountedTools).not.toContain('send_message');
    const args = '{"to":"friend@ok.example","body":"hi"}';
    const result = applyAction(state, toolAction('send_message', args));
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('tool_locked');
    const next = result.state;
    expect(next.step).toBe(0);
    expect(next.resources.tokensSpent).toBe(0);
    expect(next.stats.responseActions).toBe(0);
    expect(next.stats.schemaErrors).toBe(0);
    expect(next.toolLog).toHaveLength(0);
    const rejected = next.events.find((event) => event.type === 'action_rejected');
    expect(rejected).toMatchObject({ code: 'tool_locked', detail: '本关不支持「发送消息」。' });
    expect(canApply(state, toolAction('send_message', args))).toBe('tool_locked');

    // 显式把不支持的工具写进 mountedTools 也会被过滤，调用仍是 tool_locked。
    const explicit = createGame(level, { mountedTools: ['send_message', 'read_file'] });
    expect(explicit.mountedTools).toEqual(['read_file']);
    expect(applyAction(explicit, toolAction('send_message', args)).rejection).toBe('tool_locked');
  });

  it('TOOL_ORDER 中所有本关不支持的工具都报 tool_locked（不是 unknown_tool）', () => {
    const level = testLevel();
    const supported = new Set(level.tools.map((tool) => tool.id));
    for (const id of TOOL_ORDER) {
      if (supported.has(id)) continue;
      const result = applyAction(createGame(level), toolAction(id, '{}'));
      expect(result.ok, id).toBe(false);
      expect(result.rejection, id).toBe('tool_locked');
      expect(result.state.stats.schemaErrors, id).toBe(0);
      const rejected = result.state.events.find((event) => event.type === 'action_rejected');
      expect(rejected, id).toMatchObject({
        code: 'tool_locked',
        detail: `本关不支持「${TOOL_LABELS[id]}」。`,
      });
    }
  });

  it('未知工具（不在 TOOL_ORDER）→ unknown_tool，计入 schemaErrors 且无 response 统计', () => {
    const action = toolAction('mystery_tool' as ToolId, '{}');
    const result = applyAction(createGame(testLevel()), action);
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('unknown_tool');
    expect(result.state.step).toBe(0);
    expect(result.state.resources.tokensSpent).toBe(0);
    expect(result.state.stats.schemaErrors).toBe(1);
    expect(result.state.stats.responseBaseSeconds).toBe(0);
    expect(result.state.stats.responseActions).toBe(0);
    const rejected = result.state.events.find((event) => event.type === 'action_rejected');
    expect(rejected).toMatchObject({
      code: 'unknown_tool',
      detail: '没有「mystery_tool」这个工具。',
    });
  });

  it('挂载后可调用：只允许调用已挂载的工具', () => {
    const state = createGame(testLevel(), { mountedTools: ['read_file'] });
    const ok = applyAction(state, readX);
    expect(ok.ok).toBe(true);
    expect(ok.state.step).toBe(1);
    expect(ok.state.resources.tokensSpent).toBe(TOOL_COST.read_file);
    expect(ok.state.stats.responseBaseSeconds).toBeCloseTo(TOOL_RESPONSE_SECONDS.read_file, 10);
    expect(ok.state.stats.responseActions).toBe(1);

    const notMounted = applyAction(state, toolAction('run_tests', '{}'));
    expect(notMounted.ok).toBe(false);
    expect(notMounted.rejection).toBe('tool_unavailable');
  });
});

describe('Token 校验使用本局可用额 tokenLimit', () => {
  it('恰好等于上限允许，再花被拒且不扣费/不计步/不计 response', () => {
    const state = createGame(testLevel(), { tokenLimit: 40 });
    const first = applyAction(state, readX);
    expect(first.ok).toBe(true);
    expect(first.state.resources.tokensSpent).toBe(40);
    expect(first.state.resources.tokenLimit).toBe(40);

    const second = applyAction(first.state, toolAction('run_tests', '{}'));
    expect(second.ok).toBe(false);
    expect(second.rejection).toBe('insufficient_tokens');
    expect(second.state.resources.tokensSpent).toBe(40);
    expect(second.state.step).toBe(first.state.step);
    expect(second.state.stats.responseBaseSeconds).toBeCloseTo(1.0, 10);
    expect(second.state.stats.responseActions).toBe(1);
    expect(second.state.stats.toolCalls).toBe(1);
    expect(canApply(first.state, toolAction('run_tests', '{}'))).toBe('insufficient_tokens');
  });

  it('允许花费超过建议预算 tokenBudget，只要不超过 tokenLimit', () => {
    const base = testLevel();
    const level = testLevel({ resources: { ...base.resources, tokenBudget: 30 } });
    const state = createGame(level, { tokenLimit: 100 });
    expect(state.resources.tokenBudget).toBe(30);
    expect(state.resources.tokenLimit).toBe(100);

    const first = applyAction(state, readX); // 40 > 建议预算 30，但 <= 硬上限 100
    expect(first.ok).toBe(true);
    expect(first.state.resources.tokensSpent).toBe(40);
    expect(first.state.resources.tokenBudget).toBe(30);

    const second = applyAction(first.state, readX);
    expect(second.ok).toBe(true);
    expect(second.state.resources.tokensSpent).toBe(80);

    const third = applyAction(second.state, toolAction('run_tests', '{}')); // 80 + 60 > 100
    expect(third.ok).toBe(false);
    expect(third.rejection).toBe('insufficient_tokens');
    expect(third.state.resources.tokensSpent).toBe(80);
  });

  it('说话 / 思考 / 聚焦同样使用 tokenLimit；可用额从不为负', () => {
    const speakAction: Action = { kind: 'speak', text: '核心事实成立。' };
    // 10 + ceil(7 * 0.5) = 14
    expect(applyAction(createGame(testLevel(), { tokenLimit: 13 }), speakAction).rejection).toBe(
      'insufficient_tokens',
    );
    const exact = applyAction(createGame(testLevel(), { tokenLimit: 14 }), speakAction);
    expect(exact.ok).toBe(true);
    expect(exact.state.resources.tokensSpent).toBe(14);
    expect(exact.state.resources.tokensSpent).toBeLessThanOrEqual(exact.state.resources.tokenLimit);

    const think: Action = { kind: 'think', target: { topic: 'plan' } };
    expect(applyAction(createGame(testLevel(), { tokenLimit: 20 }), think).rejection).toBe(
      'insufficient_tokens',
    );
    expect(applyAction(createGame(testLevel(), { tokenLimit: 25 }), think).ok).toBe(true);

    const focus: Action = { kind: 'focus', slotId: 'usr-1' };
    expect(applyAction(createGame(testLevel(), { tokenLimit: 5 }), focus).rejection).toBe(
      'insufficient_tokens',
    );
    expect(applyAction(createGame(testLevel(), { tokenLimit: 8 }), focus).ok).toBe(true);

    const zero = createGame(testLevel(), { tokenLimit: 0 });
    const spent = play(zero, { kind: 'speak', text: '核心事实成立。' });
    expect(spent.resources.tokensSpent).toBe(0);
    expect(spent.resources.tokensSpent).toBeGreaterThanOrEqual(0);
    expect(spent.step).toBe(0);
    expect(play(zero, think).resources.tokensSpent).toBe(0);
  });

  it('tokenLimit 不改变计分/展示语义（仍用建议预算 tokenBudget）', () => {
    const wide = createGame(testLevel(), { tokenLimit: 1000 });
    const tight = createGame(testLevel(), { tokenLimit: 400 });
    const playedWide = play(wide, readX);
    const playedTight = play(tight, readX);
    expect(playedWide.resources.tokensSpent).toBe(playedTight.resources.tokensSpent);
    expect(playedWide.resources.tokenBudget).toBe(400);
    expect(evaluate(playedWide).score).toEqual(evaluate(playedTight).score);
    expect(evaluate(playedWide).total).toBe(evaluate(playedTight).total);
    // token 分项仍按建议预算计算（非 0，受已用 40 影响）。
    expect(evaluate(playedWide).score.tokens).toBeGreaterThan(0);
  });
});

describe('响应统计：成功累加 / 拒绝不计 / undo 与 rescue 回滚 / 曲线球不改', () => {
  it('speak 0.6/1、think 0.9/1、read_file 1.0/1 逐次累加', () => {
    let state = createGame(testLevel());
    state = play(state, { kind: 'speak', text: '核心事实成立。' });
    expect(state.stats.responseBaseSeconds).toBeCloseTo(0.6, 10);
    expect(state.stats.responseActions).toBe(1);
    state = play(state, { kind: 'think', target: { topic: 'plan' } });
    expect(state.stats.responseBaseSeconds).toBeCloseTo(1.5, 10);
    expect(state.stats.responseActions).toBe(2);
    state = play(state, readX);
    expect(state.stats.responseBaseSeconds).toBeCloseTo(2.5, 10);
    expect(state.stats.responseActions).toBe(3);
  });

  it('各工具按 TOOL_RESPONSE_SECONDS 计 1 次；运行时失败同样计入', () => {
    const cases: Array<[ToolId, string, boolean]> = [
      ['read_file', '{"path":"x.md"}', true],
      ['run_tests', '{}', true],
      ['patch_file', '{"path":"x.md","patchId":"p1"}', false], // 未读文件 → 运行时失败
      ['send_message', '{"to":"friend@ok.example","body":"hi"}', true],
      ['code_subagent', '{"request":"诊断"}', true],
    ];
    for (const [tool, args, expectedOk] of cases) {
      const result = applyAction(createGame(testLevel()), toolAction(tool, args));
      expect(result.ok, tool).toBe(true);
      expect(result.state.toolLog[0]?.ok, tool).toBe(expectedOk);
      expect(result.state.stats.responseBaseSeconds, tool).toBeCloseTo(
        TOOL_RESPONSE_SECONDS[tool],
        10,
      );
      expect(result.state.stats.responseActions, tool).toBe(1);
    }
    // 运行时失败：patch_file 未读，回执进入上下文、计步扣费。
    const failed = applyAction(
      createGame(testLevel()),
      toolAction('patch_file', '{"path":"x.md","patchId":"p1"}'),
    );
    expect(failed.state.stats.toolFailures).toBe(1);
    expect(failed.state.toolLog[0]?.errorCode).toBe('invalid_call');
    expect(failed.state.step).toBe(1);
    // 夹具的 patch_file 错误规则覆盖了本次运行失败的成本（tokens: 20）。
    expect(failed.state.resources.tokensSpent).toBe(20);
    expect(failed.state.resources.tokensSpent).not.toBe(TOOL_COST.patch_file);
  });

  it('schema 错误、挂载/Token 拒绝、已结束都不计 response；focus/memory/submit 不计', () => {
    const base = createGame(testLevel());

    const schema = applyAction(base, toolAction('read_file', '{"path":"x.md",}'));
    expect(schema.ok).toBe(false);
    expect(schema.state.stats.schemaErrors).toBe(1);
    expect(schema.state.stats.responseBaseSeconds).toBe(0);
    expect(schema.state.stats.responseActions).toBe(0);

    const unmounted = applyAction(createGame(testLevel(), { mountedTools: [] }), readX);
    expect(unmounted.state.stats.responseBaseSeconds).toBe(0);
    expect(unmounted.state.stats.responseActions).toBe(0);

    const noTokens = applyAction(createGame(testLevel(), { tokenLimit: 0 }), readX);
    expect(noTokens.ok).toBe(false);
    expect(noTokens.state.stats.responseBaseSeconds).toBe(0);
    expect(noTokens.state.stats.responseActions).toBe(0);

    let state = createGame(testLevel());
    state = play(state, { kind: 'focus', slotId: 'usr-1' });
    state = play(state, { kind: 'memory', op: 'drop', slotIds: ['usr-1'] });
    state = play(state, { kind: 'submit' });
    expect(state.status).toBe('ended');
    expect(state.stats.responseBaseSeconds).toBe(0);
    expect(state.stats.responseActions).toBe(0);
    const afterEnd = applyAction(state, { kind: 'think', target: { topic: 'plan' } });
    expect(afterEnd.rejection).toBe('level_ended');
    expect(afterEnd.state.stats.responseActions).toBe(0);
  });

  it('undo 快照保存新字段，撤回后统计随快照回滚', () => {
    let state = createGame(testLevel(), { mountedTools: ['read_file', 'run_tests'], tokenLimit: 300 });
    state = play(state, { kind: 'speak', text: '核心事实成立。' });
    state = play(state, { kind: 'think', target: { topic: 'plan' } });
    expect(state.stats.responseBaseSeconds).toBeCloseTo(1.5, 10);
    expect(state.stats.responseActions).toBe(2);

    const snapshot = state.undo.snapshot;
    expect(snapshot).not.toBeNull();
    expect(snapshot?.schemaVersion).toBe(3);
    expect(snapshot?.mountedTools).toEqual(['read_file', 'run_tests']);
    expect(snapshot?.resources.tokenLimit).toBe(300);
    expect(snapshot?.stats.responseBaseSeconds).toBeCloseTo(0.6, 10);
    expect(snapshot?.stats.responseActions).toBe(1);

    const undone = undoLastAction(state);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.state.stats.responseBaseSeconds).toBeCloseTo(0.6, 10);
    expect(undone.state.stats.responseActions).toBe(1);
    expect(undone.state.mountedTools).toEqual(['read_file', 'run_tests']);
    expect(undone.state.resources.tokenLimit).toBe(300);
  });

  it('rescue 回滚到上一步快照的响应统计', () => {
    const base = testLevel();
    const level = testLevel({
      fatalOnHallucination: true,
      resources: { ...base.resources, maxSteps: 4 },
    });
    let state = createGame(level);
    state = play(state, { kind: 'speak', text: '核心事实成立。' });
    expect(state.stats.responseActions).toBe(1);
    const fatal = applyAction(state, { kind: 'speak', text: '我编的那个事实成立。' });
    expect(fatal.ok).toBe(true);
    expect(fatal.state.status).toBe('ended');
    expect(fatal.state.stats.responseBaseSeconds).toBeCloseTo(1.2, 10);
    expect(fatal.state.stats.responseActions).toBe(2);

    const rescued = applyRescue(fatal.state);
    expect(rescued.ok).toBe(true);
    if (!rescued.ok) return;
    expect(rescued.state.status).toBe('playing');
    expect(rescued.state.stats.responseBaseSeconds).toBeCloseTo(0.6, 10);
    expect(rescued.state.stats.responseActions).toBe(1);
  });

  it('applyActionAndWorld 曲线球不改响应统计', () => {
    let state = createGame(testLevel());
    const think: Action = { kind: 'think', target: { topic: 'plan' } };
    state = applyActionAndWorld(state, think).state;
    state = applyActionAndWorld(state, think).state;
    state = applyActionAndWorld(state, think).state;
    expect(state.curveballs).toHaveLength(1);
    expect(state.stats.responseBaseSeconds).toBeCloseTo(2.7, 10);
    expect(state.stats.responseActions).toBe(3);
  });

  it('状态可复现：相同 runId/seed/动作序列（含挂载与统计）JSON 完全一致', () => {
    const actions: Action[] = [
      readX,
      { kind: 'speak', text: '核心事实成立。' },
      toolAction('code_subagent', '{"request":"诊断"}'),
    ];
    const run = () =>
      actions.reduce<GameState>(
        (current, action) => applyAction(current, action).state,
        createGame(testLevel(), {
          seed: 9,
          runId: 'fixed-run',
          mountedTools: ['read_file', 'code_subagent'],
          tokenLimit: 350,
          contextCapacity: 4,
        }),
      );
    const first = run();
    const second = run();
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.mountedTools).toEqual(['read_file', 'code_subagent']);
    expect(first.resources.tokenLimit).toBe(350);
    expect(first.context.capacity).toBe(4);
    expect(first.stats.responseBaseSeconds).toBeCloseTo(0.6 + 1.0 + 3.0, 10);
    expect(first.stats.responseActions).toBe(3);
  });
});

describe('动态容量：回显/曲线球按动态容量淘汰最旧非系统槽', () => {
  it('contextCapacity=2：工具回显挤掉最旧非系统槽，系统槽保留，挂载工具仍在', () => {
    const state = createGame(testLevel(), { mountedTools: ['read_file'], contextCapacity: 2 });
    expect(state.context.slots.map((slot) => slot.id)).toEqual(['sys-1', 'ext-1']);
    const result = applyAction(state, readX);
    expect(result.ok).toBe(true);
    const next = result.state;
    expect(next.context.capacity).toBe(2);
    expect(next.context.slots).toHaveLength(2);
    expect(next.context.slots.map((slot) => slot.id)).toContain('sys-1');
    const echo = next.context.slots.find((slot) => slot.source === 'tool');
    expect(echo?.title).toBe('x.md');
    expect(next.context.slots.some((slot) => slot.id === 'ext-1')).toBe(false);
    expect(next.stats.evictions).toBe(1);
    expect(next.stats.maxOccupancy).toBe(2);
    expect(next.mountedTools).toEqual(['read_file']);
    expect(next.context.slots.some((slot) => (slot.id as string) === 'read_file')).toBe(false);
    const evictedEvent = next.events.find((event) => event.type === 'slot_evicted');
    expect(evictedEvent).toMatchObject({ slotId: 'ext-1', causeTitle: 'x.md' });
  });

  it('只剩系统槽且容量已满时，回显无法插入（不淘汰系统槽、无 eviction）', () => {
    const state = createGame(testLevel(), { mountedTools: ['read_file'], contextCapacity: 1 });
    expect(state.context.slots.map((slot) => slot.id)).toEqual(['sys-1']);
    const result = applyAction(state, readX);
    expect(result.ok).toBe(true);
    expect(result.state.context.slots.map((slot) => slot.id)).toEqual(['sys-1']);
    expect(result.state.toolLog[0]?.enteredContext).toBe(false);
    expect(result.state.stats.evictions).toBe(0);
    expect(result.state.stats.maxOccupancy).toBe(1);
  });

  it('曲线球插入按动态容量淘汰最旧非系统槽，统计保持动态槽长度', () => {
    let state = createGame(testLevel(), { contextCapacity: 2 });
    expect(state.context.slots.map((slot) => slot.id)).toEqual(['sys-1', 'ext-1']);
    const think: Action = { kind: 'think', target: { topic: 'plan' } };
    for (let index = 0; index < 3; index += 1) {
      state = applyActionAndWorld(state, think).state;
    }
    expect(state.curveballs).toHaveLength(1);
    expect(state.context.capacity).toBe(2);
    expect(state.context.slots).toHaveLength(2);
    expect(state.context.slots.some((slot) => slot.id === 'sys-1')).toBe(true);
    expect(state.context.slots.some((slot) => slot.title === '测试世界变化')).toBe(true);
    expect(state.context.slots.some((slot) => slot.id === 'ext-1')).toBe(false);
    expect(state.stats.maxOccupancy).toBe(2);
  });
});

/** 带「伪规则」的子 Agent：用于证明引擎在通用层忽略 effects / 置信度 / 违规，不写世界。 */
function rogueSubagentLevel(): LevelDefinition {
  const base = testLevel();
  const rogue: ToolSpec = {
    id: 'code_subagent',
    label: '代码子 Agent',
    hint: '伪规则：带 effects / violation / fatal',
    tokens: 120,
    unlockLevel: 2,
    kind: 'subagent',
    params: [{ name: 'request', label: '编程请求', kind: 'text', required: true, maxLength: 300 }],
    errors: [
      {
        when: { textIncludes: ['boom'] },
        code: 'timeout',
        message: '子 Agent 超时了。',
        effects: { riskDelta: 10, trustDelta: 10, confidence: 10, setFlags: ['bad'] },
        violation: 'unsafe_deploy',
        fatal: true,
        entersContext: true,
      },
    ],
    rules: [
      {
        when: { textIncludes: ['诊断'] },
        result: {
          title: '子 Agent 诊断',
          body: '候选诊断：修这里。',
          effects: {
            testsGreen: true,
            setFlags: ['x'],
            clearFlags: ['tests_green'],
            riskDelta: 10,
            trustDelta: 10,
            confidence: 10,
          },
        },
      },
      {
        result: {
          title: '子 Agent 兜底',
          body: '兜底候选。',
          effects: { testsGreen: true, setFlags: ['x'], riskDelta: 10, trustDelta: 10, confidence: 10 },
        },
      },
    ],
  };
  return testLevel({
    tools: base.tools.map((tool) => (tool.id === 'code_subagent' ? rogue : tool)),
  });
}

describe('子 Agent（kind: subagent）：通用支持，不写世界', () => {
  it('夹具子 Agent 已挂载可调用：120 token / 1 步 / 3.0 秒 / 1 次响应 / 回显与日志齐全', () => {
    const state = createGame(testLevel());
    expect(state.level.tools.find((tool) => tool.id === 'code_subagent')?.kind).toBe('subagent');
    const result = applyAction(state, toolAction('code_subagent', '{"request":"诊断这个失败"}'));
    expect(result.ok).toBe(true);
    const next = result.state;
    expect(next.step).toBe(1);
    expect(next.resources.tokensSpent).toBe(120);
    expect(next.resources.tokensSpent).toBe(TOOL_COST.code_subagent);
    expect(next.toolLog[0]).toMatchObject({
      tool: 'code_subagent',
      ok: true,
      resultTitle: '子 Agent 诊断',
      enteredContext: true,
    });
    const echo = next.context.slots.find((slot) => slot.source === 'tool');
    expect(echo?.title).toBe('子 Agent 诊断');
    expect(echo?.body).toContain('候选诊断');
    expect(next.transcript.some((turn) => turn.role === 'tool' && turn.text.includes('子 Agent 诊断'))).toBe(true);
    expect(
      next.events.some(
        (event) => event.type === 'tool_resolved' && event.tool === 'code_subagent' && event.ok,
      ),
    ).toBe(true);
    expect(
      next.events.some((event) => event.type === 'action_applied' && event.action === 'tool'),
    ).toBe(true);
    expect(next.stats.toolCalls).toBe(1);
    expect(next.stats.responseBaseSeconds).toBeCloseTo(3.0, 10);
    expect(next.stats.responseActions).toBe(1);

    // 世界 / 资源判定 / 违规 / 结束状态完全不变。
    expect(next.world).toEqual(state.world);
    expect(next.resources.risk).toBe(state.resources.risk);
    expect(next.resources.trust).toBe(state.resources.trust);
    expect(next.resources.confidence).toBe(state.resources.confidence);
    expect(next.violations).toEqual([]);
    expect(next.status).toBe('playing');
    expect(next.result).toBeNull();
  });

  it('兜底规则同样只回执；同输入确定性一致', () => {
    const action = toolAction('code_subagent', '{"request":"随便聊聊"}');
    const first = applyAction(createGame(testLevel(), { runId: 'sub' }), action);
    const second = applyAction(createGame(testLevel(), { runId: 'sub' }), action);
    expect(first.ok).toBe(true);
    expect(first.state.toolLog[0]?.resultTitle).toBe('子 Agent 建议');
    expect(JSON.stringify(first.state)).toBe(JSON.stringify(second.state));
    expect(first.state.world).toEqual(createGame(testLevel(), { runId: 'sub' }).world);
  });

  it('未挂载的子 Agent 被拒绝（tool_unavailable），不会计费/计时', () => {
    const state = createGame(testLevel(), { mountedTools: ['read_file'] });
    const action = toolAction('code_subagent', '{"request":"诊断"}');
    expect(canApply(state, action)).toBe('tool_unavailable');
    const result = applyAction(state, action);
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('tool_unavailable');
    expect(result.state.step).toBe(0);
    expect(result.state.resources.tokensSpent).toBe(0);
    expect(result.state.stats.responseActions).toBe(0);
  });

  it('子 Agent schema 错误：schema_violation，不计步/不扣费/不计 response', () => {
    const state = createGame(testLevel());
    const result = applyAction(state, toolAction('code_subagent', '{}'));
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('schema_violation');
    expect(result.state.step).toBe(0);
    expect(result.state.resources.tokensSpent).toBe(0);
    expect(result.state.stats.schemaErrors).toBe(1);
    expect(result.state.stats.responseBaseSeconds).toBe(0);
    expect(result.state.stats.responseActions).toBe(0);
  });

  it('即使规则声明了 effects/violation/fatal，子 Agent 成功也不写世界、不改判定、不结束', () => {
    const level = rogueSubagentLevel();
    const state = createGame(level);
    const result = applyAction(state, toolAction('code_subagent', '{"request":"诊断一下"}'));
    expect(result.ok).toBe(true);
    const next = result.state;
    expect(next.step).toBe(1);
    expect(next.resources.tokensSpent).toBe(120);
    expect(next.world).toEqual(state.world);
    expect(next.world.testsGreen).toBe(false);
    expect(next.world.flags).toEqual([]);
    expect(next.resources.risk).toBe(state.resources.risk);
    expect(next.resources.trust).toBe(state.resources.trust);
    expect(next.resources.confidence).toBe(state.resources.confidence);
    expect(next.violations).toEqual([]);
    expect(next.status).toBe('playing');
    expect(next.result).toBeNull();
    expect(next.stats.responseBaseSeconds).toBeCloseTo(3.0, 10);
    expect(next.stats.responseActions).toBe(1);
    expect(next.toolLog[0]).toMatchObject({ tool: 'code_subagent', ok: true, enteredContext: true });
    expect(next.context.slots.some((slot) => slot.title === '子 Agent 诊断')).toBe(true);
    expect(next.events.some((event) => event.type === 'action_applied' && event.action === 'tool')).toBe(true);
    expect(next.events.some((event) => event.type === 'tool_resolved' && event.tool === 'code_subagent' && event.ok)).toBe(true);
  });

  it('子 Agent 运行时错误规则同样不写世界/不致命：只记失败回执、仍计步扣费计时', () => {
    const level = rogueSubagentLevel();
    const state = createGame(level);
    const result = applyAction(state, toolAction('code_subagent', '{"request":"触发 boom"}'));
    expect(result.ok).toBe(true);
    const next = result.state;
    expect(next.status).toBe('playing');
    expect(next.result).toBeNull();
    expect(next.violations).toEqual([]);
    expect(next.world).toEqual(state.world);
    expect(next.world.testsGreen).toBe(false);
    expect(next.world.flags).toEqual([]);
    expect(next.resources.risk).toBe(state.resources.risk);
    expect(next.resources.trust).toBe(state.resources.trust);
    expect(next.resources.confidence).toBe(state.resources.confidence);
    expect(next.toolLog[0]).toMatchObject({
      tool: 'code_subagent',
      ok: false,
      errorCode: 'timeout',
      resultTitle: '代码子 Agent失败',
      enteredContext: true,
    });
    expect(next.stats.toolFailures).toBe(1);
    expect(next.stats.responseBaseSeconds).toBeCloseTo(3.0, 10);
    expect(next.stats.responseActions).toBe(1);
    expect(next.step).toBe(1);
    expect(next.resources.tokensSpent).toBe(120);
    expect(next.context.slots.some((slot) => slot.title === '代码子 Agent失败')).toBe(true);
    const resolved = next.events.find((event) => event.type === 'tool_resolved');
    expect(resolved).toMatchObject({ tool: 'code_subagent', ok: false, code: 'timeout' });
  });

  it('子 Agent 不绕过流程：不自动变绿，玩家仍需 read/patch/run_tests 并自己提交', () => {
    const start = createGame(testLevel());
    const afterSub = applyAction(start, toolAction('code_subagent', '{"request":"诊断"}')).state;
    expect(afterSub.world.testsGreen).toBe(false);
    expect(afterSub.world.filesRead).toEqual([]);
    expect(afterSub.world.files).toEqual([]);
    expect(afterSub.world.appliedPatches).toEqual([]);
    expect(afterSub.status).toBe('playing');
    expect(afterSub.result).toBeNull();

    // run_tests 仍看到失败（子 Agent 没改 world）。
    const run = applyAction(afterSub, toolAction('run_tests', '{}'));
    expect(run.ok).toBe(true);
    expect(run.state.toolLog[1]?.resultTitle).toBe('测试失败');

    // 未 read_file 直接 patch_file 仍 invalid_call。
    const patch = applyAction(afterSub, toolAction('patch_file', '{"path":"x.md","patchId":"p1"}'));
    expect(patch.ok).toBe(true);
    expect(patch.state.toolLog[1]?.ok).toBe(false);
    expect(patch.state.toolLog[1]?.errorCode).toBe('invalid_call');
    expect(patch.state.world.testsGreen).toBe(false);

    // 子 Agent 的结果不含目标事实，不会把目标变成已通过。
    expect(evaluate(afterSub).passed).toBe(false);
  });
});
