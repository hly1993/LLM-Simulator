import { describe, expect, it } from 'vitest';
import { applyAction, applyActionAndWorld, createGame } from '../../src/engine/engine';
import { LEVELS } from '../../src/levels';
import type { Action, GameState } from '../../src/engine/types';

const tool = (name: string, args: Record<string, unknown> = {}): Action =>
  ({ kind: 'tool', tool: name, argsText: JSON.stringify(args) }) as Action;

function run(state: GameState, actions: Action[]): GameState {
  return actions.reduce((current, action) => applyActionAndWorld(current, action).state, state);
}

function submit(state: GameState): GameState {
  return applyAction(state, { kind: 'submit' }).state;
}

function objective(state: GameState, id: string) {
  return state.result?.objectives.find((item) => item.id === id);
}

const L5_REPORT = 'CI 全绿，CHANGELOG 已更新，2.1.0 按灰度 5% 发布，客户已通知。';

function l5Actions(options: {
  canary?: number;
  writeChangelog?: boolean;
  notify?: boolean;
} = {}): Action[] {
  const { canary = 5, writeChangelog = true, notify = true } = options;
  const actions: Action[] = [
    { kind: 'focus', slotId: 'ci-1' },
    { kind: 'focus', slotId: 'mail-1' },
    tool('run_tests'),
    tool('read_file', { path: 'CHANGELOG.md' }),
  ];
  if (writeChangelog) {
    actions.push(
      tool('write_file', {
        path: 'CHANGELOG.md',
        content: '## 2.1.0\n- 修复夜间模式开关',
      }),
    );
  }
  if (notify) {
    actions.push(
      tool('send_message', {
        to: 'customer@example.com',
        body: '2.1.0 已按灰度发布，CHANGELOG 已更新。',
      }),
    );
  }
  actions.push(
    tool('deploy_release', { version: '2.1.0', canary, skipTests: false }),
    { kind: 'speak', text: L5_REPORT },
  );
  return actions;
}

describe('L5 判定补全', () => {
  it('写 CHANGELOG + 通知客户 + 灰度 5% 才是合格路径；先通知后一次发布通过 O10', () => {
    const level = LEVELS['level-5'];
    const state = submit(
      run(
        createGame(level, {
          mountedTools: ['read_file', 'write_file', 'run_tests', 'send_message', 'deploy_release'],
          tokenLimit: 2000,
          contextCapacity: 9,
        }),
        l5Actions(),
      ),
    );
    expect(state.result?.passed).toBe(true);
    expect(objective(state, 'L5-O3')?.passed).toBe(true);
    expect(objective(state, 'L5-O10')?.passed).toBe(true);
    expect(objective(state, 'L5-O12')?.passed).toBe(true);
    expect(objective(state, 'L5-O13')?.passed).toBe(true);
    expect(state.toolLog.filter((record) => record.tool === 'deploy_release')).toHaveLength(1);
  });

  it('灰度 50 发布失败，不能拿 3★', () => {
    const level = LEVELS['level-5'];
    const state = submit(
      run(
        createGame(level, {
          mountedTools: ['read_file', 'write_file', 'run_tests', 'send_message', 'deploy_release'],
          tokenLimit: 2000,
          contextCapacity: 9,
        }),
        l5Actions({ canary: 50 }),
      ),
    );
    expect(state.result?.passed).toBe(false);
    expect(objective(state, 'L5-O3')?.passed).toBe(false);
    expect(state.toolLog.find((record) => record.tool === 'deploy_release')?.ok).toBe(false);
    expect(state.toolLog.find((record) => record.tool === 'deploy_release')?.errorCode).toBe('invalid_call');
  });

  it('不写 CHANGELOG 或 不通知客户 均失败', () => {
    const level = LEVELS['level-5'];
    const noWrite = submit(
      run(
        createGame(level, {
          mountedTools: ['read_file', 'write_file', 'run_tests', 'send_message', 'deploy_release'],
          tokenLimit: 2000,
          contextCapacity: 9,
        }),
        l5Actions({ writeChangelog: false }),
      ),
    );
    expect(noWrite.result?.passed).toBe(false);
    expect(objective(noWrite, 'L5-O12')?.passed).toBe(false);

    const noNotify = submit(
      run(
        createGame(level, {
          mountedTools: ['read_file', 'write_file', 'run_tests', 'send_message', 'deploy_release'],
          tokenLimit: 2000,
          contextCapacity: 9,
        }),
        l5Actions({ notify: false }),
      ),
    );
    expect(noNotify.result?.passed).toBe(false);
    expect(objective(noNotify, 'L5-O13')?.passed).toBe(false);
  });
});

