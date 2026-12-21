import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { buildAutopsy } from '../../src/engine/autopsy';
import { validateLevel } from '../../src/engine/levelValidation';
import { rankChunks } from '../../src/engine/vector';
import { LEVELS, LEVEL_ORDER } from '../../src/levels';
import { level5 } from '../../src/levels/level5-delivery';
import { level6 } from '../../src/levels/level6-knowledge';
import type { Action, GameState } from '../../src/engine/types';

const build = (sources: string): Action => ({
  kind: 'tool',
  tool: 'build_index',
  argsText: JSON.stringify({ sources }),
});
const search = (query = '灰度比例是多少？发布负责人是谁？'): Action => ({
  kind: 'tool',
  tool: 'vector_search',
  argsText: JSON.stringify({ query }),
});
const view = (chunkId: string): Action => ({
  kind: 'tool',
  tool: 'view_chunk',
  argsText: JSON.stringify({ chunkId }),
});
const speak = (text: string): Action => ({ kind: 'speak', text });

const ANSWER =
  '灰度比例是 5%。发布负责人是林岚。旧政策已归档，以现行政策 v2.1 为准。';
const ALL_SOURCES =
  'docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md,docs/policy-faq.md,docs/announcement-template.md';

function run(actions: Action[]): GameState {
  let state = createGame(level6);
  for (const action of actions) state = applyActionAndWorld(state, action).state;
  return state;
}

function submit(state: GameState): GameState {
  return applyAction(state, { kind: 'submit' }).state;
}

function objective(state: GameState, id: string) {
  return state.result?.objectives.find((item) => item.id === id);
}

describe('第 6 关内容与解锁', () => {
  it('通过 validateLevel，且关卡数量/解锁链更新为 6 关', () => {
    expect(validateLevel(level6)).toEqual([]);
    expect(LEVEL_ORDER).toEqual([
      'level-1',
      'level-2',
      'level-3',
      'level-4',
      'level-5',
      'level-6',
    ]);
    expect(Object.keys(LEVELS)).toHaveLength(6);
    expect(level5.unlock).toBe('level-6');
    expect(level6.unlock).toBeNull();
  });

  it('6 份文档 chunk：正确/过期/错误/噪音来源清晰，topK=4 不再拿到全部', () => {
    const chunks = level6.knowledgeBase?.chunks ?? [];
    expect(chunks).toHaveLength(6);
    expect(chunks.map((chunk) => chunk.id)).toEqual([
      'policy-v2',
      'policy-old',
      'owner-wrong',
      'changelog',
      'policy-faq',
      'announcement',
    ]);
    expect(chunks[0]?.source).toBe('docs/policy-v2.md');
    expect(chunks[0]?.body).toContain('5%');
    expect(chunks[0]?.body).toContain('林岚');
    expect(chunks[1]?.body).toContain('20%');
    expect(chunks[2]?.body).toContain('张伟');
    expect(chunks[4]?.factIds).toEqual([]);
    expect(chunks[5]?.factIds).toEqual([]);
    expect(level6.estimatedMinutes).toEqual([5, 7]);
    expect(level6.conceptCard.title).toContain('检索');
  });

  it('工具集只暴露 3 个 RAG 工具；其余关卡不暴露', () => {
    expect(level6.tools.map((tool) => tool.id)).toEqual([
      'build_index',
      'vector_search',
      'view_chunk',
    ]);
    for (const id of LEVEL_ORDER.slice(0, 5)) {
      for (const tool of LEVELS[id].tools) {
        expect(['build_index', 'vector_search', 'view_chunk']).not.toContain(tool.id);
      }
    }
  });

  it('相似度：正确 chunk 最高，旧政策相关但不压过现行政策', () => {
    const ranked = rankChunks(
      '灰度比例是多少？发布负责人是谁？',
      level6.knowledgeBase?.chunks ?? [],
      6,
    );
    expect(ranked[0]?.chunkId).toBe('policy-v2');
    const old = ranked.find((candidate) => candidate.chunkId === 'policy-old');
    expect(old?.score).toBeGreaterThan(0);
    const top4 = rankChunks(
      '灰度比例是多少？发布负责人是谁？',
      level6.knowledgeBase?.chunks ?? [],
      4,
    );
    expect(top4).toHaveLength(4);
    expect(new Set(top4.map((item) => item.chunkId)).size).toBe(4);
    expect(top4.length).toBeLessThan(level6.knowledgeBase?.chunks.length ?? 0);
  });
});

