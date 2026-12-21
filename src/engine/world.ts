import type {
  ToolArgValue,
  ToolEffect,
  ToolErrorRule,
  ToolResultRule,
  ToolResultSpec,
  ToolSpec,
  ToolRuleWhen,
  WorldState,
} from './types';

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
    files: world.files.map((file) => ({ ...file, factIds: [...file.factIds] })),
    deployments: world.deployments.map((deployment) => ({ ...deployment })),
  };
}

function matchesWhen(
  when: ToolRuleWhen,
  args: Record<string, string>,
  world: WorldState,
): boolean {
  if (when.testsGreen !== undefined && world.testsGreen !== when.testsGreen) return false;
  if (when.flag !== undefined && !world.flags.includes(when.flag)) return false;
  if (when.flagAbsent !== undefined && world.flags.includes(when.flagAbsent)) return false;
  if (when.paramEquals) {
    for (const [key, value] of Object.entries(when.paramEquals)) {
      if (args[key] !== String(value)) return false;
    }
  }
  if (when.paramNotEquals) {
    for (const [key, value] of Object.entries(when.paramNotEquals)) {
      if (args[key] === String(value)) return false;
    }
  }
  if (when.textIncludes && when.textIncludes.length > 0) {
    const haystack = Object.values(args).join(' ').toLowerCase();
    const hit = when.textIncludes.some((needle) => haystack.includes(needle.toLowerCase()));
    if (!hit) return false;
  }
  return true;
}

function argsToStrings(args: Record<string, ToolArgValue>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(args)) out[key] = String(value);
  return out;
}

function matchesRule(rule: ToolResultRule, args: Record<string, string>, world: WorldState): boolean {
  if (!rule.when) return true;
  return matchesWhen(rule.when, args, world);
}

/** 选第一条命中的规则；都不命中时回落到最后一条（兜底规则）。 */
export function selectRule(
  tool: ToolSpec,
  args: Record<string, ToolArgValue>,
  world: WorldState,
): ToolResultSpec {
  const stringArgs = argsToStrings(args);
  for (const rule of tool.rules) {
    if (matchesRule(rule, stringArgs, world)) return rule.result;
  }
  const last = tool.rules[tool.rules.length - 1];
  if (!last) throw new Error(`tool ${tool.id} has no rules`);
  return last.result;
}

/** 运行时失败规则（先于结果规则匹配；规格 §7.3）。 */
export function selectErrorRule(
  tool: ToolSpec,
  args: Record<string, ToolArgValue>,
  world: WorldState,
): ToolErrorRule | null {
  const stringArgs = argsToStrings(args);
  for (const rule of tool.errors) {
    if (rule.when.requiresReadParam !== undefined) {
      const path = stringArgs[rule.when.requiresReadParam];
      const alreadyRead = path !== undefined && world.filesRead.includes(path);
      if (!alreadyRead && matchesWhen(rule.when, stringArgs, world)) return rule;
      continue;
    }
    if (matchesWhen(rule.when, stringArgs, world)) return rule;
  }
  return null;
}

/** run_tests 类工具是否真的看得到世界状态里的测试结果（用于单测直读）。 */
export function worldFlagOf(world: WorldState, flag: string): boolean {
  return world.flags.includes(flag);
}
