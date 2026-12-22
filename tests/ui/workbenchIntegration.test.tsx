import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { applyAction } from '../../src/engine/engine';
import { LEVELS } from '../../src/levels';
import { emptyProgress, reviveRun } from '../../src/storage/save';
import {
  clearedBest,
  mountToolsForPrep,
  openLevelSelect,
  readSave,
  seedSave,
  startCurrentPrep,
} from '../helpers/appHarness';
import { advanceTimersByTime, renderGame } from './helpers';

function seedL1(profile: { tokenWallet: number; lastSatisfaction: number | null } = {
  tokenWallet: 500,
  lastSatisfaction: null,
}): void {
  seedSave({
    progress: { ...emptyProgress(), seenConceptCards: ['level-1'] },
    prefs: { llmAssist: false },
    profile,
  });
}

function enterLevel1(): void {
  fireEvent.click(screen.getByRole('button', { name: /开始主线任务/ }));
}

function mountById(toolIds: string[]): void {
  for (const id of toolIds) {
    const box = screen.getByTestId(`mount-toggle-${id}`) as HTMLInputElement;
    if (!box.disabled && !box.checked) fireEvent.click(box);
  }
}

function speakViaUi(text: string): void {
  fireEvent.change(screen.getByTestId('composer-input'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /说出口/ }));
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('准备/挂载/开始（App 级真实档案与引擎）', () => {
  it('跳过概念卡后开始任务：运行阶段不会二次弹出概念卡', () => {
    seedSave({
      progress: emptyProgress(),
      prefs: { llmAssist: false },
    });
    render(<App />);
    enterLevel1();
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('brief-skip'));
    startCurrentPrep('all');
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'playing');
    expect(screen.queryByTestId('concept-card')).toBeNull();
  });

  it('进入关卡先准备：不建局不写 run 不扣 Token；初始槽无正文；挂载/卸载切换；开始后挂载/动态容量/钱包上限持久化', () => {
    seedL1();
    render(<App />);
    enterLevel1();
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('prep-phase')).toBeInTheDocument();
    expect(screen.queryByTestId('concept-card')).toBeNull();
    expect(readSave().run).toBeNull();
    expect(readSave().profile).toEqual({ tokenWallet: 500, lastSatisfaction: null });
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('起始 Token 160');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('钱包余额');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('保底 112');
    expect(screen.getByTestId('prep-speed')).toHaveTextContent('推理速度 1.0x');
    expect(screen.getByTestId('prep-intelligence')).toHaveTextContent('知识收藏 8/13（不计分）');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('已选 0 件');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('动态容量 8 格');
    expect(screen.getByTestId('start-mission')).toBeDisabled();
    // 初始槽只显示安全预览（body=null）
    expect(screen.getByTestId('slot-mem-1')).toBeInTheDocument();
    expect(screen.queryByTestId('composer-input')).toBeNull();

    const searchToggle = screen.getByTestId('mount-toggle-search_docs') as HTMLInputElement;
    expect(searchToggle.checked).toBe(false);
    fireEvent.click(searchToggle);
    expect(searchToggle.checked).toBe(true);
    expect(screen.getByTestId('start-mission')).toBeEnabled();
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('已选 1 件');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('动态容量 8 格');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('剩余 5 格');
    expect(screen.getByTestId('mounted-tool-card-search_docs')).toHaveTextContent('占 1 格');
    fireEvent.click(searchToggle);
    expect(searchToggle.checked).toBe(false);
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('已选 0 件');

    // 只挂载 search_docs 开始任务。
    fireEvent.click(searchToggle);
    fireEvent.click(screen.getByTestId('start-mission'));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'playing');
    const run = readSave().run;
    expect(run).not.toBeNull();
    expect(run?.state.mountedTools).toEqual(['search_docs']);
    expect(run?.state.context.capacity).toBe(8);
    expect(run?.state.resources.tokenLimit).toBe(160);

    // 工具固定卡显示在上下文；工具编辑器只提供已挂载工具。
    expect(screen.getByTestId('mounted-tool-card-search_docs')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: '2', altKey: true });
    expect(screen.getByTestId('tool-tab-search_docs')).toBeInTheDocument();
    expect(screen.queryByTestId('tool-tab-ask_user')).toBeNull();
    expect(screen.queryByTestId('tool-tab-read_file')).toBeNull();

    // 未挂载但本关支持的工具被引擎拒绝 tool_unavailable。
    const state = reviveRun(run!, LEVELS)!;
    const rejected = applyAction(state, {
      kind: 'tool',
      tool: 'ask_user',
      argsText: JSON.stringify({ question: '负责人是谁？' }),
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.rejection).toBe('tool_unavailable');
    expect(rejected.state.resources.tokensSpent).toBe(0);
    expect(rejected.state.step).toBe(0);
  });

  it('主线 0 工具禁止开始并显示原因', () => {
    seedL1();
    render(<App />);
    enterLevel1();
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('start-mission')).toBeDisabled();
    expect(screen.getByTestId('prep-start-reason')).toHaveTextContent('至少挂载 1 件工具');
    fireEvent.click(screen.getByTestId('start-mission'));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(readSave().run).toBeNull();
  });

  it('准备阶段挂载受属性容量限制：上下文已满时其余工具禁用并说明原因；开始后动态容量=容量-挂载数', () => {
    // 已通关 L1–L4：L5 仍是主线（campaign），解锁 L5 全部 9 个工具，容量 14，初始槽 7。
    seedSave({
      progress: {
        ...emptyProgress(),
        unlocked: ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'],
        best: clearedBest(['level-1', 'level-2', 'level-3', 'level-4'], 2),
        seenConceptCards: ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'],
      },
      prefs: { llmAssist: false },
    });
    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: /上线前半小时/ }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('起始 Token 595');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('钱包余额');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('用户预支 95');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('动态容量 8 格');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('剩余 7 格');

    mountToolsForPrep('all');
    // 7 初始槽 + 最多 7 件 = 14；第 8/9 件被容量拒绝并禁用，给出原因。
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('已选 7 件');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('剩余 0 格');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('动态容量 7 格');
    expect(screen.getByTestId('mount-toggle-send_message')).toBeDisabled();
    expect(screen.getByTestId('tool-library-item-send_message')).toHaveTextContent(
      '上下文已满：先卸载其他工具',
    );
    expect(screen.getByTestId('start-mission')).toBeEnabled();
    // 卸载 1 件后可再挂 1 件。
    fireEvent.click(screen.getByTestId('mount-toggle-search_docs'));
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('已选 6 件');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('剩余 1 格');
    expect(screen.getByTestId('mount-toggle-send_message')).toBeEnabled();
    expect(screen.queryByTestId('prep-capacity-warning')).toBeNull();
    fireEvent.click(screen.getByTestId('start-mission'));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'playing');
    const run = readSave().run!;
    expect(run.state.mountedTools).toHaveLength(6);
    expect(run.state.mountedTools).not.toContain('search_docs');
    expect(run.state.context.capacity).toBe(8);
    expect(run.state.resources.tokenLimit).toBe(595);
    expect(screen.getByTestId('mounted-tool-card-code_subagent')).toBeInTheDocument();
  });

  it('初始槽 + 挂载超过属性容量（防御路径）：准备阶段警告并禁用开始', () => {
    const base = LEVELS['level-1'];
    const crowded = {
      ...base,
      initialSlots: Array.from({ length: 11 }, (_, index) => ({
        ...base.initialSlots[0]!,
        id: `crowded-${index}`,
        title: `挤爆槽 ${index}`,
      })),
    };
    renderGame({ level: crowded, autoStart: false, toolAccess: 'campaign' });
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('prep-capacity-warning')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('prep-capacity-warning')).toHaveTextContent('超过上下文容量 10');
    expect(screen.getByTestId('start-mission')).toBeDisabled();
    fireEvent.click(screen.getByTestId('start-mission'));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
  });

  it('未挂载 read_file 时文件卡禁用并说明原因；未读正文不进入 DOM；引擎拒绝未挂载工具', () => {
    seedSave({
      progress: {
        ...emptyProgress(),
        unlocked: ['level-1', 'level-2'],
        best: clearedBest(['level-1'], 2),
        seenConceptCards: ['level-1', 'level-2'],
      },
      prefs: { llmAssist: false },
    });
    const { container } = render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: /把纪要变成发布说明/ }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    // 准备阶段文件卡禁用并说明原因；不显示槽位正文。
    expect(screen.getByTestId('file-card-l2-notes')).toHaveAttribute('data-status', 'unread');
    expect(screen.getByTestId('file-read-l2-notes')).toBeDisabled();
    expect(screen.getByTestId('file-reason-l2-notes')).toHaveTextContent('准备阶段不可读取');
    expect(container.textContent).not.toContain('决定二，回滚');

    // 挂载 search_docs 后开始（read_file 未挂载）。
    fireEvent.click(screen.getByTestId('mount-toggle-search_docs'));
    fireEvent.click(screen.getByTestId('start-mission'));
    expect(screen.getByTestId('file-card-l2-notes')).toHaveAttribute('data-status', 'unread');
    expect(screen.getByTestId('file-read-l2-notes')).toBeDisabled();
    expect(screen.getByTestId('file-reason-l2-notes')).toHaveTextContent('需要先挂载 read_file');
    expect(container.textContent).not.toContain('决定二，回滚');
    const run = readSave().run!;
    const state = reviveRun(run, LEVELS)!;
    expect(state.world.filesRead).toEqual([]);
    const rejected = applyAction(state, {
      kind: 'tool',
      tool: 'read_file',
      argsText: JSON.stringify({ path: 'docs/notes.md' }),
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.rejection).toBe('tool_unavailable');
  });
});

