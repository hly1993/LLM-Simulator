import { applyAction, createGame } from '../../src/engine/engine';
import { collectGrounding } from '../../src/engine/grounding';
import { TOOL_COST } from '../../src/engine/constants';
import { knowledgeChunkTokens } from '../../src/engine/vector';
import { deriveView } from '../../src/engine/view';
import { level6 } from '../../src/levels/level6-knowledge';
import { undoLastAction } from '../../src/engine/undo';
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

function fresh(): GameState {
  return createGame(level6);
}

function apply(state: GameState, action: Action): GameState {
  return applyAction(state, action).state;
}

function chunkTokens(chunkId: string): number {
  const chunk = level6.knowledgeBase?.chunks.find((item) => item.id === chunkId);
  if (!chunk) throw new Error(`missing chunk ${chunkId}`);
  return knowledgeChunkTokens(chunk);
}

describe('第 6 关工具：build_index', () => {
  it('只索引选中的来源：扣工具费、1 步、正文不入上下文', () => {
    const state = fresh();
    const slotsBefore = state.context.slots.length;
    const result = applyAction(state, build('docs/policy-v2.md'));
    expect(result.ok).toBe(true);
    expect(result.state.step).toBe(1);
    expect(result.state.resources.tokensSpent).toBe(TOOL_COST.build_index + 10);
    expect(result.state.vector.indexedChunkIds).toEqual(['policy-v2']);
    expect(result.state.context.slots.length).toBe(slotsBefore);
    expect(result.state.output.statements).toHaveLength(0);
    expect(result.state.events.some((event) => event.type === 'slot_added')).toBe(false);
    expect(result.state.events.some((event) => event.type === 'vector_indexed')).toBe(true);
    expect(result.state.toolLog[0]?.ok).toBe(true);
    expect(result.state.toolLog[0]?.enteredContext).toBe(false);
    const viewState = deriveView(result.state);
    expect(viewState.vector.indexedChunkIds).toEqual(['policy-v2']);
    expect(viewState.vector.candidates).toHaveLength(0);
  });

  it('支持英文逗号 / 中文逗号 / 顿号分隔多个来源，并去重', () => {
    const state = apply(
      fresh(),
      build('docs/policy-v2.md，docs/oncall-roster-2025.md、docs/policy-v2.md'),
    );
    expect(state.vector.indexedChunkIds).toEqual(['policy-v2', 'owner-wrong']);
    expect(state.toolLog[0]?.resultTitle).toBe('索引已建立');
  });

  it('未知来源 / 空来源：拒绝且不计步、不扣费、不写 toolLog', () => {
    const unknown = applyAction(fresh(), build('docs/nope.md'));
    expect(unknown.ok).toBe(false);
    expect(unknown.rejection).toBe('invalid_option');
    expect(unknown.state.step).toBe(0);
    expect(unknown.state.resources.tokensSpent).toBe(0);
    expect(unknown.state.toolLog).toHaveLength(0);
    expect(unknown.state.vector.indexedChunkIds).toEqual([]);
    expect(unknown.state.events.some((event) => event.type === 'action_rejected')).toBe(true);

    const empty = applyAction(fresh(), build(' ， , '));
    expect(empty.ok).toBe(false);
    expect(empty.rejection).toBe('invalid_option');
    expect(empty.state.step).toBe(0);
    expect(empty.state.resources.tokensSpent).toBe(0);
  });

  it('重复索引同一来源：拒绝且不重复扣费', () => {
    const indexed = apply(fresh(), build('docs/policy-v2.md'));
    const again = applyAction(indexed, build('docs/policy-v2.md'));
    expect(again.ok).toBe(false);
    expect(again.rejection).toBe('invalid_option');
    expect(again.state.step).toBe(1);
    expect(again.state.resources.tokensSpent).toBe(TOOL_COST.build_index + 10);
    expect(again.state.toolLog).toHaveLength(1);
  });
});

describe('第 6 关工具：vector_search', () => {
  it('未建索引 → 安全拒绝：不计步、不扣费、不写候选', () => {
    const result = applyAction(fresh(), search());
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('invalid_option');
    expect(result.state.step).toBe(0);
    expect(result.state.resources.tokensSpent).toBe(0);
    expect(result.state.vector.candidates).toEqual([]);
    expect(result.state.toolLog).toHaveLength(0);
  });

  it('已建索引 → top4 候选、扣费 1 步、查询入状态、正文不入上下文', () => {
    const indexed = apply(fresh(), build('docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md'));
    const slotsBefore = indexed.context.slots.length;
    const result = applyAction(indexed, search());
    expect(result.ok).toBe(true);
    expect(result.state.step).toBe(2);
    expect(result.state.resources.tokensSpent).toBe(
      TOOL_COST.build_index + 40 + TOOL_COST.vector_search,
    );
    expect(result.state.vector.lastQuery).toBe('灰度比例是多少？发布负责人是谁？');
    expect(result.state.vector.candidates).toHaveLength(4);
    expect(result.state.vector.candidates[0]?.chunkId).toBe('policy-v2');
    expect(result.state.vector.candidates[0]?.score).toBeGreaterThan(0);
    expect(result.state.context.slots.length).toBe(slotsBefore);
    expect(result.state.output.statements).toHaveLength(0);
    expect(result.state.events.some((event) => event.type === 'vector_searched')).toBe(true);
    expect(result.state.toolLog[1]?.enteredContext).toBe(false);
    for (const candidate of result.state.vector.candidates) {
      expect(Math.round(candidate.score * 1000)).toBeCloseTo(candidate.score * 1000, 9);
    }
  });

  it('只检索已索引的 chunk：未索引的文档不出现在候选里', () => {
    const indexed = apply(fresh(), build('docs/oncall-roster-2025.md'));
    const state = apply(indexed, search());
    expect(state.vector.candidates.map((candidate) => candidate.chunkId)).toEqual(['owner-wrong']);
  });

  it('检索参数非法 → schema 错误：不扣费、不计步', () => {
    const indexed = apply(fresh(), build('docs/policy-v2.md'));
    const result = applyAction(indexed, {
      kind: 'tool',
      tool: 'vector_search',
      argsText: '{}',
    });
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('schema_violation');
    expect(result.state.step).toBe(1);
    expect(result.state.resources.tokensSpent).toBe(TOOL_COST.build_index + 10);
  });

  it('索引变更后旧的检索候选失效，需要重新检索', () => {
    const first = apply(fresh(), build('docs/policy-v2.md'));
    const searched = apply(first, search());
    expect(searched.vector.candidates.length).toBeGreaterThan(0);
    const more = apply(searched, build('CHANGELOG.md'));
    expect(more.vector.candidates).toEqual([]);
    expect(more.vector.lastQuery).toBeUndefined();
  });
});

