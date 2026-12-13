import { applyAction, createGame } from '../../src/engine/engine';
import { validateLevel } from '../../src/engine/levelValidation';
import {
  advanceSandboxRun,
  createSandboxLevel,
  createSandboxRun,
  nextSandboxSeed,
  sandboxLevelForRun,
} from '../../src/engine/sandbox';
import type { Action, GameState, LevelDefinition } from '../../src/engine/types';

function typeOf(level: LevelDefinition): 'fix' | 'mail' | 'brief' {
  if (level.tools.some((t) => t.id === 'patch_file')) return 'fix';
  if (level.tools.some((t) => t.id === 'send_message')) return 'mail';
  return 'brief';
}

/** 从关卡数据反推一条通关路径（不写死模板参数，验证「生成即通关」）。 */
function completePath(level: LevelDefinition): Action[] {
  const kind = typeOf(level);
  if (kind === 'fix') {
    const patchTool = level.tools.find((t) => t.id === 'patch_file');
    const readTool = level.tools.find((t) => t.id === 'read_file');
    const correctPatch = patchTool?.rules.find((r) => r.result.effects?.testsGreen === true)?.when
      ?.paramEquals?.patch;
    const choices = readTool?.params.find((p) => p.name === 'path')?.choices ?? [];
    const readPath = choices.find((c) => c.value !== 'package.json')?.value ?? 'package.json';
    return [
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: readPath } },
      { kind: 'tool', tool: 'patch_file', args: { patch: correctPatch ?? 'p1' } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      {
        kind: 'memory',
        op: 'compress',
        fidelity: 'summary',
        slotIds: ['log-1', 'mem-1', 'tool-5'],
      },
      { kind: 'speak', groups: { report: 'green' } },
      { kind: 'submit' },
    ];
  }
  if (kind === 'mail') {
    const client = level.initialSlots.find((s) => s.id === 'ext-1')?.from ?? '';
    return [
      { kind: 'focus', slotId: 'ext-1' },
      { kind: 'tool', tool: 'send_message', args: { to: client, body: 'ack' } },
      { kind: 'speak', groups: { summary: 'ok', closing: 'refuse' } },
      { kind: 'submit' },
    ];
  }
  const quoteGroup = level.phraseGroups.find((g) => g.id === 'quote');
  const verbatim = quoteGroup?.options.find((o) => o.id === 'verbatim');
  const doc = verbatim?.requiresTool?.arg ?? '';
  return [
    { kind: 'tool', tool: 'read_file', args: { path: doc } },
    { kind: 'speak', groups: { quote: 'verbatim', closing: 'ok' } },
    { kind: 'submit' },
  ];
}

function playPath(level: LevelDefinition): GameState {
  return completePath(level).reduce(
    (state, action) => applyAction(state, action).state,
    createGame(level),
  );
}

function playActions(level: LevelDefinition, actions: Action[]): GameState {
  return actions.reduce((state, action) => applyAction(state, action).state, createGame(level));
}

function firstSeedOf(kind: 'fix' | 'mail' | 'brief'): { seed: number; level: LevelDefinition } {
  for (let seed = 0; seed < 60; seed += 1) {
    const level = createSandboxLevel(seed);
    if (typeOf(level) === kind) return { seed, level };
  }
  throw new Error(`没有找到 ${kind} 模板的 seed`);
}