describe('真实响应等待状态机（假时钟）', () => {
  it('说话 0.6s / 思考 0.9s：等待期间锁定且 GameState 不变，到点才应用并恢复焦点', () => {
    seedL1();
    render(<App />);
    enterLevel1();
    startCurrentPrep('all');
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');

    speakViaUi('我来查一下');
    const pending = screen.getByTestId('response-pending');
    expect(pending).toHaveAttribute('role', 'status');
    expect(pending).toHaveAttribute('aria-live', 'polite');
    expect(pending).toHaveTextContent('响应中 · 说话 · 预计 0.6 秒');
    expect(screen.getByTestId('response-progress')).toBeInTheDocument();
    // 等待期间锁定输入/动作/提交/撤回/槽位/工具执行。
    expect(screen.getByTestId('composer-input')).toBeDisabled();
    expect(screen.getByTestId('submit-button')).toBeDisabled();
    expect(screen.getByTestId('undo-button')).toBeDisabled();
    expect(document.getElementById('action-tab-focus')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('slot-usr-1')).toBeDisabled();
    expect(document.querySelector('.tool-call, [data-testid^="tool-call-"]')?.hasAttribute('disabled') ?? true).toBe(true);
    // 状态不变：聊天/步骤/存档 run 仍为等待前。
    expect(screen.queryByTestId('chat-player')).toBeNull();
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('0/8');
    const runBefore = readSave().run!;
    expect(runBefore.state.step).toBe(0);
    expect(runBefore.state.resources.tokensSpent).toBe(0);

    advanceTimersByTime(599);
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-player')).toBeNull();
    expect(readSave().run?.state.step).toBe(0);

    advanceTimersByTime(1);
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(screen.getByTestId('chat-player')).toHaveTextContent('我来查一下');
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('1/8');
    const afterSpeak = readSave().run!;
    expect(afterSpeak.state.step).toBe(1);
    expect(afterSpeak.state.stats.responseBaseSeconds).toBe(0.6);
    expect(afterSpeak.state.stats.responseActions).toBe(1);
    expect(screen.getByTestId('composer-input')).toHaveFocus();

    // 思考 0.9s。
    fireEvent.click(document.getElementById('action-tab-think')!);
    fireEvent.click(screen.getByTestId('execute-think'));
    expect(screen.getByTestId('response-pending')).toHaveTextContent('响应中 · 思考 · 预计 0.9 秒');
    advanceTimersByTime(899);
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    expect(readSave().run?.state.step).toBe(1);
    advanceTimersByTime(1);
    expect(screen.queryByTestId('response-pending')).toBeNull();
    const afterThink = readSave().run!;
    expect(afterThink.state.step).toBe(2);
    expect(afterThink.state.stats.responseBaseSeconds).toBeCloseTo(1.5, 5);
    expect(afterThink.state.stats.responseActions).toBe(2);
  });

  it('即时动作（聚焦/记忆）不等待且不推进步数', () => {
    seedL1();
    render(<App />);
    enterLevel1();
    mountById(['search_docs']);
    fireEvent.click(screen.getByTestId('start-mission'));
    expect(screen.getByTestId('player-token')).toHaveTextContent('本关可用 160');

    // 点击槽卡只选中聚焦，不扣费；执行聚焦即时生效。
    fireEvent.click(screen.getByTestId('slot-mem-1'));
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(readSave().run?.state.resources.tokensSpent).toBe(0);
    fireEvent.click(screen.getByTestId('focus-execute'));
    expect(screen.queryByTestId('response-pending')).toBeNull();
    const afterFocus = readSave().run!;
    expect(afterFocus.state.resources.tokensSpent).toBe(8);
    expect(afterFocus.state.stats.focusCount).toBe(1);
    expect(afterFocus.state.context.slots.find((slot) => slot.id === 'mem-1')?.focused).toBe(true);

    expect(readSave().run?.state.resources.tokensSpent).toBe(8);

    // 记忆丢弃即时生效（免费）。
    fireEvent.click(document.getElementById('action-tab-memory')!);
    const memTitle = LEVELS['level-1'].initialSlots.find((slot) => slot.id === 'mem-1')!.title;
    const boxes = screen.getAllByRole('checkbox');
    const memBox = boxes.find((box) => box.closest('label')?.textContent?.startsWith(memTitle));
    expect(memBox).toBeDefined();
    fireEvent.click(memBox!);
    fireEvent.click(screen.getByRole('button', { name: '直接丢弃' }));
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(readSave().run?.state.context.slots.some((slot) => slot.id === 'mem-1')).toBe(false);
    expect(readSave().run?.state.resources.tokensSpent).toBe(8);
  });

  it('schema 错误不进入等待（工具编辑器禁用执行）；合法参数走 0.8s 等待后应用', () => {
    seedL1();
    render(<App />);
    enterLevel1();
    startCurrentPrep('all');
    fireEvent.click(document.getElementById('action-tab-tool')!);
    const args = screen.getByTestId('tool-args') as HTMLTextAreaElement;
    fireEvent.change(args, { target: { value: '{"query":' } });
    expect(screen.getByTestId('tool-error')).toHaveTextContent('json_parse');
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(screen.getByRole('button', { name: /执行/ })).toBeDisabled();
    expect(readSave().run?.state.step).toBe(0);

    fireEvent.change(args, { target: { value: '{"query":"灰度"}' } });
    expect(screen.getByTestId('tool-parse-ok')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /执行/ }));
    expect(screen.getByTestId('response-pending')).toHaveTextContent(
      '响应中 · 调用工具 · 检索知识库 · 预计 0.8 秒',
    );
    expect(readSave().run?.state.step).toBe(0);
    advanceTimersByTime(799);
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    advanceTimersByTime(1);
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(screen.getByTestId('chat-tool')).toHaveTextContent('政策正文（灰度）');
    expect(readSave().run?.state.step).toBe(1);
  });

  it('reduced-motion 只静态化进度；快速模式静态化并把等待压缩到 0.25 倍', () => {
    const quick = renderGame({ quickMode: true, autoStart: true, mountTools: 'none' });
    speakViaUi('我来查一下');
    expect(screen.getByTestId('response-pending')).toHaveTextContent('响应中 · 说话');
    expect(screen.getByTestId('response-progress').className).toContain('wb-response__bar--static');
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-reduce-motion', 'true');
    advanceTimersByTime(149);
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    advanceTimersByTime(1);
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(screen.getByTestId('chat-player')).toHaveTextContent('我来查一下');
    quick.renderResult.unmount();

    const reduced = renderGame({ reduceMotion: true, autoStart: true, mountTools: 'none' });
    speakViaUi('我来查一下');
    expect(screen.getByTestId('response-pending')).toHaveTextContent(
      '响应中 · 说话 · 预计 0.6 秒',
    );
    advanceTimersByTime(599);
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    advanceTimersByTime(1);
    expect(screen.queryByTestId('response-pending')).toBeNull();
    reduced.renderResult.unmount();
  });

  it('退出/卸载取消等待：不应用动作、不扣费、不计步', () => {
    seedL1();
    const first = render(<App />);
    enterLevel1();
    startCurrentPrep('all');
    const runBefore = readSave().run!;
    speakViaUi('我来查一下');
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('exit-button'));
    expect(screen.getByTestId('level-select')).toBeInTheDocument();
    advanceTimersByTime(1000);
    const afterExit = readSave().run!;
    expect(afterExit.state.step).toBe(runBefore.state.step);
    expect(afterExit.state.resources.tokensSpent).toBe(runBefore.state.resources.tokensSpent);
    expect(afterExit.state.transcript.some((turn) => turn.text === '我来查一下')).toBe(false);
    first.unmount();

    // 继续上次 → 恢复挂载/上限/上下文；等待中直接卸载同样取消。
    const second = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /继续上次/ }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'playing');
    expect(screen.getByTestId('mounted-tool-card-search_docs')).toBeInTheDocument();
    expect(screen.getByTestId('mounted-tool-card-ask_user')).toBeInTheDocument();
    speakViaUi('卸载前的话');
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    advanceTimersByTime(300);
    second.unmount();
    advanceTimersByTime(1000);
    const afterUnmount = readSave().run!;
    expect(afterUnmount.state.step).toBe(0);
    expect(afterUnmount.state.resources.tokensSpent).toBe(0);
    expect(afterUnmount.state.transcript.some((turn) => turn.text === '卸载前的话')).toBe(false);
  });

  it('L3 工具/代码子 Agent：推理速度 1.1x 缩短真实等待（1.0/1.5/3.0s 基准）、Token 120、1 步、回显、不改世界；工具卡不被淘汰', () => {
    seedSave({
      progress: {
        ...emptyProgress(),
        unlocked: ['level-1', 'level-2', 'level-3'],
        best: clearedBest(['level-1', 'level-2'], 2),
        seenConceptCards: ['level-1', 'level-2', 'level-3'],
      },
      prefs: { llmAssist: false },
      profile: { tokenWallet: 500, lastSatisfaction: null },
    });
    render(<App />);
    openLevelSelect();
    fireEvent.click(screen.getByRole('button', { name: /把红变绿/ }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'prep');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('起始 Token 500');
    expect(screen.getByTestId('prep-token-start')).toHaveTextContent('钱包余额');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('动态容量 10 格');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('剩余 7 格');
    mountById([
      'search_docs',
      'ask_user',
      'read_file',
      'run_tests',
      'patch_file',
      'code_subagent',
    ]);
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('已选 6 件');
    expect(screen.getByTestId('prep-capacity')).toHaveTextContent('剩余 1 格');
    fireEvent.click(screen.getByTestId('start-mission'));
    const startRun = readSave().run!;
    expect(startRun.state.mountedTools).toEqual([
      'search_docs',
      'ask_user',
      'read_file',
      'run_tests',
      'patch_file',
      'code_subagent',
    ]);
    expect(startRun.state.context.capacity).toBe(6);
    expect(startRun.state.resources.tokenLimit).toBe(500);

    // 文件卡读取：切到工具模式并预填，不发送；发送走 1.0s 等待。
    expect(screen.getByTestId('file-card-l3-theme')).toHaveAttribute('data-status', 'unread');
    fireEvent.click(screen.getByTestId('file-read-l3-theme'));
    expect(screen.getByTestId('tool-tab-read_file')).toHaveAttribute('aria-selected', 'true');
    expect((screen.getByTestId('tool-args') as HTMLTextAreaElement).value).toBe(
      JSON.stringify({ path: 'src/theme.ts' }),
    );
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(readSave().run?.state.step).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: /执行/ }));
    expect(screen.getByTestId('response-pending')).toHaveTextContent(
      '响应中 · 调用工具 · 读取文件 · 预计 0.9 秒',
    );
    expect(screen.getByTestId('tool-args')).toBeDisabled();
    expect(screen.getByTestId('submit-button')).toBeDisabled();
    expect(readSave().run?.state.step).toBe(0);
    advanceTimersByTime(900);
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    advanceTimersByTime(20);
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(screen.getAllByTestId('chat-tool').at(-1)).toHaveTextContent('src/theme.ts');
    expect(screen.getByTestId('file-card-l3-theme')).toHaveAttribute('data-status', 'read');
    expect(screen.getByTestId('file-action-l3-theme')).toBeInTheDocument();
    const afterRead = readSave().run!;
    expect(afterRead.state.step).toBe(1);
    expect(afterRead.state.resources.tokensSpent).toBe(40);
    expect(afterRead.state.world.filesRead).toContain('src/theme.ts');
    expect(afterRead.state.stats.responseBaseSeconds).toBe(1);
    expect(afterRead.state.stats.responseActions).toBe(1);

    // run_tests 1.5s。
    fireEvent.click(screen.getByTestId('tool-tab-run_tests'));
    fireEvent.change(screen.getByTestId('tool-args'), { target: { value: '{}' } });
    fireEvent.click(screen.getByRole('button', { name: /执行/ }));
    expect(screen.getByTestId('response-pending')).toHaveTextContent(
      '响应中 · 调用工具 · 运行测试 · 预计 1.4 秒',
    );
    advanceTimersByTime(1500);
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(screen.getAllByTestId('chat-tool').at(-1)).toHaveTextContent('测试失败');
    const afterTests = readSave().run!;
    expect(afterTests.state.step).toBe(2);
    expect(afterTests.state.resources.tokensSpent).toBe(100);
    expect(afterTests.state.world.testsGreen).toBe(false);
    expect(afterTests.state.stats.responseBaseSeconds).toBe(2.5);
    expect(afterTests.state.stats.responseActions).toBe(2);

    // 代码子 Agent：3.0s / 120 token / 1 步 / 回显 / 不写世界。
    const worldBefore = JSON.stringify(afterTests.state.world);
    fireEvent.click(screen.getByTestId('tool-tab-code_subagent'));
    expect(screen.getByTestId('tool-subagent-badge')).toHaveTextContent('子 Agent');
    fireEvent.change(screen.getByTestId('tool-args'), {
      target: { value: JSON.stringify({ request: '诊断夜间模式开关问题' }) },
    });
    fireEvent.click(screen.getByRole('button', { name: /执行/ }));
    expect(screen.getByTestId('response-pending')).toHaveTextContent(
      '响应中 · 调用工具 · 代码子 Agent · 预计 2.7 秒',
    );
    expect(readSave().run?.state.step).toBe(2);
    expect(readSave().run?.state.resources.tokensSpent).toBe(100);
    expect(screen.getByTestId('submit-button')).toBeDisabled();
    advanceTimersByTime(2700);
    expect(screen.getByTestId('response-pending')).toBeInTheDocument();
    expect(readSave().run?.state.step).toBe(2);
    advanceTimersByTime(50);
    expect(screen.queryByTestId('response-pending')).toBeNull();
    expect(screen.getAllByTestId('chat-tool').at(-1)).toHaveTextContent('子 Agent 诊断');
    const afterSub = readSave().run!;
    expect(afterSub.state.step).toBe(3);
    expect(afterSub.state.resources.tokensSpent).toBe(220);
    expect(afterSub.state.stats.responseBaseSeconds).toBeCloseTo(5.5, 5);
    expect(afterSub.state.stats.responseActions).toBe(3);
    expect(afterSub.state.toolLog.at(-1)).toMatchObject({
      tool: 'code_subagent',
      ok: true,
      resultTitle: '子 Agent 诊断（候选）',
    });
    expect(JSON.stringify(afterSub.state.world)).toBe(worldBefore);
    expect(afterSub.state.status).toBe('playing');
    expect(afterSub.state.result).toBeNull();
    expect(afterSub.state.context.slots.length).toBeLessThanOrEqual(6);
    expect(afterSub.state.context.slots.some((slot) => slot.title === '子 Agent 诊断（候选）')).toBe(
      true,
    );
    // 旧文件回显可因动态容量被挤出上下文（但挂载工具固定卡仍保留）。
    // 工具固定卡始终存在（不参与淘汰），总占用按属性容量显示。
    for (const id of [
      'search_docs',
      'ask_user',
      'read_file',
      'run_tests',
      'patch_file',
      'code_subagent',
    ]) {
      expect(screen.getByTestId(`mounted-tool-card-${id}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId('slot-count')).toHaveTextContent(`/12`);
    expect(screen.getByTestId('player-token')).toHaveTextContent('本关可用 280');
    expect(screen.queryByTestId('mission-debrief')).toBeNull();
  });
});

describe('RunSnapshot 恢复（挂载/Token 上限/响应统计）', () => {
  it('继续上次直接进入运行阶段，恢复挂载、tokenLimit、context.capacity 与响应统计并继续累计', () => {
    seedL1();
    const first = render(<App />);
    enterLevel1();
    startCurrentPrep('all');
    speakViaUi('我来查一下');
    advanceTimersByTime(600);
    const saved = readSave().run!;
    expect(saved.state.mountedTools).toEqual(['search_docs', 'ask_user']);
    expect(saved.state.resources.tokenLimit).toBe(160);
    expect(saved.state.context.capacity).toBe(8);
    expect(saved.state.stats.responseBaseSeconds).toBe(0.6);
    expect(saved.state.stats.responseActions).toBe(1);
    expect(saved.state.step).toBe(1);
    first.unmount();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /继续上次/ }));
    expect(screen.getByTestId('workbench')).toHaveAttribute('data-phase', 'playing');
    expect(screen.queryByTestId('prep-phase')).toBeNull();
    expect(screen.getByTestId('mounted-tool-card-search_docs')).toBeInTheDocument();
    expect(screen.getByTestId('mounted-tool-card-ask_user')).toBeInTheDocument();
    expect(screen.getByTestId('resource-bar')).toHaveTextContent('1/8');
    fireEvent.keyDown(document, { key: '2', altKey: true });
    expect(screen.getByTestId('tool-tab-search_docs')).toBeInTheDocument();
    expect(screen.getByTestId('tool-tab-ask_user')).toBeInTheDocument();

    fireEvent.click(document.getElementById('action-tab-speak')!);
    speakViaUi('我再查一下');
    advanceTimersByTime(600);
    const continued = readSave().run!;
    expect(continued.state.mountedTools).toEqual(['search_docs', 'ask_user']);
    expect(continued.state.resources.tokenLimit).toBe(160);
    expect(continued.state.context.capacity).toBe(8);
    expect(continued.state.stats.responseBaseSeconds).toBeCloseTo(1.2, 5);
    expect(continued.state.stats.responseActions).toBe(2);
    expect(continued.state.step).toBe(2);
  });
});