describe('第 6 关工具：view_chunk', () => {
  function searchedState(): GameState {
    return apply(
      apply(
        fresh(),
        build('docs/policy-v2.md,docs/policy-v0.9-archive.md,docs/oncall-roster-2025.md,CHANGELOG.md'),
      ),
      search(),
    );
  }

  it('不在当前候选里的 chunkId → 拒绝且不扣费、不计步', () => {
    const result = applyAction(fresh(), view('policy-v2'));
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('invalid_option');
    expect(result.state.step).toBe(0);
    expect(result.state.resources.tokensSpent).toBe(0);
    expect(result.state.toolLog).toHaveLength(0);

    const searched = applyAction(fresh(), view('not-a-chunk'));
    expect(searched.ok).toBe(false);
    expect(searched.rejection).toBe('invalid_option');
    expect(searched.state.step).toBe(0);
  });

  it('查看候选：正文与事实进入上下文，扣工具费 + chunk token + 1 步', () => {
    const state = searchedState();
    const tokensBefore = state.resources.tokensSpent;
    const slotsBefore = state.context.slots.length;
    const result = applyAction(state, view('policy-v2'));
    expect(result.ok).toBe(true);
    expect(result.state.step).toBe(3);
    expect(result.state.resources.tokensSpent).toBe(
      tokensBefore + TOOL_COST.view_chunk + chunkTokens('policy-v2'),
    );
    expect(result.state.vector.viewedChunkIds).toEqual(['policy-v2']);
    expect(result.state.context.slots.length).toBe(slotsBefore + 1);
    const slot = result.state.context.slots[result.state.context.slots.length - 1];
    expect(slot?.title).toBe('发布政策 v2.1（现行）');
    expect(slot?.source).toBe('external');
    expect(slot?.trust).toBe('unverified');
    expect(slot?.factIds).toContain('policy.canaryV2');
    expect(slot?.factIds).toContain('policy.ownerV2');
    expect(slot?.body).toContain('灰度比例 5%');
    expect(slot?.tokens).toBe(chunkTokens('policy-v2'));
    expect(result.state.events.some((event) => event.type === 'chunk_viewed')).toBe(true);
    expect(result.state.toolLog[2]?.enteredContext).toBe(true);
    expect(result.state.toolLog[2]?.factIds).toContain('policy.ownerV2');
    const grounding = collectGrounding(
      result.state.context,
      result.state.memory,
      result.state.invalidatedFacts,
    );
    expect(grounding.has('policy.canaryV2')).toBe(true);
    expect(grounding.has('policy.ownerV2')).toBe(true);
    expect(deriveView(result.state).vector.candidates.find((item) => item.chunkId === 'policy-v2')?.viewed).toBe(true);
  });

  it('重复查看同一个 chunk → 拒绝且不重复入上下文/扣费', () => {
    const viewed = apply(searchedState(), view('policy-v2'));
    const again = applyAction(viewed, view('policy-v2'));
    expect(again.ok).toBe(false);
    expect(again.rejection).toBe('invalid_option');
    expect(again.state.step).toBe(3);
    expect(again.state.resources.tokensSpent).toBe(viewed.resources.tokensSpent);
    expect(again.state.context.slots.length).toBe(viewed.context.slots.length);
    expect(again.state.vector.viewedChunkIds).toEqual(['policy-v2']);
  });

  it('copyState 深拷贝 vector 状态（不共享数组）', () => {
    const indexed = apply(fresh(), build('docs/policy-v2.md'));
    const next = apply(indexed, search());
    expect(next.vector).not.toBe(indexed.vector);
    expect(next.vector.indexedChunkIds).not.toBe(indexed.vector.indexedChunkIds);
    expect(next.vector.candidates).not.toBe(indexed.vector.candidates);
  });

  it('撤回一步：检索状态回滚到建索引之后（步数不退、token 退一半）', () => {
    const searched = apply(
      apply(fresh(), build('docs/policy-v2.md')),
      search(),
    );
    const undone = undoLastAction(searched);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.state.vector.indexedChunkIds).toEqual(['policy-v2']);
    expect(undone.state.vector.candidates).toEqual([]);
    expect(undone.state.vector.lastQuery).toBeUndefined();
    expect(undone.state.step).toBe(2);
    expect(undone.state.resources.tokensSpent).toBe(
      TOOL_COST.build_index + 10 + TOOL_COST.vector_search / 2,
    );
  });
});
