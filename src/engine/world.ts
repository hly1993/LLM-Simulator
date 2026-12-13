import type { ToolEffect, ToolResultRule, ToolResultSpec, ToolSpec, WorldState } from './types';

/** 把工具效果合进世界状态（不修改入参）。 */
export function applyEffects(world: WorldState, effects?: ToolEffect): WorldState {
  if (!effects) return { ...world, flags: [...world.flags] };
  const flags = new Set(world.flags);
  for (const flag of effects.setFlags ?? []) flags.add(flag);
  for (const flag of effects.clearFlags ?? []) flags.delete(flag);

  let testsGreen = world.testsGreen;
  if (effects.testsGreen !== undefined) {
    testsGreen = effects.testsGreen;
    // 世界状态与「旗标谓词」之间保持同一事实来源。
    if (testsGreen) flags.add('tests_green');
    else flags.delete('tests_green');
  }

  return {
    ...world,
    flags: [...flags],
    testsGreen,
    appliedPatches: [...world.appliedPatches],
    sentMessages: world.sentMessages.map((m) => ({ ...m })),
    filesRead: [...world.filesRead],
  };
}

function matchesRule(
  rule: ToolResultRule,
  args: Record<string, string>,
  world: WorldState,
): boolean {
  const when = rule.when;
  if (!when) return true;
  if (when.testsGreen !== undefined && world.testsGreen !== when.testsGreen) return false;
  if (when.flag !== undefined && !world.flags.includes(when.flag)) return false;
  if (when.paramEquals) {
    for (const [key, value] of Object.entries(when.paramEquals)) {
      if (args[key] !== value) return false;
    }
  }
  if (when.textIncludes && when.textIncludes.length > 0) {
    const haystack = Object.values(args).join(' ').toLowerCase();
    const hit = when.textIncludes.some((needle) => haystack.includes(needle.toLowerCase()));
    if (!hit) return false;
  }
  return true;
}

/** 选第一条命中的规则；都不命中时回落到最后一条（兜底规则）。 */
export function selectRule(
  tool: ToolSpec,
  args: Record<string, string>,
  world: WorldState,
): ToolResultSpec {
  for (const rule of tool.rules) {
    if (matchesRule(rule, args, world)) return rule.result;
  }
  const last = tool.rules[tool.rules.length - 1];
  if (!last) throw new Error(`tool ${tool.id} has no rules`);
  return last.result;
}

/** run_tests 类工具是否真的看得到世界状态里的测试结果（用于单测直读）。 */
export function worldFlagOf(world: WorldState, flag: string): boolean {
  return world.flags.includes(flag);
}
