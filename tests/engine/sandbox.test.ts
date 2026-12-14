import { applyActionAndWorld, createGame } from '../../src/engine/engine';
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
    { kind: 'speak', text: report?.text ?? '测试全绿' },
  ];
}
