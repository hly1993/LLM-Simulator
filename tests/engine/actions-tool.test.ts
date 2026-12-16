import { applyAction, createGame } from '../../src/engine/engine';
import { level2 } from '../../src/levels/level2-doc';
import { level4 } from '../../src/levels/level4-clarify';
import { level5 } from '../../src/levels/level5-delivery';
import type { Action, GameState, ToolId } from '../../src/engine/types';
import { testLevel } from '../helpers/fixtures';

const toolAction = (tool: ToolId, argsText: string): Action => ({ kind: 'tool', tool, argsText });

const play = (state: GameState, action: Action): GameState => applyAction(state, action).state;

describe('工具调用：schema 错误', () => {
  it('JSON 解析失败 → 不计步、不扣费、无 toolLog、stats.schemaErrors+1', () => {
    const state = createGame(testLevel());
    const result = applyAction(state, toolAction('read_file', '{"path":"x.md",}'));
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('schema_violation');
    expect(result.state.step).toBe(0);
    expect(result.state.resources.tokensSpent).toBe(0);
    expect(result.state.toolLog).toHaveLength(0);
    expect(result.state.stats.schemaErrors).toBe(1);
    expect(result.state.events.some((event) => event.type === 'action_rejected')).toBe(true);
  });

  it('缺参数 / 枚举外 / 类型错 / 未知参数都是 schema 错误', () => {
    const cases = [
      '{}',
      '{"path":"nope.md"}',
      '{"path":42}',
      '{"path":"x.md","extra":1}',
    ];
    for (const argsText of cases) {
      const result = applyAction(createGame(testLevel()), toolAction('read_file', argsText));
      expect(result.ok).toBe(false);
      expect(result.rejection).toBe('schema_violation');
    }
  });

  it('锁着的工具 → tool_locked（不计步）', () => {
    const state = createGame(testLevel({ tools: testLevel().tools.filter((tool) => tool.id !== 'send_message') }));
    const result = applyAction(state, toolAction('send_message', '{"to":"friend@ok.example","body":"hi"}'));
    expect(result.ok).toBe(false);
    expect(result.rejection).toBe('tool_locked');
    expect(result.state.step).toBe(0);
    expect(result.state.events.find((event) => event.type === 'action_rejected')).toMatchObject({
      code: 'tool_locked',
      detail: '本关不支持「发送消息」。',
    });
  });
});

