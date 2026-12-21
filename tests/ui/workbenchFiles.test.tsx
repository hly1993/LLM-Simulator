import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LevelSelectScreen } from '../../src/ui/screens/LevelSelectScreen';
import { TitleScreen } from '../../src/ui/screens/TitleScreen';
import { emptyProgress, defaultPrefs } from '../../src/storage/save';
import { makeFileCards, makePlayingVm } from '../../src/ui/workbench/fixtures';
import type { FileCardView } from '../../src/ui/workbench/types';
import { renderWorkbench } from './workbenchHelpers';

vi.mock('../../src/levels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/levels')>();
  const capability = {
    id: 'grounding',
    label: '幻觉抑制 / 接地',
    blurb: '查了再说：先找依据，再回答。',
  };
  return {
    ...actual,
    LEVELS: {
      ...actual.LEVELS,
      'level-1': { ...actual.LEVELS['level-1'], capability },
    },
  };
});

describe('文件卡状态呈现与不泄露正文（§5.3 / §6.2）', () => {
  it('FileCardView 数据不含 body / preview / factIds', () => {
    for (const card of makeFileCards()) {
      expect(card).not.toHaveProperty('body');
      expect(card).not.toHaveProperty('preview');
      expect(card).not.toHaveProperty('factIds');
    }
  });

  it('覆盖 unread/read/written/evicted/indexed/viewed/focused/unavailable 状态与标签', () => {
    const focused: FileCardView = {
      id: 'f-focused',
      title: '会议纪要',
      path: null,
      kind: 'resource',
      status: 'focused',
      statusLabel: '已聚焦',
      action: { kind: 'none' },
      enabled: false,
      disabledReason: null,
    };
    const files = [...makeFileCards(), focused];
    renderWorkbench(makePlayingVm({ files }));
    const expected: Array<[string, string, string]> = [
      ['f-unread', 'unread', '未读'],
      ['f-read', 'read', '已读'],
      ['f-written', 'written', '已写'],
      ['f-evicted', 'evicted', '已读 · 内容已不在上下文'],
      ['f-resource', 'unread', '未读/可定位'],
      ['f-knowledge', 'indexed', '已索引'],
      ['f-knowledge-viewed', 'viewed', '已查看'],
      ['f-focused', 'focused', '已聚焦'],
      ['f-unavailable', 'unavailable', '未写'],
    ];
    for (const [id, status, label] of expected) {
      const card = screen.getByTestId(`file-card-${id}`);
      expect(card).toHaveAttribute('data-status', status);
      expect(screen.getByTestId(`file-status-${id}`).textContent).toContain(label);
    }
    expect(screen.getByTestId('file-reason-f-unavailable').textContent).toContain(
      '本关不支持 write_file',
    );
    // 已写/被挤出/知识源/不可用卡不提供读取按钮。
    for (const id of ['f-written', 'f-evicted', 'f-knowledge', 'f-unavailable', 'f-focused']) {
      expect(screen.queryByTestId(`file-read-${id}`)).toBeNull();
    }
  });

  it('DOM 中不出现未聚焦槽位正文或隐藏文件正文', () => {
    renderWorkbench(makePlayingVm());
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('SECRET_BODY_SHOULD_NOT_LEAK_7f3a');
    expect(text).not.toContain('SECRET_FILE_BODY_SHOULD_NOT_LEAK_9b2c');
    expect(text).not.toContain('用户正文：夜间模式开关点了没反应。');
    expect(text).toContain('用户报告');
  });
});

describe('屏幕辅助呈现：能力标签与可选档案摘要（§6.5）', () => {
  it('LevelSelectScreen 节点显示能力标签；未传 profileSummary 时不渲染摘要', () => {
    render(
      <LevelSelectScreen
        progress={emptyProgress()}
        sandboxBest={0}
        onPick={vi.fn()}
        onBack={vi.fn()}
      />,
    );
    const root = screen.getByTestId('level-select');
    expect(root.textContent).toContain('能力测试：幻觉抑制 / 接地');
    expect(screen.queryByTestId('profile-summary')).toBeNull();
    expect(screen.getByTestId('best-level-1')).toBeInTheDocument();
  });

  it('LevelSelectScreen 传入 profileSummary 时展示 Token 余额/智力/上次满意度', () => {
    render(
      <LevelSelectScreen
        progress={emptyProgress()}
        sandboxBest={0}
        onPick={vi.fn()}
        onBack={vi.fn()}
        profileSummary={{ tokenWallet: 784, intelligence: 5, lastSatisfaction: 82 }}
      />,
    );
    const summary = screen.getByTestId('profile-summary');
    expect(summary.textContent).toContain('784');
    expect(summary.textContent).toContain('5');
    expect(summary.textContent).toContain('82');
  });

  it('TitleScreen 显示能力标签与可选档案摘要；旧 props 兼容', () => {
    const baseProps = {
      progress: emptyProgress(),
      prefs: defaultPrefs(),
      hasRun: false,
      notice: null,
      onStart: vi.fn(),
      onLevels: vi.fn(),
      onContinue: vi.fn(),
      onReset: vi.fn(),
      onReplayIntro: vi.fn(),
      onToggleLlmAssist: vi.fn(),
      onToggleDetail: vi.fn(),
    };
    const first = render(<TitleScreen {...baseProps} />);
    const root = screen.getByTestId('title-screen');
    expect(root.textContent).toContain('能力测试：幻觉抑制 / 接地');
    expect(screen.queryByTestId('profile-summary')).toBeNull();
    expect(root.textContent).toContain('0 / 6');
    first.unmount();

    render(
      <TitleScreen
        {...baseProps}
        profileSummary={{ tokenWallet: 784, intelligence: 5, lastSatisfaction: null }}
      />,
    );
    const summary = screen.getByTestId('profile-summary');
    expect(summary.textContent).toContain('784');
    expect(summary.textContent).toContain('5');
    expect(summary.textContent).toContain('—');
  });

  it('知识收藏 13/13 时标题页显示集齐提示', () => {
    render(
      <TitleScreen
        progress={emptyProgress()}
        prefs={defaultPrefs()}
        hasRun={false}
        notice={null}
        onStart={vi.fn()}
        onLevels={vi.fn()}
        onContinue={vi.fn()}
        onReset={vi.fn()}
        onReplayIntro={vi.fn()}
        onToggleLlmAssist={vi.fn()}
        onToggleDetail={vi.fn()}
        profileSummary={{ tokenWallet: 500, intelligence: 13, lastSatisfaction: 90 }}
      />,
    );
    expect(screen.getByTestId('profile-summary')).toHaveTextContent('知识收藏 13/13（不计分）');
    expect(screen.getByTestId('collection-complete')).toHaveTextContent('全部推理短片与概念卡已集齐');
  });
});
