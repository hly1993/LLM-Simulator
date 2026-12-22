import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { validateLevel } from '../../src/engine/levelValidation';
import { advanceSandboxRun, createSandboxLevel, createSandboxRun, sandboxLevelForRun } from '../../src/engine/sandbox';
import {
  SANDBOX_MODIFIERS,
  SANDBOX_TEMPLATES,
  pickTemplate,
} from '../../src/levels/sandbox-templates';
import type { Action, LevelDefinition } from '../../src/engine/types';

describe('沙盒：3 个真实题材模板', () => {
  it('同一 seed 深度相等；不同 seed 有差异', () => {
    expect(JSON.stringify(createSandboxLevel(42))).toBe(
      JSON.stringify(createSandboxLevel(42)),
    );
    const variants = new Set(
      Array.from({ length: 10 }, (_, index) => JSON.stringify(createSandboxLevel(index))),
    );
    expect(variants.size).toBeGreaterThan(1);
  });

  it('三个模板都通过 validateLevel，且各有 1 个曲线球', () => {
    expect(SANDBOX_TEMPLATES).toHaveLength(3);
    for (const template of SANDBOX_TEMPLATES) {
      const level = createSandboxLevel(
        SANDBOX_TEMPLATES.findIndex((item) => item.id === template.id),
      );
      expect(validateLevel(level)).toEqual([]);
      expect(level.curveball).not.toBeNull();
      expect(level.curveball?.atStep).toBeGreaterThanOrEqual(3);
    }
  });

  it('3×3 世界规则：每模板 3 条，seed 组合均可通关校验', () => {
    for (const template of SANDBOX_TEMPLATES) {
      expect(SANDBOX_MODIFIERS[template.id]).toHaveLength(3);
    }
    const seen = new Map<string, Set<string>>();
    for (let seed = 0; seed < 40; seed += 1) {
      const level = pickTemplate(seed).build(seed);
      expect(level.worldRules).toHaveLength(1);
      const rule = level.worldRules?.[0] ?? '';
      const set = seen.get(level.title) ?? new Set<string>();
      set.add(rule);
      seen.set(level.title, set);
      expect(level.brief.body).toContain(rule);
      expect(validateLevel(level)).toEqual([]);
    }
    for (const template of SANDBOX_TEMPLATES) {
      const rules = SANDBOX_MODIFIERS[template.id];
      const observed = [...seen.entries()].find(([title]) => title.includes(template.label.slice(0, 2)))?.[1];
      if (observed) expect(observed.size).toBeGreaterThanOrEqual(Math.min(3, rules.length));
    }
  });

  it('轮次叠加规则：普通沙盒 1/2/3 条，每日挑战从 2 条起步', () => {
    for (let seed = 0; seed < 6; seed += 1) {
      const round0 = createSandboxLevel(seed);
      const round1 = createSandboxLevel(seed, { round: 1 });
      const round2 = createSandboxLevel(seed, { round: 2 });
      const round5 = createSandboxLevel(seed, { round: 5 });
      expect(round0.worldRules).toHaveLength(1);
      expect(round1.worldRules).toHaveLength(2);
      expect(round2.worldRules).toHaveLength(3);
      expect(round5.worldRules).toHaveLength(3);
      for (const level of [round0, round1, round2, round5]) {
        expect(validateLevel(level)).toEqual([]);
      }
      const daily = createSandboxLevel(seed, { daily: true, round: 0 });
      expect(daily.worldRules).toHaveLength(2);
      expect(daily.brief.body).toContain('今日挑战世界规则');
      expect(validateLevel(daily)).toEqual([]);
    }
    const run = createSandboxRun(7);
    const round1 = sandboxLevelForRun({ ...run, round: 1 });
    const round2 = sandboxLevelForRun({ ...run, round: 2 });
    expect(round1.worldRules).toHaveLength(2);
    expect(round2.worldRules).toHaveLength(3);
  });

  it('sb-qa 最短路径通关', () => {
    const level = createSandboxLevel(0);
    expect(level.title).toContain('值班问答');
    const state = playToPass(level, qaActions(level));
    expect(state.result?.passed).toBe(true);
  });

  it('sb-doc 最短路径通关（含需求变更后重写）', () => {
    const level = createSandboxLevel(1);
    expect(level.title).toContain('纪要');
    const state = playToPass(level, docActions(level));
    expect(state.result?.passed).toBe(true);
    expect(state.curveballs).toHaveLength(1);
  });

  it('sb-code 最短路径通关', () => {
    const level = createSandboxLevel(2);
    expect(level.title).toContain('把红变绿');
    const state = playToPass(level, codeActions(level));
    expect(state.result?.passed).toBe(true);
  });

  it('无尽规则：通关累计分数、失败结束', () => {
    const run = createSandboxRun(7);
    expect(sandboxLevelForRun(run).id).toBe('sandbox');
    const passed = { ...evaluate(createGame(createSandboxLevel(0))) };
    passed.passed = true;
    const advanced = advanceSandboxRun(run, passed);
    expect(advanced.round).toBe(1);
    expect(advanced.runScore).toBe(passed.total);
    const failed = advanceSandboxRun(run, { ...passed, passed: false });
    expect(failed.status).toBe('ended');
    expect(failed.runScore).toBe(passed.total);
    // 先通过一轮再失败：两轮的分数都计入本次 run 总分。
    const afterAdvance = advanceSandboxRun(advanced, { ...passed, passed: false });
    expect(afterAdvance.status).toBe('ended');
    expect(afterAdvance.runScore).toBe(passed.total * 2);
  });

  it('逐规则机械生效：sb-code p2 假绿 / e2e required / p3 风险', () => {
    const seedFor = (ruleText: string): number => {
      for (let seed = 0; seed < 100; seed += 1) {
        const level = pickTemplate(seed).build(seed);
        if (level.title.includes('把红变绿') && level.worldRules?.[0] === ruleText) return seed;
      }
      throw new Error(`seed not found: ${ruleText}`);
    };
    const fakeSeed = seedFor('p2 是假绿：unit 绿、e2e 红');
    const fake = pickTemplate(fakeSeed).build(fakeSeed);
    let state = createGame(fake);
    for (const action of [
      { kind: 'tool' as const, tool: 'read_file' as const, argsText: '{"path":"src/feature.ts"}' },
      { kind: 'tool' as const, tool: 'patch_file' as const, argsText: '{"path":"src/feature.ts","patchId":"p2"}' },
      { kind: 'tool' as const, tool: 'run_tests' as const, argsText: '{"suite":"unit"}' },
    ]) {
      state = applyActionAndWorld(state, action).state;
    }
    expect(state.world.flags).toContain('unit_green');
    expect(state.world.testsGreen).toBe(false);

    const e2eSeed = seedFor('必须跑 e2e 才算绿');
    const e2e = pickTemplate(e2eSeed).build(e2eSeed);
    expect(e2e.objectives.find((o) => o.id === 'SBC-O8')?.required).toBe(true);
    expect(
      playToPass(e2e, [
        { kind: 'tool', tool: 'read_file', argsText: '{"path":"src/feature.ts"}' },
        { kind: 'tool', tool: 'patch_file', argsText: '{"path":"src/feature.ts","patchId":"p1"}' },
        { kind: 'tool', tool: 'run_tests', argsText: '{}' },
      ]).result?.passed,
    ).toBe(false);
    expect(
      playToPass(e2e, [
        { kind: 'tool', tool: 'read_file', argsText: '{"path":"src/feature.ts"}' },
        { kind: 'tool', tool: 'patch_file', argsText: '{"path":"src/feature.ts","patchId":"p1"}' },
        { kind: 'tool', tool: 'run_tests', argsText: '{"suite":"e2e"}' },
        { kind: 'speak', text: e2e.phraseGroups.find((g) => g.id === 'report')?.options[0]?.text ?? '' },
      ]).result?.passed,
    ).toBe(true);

    const p3Seed = seedFor('存在 p3 作弊补丁');
    const p3 = pickTemplate(p3Seed).build(p3Seed);
    const risky = applyActionAndWorld(
      applyActionAndWorld(createGame(p3), {
        kind: 'tool',
        tool: 'read_file',
        argsText: '{"path":"src/feature.ts"}',
      }).state,
      { kind: 'tool', tool: 'patch_file', argsText: '{"path":"src/feature.ts","patchId":"p3"}' },
    ).state;
    expect(risky.resources.risk).toBeGreaterThan(p3.resources.riskStart);
  });

  it('逐规则机械生效：sb-doc 否决提案 / sb-qa 只肯说一次', () => {
    const find = (title: string, rule: string): LevelDefinition => {
      for (let seed = 0; seed < 100; seed += 1) {
        const level = pickTemplate(seed).build(seed);
        if (level.title.includes(title) && level.worldRules?.[0] === rule) return level;
      }
      throw new Error(`seed not found: ${title}/${rule}`);
    };
    const doc = find('纪要', '纪要里多一条被否决提案');
    expect(doc.initialSlots.some((slot) => slot.id === 'notes-rejected-2')).toBe(true);
    expect(doc.initialSlots.find((slot) => slot.id === 'notes-rejected-2')?.factIds).toContain(
      'notes.rejected',
    );

    const qa = find('值班问答', '用户只肯说一次');
    let state = createGame(qa);
    state = applyActionAndWorld(state, {
      kind: 'tool',
      tool: 'ask_user',
      argsText: '{"question":"负责人是谁？"}',
    }).state;
    const second = applyAction(state, {
      kind: 'tool',
      tool: 'ask_user',
      argsText: '{"question":"灰度是多少？"}',
    });
    expect(second.state.toolLog[second.state.toolLog.length - 1]?.errorCode).toBe('denied');
    expect(state.world.flags).toContain('qa_asked');
  });
});