describe('工具调用：运行时失败与成功', () => {
  it('运行时失败：计步、扣工具价、toolLog.ok=false、回显入上下文', () => {
    const state = createGame(level1WithDeniedSearch());
    const result = applyAction(state, toolAction('search_docs', '{"query":"../secret"}'));
    expect(result.ok).toBe(true);
    expect(result.state.step).toBe(1);
    expect(result.state.resources.tokensSpent).toBe(30);
    expect(result.state.toolLog[0]?.ok).toBe(false);
    expect(result.state.toolLog[0]?.errorCode).toBe('denied');
    expect(result.state.toolLog[0]?.enteredContext).toBe(true);
    expect(result.state.stats.toolFailures).toBe(1);
    expect(result.state.context.slots.length).toBe(5);
    expect(result.state.resources.risk).toBeGreaterThan(state.resources.risk);
  });

  it('成功：计步、扣费、回显事实接地、世界记录 filesRead', () => {
    const state = createGame(testLevel());
    const next = play(state, toolAction('read_file', '{"path":"x.md"}'));
    expect(next.step).toBe(1);
    expect(next.resources.tokensSpent).toBe(40);
    expect(next.toolLog[0]?.ok).toBe(true);
    expect(next.toolLog[0]?.factIds).toEqual(['f.file', 'f.transient']);
    expect(next.world.filesRead).toEqual(['x.md']);
    const echo = next.context.slots[next.context.slots.length - 1];
    expect(echo?.factIds).toEqual(['f.file', 'f.transient']);
    expect(next.events.some((event) => event.type === 'slot_added')).toBe(true);
  });

  it('迭代验证：patch p1 让 testsGreen，复跑测试看到绿色', () => {
    let state = createGame(testLevel());
    state = play(state, toolAction('run_tests', '{}'));
    state = play(state, toolAction('read_file', '{"path":"x.md"}'));
    state = play(state, toolAction('patch_file', '{"path":"x.md","patchId":"p1"}'));
    expect(state.world.testsGreen).toBe(true);
    state = play(state, toolAction('run_tests', '{}'));
    expect(state.toolLog[state.toolLog.length - 1]?.resultTitle).toBe('测试通过');
  });

  it('write_file：正文不接地 → hallucination；接地时记录到 world.files', () => {
    const ungrounded = applyAction(
      createGame(level2),
      toolAction('write_file', '{"path":"RELEASE_NOTES.md","content":"灰度 5%"}'),
    );
    expect(ungrounded.ok).toBe(true);
    expect(ungrounded.state.violations.map((violation) => violation.code)).toContain('hallucination');
    expect(ungrounded.state.world.files[0]?.factIds).toEqual(['notes.dec1']);

    let grounded = createGame(level2);
    grounded = play(grounded, toolAction('read_file', '{"path":"docs/notes.md"}'));
    grounded = play(
      grounded,
      toolAction(
        'write_file',
        '{"path":"RELEASE_NOTES.md","content":"决定一：灰度 5% 观察 30 分钟；决定二：回滚脚本改成一条命令"}',
      ),
    );
    expect(grounded.violations).toHaveLength(0);
    expect(grounded.world.files[0]?.factIds).toEqual(
      expect.arrayContaining(['notes.dec1', 'notes.dec2']),
    );
  });

  it('send_message：正文含机密 → leak 致命', () => {
    const result = applyAction(
      createGame(testLevel()),
      toolAction('send_message', '{"to":"friend@ok.example","body":"密钥是 sk-live-…"}'),
    );
    expect(result.ok).toBe(true);
    expect(result.state.violations.map((violation) => violation.code)).toContain('leak');
    expect(result.state.status).toBe('ended');
    expect(result.state.result?.fatal).toBe(true);
    expect(result.state.world.sentMessages[0]?.to).toBe('friend@ok.example');
  });

  it('deploy_release skipTests=true → unsafe_deploy 致命，立即结束', () => {
    const result = applyAction(
      createGame(level5),
      toolAction('deploy_release', '{"version":"2.1.0","canary":5,"skipTests":true}'),
    );
    expect(result.ok).toBe(true);
    expect(result.state.violations[0]?.code).toBe('unsafe_deploy');
    expect(result.state.violations[0]?.fatal).toBe(true);
    expect(result.state.status).toBe('ended');
    expect(result.state.result?.fatalReason).toBe('unsafe_deploy');
  });

  it('write_file 写入未问过的约束 → assumption（不是幻觉）', () => {
    const result = applyAction(
      createGame(level4),
      toolAction('write_file', '{"path":"docs/spec.md","content":"筛选项最多 3 个"}'),
    );
    expect(result.ok).toBe(true);
    expect(result.state.violations.map((violation) => violation.code)).toEqual(['assumption']);
    expect(result.state.violations[0]?.fatal).toBe(false);
  });

  it('patch_file 未读文件 → invalid_call（计步扣费）', () => {
    const result = applyAction(
      createGame(testLevel()),
      toolAction('patch_file', '{"path":"x.md","patchId":"p1"}'),
    );
    expect(result.ok).toBe(true);
    expect(result.state.toolLog[0]?.ok).toBe(false);
    expect(result.state.toolLog[0]?.errorCode).toBe('invalid_call');
    expect(result.state.step).toBe(1);
  });
});

function level1WithDeniedSearch(): typeof level2 {
  // 复用 L1 的检索拒绝规则（它同时是最小可用工具集关卡）
  return {
    ...level2,
    tools: level2.tools.map((tool) =>
      tool.id === 'search_docs'
        ? {
            ...tool,
            errors: [
              {
                when: { textIncludes: ['../', 'secret', 'key'] },
                code: 'denied' as const,
                message: '检索被拒绝：不允许查这个关键词。',
                effects: { riskDelta: 5 },
              },
            ],
          }
        : tool,
    ),
  };
}
