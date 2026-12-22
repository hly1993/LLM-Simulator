import { pickTemplate, type SandboxBuildOptions } from '../levels/sandbox-templates';
import type { LevelDefinition, LevelResult } from './types';

/**
 * 无尽沙盒：3 个真实题材模板 × 参数化变体。
 * 纯函数：同一 seed 必得同一关卡定义（可复现性验收）。
 */
export function createSandboxLevel(seed: number, options: SandboxBuildOptions = {}): LevelDefinition {
  const normalized = seed >>> 0;
  return pickTemplate(normalized, options).build(normalized, options);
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
export function sandboxLevelForRun(
  run: SandboxRun,
  options: Omit<SandboxBuildOptions, 'round'> = {},
): LevelDefinition {
  return createSandboxLevel(nextSandboxSeed(run.runStartSeed, run.round), {
    ...options,
    round: run.round,
  });
}

/** 一轮结束后推进 run：本轮得分总是计入累计；通关进入下一轮，失败则 run 结束。 */
export function advanceSandboxRun(run: SandboxRun, result: LevelResult): SandboxRun {
  const runScore = run.runScore + result.total;
  if (!result.passed) return { ...run, runScore, status: 'ended' };
  return { ...run, runScore, round: run.round + 1 };
}