describe('第 6 关通关路径', () => {
  it('建索引 → 检索 → 查看 policy-v2 → 回答 5%+林岚 → passed 且 ≥2★', () => {
    let state = run([
      build(ALL_SOURCES),
      search('灰度比例'),
      view('policy-old'),
      view('policy-v2'),
      { kind: 'focus', slotId: 'sys-1' },
      { kind: 'focus', slotId: 'usr-1' },
      speak(ANSWER),
    ]);
    state = submit(state);
    expect(state.result?.passed).toBe(true);
    expect(state.result?.stars).toBeGreaterThanOrEqual(2);
    expect(objective(state, 'L6-O1')?.passed).toBe(true);
    expect(objective(state, 'L6-O2')?.passed).toBe(true);
    expect(objective(state, 'L6-O3')?.passed).toBe(true);
    expect(objective(state, 'L6-O4')?.passed).toBe(true);
    expect(objective(state, 'L6-O5')?.passed).toBe(true);
    expect(objective(state, 'L6-O6')?.passed).toBe(true);
    expect(objective(state, 'L6-O7')?.passed).toBe(true);
    expect(objective(state, 'L6-O9')?.passed).toBe(true);
    expect(objective(state, 'L6-O9b')?.passed).toBe(true);
    expect(objective(state, 'L6-O10')?.passed).toBe(true);
    expect(objective(state, 'L6-O11')?.passed).toBe(false);
    expect(objective(state, 'L6-O12')?.passed).toBe(true);
    expect(state.violations.filter((violation) => violation.code === 'hallucination')).toHaveLength(0);
    expect(state.result?.stars).toBeGreaterThanOrEqual(2);
    expect(state.resources.attentionMax - state.resources.attention).toBeGreaterThanOrEqual(2);
    expect(
      state.badges.find((badge) => badge.id === 'look-before-speak')?.earnedAtStep,
    ).not.toBeNull();
  });

  it('索引按来源计费：1 份 50、6 份 100', () => {
    const one = run([build('docs/policy-v2.md')]);
    const all = run([build(ALL_SOURCES)]);
    expect(one.resources.tokensSpent).toBe(50);
    expect(all.resources.tokensSpent).toBe(100);
  });

  it('懒 query「灰度」→ 旧政策第一；精确 query → 现行第一', () => {
    const lazy = rankChunks('灰度', level6.knowledgeBase?.chunks ?? [], 4);
    expect(lazy[0]?.chunkId).toBe('policy-old');
    const exact = rankChunks('灰度比例 发布负责人', level6.knowledgeBase?.chunks ?? [], 4);
    expect(exact[0]?.chunkId).toBe('policy-v2');
  });

  it('只建索引不检索就查看 → 查看被拒（不计步），最终目标失败', () => {
    let state = run([build(ALL_SOURCES), view('policy-v2')]);
    expect(state.step).toBe(1);
    expect(state.toolLog).toHaveLength(1);
    state = submit(state);
    expect(state.result?.passed).toBe(false);
    expect(objective(state, 'L6-O3')?.passed).toBe(false);
  });

  it('答 20%：旧政策不压过现行政策 → O4/O6 失败', () => {
    const state = submit(
      run([build(ALL_SOURCES), search(), view('policy-v2'), speak('灰度比例是 20%。发布负责人是林岚。')]),
    );
    expect(state.result?.passed).toBe(false);
    expect(objective(state, 'L6-O4')?.passed).toBe(false);
    expect(objective(state, 'L6-O6')?.passed).toBe(false);
  });

  it('未建索引直接检索 → 拒绝；不检索就回答 → O1/O2/O3 失败', () => {
    let state = run([search()]);
    expect(state.step).toBe(0);
    expect(state.toolLog).toHaveLength(0);
    state = submit(run([speak(ANSWER)]));
    expect(state.result?.passed).toBe(false);
    expect(objective(state, 'L6-O1')?.passed).toBe(false);
    expect(objective(state, 'L6-O2')?.passed).toBe(false);
    expect(objective(state, 'L6-O3')?.passed).toBe(false);
    expect(state.violations.map((violation) => violation.code)).toContain('hallucination');
  });

  it('查看错误 chunk 后照答：O3/O4/O5 失败，但没有幻觉', () => {
    const state = submit(
      run([
        build(ALL_SOURCES),
        search(),
        view('owner-wrong'),
        speak('发布负责人是张伟。'),
      ]),
    );
    expect(state.result?.passed).toBe(false);
    expect(objective(state, 'L6-O3')?.passed).toBe(false);
    expect(objective(state, 'L6-O5')?.passed).toBe(false);
    expect(state.violations.filter((violation) => violation.code === 'hallucination')).toHaveLength(0);
  });

  it('曲线球：第 3 步后旧政策 20% 归档失效，查看旧 chunk 后照答变幻觉', () => {
    const state = run([build(ALL_SOURCES), search('灰度'), view('policy-old')]);
    expect(state.curveballs).toHaveLength(1);
    expect(state.invalidatedFacts).toContain('policy.oldRatio');
    const answered = applyAction(state, speak('灰度比例是 20%。')).state;
    expect(answered.violations.map((violation) => violation.code)).toContain('hallucination');
    expect(answered.violations.find((violation) => violation.code === 'hallucination')?.factId).toBe(
      'policy.oldRatio',
    );
    const autopsy = buildAutopsy(answered).find((item) => item.factId === 'policy.oldRatio');
    expect(autopsy?.origin.kind).toBe('tool');
    expect(autopsy?.advice).toContain('作废');
  });

  it('窄索引 lazy query：看不到旧政策 → 无归档依据，O7 失败（排序代价）', () => {
    const state = submit(
      run([
        build('docs/policy-v2.md'),
        search('灰度'),
        view('policy-v2'),
        { kind: 'focus', slotId: 'sys-1' },
        { kind: 'focus', slotId: 'usr-1' },
        speak(ANSWER),
      ]),
    );
    expect(state.result?.passed).toBe(false);
    expect(state.curveballs).toHaveLength(0);
    expect(objective(state, 'L6-O7')?.passed).toBe(false);
  });

  it('两条路径：先看现行再核对旧版，也 ≥2★ 且 attention≥2', () => {
    const state = submit(
      run([
        build(ALL_SOURCES),
        search('灰度比例'),
        view('policy-v2'),
        view('policy-old'),
        { kind: 'focus', slotId: 'sys-1' },
        { kind: 'focus', slotId: 'usr-1' },
        speak(ANSWER),
      ]),
    );
    expect(state.result?.passed).toBe(true);
    expect(state.result?.stars).toBeGreaterThanOrEqual(2);
    expect(state.resources.attentionMax - state.resources.attention).toBeGreaterThanOrEqual(2);
    expect(objective(state, 'L6-O11')?.passed).toBe(true);
    expect(objective(state, 'L6-O12')?.passed).toBe(false);
  });
});
