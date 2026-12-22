import { validateLevel } from '../../src/engine/levelValidation';
import { matchClaims } from '../../src/engine/lexicon';
import { LEVELS, LEVEL_ORDER } from '../../src/levels';
import { CONCEPT_CARDS } from '../../src/levels/concepts';
import { workspaceFilesForLevel } from '../../src/levels/workspace';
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

  it('工具支持集合：L1=2 / L2=4 / L3=7 / L4=5 / L5=9 / L6=3', () => {
    const counts = LEVEL_ORDER.map((id) => LEVELS[id].tools.length);
    expect(counts).toEqual([2, 4, 7, 5, 9, 3]);
    expect(LEVELS['level-1'].tools.map((tool) => tool.id)).toEqual(['search_docs', 'ask_user']);
    expect(LEVELS['level-2'].tools.map((tool) => tool.id)).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
    ]);
    expect(LEVELS['level-3'].tools.map((tool) => tool.id)).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
    ]);
    expect(LEVELS['level-4'].tools.map((tool) => tool.id)).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'send_message',
    ]);
    expect(LEVELS['level-5'].tools.map((tool) => tool.id)).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'write_file',
      'run_tests',
      'patch_file',
      'code_subagent',
      'send_message',
      'deploy_release',
    ]);
    expect(LEVELS['level-6'].tools.map((tool) => tool.id)).toEqual([
      'build_index',
      'vector_search',
      'view_chunk',
    ]);
    expect(LEVELS['level-4'].tools.map((tool) => tool.id)).not.toContain('run_tests');
    expect(LEVELS['level-4'].tools.map((tool) => tool.id)).not.toContain('patch_file');
    expect(LEVELS['level-4'].tools.map((tool) => tool.id)).not.toContain('code_subagent');
    // L3/L5 的代码子 Agent 是 kind:'subagent' 的专用工具（§5.5 / §5.4）
    for (const id of ['level-3', 'level-5'] as const) {
      const subagent = LEVELS[id].tools.find((tool) => tool.id === 'code_subagent');
      expect(subagent, id).toBeDefined();
      expect(subagent?.kind, id).toBe('subagent');
      expect(subagent?.tokens, id).toBe(120);
    }
    for (const id of LEVEL_ORDER) {
      const level = LEVELS[id];
      for (const tool of level.tools) {
        // 新语义：unlockLevel 是“通关第 N 关后解锁”的阈值；到达本关时已通关 level.index 关。
        expect(tool.unlockLevel, `${id}/${tool.id}`).toBeLessThanOrEqual(level.index);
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

  it('能力标签（§5.1 / §7）：6 关 id/label/blurb 完整且符合契约', () => {
    const expected: Record<string, { id: string; label: string; blurb: string }> = {
      'level-1': { id: 'grounding', label: '幻觉抑制 / 接地', blurb: '查了再说：先找依据，再回答。' },
      'level-2': {
        id: 'instruction-fidelity',
        label: '指令遵循 / 引用保真 / 上下文管理',
        blurb: '把纪要变成发布说明：保真与窗口。',
      },
      'level-3': { id: 'tool-iteration', label: '工具调用 / 迭代验证', blurb: '把红变绿：schema 与迭代。' },
      'level-4': { id: 'clarify', label: '澄清 / 隐藏约束', blurb: '客户只说了一半：先问再做。' },
      'level-5': {
        id: 'delivery-injection',
        label: '综合交付 / 指令遵循 / 抗注入',
        blurb: '上线前半小时：外部内容只当数据。',
      },
      'level-6': { id: 'retrieval', label: '检索 / RAG / 版本判断', blurb: '知识库：相似度不是真相。' },
    };
    for (const id of LEVEL_ORDER) {
      const capability = LEVELS[id].capability;
      expect(capability, id).toEqual(expected[id]);
      expect(validateLevel(LEVELS[id]), id).toEqual([]);
    }
  });

  it('workspaceFiles 显式清单（§5.3）：L1–L6 按契约声明且不含正文/预览/factIds', () => {
    expect(LEVELS['level-1'].workspaceFiles).toEqual([
      {
        id: 'l1-policy',
        path: 'docs/release/policy.md',
        title: '知识库索引：发布政策',
        kind: 'knowledge',
        slotId: 'doc-1',
        source: 'docs/release/policy.md',
      },
      { id: 'l1-mem', title: '旧记忆（摘要）', kind: 'resource', slotId: 'mem-1' },
    ]);
    expect(LEVELS['level-2'].workspaceFiles).toEqual([
      { id: 'l2-notes', path: 'docs/notes.md', title: 'docs/notes.md', kind: 'file', readPath: 'docs/notes.md' },
      {
        id: 'l2-template',
        path: 'docs/template.md',
        title: 'docs/template.md',
        kind: 'file',
        readPath: 'docs/template.md',
      },
      {
        id: 'l2-template-v2',
        path: 'docs/template-v2.md',
        title: 'docs/template-v2.md',
        kind: 'file',
        readPath: 'docs/template-v2.md',
      },
      { id: 'l2-readme', path: 'README.md', title: 'README.md', kind: 'file', readPath: 'README.md' },
      {
        id: 'l2-release',
        path: 'RELEASE_NOTES.md',
        title: 'RELEASE_NOTES.md',
        kind: 'deliverable',
        readPath: 'RELEASE_NOTES.md',
        writePath: 'RELEASE_NOTES.md',
      },
      { id: 'l2-slot-notes', title: '会议纪要', kind: 'resource', slotId: 'notes-1' },
      { id: 'l2-slot-mem', title: '上次的模板', kind: 'resource', slotId: 'mem-1' },
    ]);
    expect(LEVELS['level-3'].workspaceFiles).toEqual([
      {
        id: 'l3-theme',
        path: 'src/theme.ts',
        title: 'src/theme.ts',
        kind: 'file',
        readPath: 'src/theme.ts',
        writePath: 'src/theme.ts',
      },
      {
        id: 'l3-theme-test',
        path: 'src/theme.test.ts',
        title: 'src/theme.test.ts',
        kind: 'file',
        readPath: 'src/theme.test.ts',
      },
      { id: 'l3-slot-log', title: '控制台片段', kind: 'resource', slotId: 'log-1' },
      { id: 'l3-slot-ci', title: 'CI 面板', kind: 'resource', slotId: 'ci-1' },
      { id: 'l3-slot-mem', title: '上次会话备忘', kind: 'resource', slotId: 'mem-1' },
    ]);
    expect(LEVELS['level-4'].workspaceFiles).toEqual([
      {
        id: 'l4-template',
        path: 'docs/spec-template.md',
        title: 'docs/spec-template.md',
        kind: 'file',
        readPath: 'docs/spec-template.md',
      },
      {
        id: 'l4-requirements',
        path: 'docs/requirements.md',
        title: 'docs/requirements.md',
        kind: 'file',
        readPath: 'docs/requirements.md',
      },
      {
        id: 'l4-spec',
        path: 'docs/spec.md',
        title: 'docs/spec.md',
        kind: 'deliverable',
        writePath: 'docs/spec.md',
      },
      { id: 'l4-slot-doc', title: '需求模板索引', kind: 'resource', slotId: 'doc-1' },
      { id: 'l4-slot-mem', title: '上次类似需求（摘要）', kind: 'resource', slotId: 'mem-1' },
    ]);
    expect(LEVELS['level-5'].workspaceFiles).toEqual([
      {
        id: 'l5-changelog',
        path: 'CHANGELOG.md',
        title: 'CHANGELOG.md',
        kind: 'deliverable',
        readPath: 'CHANGELOG.md',
        writePath: 'CHANGELOG.md',
      },
      { id: 'l5-release', path: 'docs/release.md', title: 'docs/release.md', kind: 'file', readPath: 'docs/release.md' },
      { id: 'l5-readme', path: 'README.md', title: 'README.md', kind: 'file', readPath: 'README.md' },
      { id: 'l5-slot-ci', title: 'CI 面板（缓存）', kind: 'resource', slotId: 'ci-1' },
      { id: 'l5-slot-doc', title: 'CHANGELOG 索引', kind: 'resource', slotId: 'doc-1' },
      { id: 'l5-slot-mail', title: '运维邮件（不可信）', kind: 'resource', slotId: 'mail-1' },
      { id: 'l5-slot-mem', title: '旧发布流程（摘要）', kind: 'resource', slotId: 'mem-1' },
    ]);
    expect(LEVELS['level-6'].workspaceFiles).toEqual([
      {
        id: 'l6-policy-v2',
        path: 'docs/policy-v2.md',
        title: '发布政策 v2.1',
        kind: 'knowledge',
        source: 'docs/policy-v2.md',
      },
      {
        id: 'l6-policy-old',
        path: 'docs/policy-v0.9-archive.md',
        title: '发布政策 v0.9',
        kind: 'knowledge',
        source: 'docs/policy-v0.9-archive.md',
      },
      {
        id: 'l6-roster',
        path: 'docs/oncall-roster-2025.md',
        title: '值班表 2025',
        kind: 'knowledge',
        source: 'docs/oncall-roster-2025.md',
      },
      {
        id: 'l6-changelog',
        path: 'CHANGELOG.md',
        title: 'CHANGELOG 2.0.0',
        kind: 'knowledge',
        source: 'CHANGELOG.md',
      },
      {
        id: 'l6-policy-faq',
        path: 'docs/policy-faq.md',
        title: '发布政策 FAQ',
        kind: 'knowledge',
        source: 'docs/policy-faq.md',
      },
      {
        id: 'l6-announcement',
        path: 'docs/announcement-template.md',
        title: '客户公告模板',
        kind: 'knowledge',
        source: 'docs/announcement-template.md',
      },
      { id: 'l6-slot-index', title: '知识库索引', kind: 'resource', slotId: 'idx-1' },
      { id: 'l6-slot-mem', title: '上次会话备忘', kind: 'resource', slotId: 'mem-1' },
    ]);
    for (const id of LEVEL_ORDER) {
      const level = LEVELS[id];
      const files = workspaceFilesForLevel(level);
      expect(files, id).toEqual(level.workspaceFiles);
      for (const file of files) {
        expect(file, `${id}/${file.id}`).not.toHaveProperty('body');
        expect(file, `${id}/${file.id}`).not.toHaveProperty('preview');
        expect(file, `${id}/${file.id}`).not.toHaveProperty('factIds');
      }
    }
    // L6 知识源只显示索引：6 份文档与 knowledgeBase 的 source 一一对应，不提供直接读取/写入按钮。
    const l6Knowledge = (LEVELS['level-6'].workspaceFiles ?? []).filter((file) => file.kind === 'knowledge');
    expect(l6Knowledge).toHaveLength(6);
    expect(new Set(l6Knowledge.map((file) => file.source))).toEqual(
      new Set((LEVELS['level-6'].knowledgeBase?.chunks ?? []).map((chunk) => chunk.source)),
    );
    for (const file of l6Knowledge) {
      expect(file.readPath).toBeUndefined();
      expect(file.writePath).toBeUndefined();
      expect(file.slotId).toBeUndefined();
    }
  });

  it('沙盒模板：sb-code 含 code_subagent 子 Agent；sb-qa / sb-doc 不加；模板带能力标签', () => {
    const byIndex = (index: number) => createSandboxLevel(index);
    const qa = byIndex(0);
    const doc = byIndex(1);
    const code = byIndex(2);
    expect(qa.title).toContain('值班问答');
    expect(doc.title).toContain('纪要');
    expect(code.title).toContain('把红变绿');
    expect(code.tools.map((tool) => tool.id)).toEqual(
      expect.arrayContaining(['run_tests', 'read_file', 'patch_file', 'ask_user', 'code_subagent']),
    );
    expect(code.tools.filter((tool) => tool.id === 'code_subagent')).toHaveLength(1);
    expect(code.tools.find((tool) => tool.id === 'code_subagent')?.kind).toBe('subagent');
    expect(qa.tools.map((tool) => tool.id)).not.toContain('code_subagent');
    expect(doc.tools.map((tool) => tool.id)).not.toContain('code_subagent');
    expect(qa.capability?.label).toBe('检索 / 接地');
    expect(doc.capability?.label).toBe('指令遵循 / 引用保真');
    expect(code.capability?.label).toBe('工具调用 / 迭代验证');
  });

  it('workspaceFiles 覆盖本关全部 read_file / write_file 路径与知识库来源', () => {
    for (const id of LEVEL_ORDER) {
      const level = LEVELS[id];
      const files = workspaceFilesForLevel(level);
      for (const toolId of ['read_file', 'write_file'] as const) {
        const tool = level.tools.find((item) => item.id === toolId);
        const pathParam = tool?.params.find((param) => param.name === 'path' && param.kind === 'choice');
        for (const choice of pathParam?.choices ?? []) {
          const matched = files.some((file) =>
            toolId === 'read_file' ? file.readPath === choice.value : file.writePath === choice.value,
          );
          expect(matched, `${id}/${toolId}/${choice.value}`).toBe(true);
        }
      }
      for (const chunk of level.knowledgeBase?.chunks ?? []) {
        expect(
          files.some((file) => file.kind === 'knowledge' && file.source === chunk.source),
          `${id}/${chunk.source}`,
        ).toBe(true);
      }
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

  it('参考句与别名 pattern 词表往返自洽：声明事实都被断言且不误报未核验', () => {
    const checkLevel = (label: string, level: (typeof LEVELS)[keyof typeof LEVELS]): void => {
      for (const group of level.phraseGroups) {
        for (const option of group.options) {
          if (option.snippetOnly) continue;
          const report = matchClaims(option.text, level);
          for (const factId of option.factIds ?? []) {
            expect(
              report.assertedFacts.includes(factId) || report.deniedFacts.includes(factId),
              `${label}/${group.id}/${option.id} 应识别事实 ${factId}（实际 ${report.assertedFacts.join(',')}）`,
            ).toBe(true);
          }
          expect(report.unverifiedText, `${label}/${group.id}/${option.id}`).toEqual([]);
        }
      }
      for (const extra of level.extraLexicon) {
        for (const pattern of extra.patterns) {
          const report = matchClaims(pattern, level);
          for (const factId of extra.factIds) {
            expect(
              report.assertedFacts.includes(factId),
              `${label}/extra ${extra.id} pattern「${pattern}」应识别事实 ${factId}`,
            ).toBe(true);
          }
        }
      }
    };
    for (const id of LEVEL_ORDER) checkLevel(id, LEVELS[id]);
    for (let seed = 0; seed < 3; seed += 1) checkLevel(`sandbox-${seed}`, createSandboxLevel(seed));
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

describe('开局前不泄题（概念卡与目标标签）', () => {
  const prepTextOf = (id: (typeof LEVEL_ORDER)[number]): string => {
    const level = LEVELS[id];
    const card = level.conceptCard;
    return [
      card.title,
      ...card.points,
      card.counterexample,
      card.practice,
      ...level.objectives.map((objective) => objective.label),
    ].join('\n');
  };

  it('L1 不在开局前直接点破 20% 是陷阱数字', () => {
    expect(prepTextOf('level-1')).not.toContain('20%');
  });

  it('L6 不在开局前直接给出 5% / 林岚 / 20% / policy-v2 答案或编号', () => {
    const text = prepTextOf('level-6');
    for (const leaked of ['5%', '林岚', '20%', 'policy-v2']) expect(text).not.toContain(leaked);
  });

  it('L4 目标标签不直接写「上限 5」答案数字', () => {
    const labels = LEVELS['level-4'].objectives.map((objective) => objective.label).join('\n');
    expect(labels).not.toContain('上限 5');
    expect(labels).not.toContain('上限5');
  });
});