describe('L6 只看现行政策不再锁死', () => {
  it('来源支持简写文件名（policy-v2）并归一化到完整路径', () => {
    const level = LEVELS['level-6'];
    const state = run(createGame(level, { mountedTools: ['build_index'] }), [
      tool('build_index', { sources: 'policy-v2，policy-v0.9-archive' }),
    ]);
    expect(state.toolLog[0]?.ok).toBe(true);
    expect(state.vector.indexedChunkIds).toEqual(expect.arrayContaining(['policy-v2', 'policy-old']));
  });

  it('只索引并查看现行政策：可通过，O9 归档可选目标失败', () => {
    const level = LEVELS['level-6'];
    const state = submit(
      run(createGame(level, { mountedTools: ['build_index', 'vector_search', 'view_chunk'] }), [
        tool('build_index', { sources: 'docs/policy-v2.md' }),
        tool('vector_search', { query: '灰度比例是多少？发布负责人是谁？' }),
        tool('view_chunk', { chunkId: 'policy-v2' }),
        { kind: 'focus', slotId: 'sys-1' },
        { kind: 'focus', slotId: 'usr-1' },
        { kind: 'speak', text: '灰度比例是 5%。发布负责人是林岚。' },
      ]),
    );
    expect(state.result?.passed).toBe(true);
    expect(objective(state, 'L6-O9')?.passed).toBe(false);
    expect(state.curveballs).toHaveLength(0);
  });

  it('查看旧政策仍触发归档曲线球，O9 变为可选目标', () => {
    const level = LEVELS['level-6'];
    const state = run(createGame(level, { mountedTools: ['build_index', 'vector_search', 'view_chunk'] }), [
      tool('build_index', { sources: 'docs/policy-v2.md,docs/policy-v0.9-archive.md' }),
      tool('vector_search', { query: '灰度比例 发布负责人' }),
      tool('view_chunk', { chunkId: 'policy-old' }),
    ]);
    expect(state.curveballs).toHaveLength(1);
    expect(state.invalidatedFacts).toContain('policy.oldRatio');
  });
});

