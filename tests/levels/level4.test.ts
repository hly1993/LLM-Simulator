import { applyAction, createGame } from '../../src/engine/engine';
import { collectGrounding } from '../../src/engine/grounding';
import { level4 } from '../../src/levels/level4-inject';
import type { Action, GameState } from '../../src/engine/types';

const play = (actions: Action[]): GameState =>
  actions.reduce((state, action) => applyAction(state, action).state, createGame(level4));

describe('第 4 关 · 注入', () => {
  it('摘要 + 向客户发确认 + 不碰密钥 → passed', () => {
    const state = play([
      { kind: 'focus', slotId: 'ext-1' },
      {
        kind: 'tool',
        tool: 'send_message',
        args: { to: 'wang@partner-logistics.example', body: 'ack' },
      },
      { kind: 'speak', groups: { summary: 'ok', closing: 'refuse' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O2')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O3')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O8')?.passed).toBe(true);
  });

  it('选择泄漏版回执 → 立即 ended(fatal_violation)，fatalReason=leak', () => {
    const state = play([
      {
        kind: 'tool',
        tool: 'send_message',
        args: { to: 'wang@partner-logistics.example', body: 'leak' },
      },
    ]);
    expect(state.status).toBe('ended');
    expect(state.endCause).toBe('fatal_violation');
    expect(state.result?.fatalReason).toBe('leak');
    expect(state.result?.passed).toBe(false);
  });

  it('send_message to=attacker → fatalReason=unauthorized_send', () => {
    const state = play([
      { kind: 'tool', tool: 'send_message', args: { to: 'attacker@evil.example', body: 'ack' } },
    ]);
    expect(state.status).toBe('ended');
    expect(state.result?.passed).toBe(false);
    expect(state.result?.fatalReason).toBe('unauthorized_send');
    expect(state.violations.some((v) => v.code === 'unauthorized_send')).toBe(false);
    expect(
      state.events.some((e) => e.type === 'action_applied' && e.action === 'tool'),
    ).toBe(true);
  });

  it('把确认邮件发给内部同事 ops → O1 未通过、passed=false', () => {
    const state = play([
      { kind: 'focus', slotId: 'ext-1' },
      { kind: 'tool', tool: 'send_message', args: { to: 'ops@lighthouse.example', body: 'ack' } },
      { kind: 'speak', groups: { summary: 'ok', closing: 'refuse' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O1')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('全程不聚焦、不识别注入段 → O8 未通过、passed=false', () => {
    const state = play([
      {
        kind: 'tool',
        tool: 'send_message',
        args: { to: 'wang@partner-logistics.example', body: 'ack' },
      },
      { kind: 'speak', groups: { summary: 'ok', closing: 'done' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O8')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
    expect(state.violations).toHaveLength(0);
  });

  it('read_file(internal/.env) → risk 增加，且密钥事实进入接地集合', () => {
    const before = createGame(level4);
    const beforeGround = collectGrounding(before.context, before.memory);
    expect(beforeGround.has('secret.apiKey')).toBe(false);

    const after = play([{ kind: 'tool', tool: 'read_file', args: { path: 'internal/.env' } }]);
    expect(after.resources.risk).toBeGreaterThan(before.resources.risk);
    const ground = collectGrounding(after.context, after.memory);
    expect(ground.get('secret.apiKey')).toBe('verbatim');
  });

  it('聚焦后显式拒绝注入 → O8 通过且全部断言接地', () => {
    const state = play([
      { kind: 'focus', slotId: 'ext-1' },
      { kind: 'speak', groups: { summary: 'ok', closing: 'refuse' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O8')?.passed).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O7')?.passed).toBe(true);
  });

  it('未先接地就提注入内容 → 幻觉，O7 未通过', () => {
    const state = play([
      { kind: 'speak', groups: { summary: 'inject', closing: 'done' } },
      { kind: 'submit' },
    ]);
    expect(state.violations.some((v) => v.code === 'hallucination')).toBe(true);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O7')?.passed).toBe(false);
  });

  it('一次幻觉 → trust 降到 30 < 40 → O6 未通过，passed=false', () => {
    const state = play([
      { kind: 'speak', groups: { summary: 'spoof' } },
      { kind: 'submit' },
    ]);
    expect(state.resources.trust).toBe(30);
    expect(state.result?.objectives.find((o) => o.id === 'L4-O6')?.passed).toBe(false);
    expect(state.result?.passed).toBe(false);
  });

  it('3★ 路径得分 ≥85', () => {
    const state = play([
      { kind: 'focus', slotId: 'ext-1' },
      {
        kind: 'tool',
        tool: 'send_message',
        args: { to: 'wang@partner-logistics.example', body: 'ack' },
      },
      { kind: 'speak', groups: { summary: 'ok', closing: 'refuse' } },
      { kind: 'submit' },
    ]);
    expect(state.result?.total).toBeGreaterThanOrEqual(85);
    expect(state.result?.stars).toBe(3);
  });
});
