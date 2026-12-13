import { pickTemplate, templateBuilder } from '../levels/sandbox-templates';
import type { LevelDefinition, LevelResult } from './types';

/**
 * 无尽沙盒：三层模板（修复 / 邮件注入 / 摘录保真）× 参数化变体。
 * 纯函数：同一 seed 必得同一关卡定义（规格 §10.6 的可复现性验收）。
 */
export function createSandboxLevel(seed: number): LevelDefinition {
  const normalized = seed >>> 0;
  const template = pickTemplate(normalized);
  return templateBuilder(template.id)(normalized, template.rng).level;
}

/** 每轮 seed = runStartSeed + round * 7919（质数步进，避免模板重复）。 */
export function nextSandboxSeed(runStartSeed: number, round: number): number {
  return (runStartSeed + round * 7919) >>> 0;
}

export interface SandboxRun {
  runStartSeed: number;
  round: number;
  runScore: number;
  status: 'active' | 'ended';
}

export function createSandboxRun(runStartSeed: number): SandboxRun {
  return { runStartSeed: runStartSeed >>> 0, round: 0, runScore: 0, status: 'active' };
}

/** 当前轮要玩的关卡。 */
export function sandboxLevelForRun(run: SandboxRun): LevelDefinition {
  return createSandboxLevel(nextSandboxSeed(run.runStartSeed, run.round));
}

/** 一轮结束后推进 run：通关则累加分数并进入下一轮，失败则 run 结束。 */
export function advanceSandboxRun(run: SandboxRun, result: LevelResult): SandboxRun {
  if (!result.passed) return { ...run, status: 'ended' };
  return { ...run, runScore: run.runScore + result.total, round: run.round + 1 };
}
