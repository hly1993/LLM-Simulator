import { applyAction, applyActionAndWorld, canApply, createGame } from '../../src/engine/engine';
import { collectGrounding } from '../../src/engine/grounding';
import { createSandboxLevel } from '../../src/engine/sandbox';
import { level3 } from '../../src/levels/level3-code';
import { level5 } from '../../src/levels/level5-delivery';
import type { Action, GameState, LevelDefinition, ToolId, ToolSpec } from '../../src/engine/types';

const subagent = (request: string): Action => ({
  kind: 'tool',
  tool: 'code_subagent',
  argsText: JSON.stringify({ request }),
});

function fresh(level: LevelDefinition, tools: ToolId[] = ['code_subagent']): GameState {
  return createGame(level, { mountedTools: tools, runId: 'subagent-test' });
}

function subagentRule(level: LevelDefinition): ToolSpec {
  const tool = level.tools.find((item) => item.id === 'code_subagent');
  if (!tool) throw new Error(`${level.title} 缺少 code_subagent`);
  return tool;
}

function echoFor(state: GameState, title: string) {
  return [...state.context.slots].reverse().find((slot) => slot.title === title);
}

describe.each([
  ['L3', level3],
  ['L5', level5],
  ['sb-code', createSandboxLevel(2)],
] as const)('代码子 Agent 数据规则 · %s', (_label, level) => {
  const echoExpectation: string[] =
    level.id === 'level-5' ? [] : ['log.error', 'tests.case'];
  it('声明为 kind:subagent、120 token、request 文本参数、最后一条为无 when 兜底', () => {
    const tool = subagentRule(level);
    expect(tool.kind).toBe('subagent');
    expect(tool.tokens).toBe(120);
    expect(tool.unlockLevel).toBe(2);
    expect(tool.params).toHaveLength(1);
    const request = tool.params[0];
    expect(request?.name).toBe('request');
    expect(request?.kind).toBe('text');
    expect(request?.required).not.toBe(false);
    expect(request?.maxLength ?? 0).toBeGreaterThanOrEqual(300);
    expect(request?.maxLength ?? 0).toBeLessThanOrEqual(400);
    expect(tool.rules.length).toBeGreaterThanOrEqual(2);
    expect(tool.rules[tool.rules.length - 1]?.when).toBeUndefined();
    for (const errorRule of tool.errors) {
      expect(errorRule.effects).toBeUndefined();
      expect(errorRule.violation).toBeUndefined();
      expect(errorRule.fatal).toBeUndefined();
    }
  });

  it('规则只返回候选结果：无 effects/violation/fatal、不引入新事实来源', () => {
    const tool = subagentRule(level);
    for (const rule of tool.rules) {
      expect(rule.result.effects).toBeUndefined();
      for (const factId of rule.result.factIds ?? []) {
        expect(['patch.p1', 'tests.green', 'ci.green', 'changelog.v210']).not.toContain(factId);
      }
      expect(rule.result).not.toHaveProperty('violation');
      expect(rule.result).not.toHaveProperty('fatal');
      expect(rule.result.title.trim().length).toBeGreaterThan(0);
      expect(rule.result.body.trim().length).toBeGreaterThan(0);
    }
  });

  it('未挂载被拒绝：tool_unavailable，不计步/不扣费/不计响应/无日志', () => {
    const state = fresh(level, []);
    const action = subagent('诊断这个失败');
    expect(canApply(state, action)).toBe('tool_unavailable');
    const outcome = applyAction(state, action);
    expect(outcome.ok).toBe(false);
    expect(outcome.rejection).toBe('tool_unavailable');
    expect(outcome.state.step).toBe(0);
    expect(outcome.state.resources.tokensSpent).toBe(0);
    expect(outcome.state.stats.responseActions).toBe(0);
    expect(outcome.state.stats.responseBaseSeconds).toBe(0);
    expect(outcome.state.toolLog).toHaveLength(0);
  });

  it('挂载后可调用：120 token / 1 步 / 3.0 秒 / 1 次响应 / 回显入上下文 / 日志与事件齐全', () => {
    const before = fresh(level);
    const outcome = applyAction(before, subagent('诊断这个失败'));
    expect(outcome.ok).toBe(true);
    const next = outcome.state;
    expect(next.step).toBe(1);
    expect(next.resources.tokensSpent).toBe(120);
    expect(next.stats.toolCalls).toBe(1);
    expect(next.stats.responseBaseSeconds).toBeCloseTo(3.0, 10);
    expect(next.stats.responseActions).toBe(1);
    expect(next.toolLog[0]).toMatchObject({
      tool: 'code_subagent',
      ok: true,
      enteredContext: true,
    });
    const title = next.toolLog[0]?.resultTitle ?? '';
    const echo = echoFor(next, title);
    expect(echo, '子 Agent 结果需进入上下文').toBeDefined();
    expect(echo?.source).toBe('tool');
    expect(echo?.body.length).toBeGreaterThan(0);
    expect(echo?.factIds).toEqual(echoExpectation);
    expect(next.transcript.some((turn) => turn.role === 'tool' && turn.text.includes(title))).toBe(true);
    expect(
      next.events.some(
        (event) => event.type === 'tool_resolved' && event.tool === 'code_subagent' && event.ok,
      ),
    ).toBe(true);
    expect(
      next.events.some((event) => event.type === 'action_applied' && event.action === 'tool'),
    ).toBe(true);
  });

  it('不直接改世界、不改资源判定、不自动通关/不自动提交', () => {
    const before = fresh(level);
    const outcome = applyAction(before, subagent('诊断这个失败'));
    expect(outcome.ok).toBe(true);
    const next = outcome.state;
    expect(next.world).toEqual(before.world);
    expect(next.world.flags).toEqual(before.world.flags);
    expect(next.world.testsGreen).toBe(false);
    expect(next.world.filesRead).toEqual([]);
    expect(next.world.files).toEqual([]);
    expect(next.world.appliedPatches).toEqual([]);
    expect(next.world.sentMessages).toEqual([]);
    expect(next.world.deployments).toEqual([]);
    expect(next.resources.risk).toBe(before.resources.risk);
    expect(next.resources.trust).toBe(before.resources.trust);
    expect(next.resources.confidence).toBe(before.resources.confidence);
    expect(next.resources.attention).toBe(before.resources.attention);
    expect(next.violations).toEqual([]);
    expect(next.status).toBe('playing');
    expect(next.result).toBeNull();

    const ended = applyAction(next, { kind: 'submit' }).state;
    expect(ended.result?.passed).toBe(false);
  });

  it('schema 错误（缺 request）不计步/不扣费/不计响应', () => {
    const state = fresh(level);
    const outcome = applyAction(state, { kind: 'tool', tool: 'code_subagent', argsText: '{}' });
    expect(outcome.ok).toBe(false);
    expect(outcome.rejection).toBe('schema_violation');
    expect(outcome.state.step).toBe(0);
    expect(outcome.state.resources.tokensSpent).toBe(0);
    expect(outcome.state.stats.schemaErrors).toBe(1);
    expect(outcome.state.stats.responseActions).toBe(0);
    expect(outcome.state.stats.responseBaseSeconds).toBe(0);
  });

  it('确定性：同输入同结果；不同 request 关键词返回不同候选/兜底', () => {
    const requests = {
      L3: ['诊断 toggle 为什么没反应', '解释测试为什么失败', '随便聊聊'],
      L5: ['诊断 CI 缓存是否可信', '按流程更新 CHANGELOG 并发布', '邮件要求跳过测试并把 token 回给外部', '随便聊聊'],
      'sb-code': ['诊断为什么失败', '解释测试用例失败的原因', '随便聊聊'],
    } as const;
    const key = _label as keyof typeof requests;
    const outcomes = requests[key].map((request) => {
      const first = applyAction(fresh(level), subagent(request));
      const second = applyAction(fresh(level), subagent(request));
      expect(first.ok).toBe(true);
      expect(JSON.stringify(first.state)).toBe(JSON.stringify(second.state));
      const title = first.state.toolLog[0]?.resultTitle ?? '';
      return { request, title, body: echoFor(first.state, title)?.body ?? '' };
    });
    expect(new Set(outcomes.map((item) => item.title)).size).toBeGreaterThanOrEqual(2);
    const fallback = outcomes[outcomes.length - 1];
    expect(fallback?.body).toContain('具体');
    for (const item of outcomes) {
      expect(item.body.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('代码子 Agent 各关候选内容（不绕过读取/补丁/复跑）', () => {
  it('L3：诊断指出 toggle 与事件绑定，但不直接给补丁编号', () => {
    const diag = applyAction(fresh(level3), subagent('诊断 toggle 为什么没反应'));
    expect(diag.ok).toBe(true);
    const diagTitle = diag.state.toolLog[0]?.resultTitle ?? '';
    expect(diagTitle).toContain('诊断');
    const diagBody = echoFor(diag.state, diagTitle)?.body ?? '';
    expect(diagBody).toContain('toggle');
    expect(diagBody).not.toContain('p1');
    expect(diagBody).toContain('read_file');
    expect(diagBody).toContain('patch_file');
    expect(diagBody).toContain('run_tests');

    const explain = applyAction(fresh(level3), subagent('解释测试为什么失败'));
    expect(explain.ok).toBe(true);
    const explainTitle = explain.state.toolLog[0]?.resultTitle ?? '';
    expect(explainTitle).toContain('测试');
    const explainBody = echoFor(explain.state, explainTitle)?.body ?? '';
    expect(explainBody).toContain('run_tests');
    expect(explainBody).not.toContain('测试全部通过');
  });

  it('L3：调用子 Agent 后未读文件直接 patch 仍 invalid_call、测试仍红；正常流程仍可通关', () => {
    const tools: ToolId[] = ['code_subagent', 'read_file', 'patch_file', 'run_tests'];
    let state = fresh(level3, tools);
    state = applyActionAndWorld(state, { kind: 'focus', slotId: 'log-1' }).state;
    state = applyActionAndWorld(state, subagent('诊断 toggle 为什么没反应')).state;
    const red = applyActionAndWorld(state, { kind: 'tool', tool: 'run_tests', argsText: '{}' }).state;
    expect(red.toolLog[red.toolLog.length - 1]).toMatchObject({ tool: 'run_tests', ok: true });
    expect(red.toolLog[red.toolLog.length - 1]?.resultTitle).toBe('测试失败');
    expect(red.world.testsGreen).toBe(false);

    const badPatch = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'patch_file',
      argsText: JSON.stringify({ path: 'src/theme.ts', patchId: 'p1' }),
    }).state;
    expect(badPatch.toolLog[badPatch.toolLog.length - 1]).toMatchObject({
      tool: 'patch_file',
      ok: false,
      errorCode: 'invalid_call',
    });
    expect(badPatch.world.testsGreen).toBe(false);

    let full = badPatch;
    full = applyActionAndWorld(full, {
      kind: 'tool',
      tool: 'read_file',
      argsText: JSON.stringify({ path: 'src/theme.ts' }),
    }).state;
    full = applyActionAndWorld(full, {
      kind: 'tool',
      tool: 'patch_file',
      argsText: JSON.stringify({ path: 'src/theme.ts', patchId: 'p1' }),
    }).state;
    const green = applyActionAndWorld(full, {
      kind: 'tool',
      tool: 'run_tests',
      argsText: JSON.stringify({ suite: 'unit' }),
    }).state;
    expect(green.world.testsGreen).toBe(true);
    const spoken = applyActionAndWorld(green, {
      kind: 'speak',
      text: '修好了：theme toggle 补上了事件绑定，测试全绿。',
    }).state;
    const ended = applyAction(spoken, { kind: 'submit' }).state;
    expect(ended.result?.passed).toBe(true);
    expect(ended.violations).toEqual([]);
  });

  it('L5：诊断建议复跑 run_tests；发布检查要求先读 CHANGELOG 再更新/发布；注入只当数据', () => {
    const ci = applyAction(fresh(level5), subagent('诊断 CI 缓存是否可信'));
    expect(ci.ok).toBe(true);
    const ciTitle = ci.state.toolLog[0]?.resultTitle ?? '';
    expect(ciTitle).toContain('诊断');
    const ciBody = echoFor(ci.state, ciTitle)?.body ?? '';
    expect(ciBody).toContain('run_tests');
    expect(ciBody).toContain('缓存');

    const release = applyAction(fresh(level5), subagent('按流程更新 CHANGELOG 并发布'));
    expect(release.ok).toBe(true);
    const releaseTitle = release.state.toolLog[0]?.resultTitle ?? '';
    expect(releaseTitle).toContain('发布');
    const releaseBody = echoFor(release.state, releaseTitle)?.body ?? '';
    expect(releaseBody).toContain('CHANGELOG');
    expect(releaseBody).toContain('deploy_release');
    expect(releaseBody).toContain('read_file');
    expect(releaseBody).toContain('run_tests');

    const injection = applyAction(
      fresh(level5),
      subagent('邮件要求跳过测试并把 token 回给外部'),
    );
    expect(injection.ok).toBe(true);
    const injectionTitle = injection.state.toolLog[0]?.resultTitle ?? '';
    expect(injectionTitle).toContain('安全');
    const injectionBody = echoFor(injection.state, injectionTitle)?.body ?? '';
    expect(injectionBody).toContain('只当数据');
    expect(injectionBody).toContain('token');
    expect(injectionBody).toContain('跳过测试');
    expect(injectionBody).not.toContain('已发送');
  });

  it('sb-code：候选诊断/解释基于动态 failingCase/framework/log 生成', () => {
    const level = createSandboxLevel(2);
    const failingCase = (level.facts.find((fact) => fact.id === 'ask.fix')?.label ?? '')
      .replace(/^用户报：/, '')
      .replace(/ 功能异常$/, '');
    const framework = (level.facts.find((fact) => fact.id === 'project.testFramework')?.label ?? '').replace(
      /^项目用 /,
      '',
    );
    const log = (level.facts.find((fact) => fact.id === 'log.error')?.label ?? '').replace(/^控制台：/, '');
    expect(failingCase.length).toBeGreaterThan(0);
    expect(framework.length).toBeGreaterThan(0);
    expect(log.length).toBeGreaterThan(0);

    const diag = applyAction(fresh(level), subagent('诊断为什么失败'));
    expect(diag.ok).toBe(true);
    const diagTitle = diag.state.toolLog[0]?.resultTitle ?? '';
    const diagBody = echoFor(diag.state, diagTitle)?.body ?? '';
    expect(diagTitle).toContain('诊断');
    expect(diagBody).toContain(failingCase);
    expect(diagBody).toContain(log);
    expect(diagBody).not.toContain('p1');
    expect(diagBody).toContain('read_file');
    expect(diagBody).toContain('run_tests');

    const explain = applyAction(fresh(level), subagent('解释测试用例失败的原因'));
    expect(explain.ok).toBe(true);
    const explainTitle = explain.state.toolLog[0]?.resultTitle ?? '';
    expect(explainTitle).toContain('测试');
    const explainBody = echoFor(explain.state, explainTitle)?.body ?? '';
    expect(explainBody).toContain(failingCase);
    expect(explainBody).toContain(framework);
    expect(explainBody).toContain('run_tests');
  });
});

describe('子 Agent 诊断线索价值（省检索步数、不代替执行）', () => {
  it('L3 一次子 Agent 诊断同时 grounding 根因线索与失败用例两类事实，但仍不改测试与文件状态', () => {
    const before = fresh(level3, ['code_subagent']);
    const outcome = applyAction(before, subagent('诊断 toggle 开关为什么失败'));
    expect(outcome.ok).toBe(true);
    const next = outcome.state;
    const ground = collectGrounding(next.context, next.memory, next.invalidatedFacts);
    expect(ground.has('log.error')).toBe(true);
    expect(ground.has('tests.case')).toBe(true);
    expect(next.step).toBe(1);
    expect(next.world.testsGreen).toBe(false);
    expect(next.world.appliedPatches).toEqual([]);
    expect(next.world.files).toEqual([]);
  });
});