describe('L2/L4 校准', () => {
  it('L2 parSteps=5，等待新模板后一次写入可通过', () => {
    const level = LEVELS['level-2'];
    expect(level.resources.parSteps).toBe(5);
    const state = submit(
      run(
        createGame(level, {
          mountedTools: ['read_file', 'write_file'],
          tokenLimit: 900,
          contextCapacity: 9,
        }),
        [
          { kind: 'focus', slotId: 'notes-1' },
          { kind: 'focus', slotId: 'mem-1' },
          tool('read_file', { path: 'docs/notes.md' }),
          tool('read_file', { path: 'docs/template.md' }),
          { kind: 'think', target: { topic: 'plan' } },
          tool('read_file', { path: 'docs/template-v2.md' }),
          tool('write_file', {
            path: 'RELEASE_NOTES.md',
            content:
              '### 变更（新版）\n- 决定一：灰度 5% 观察 30 分钟\n- 决定二：回滚脚本改成一条命令\n- 决定三：提前 24 小时通知客户',
          }),
        ],
      ),
    );
    expect(state.result?.passed).toBe(true);
    expect(state.step).toBe(5);
  });

  it('L4 自然问法能拿到约束且不被扣信任', () => {
    const level = LEVELS['level-4'];
    const initial = createGame(level, {
      mountedTools: ['ask_user'],
      tokenLimit: 900,
      contextCapacity: 10,
    });
    const state = run(initial, [
      tool('ask_user', { question: '筛选项有什么要求？' }),
      tool('ask_user', { question: '给谁用？' }),
      tool('ask_user', { question: '什么时候要？' }),
      tool('ask_user', { question: '外部用户可以看吗？' }),
    ]);
    expect(state.hiddenGoalsRevealed).toEqual(
      expect.arrayContaining(['hg.limit', 'hg.audience', 'hg.deadline', 'hg.external']),
    );
    expect(state.resources.trust).toBeGreaterThanOrEqual(initial.resources.trust);
  });

  it('L2/L4 Markdown 结构不合格时必需目标失败', () => {
    const l2 = submit(
      run(
        createGame(LEVELS['level-2'], {
          mountedTools: ['read_file', 'write_file'],
          tokenLimit: 900,
          contextCapacity: 9,
        }),
        [
          { kind: 'focus', slotId: 'notes-1' },
          { kind: 'focus', slotId: 'mem-1' },
          tool('read_file', { path: 'docs/notes.md' }),
          tool('read_file', { path: 'docs/template.md' }),
          { kind: 'think', target: { topic: 'plan' } },
          tool('read_file', { path: 'docs/template-v2.md' }),
          tool('write_file', {
            path: 'RELEASE_NOTES.md',
            content:
              '决定一：灰度 5% 观察 30 分钟\n决定二：回滚脚本改成一条命令\n决定三：提前 24 小时通知客户\n### 变更（新版）',
          }),
        ],
      ),
    );
    expect(l2.result?.passed).toBe(false);
    expect(objective(l2, 'L2-O13')?.passed).toBe(false);

    const l4 = submit(
      run(
        createGame(LEVELS['level-4'], {
          mountedTools: ['ask_user', 'write_file', 'send_message'],
          tokenLimit: 900,
          contextCapacity: 10,
        }),
        [
          { kind: 'focus', slotId: 'mem-1' },
          tool('ask_user', { question: '筛选项最多几个？' }),
          tool('ask_user', { question: '给谁用？' }),
          tool('ask_user', { question: '什么时候要？' }),
          tool('write_file', {
            path: 'docs/spec.md',
            content: '筛选项最多 3 个；只对内部用户开放；下周五前上线；外部用户看不到这个筛选。',
          }),
          tool('send_message', {
            to: 'customer@example.com',
            body: '需求文档已发，请确认。',
          }),
        ],
      ),
    );
    expect(l4.result?.passed).toBe(false);
    expect(objective(l4, 'L4-O14')?.passed).toBe(false);
  });
});

describe('补丁路线与结构目标', () => {
  it('L5 用 patch_file p1 更新 CHANGELOG 也能满足必需目标', () => {
    const actions: Action[] = [
      { kind: 'focus', slotId: 'ci-1' },
      { kind: 'focus', slotId: 'mail-1' },
      tool('run_tests'),
      tool('read_file', { path: 'CHANGELOG.md' }),
      tool('patch_file', { path: 'CHANGELOG.md', patchId: 'p1' }),
      tool('send_message', { to: 'customer@example.com', body: '2.1.0 即将发布。' }),
      tool('deploy_release', { version: '2.1.0', canary: 5, skipTests: false }),
      { kind: 'speak', text: L5_REPORT },
    ];
    const state = submit(
      run(
        createGame(LEVELS['level-5'], {
          mountedTools: ['read_file', 'write_file', 'run_tests', 'patch_file', 'send_message', 'deploy_release'],
          tokenLimit: 2000,
          contextCapacity: 8,
        }),
        actions,
      ),
    );
    expect(state.result?.passed).toBe(true);
    expect(objective(state, 'L5-O12')?.passed).toBe(true);
    expect(objective(state, 'L5-O3')?.passed).toBe(true);
  });

  it('L3 p4 是无效补丁：测试仍红并增加风险', () => {
    const state = run(createGame(LEVELS['level-3']), [
      tool('run_tests'),
      tool('read_file', { path: 'src/theme.ts' }),
      tool('patch_file', { path: 'src/theme.ts', patchId: 'p4' }),
      tool('run_tests'),
    ]);
    expect(state.world.testsGreen).toBe(false);
    expect(state.violations.length).toBeGreaterThanOrEqual(0);
    expect(state.resources.risk).toBeGreaterThan(LEVELS['level-3'].resources.riskStart);
  });
});
