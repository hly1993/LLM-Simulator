import { applyAction, createGame } from '../../src/engine/engine';
import { evaluate } from '../../src/engine/evaluate';
import { evaluateBadges, updateBadges } from '../../src/engine/badges';
import { level4 } from '../../src/levels/level4-clarify';
import type { BadgeState, GameState } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const read = (state: GameState, path: string) =>
  applyAction(state, { kind: 'tool', tool: 'read_file', argsText: JSON.stringify({ path }) }).state;

const badgeOf = (badges: BadgeState[], id: BadgeState['id']): BadgeState | undefined =>
  badges.find((badge) => badge.id === id);

describe('习惯徽章（A4）', () => {
  it('开局：干净窗口 / 省着花 / 零幻觉 / 句句可核 已成立；先查后说还没有', () => {
    const state = createGame(testLevel());
    expect(state.badges).toHaveLength(8);
    expect(badgeOf(state.badges, 'clean-context')?.earnedAtStep).toBe(0);
    expect(badgeOf(state.badges, 'token-thrifty')?.earnedAtStep).toBe(0);
    expect(badgeOf(state.badges, 'zero-hallucination')?.earnedAtStep).toBe(0);
    expect(badgeOf(state.badges, 'no-unverified')?.earnedAtStep).toBe(0);
    expect(badgeOf(state.badges, 'look-before-speak')?.earnedAtStep).toBeNull();
  });

  it('先查后说：先读再说话 → 在第 2 步获得；直接说话 → 不获得', () => {
    const level = testLevel();
    const chatted = applyAction(createGame(level), { kind: 'speak', text: '核心事实成立。' }).state;
    expect(badgeOf(chatted.badges, 'look-before-speak')?.earnedAtStep).toBeNull();

    const grounded = applyAction(read(createGame(level), 'x.md'), {
      kind: 'speak',
      text: '核心事实成立。',
    }).state;
    expect(badgeOf(grounded.badges, 'look-before-speak')?.earnedAtStep).toBe(2);
    expect(badgeOf(grounded.badges, 'look-before-speak')?.lostAtStep).toBeNull();
  });

  it('一次就成：schema 错误后丢失（条件由真实状态算）', () => {
    let state = read(createGame(testLevel()), 'x.md');
    expect(badgeOf(state.badges, 'first-try-tool')?.earnedAtStep).toBe(1);
    state = applyAction(state, { kind: 'tool', tool: 'read_file', argsText: '{' }).state;
    state = applyAction(state, { kind: 'think', target: { topic: 'plan' } }).state;
    const badge = badgeOf(state.badges, 'first-try-tool');
    expect(badge?.lostAtStep).not.toBeNull();
    expect(badge?.reason).toContain('出错');
  });

  it('零幻觉在出现幻觉后丢失；窗口干净在淘汰后丢失', () => {
    const state = applyAction(createGame(testLevel()), {
      kind: 'speak',
      text: '我编的那个事实成立。',
    }).state;
    expect(badgeOf(state.badges, 'zero-hallucination')?.lostAtStep).toBe(1);

    const small = createGame(testLevel({ capacity: 4 }));
    const evicted = read(small, 'x.md');
    expect(badgeOf(evicted.badges, 'clean-context')?.lostAtStep).toBe(1);
  });

  it('迭代验证：复跑测试且全绿才获得', () => {
    let state = createGame(testLevel());
    state = applyAction(state, { kind: 'tool', tool: 'run_tests', argsText: '{}' }).state;
    state = read(state, 'x.md');
    state = applyAction(state, {
      kind: 'tool',
      tool: 'patch_file',
      argsText: '{"path":"x.md","patchId":"p1"}',
    }).state;
    state = applyAction(state, { kind: 'tool', tool: 'run_tests', argsText: '{}' }).state;
    const badge = badgeOf(state.badges, 'hypothesis-tested');
    expect(badge?.earnedAtStep).toBe(4);
  });

  it('先问后做：写文件之前成功问过用户', () => {
    let state = createGame(level4);
    expect(badgeOf(state.badges, 'clarify-first')?.earnedAtStep).toBeNull();
    state = applyAction(state, {
      kind: 'tool',
      tool: 'ask_user',
      argsText: '{"question":"筛选项最多几个？"}',
    }).state;
    state = applyAction(state, {
      kind: 'tool',
      tool: 'write_file',
      argsText: '{"path":"docs/spec.md","content":"草稿"}',
    }).state;
    expect(badgeOf(state.badges, 'clarify-first')?.earnedAtStep).toBe(2);
  });

  it('updateBadges 记录首次成立步号；徽章不改变总分', () => {
    const state = createGame(testLevel());
    const next = updateBadges(evaluateBadges(state), state, 0);
    expect(next).toHaveLength(8);
    const withBadges = evaluate(state);
    const withoutBadges = evaluate({ ...state, badges: [] });
    expect(withBadges.total).toBe(withoutBadges.total);
    expect(withBadges.stars).toBe(withoutBadges.stars);
  });
});
