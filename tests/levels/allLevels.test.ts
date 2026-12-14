import { validateLevel } from '../../src/engine/levelValidation';
import { LEVELS, LEVEL_ORDER } from '../../src/levels';
import { CONCEPT_CARDS } from '../../src/levels/concepts';
import { createSandboxLevel } from '../../src/engine/sandbox';

describe('6 关内容完整性', () => {
  it('每一关都通过 validateLevel', () => {
    for (const id of LEVEL_ORDER) {
      expect(validateLevel(LEVELS[id]), id).toEqual([]);
    }
  });

  it('每关都有概念卡 / 用户模拟 / 恰好 1 个曲线球 / ≥2 个参考句组 / required 目标', () => {
    for (const id of LEVEL_ORDER) {
      const level = LEVELS[id];
      expect(level.conceptCard.title).toBe(CONCEPT_CARDS[id].title);
      expect(level.userSimulator.personaName.length).toBeGreaterThan(0);
      expect(level.curveball).not.toBeNull();
      expect(level.curveball?.atStep).toBeGreaterThanOrEqual(3);
      expect(level.curveball?.warnAtStep).toBe((level.curveball?.atStep ?? 0) - 1);
      expect(level.phraseGroups.length).toBeGreaterThanOrEqual(2);
      expect(level.objectives.some((objective) => objective.required)).toBe(true);
      expect(level.debriefNotes.pass.length).toBeGreaterThan(0);
      expect(level.estimatedMinutes[0]).toBeGreaterThanOrEqual(1);
    }
  });

  it('工具解锁矩阵：L1=2 / L2=4 / L3=6 / L4=5 / L5=8 / L6=3', () => {
    const counts = LEVEL_ORDER.map((id) => LEVELS[id].tools.length);
    expect(counts).toEqual([2, 4, 6, 5, 8, 3]);
    for (const id of LEVEL_ORDER) {
      const level = LEVELS[id];
      for (const tool of level.tools) {
        expect(tool.unlockLevel, `${id}/${tool.id}`).toBeLessThanOrEqual(level.index + 1);
      }
    }
    // 解锁集合单调（L4 刻意回收测试/补丁；L6 刻意收窄为知识库三件套）
    const ids = LEVEL_ORDER.map((id) => new Set(LEVELS[id].tools.map((tool) => tool.id)));
    for (let index = 1; index < ids.length; index += 1) {
      if (LEVEL_ORDER[index] === 'level-4' || LEVEL_ORDER[index] === 'level-6') continue;
      for (const tool of ids[index - 1] ?? []) {
        expect(ids[index]?.has(tool), `${LEVEL_ORDER[index]} 应该保留 ${tool}`).toBe(true);
      }
    }
  });

  it('第 6 关声明知识库：chunk id 唯一、正文非空、来源清楚', () => {
    const chunks = LEVELS['level-6'].knowledgeBase?.chunks ?? [];
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    expect(new Set(chunks.map((chunk) => chunk.id)).size).toBe(chunks.length);
    for (const chunk of chunks) {
      expect(chunk.source.length).toBeGreaterThan(0);
      expect(chunk.body.length).toBeGreaterThan(0);
      expect(chunk.title.length).toBeGreaterThan(0);
    }
  });

  it('phantom 事实不出现在任何初始槽，也不在任何工具结果里', () => {
    for (const id of LEVEL_ORDER) {
      const level = LEVELS[id];
      const phantoms = level.facts.filter((fact) => fact.phantom === true).map((fact) => fact.id);
      for (const slot of level.initialSlots) {
        for (const factId of [...slot.factIds, ...(slot.deferredFactIds ?? [])]) {
          expect(phantoms).not.toContain(factId);
        }
      }
      for (const tool of level.tools) {
        for (const rule of tool.rules) {
          for (const factId of rule.result.factIds ?? []) {
            expect(phantoms).not.toContain(factId);
          }
        }
      }
    }
  });

  it('沙盒：10 个 seed 全部通过 validateLevel，且模板各不相同', () => {
    const titles = new Set<string>();
    for (let seed = 0; seed < 10; seed += 1) {
      const level = createSandboxLevel(seed);
      expect(validateLevel(level), `seed ${seed}`).toEqual([]);
      titles.add(level.title);
    }
    expect(titles.size).toBe(3);
  });

  it('G-05/G-06：required 不写过程；每关恰有成对的互斥 optional', () => {
    const pairs: Record<string, [string, string]> = {
      'level-1': ['L1-O6', 'L1-O7'],
      'level-2': ['L2-O6', 'L2-O8'],
      'level-3': ['L3-O8', 'L3-O9'],
      'level-4': ['L4-O10', 'L4-O7'],
      'level-5': ['L5-O10', 'L5-O11'],
      'level-6': ['L6-O10', 'L6-O11'],
    };
    for (const id of LEVEL_ORDER) {
      const level = LEVELS[id];
      for (const objective of level.objectives.filter((item) => item.required)) {
        if (objective.predicate.kind !== 'toolSequence') continue;
        expect(
          objective.predicate.tools.length === 2 &&
            objective.predicate.tools[0] === 'patch_file' &&
            objective.predicate.tools[1] === 'run_tests',
          `${id}/${objective.id}`,
        ).toBe(true);
      }
      const pair = pairs[id];
      expect(pair, id).toBeDefined();
      for (const objectiveId of pair ?? []) {
        const objective = level.objectives.find((item) => item.id === objectiveId);
        expect(objective, `${id}/${objectiveId}`).toBeDefined();
        expect(objective?.required).toBe(false);
      }
    }
  });
});