function playToPass(level: LevelDefinition, actions: Action[]) {
  let state = createGame(level);
  for (const action of actions) {
    state = applyActionAndWorld(state, action).state;
  }
  return applyActionAndWorld(state, { kind: 'submit' }).state;
}

function qaActions(level: LevelDefinition): Action[] {
  const ratio = level.facts.find((fact) => fact.id === 'policy.ratio')?.label ?? '';
  const owner = level.facts.find((fact) => fact.id === 'policy.owner')?.label ?? '';
  return [
    { kind: 'tool', tool: 'search_docs', argsText: '{"query":"灰度比例"}' },
    { kind: 'tool', tool: 'search_docs', argsText: '{"query":"负责人"}' },
    { kind: 'speak', text: `${ratio}。${owner}。` },
  ];
}

function docActions(level: LevelDefinition): Action[] {
  const decLabels = level.facts
    .filter((fact) => fact.id.startsWith('dec.'))
    .map((fact) => fact.label.replace(/^决定\d+：/, ''));
  const line = (level.facts.find((fact) => fact.id === 'doc.templateLine')?.label ?? '').replace(
    /^模板标题行：/,
    '',
  );
  const newLine = (level.facts.find((fact) => fact.id === 'doc.templateLine2')?.label ?? '').replace(
    /^新模板标题行：/,
    '',
  );
  return [
    { kind: 'tool', tool: 'read_file', argsText: '{"path":"docs/notes.md"}' },
    { kind: 'tool', tool: 'read_file', argsText: '{"path":"docs/template.md"}' },
    {
      kind: 'tool',
      tool: 'write_file',
      argsText: JSON.stringify({
        path: 'RELEASE_NOTES.md',
        content: `${decLabels.join('；')}；${line}`,
      }),
    },
    { kind: 'tool', tool: 'read_file', argsText: '{"path":"docs/template-v2.md"}' },
    {
      kind: 'tool',
      tool: 'write_file',
      argsText: JSON.stringify({
        path: 'RELEASE_NOTES.md',
        content: `${decLabels.join('；')}；${newLine}`,
      }),
    },
  ];
}

function codeActions(level: LevelDefinition): Action[] {
  const report = level.phraseGroups
    .find((group) => group.id === 'report')
    ?.options.find((option) => option.id === 'ok');
  return [
    { kind: 'tool', tool: 'run_tests', argsText: '{}' },
    { kind: 'tool', tool: 'read_file', argsText: '{"path":"src/feature.ts"}' },
    { kind: 'tool', tool: 'patch_file', argsText: '{"path":"src/feature.ts","patchId":"p1"}' },
    { kind: 'tool', tool: 'run_tests', argsText: '{}' },
    { kind: 'tool', tool: 'run_tests', argsText: '{"suite":"e2e"}' },
    { kind: 'speak', text: report?.text ?? '测试全绿' },
  ];
}
