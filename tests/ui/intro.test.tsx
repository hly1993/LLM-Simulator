import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { INTRO_SEEN_KEY } from '../../src/storage/intro';
import {
  INTRO_REDUCED_MS,
  INTRO_TOTAL_MS,
  INTRO_TYPED_TEXT,
  INTRO_TYPED_TEXT_2,
  IntroSequence,
  introVideoLoadMode,
} from '../../src/ui/components/IntroSequence';
import { renderGame } from './helpers';

function forgetIntro(): void {
  window.localStorage.removeItem(INTRO_SEEN_KEY);
}

describe('首次启动第一人称开场 v2（全屏 / 18–24s / 无常驻 USER CAM）', () => {
  beforeEach(forgetIntro);

  afterEach(() => {
    vi.useRealTimers();
  });

  it('file:// 下直接加载开场视频；HTTP(S) 下仍先探测视频', () => {
    expect(introVideoLoadMode('file:')).toBe('direct');
    expect(introVideoLoadMode('http:')).toBe('probe');
    expect(introVideoLoadMode('https:')).toBe('probe');
  });

  it('开场是模态对话框：焦点落在跳过按钮，背景 inert 隔离', async () => {
    render(<App />);
    const intro = screen.getByRole('dialog', { name: '开场动画' });
    expect(intro).toBe(screen.getByTestId('intro-sequence'));
    expect(intro.tagName).toBe('DIALOG');
    expect(intro).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('intro-skip')).toHaveFocus();
    const background = document.querySelector('.app-root');
    expect(background).toHaveAttribute('inert');

    await userEvent.click(screen.getByTestId('intro-skip'));
    expect(background).not.toHaveAttribute('inert');
  });

  it('视频首帧到达前保留轻量回退画面，loadedData 后才淡入视频', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'video/mp4' }),
    } as Response);
    try {
      render(<IntroSequence reducedMotion={false} forceFull onFinish={vi.fn()} />);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      act(() => vi.advanceTimersByTime(2000));
      const video = screen.getByTestId('intro-video');
      expect(video).not.toHaveClass('intro__video--ready');
      expect(screen.getByTestId('intro-fallback-scene')).toBeInTheDocument();
      fireEvent.loadedData(video);
      expect(video).toHaveClass('intro__video--ready');
    } finally {
      fetchSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('首次进入播放黑屏自检；SKIP 写入标记、进入标题且没有常驻 USER CAM 覆盖层', async () => {
    render(<App />);
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'boot');
    expect(screen.getByTestId('intro-boot')).toHaveTextContent('AGENT INTERNALS 2.0 // BOOT');
    expect(screen.getByTestId('intro-boot')).toHaveTextContent('USER LINK: SEARCHING…');
    expect(screen.getByTestId('intro-boot')).toHaveTextContent('CHECKSUM OK · CORE 2.0.0 · CONTEXT 10–16');
    expect(screen.getByTestId('intro-boot')).not.toHaveTextContent('8-SLOT');
    expect(window.localStorage.getItem(INTRO_SEEN_KEY)).toBeNull();

    await userEvent.click(screen.getByTestId('intro-skip'));

    expect(screen.queryByTestId('intro-sequence')).toBeNull();
    expect(window.localStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
    expect(screen.getByTestId('title-screen')).toBeInTheDocument();
    expect(screen.queryByTestId('user-cam')).toBeNull();
    expect(screen.getByTestId('user-link-indicator')).toHaveTextContent('USER LINK');
  });

  it('已看过标记时直接进主界面；标题页「重看开场」可再次播放', async () => {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
    render(<App />);
    expect(screen.queryByTestId('intro-sequence')).toBeNull();
    expect(screen.getByTestId('title-screen')).toBeInTheDocument();

    await userEvent.click(screen.getByTestId('replay-intro'));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'boot');

    await userEvent.click(screen.getByTestId('intro-skip'));
    expect(screen.queryByTestId('intro-sequence')).toBeNull();
    expect(window.localStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
  });

  it('首次自动开场在 OS reduced-motion 下也强制完整视频时间轴', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      render(<App />);
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-reduced', 'false');
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'boot');
      expect(screen.queryByTestId('intro-reduced-note')).toBeNull();
    } finally {
      window.matchMedia = original;
    }
  });

  it('Esc 与点击开场任意处都能跳过并写标记', async () => {
    const first = render(<App />);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('intro-sequence')).toBeNull());
    expect(window.localStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
    first.unmount();

    forgetIntro();
    render(<App />);
    fireEvent.click(screen.getByTestId('intro-sequence'));
    expect(screen.queryByTestId('intro-sequence')).toBeNull();
    expect(window.localStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
  });

  it('游戏屏与标题只留顶部状态指示，不渲染任何常驻 USER CAM 窗口', () => {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
    const title = render(<App />);
    expect(screen.queryByTestId('user-cam')).toBeNull();
    expect(screen.getByTestId('user-link-indicator')).toBeInTheDocument();
    title.unmount();

    renderGame();
    expect(screen.queryByTestId('user-cam')).toBeNull();
    expect(screen.getByTestId('user-link-indicator')).toHaveTextContent('USER LINK');
  });

  it('必须先结束开场才能进入关卡；进入后 Esc 关闭 MISSION BRIEF 且不会重开开场', async () => {
    render(<App />);
    expect(screen.getByTestId('intro-sequence')).toBeInTheDocument();
    expect(document.querySelector('.app-root')).toHaveAttribute('inert');
    await userEvent.click(screen.getByTestId('intro-skip'));
    fireEvent.click(screen.getByRole('button', { name: '开始主线任务' }));
    expect(screen.getByTestId('concept-card')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('concept-card')).toBeNull());
    expect(screen.queryByTestId('intro-sequence')).toBeNull();
    expect(window.localStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
  });

  it('非 reduced-motion 时间轴 23s：自检→入座→两段打字→看向屏幕→核心→推近→停靠→展开', () => {
    vi.useFakeTimers();
    const onFinish = vi.fn();
    render(<IntroSequence reducedMotion={false} onFinish={onFinish} />);

    expect(INTRO_TOTAL_MS).toBeGreaterThanOrEqual(18000);
    expect(INTRO_TOTAL_MS).toBeLessThanOrEqual(24000);
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'boot');
    // 全屏结构：没有旧的居中小框 container
    expect(document.querySelector('.intro__viewport')).toBeNull();
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-media', 'svg');

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'seat');
    expect(screen.getByTestId('intro-scene')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'typing');
    expect(screen.getByTestId('intro-typed')).toHaveTextContent(INTRO_TYPED_TEXT);
    expect(screen.getByTestId('intro-typed')).toHaveTextContent(INTRO_TYPED_TEXT_2);

    act(() => vi.advanceTimersByTime(7000));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'look');

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'core');
    expect(screen.getByTestId('intro-core')).toHaveTextContent('AGENT CORE BOOT');

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'pan');

    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'dock');

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'reveal');
    expect(onFinish).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(3000));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('reduced-motion：全屏静态构图、无推拉/打字/缩放，~1.2s 直进菜单', () => {
    vi.useFakeTimers();
    const onFinish = vi.fn();
    render(<IntroSequence reducedMotion onFinish={onFinish} />);
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-reduced', 'true');
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'static');
    expect(screen.getByTestId('intro-reduced-note')).toHaveTextContent('REDUCED MOTION');
    expect(screen.getByTestId('intro-scene')).toBeInTheDocument();
    expect(INTRO_REDUCED_MS).toBeLessThanOrEqual(1500);

    act(() => vi.advanceTimersByTime(INTRO_REDUCED_MS + 100));
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('intro-sequence')).not.toHaveClass('intro--dock');
  });

  it('reveal 阶段提示不再说「点击任意处」；SKIP 仍可结束（F-25-01）', () => {
    vi.useFakeTimers();
    const onFinish = vi.fn();
    render(<IntroSequence reducedMotion={false} onFinish={onFinish} />);
    act(() => vi.advanceTimersByTime(20000));
    expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'reveal');
    const hint = screen.getByTestId('intro-hint');
    expect(hint).not.toHaveTextContent('点击任意处');
    expect(hint).toHaveTextContent(/ESC/);
    expect(hint).toHaveTextContent(/SKIP/);
    fireEvent.click(screen.getByTestId('intro-skip'));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('OS 级 prefers-reduced-motion 也走全屏静态短开场（无需改存档偏好）', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      vi.useFakeTimers();
      const onFinish = vi.fn();
      render(<IntroSequence reducedMotion={false} onFinish={onFinish} />);
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-reduced', 'true');
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'static');
      act(() => vi.advanceTimersByTime(INTRO_REDUCED_MS + 100));
      expect(onFinish).toHaveBeenCalledTimes(1);
    } finally {
      window.matchMedia = original;
    }
  });

  it('forceFull 覆盖 OS reduced-motion：重看仍走完整时间轴，不再走静态短开场', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      vi.useFakeTimers();
      const onFinish = vi.fn();
      render(<IntroSequence reducedMotion={false} forceFull onFinish={onFinish} />);
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-reduced', 'false');
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'boot');
      expect(screen.queryByTestId('intro-reduced-note')).toBeNull();

      act(() => vi.advanceTimersByTime(2000));
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'seat');

      act(() => vi.advanceTimersByTime(INTRO_TOTAL_MS));
      expect(onFinish).toHaveBeenCalledTimes(1);
    } finally {
      window.matchMedia = original;
      vi.useRealTimers();
    }
  });

  it('标题页「重看开场」在 OS reduced-motion 下仍强制完整开场', () => {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
    const original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      render(<App />);
      expect(screen.queryByTestId('intro-sequence')).toBeNull();
      fireEvent.click(screen.getByTestId('replay-intro'));
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-reduced', 'false');
      expect(screen.getByTestId('intro-sequence')).toHaveAttribute('data-phase', 'boot');
    } finally {
      window.matchMedia = original;
    }
  });
});