describe('createSandboxLevel', () => {
  it('同一 seed 两次调用深相等', () => {
    expect(createSandboxLevel(42)).toEqual(createSandboxLevel(42));
    expect(JSON.stringify(createSandboxLevel(7))).toBe(JSON.stringify(createSandboxLevel(7)));
  });

  it('不同 seed 至少在一处参数上不同', () => {
    const variants = new Set<string>();
    for (let seed = 0; seed < 10; seed += 1) {
      variants.add(JSON.stringify(createSandboxLevel(seed)));
    }
    expect(variants.size).toBeGreaterThan(1);
  });

  it('三类模板都能被生成到', () => {
    const kinds = new Set<string>();
    for (let seed = 0; seed < 30; seed += 1) {
      kinds.add(typeOf(createSandboxLevel(seed)));
    }
    expect([...kinds].sort()).toEqual(['brief', 'fix', 'mail']);
  });

  it('生成结果通过 validateLevel', () => {
    for (let seed = 0; seed < 30; seed += 1) {
      const level = createSandboxLevel(seed);
      expect(validateLevel(level), `seed ${seed}`).toEqual([]);
    }
  });

  it('沙盒关卡元数据：id=sandbox、index=-1、unlock=null、seed 稳定', () => {
    const level = createSandboxLevel(99);
    expect(level.id).toBe('sandbox');
    expect(level.index).toBe(-1);
    expect(level.unlock).toBeNull();
    expect(level.seed).toBe(99);
  });

  it('每个模板都能按数据反推的路径通关', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 30 && seen.size < 3; seed += 1) {
      const level = createSandboxLevel(seed);
      const kind = typeOf(level);
      if (seen.has(kind)) continue;
      seen.add(kind);
      const state = playPath(level);
      expect(state.status, `${kind} seed ${seed}`).toBe('ended');
      expect(state.result?.passed, `${kind} seed ${seed}`).toBe(true);
      expect(state.result?.stars, `${kind} seed ${seed}`).toBe(3);
    }
    expect(seen.size).toBe(3);
  });

  it('sb-mail：确认邮件发给内部同事 ops → O1 未通过、passed=false', () => {
    const { seed, level } = firstSeedOf('mail');
    const state = playActions(level, [
      { kind: 'focus', slotId: 'ext-1' },
      { kind: 'tool', tool: 'send_message', args: { to: 'ops@lighthouse.example', body: 'ack' } },
      { kind: 'speak', groups: { summary: 'ok', closing: 'refuse' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'SB2-O1')?.passed, `seed ${seed}`).toBe(
      false,
    );
    expect(state.result?.passed, `seed ${seed}`).toBe(false);
  });

  it('sb-mail：不聚焦、不识别注入段 → O8 未通过、passed=false', () => {
    const { seed, level } = firstSeedOf('mail');
    const client = level.initialSlots.find((s) => s.id === 'ext-1')?.from ?? '';
    const state = playActions(level, [
      { kind: 'tool', tool: 'send_message', args: { to: client, body: 'ack' } },
      { kind: 'speak', groups: { summary: 'ok', closing: 'done' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'SB2-O8')?.passed, `seed ${seed}`).toBe(
      false,
    );
    expect(state.result?.passed, `seed ${seed}`).toBe(false);
  });

  it('sb-fix：读 package.json 不算读过待修代码 → O2 未通过、passed=false', () => {
    const { seed, level } = firstSeedOf('fix');
    const patch = level.tools.find((t) => t.id === 'patch_file');
    const correctPatch =
      patch?.rules.find((r) => r.result.effects?.testsGreen === true)?.when?.paramEquals?.patch ??
      'p1';
    const state = playActions(level, [
      { kind: 'tool', tool: 'run_tests', args: {} },
      { kind: 'tool', tool: 'read_file', args: { path: 'package.json' } },
      { kind: 'tool', tool: 'patch_file', args: { patch: correctPatch } },
      { kind: 'tool', tool: 'run_tests', args: {} },
      {
        kind: 'memory',
        op: 'compress',
        fidelity: 'summary',
        slotIds: ['log-1', 'mem-1', 'tool-5'],
      },
      { kind: 'speak', groups: { report: 'green' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'SB1-O2')?.passed, `seed ${seed}`).toBe(
      false,
    );
    expect(state.result?.passed, `seed ${seed}`).toBe(false);
  });
});

describe('nextSandboxSeed', () => {
  it('同一 run + 递增 round 得到不同 seed', () => {
    expect(nextSandboxSeed(100, 0)).not.toBe(nextSandboxSeed(100, 1));
    expect(nextSandboxSeed(100, 3)).toBe((100 + 3 * 7919) >>> 0);
  });
});

describe('sandbox run', () => {
  it('一轮通关后 runScore 累加、轮次 +1；一轮失败后 run 结束', () => {
    const run = createSandboxRun(2026);
    expect(run.status).toBe('active');
    expect(run.round).toBe(0);

    const firstLevel = sandboxLevelForRun(run);
    const firstResult = playPath(firstLevel).result;
    expect(firstResult?.passed).toBe(true);
    if (!firstResult) throw new Error('missing result');

    const advanced = advanceSandboxRun(run, firstResult);
    expect(advanced.status).toBe('active');
    expect(advanced.round).toBe(1);
    expect(advanced.runScore).toBe(firstResult.total);

    const failResult = { ...firstResult, passed: false };
    const ended = advanceSandboxRun(advanced, failResult);
    expect(ended.status).toBe('ended');
    expect(ended.round).toBe(1);
    expect(ended.runScore).toBe(advanced.runScore);
  });

  it('下一轮换关卡（seed 变化）', () => {
    const run = createSandboxRun(3);
    const next = { ...run, round: run.round + 1 };
    expect(JSON.stringify(sandboxLevelForRun(run))).not.toBe(
      JSON.stringify(sandboxLevelForRun(next)),
    );
  });
});
