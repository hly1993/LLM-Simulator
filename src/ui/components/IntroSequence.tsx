import { useEffect, useRef, useState } from 'react';
import { ModalDialog } from './ModalDialog';
import { UserScene } from './UserScene';

export type IntroPhase =
  | 'boot'
  | 'seat'
  | 'typing'
  | 'look'
  | 'core'
  | 'pan'
  | 'dock'
  | 'reveal'
  | 'static';

export const INTRO_TYPED_TEXT = '帮我看看这份发布说明，今晚要上线';
export const INTRO_TYPED_TEXT_2 = '改一下：今晚 20:00 前，负责人是谁？';
/** 非 reduced-motion 总时长：23s（18–24s 区间）。 */
export const INTRO_TOTAL_MS = 23000;
export const INTRO_REDUCED_MS = 1200;
/** 10s 素材只保留前 8s：播到这里暂停定格，最后 2s 不进入开场。 */
export const INTRO_VIDEO_TRIM_SECONDS = 8;

export interface IntroSequenceProps {
  reducedMotion: boolean;
  /** 首次自动开场 / 用户重看时强制完整时间轴（视频 + 全部分镜），即使系统/存档开启 reduced-motion。 */
  forceFull?: boolean;
  /** 完成或跳过都只调用一次。 */
  onFinish: () => void;
}

const NON_REDUCED_STEPS: Array<{ at: number; phase: IntroPhase }> = [
  { at: 2000, phase: 'seat' },
  { at: 4000, phase: 'typing' },
  { at: 11000, phase: 'look' },
  { at: 13000, phase: 'core' },
  { at: 15000, phase: 'pan' },
  { at: 18000, phase: 'dock' },
  { at: 20000, phase: 'reveal' },
];

const TIMECODE: Record<IntroPhase, string> = {
  boot: 'T+00:00',
  seat: 'T+00:02',
  typing: 'T+00:04',
  look: 'T+00:11',
  core: 'T+00:13',
  pan: 'T+00:15',
  dock: 'T+00:18',
  reveal: 'T+00:20',
  static: 'T+00:00',
};

// 支持根部署与子路径部署（Vite base=/agent-internals/）；Base URL 始终带尾斜杠。
const INTRO_SRC = `${import.meta.env.BASE_URL}intro/first-person.mp4`;

/**
 * 开场视频加载策略：
 * - file:// 直接渲染 <video src="./intro/first-person.mp4">，不做 fetch HEAD（本地 fetch 会被 CORS 拦截）；
 *   视频缺失/解码失败时由 onError 自动回退到 SVG 开场。
 * - HTTP/HTTPS 仍先 HEAD 探测视频是否存在，避免缺失素材留下资源错误。
 */
export type IntroVideoLoadMode = 'probe' | 'direct';
export function introVideoLoadMode(protocol: string): IntroVideoLoadMode {
  return protocol === 'file:' ? 'direct' : 'probe';
}

const STATE_TEXT: Record<IntroPhase, string> = {
  boot: 'SEARCHING',
  seat: 'LINKING',
  typing: 'INBOUND',
  look: 'WATCHING',
  core: 'CORE BOOT',
  pan: 'SYNC',
  dock: 'DOCKING',
  reveal: 'STABLE',
  static: 'STATIC LINK',
};

/** OS 级 prefers-reduced-motion：与存档里的 reduceMotion 偏好取并集。 */
function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const read = (): boolean => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches;
  };
  const [prefers, setPrefers] = useState<boolean>(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia(query);
    const onChange = (): void => setPrefers(mql.matches);
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  }, []);
  return prefers;
}

/**
 * 首次启动第一人称开场（18–24s）：
 * 0–2s 黑屏自检 → 2–4s 入座/前倾、暗到亮 → 4–11s 两段打字（含停顿/修改） →
 * 11–13s 停手看向屏幕 → 13–15s AGENT CORE BOOT → 15–18s 镜头推近 →
 * 18–20s 画面缩小停靠左上（≤2s 过渡缩略）→ 20–23s 主界面展开 → 23s 结束。
 * reduced-motion：全屏静态构图 ~1.2s 后直接进主界面。
 *
 * 若 public/intro/first-person.mp4 存在（HEAD 探测成功），用全屏视频；
 * 缺失或 onError 时回退到全屏 SVG/CSS。视频只做底片，不烧 UI/文字。
 */
export function IntroSequence({
  reducedMotion,
  forceFull = false,
  onFinish,
}: IntroSequenceProps): JSX.Element {
  const prefersReduced = usePrefersReducedMotion();
  // 产品要求首次与重看都优先视频；forceFull 覆盖系统/存档的 reduced-motion 降级。
  const reduced = forceFull ? false : reducedMotion || prefersReduced;
  const [phase, setPhase] = useState<IntroPhase>(reduced ? 'static' : 'boot');
  const [videoReady, setVideoReady] = useState(false);
  const [videoFrameReady, setVideoFrameReady] = useState(false);
  const skipRef = useRef<HTMLButtonElement>(null);
  const finished = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const finish = (): void => {
    if (finished.current) return;
    finished.current = true;
    onFinishRef.current();
  };

  useEffect(() => {
    if (reduced) {
      setPhase('static');
      const timer = setTimeout(finish, INTRO_REDUCED_MS);
      return () => clearTimeout(timer);
    }
    setPhase('boot');
    const timers = NON_REDUCED_STEPS.map((step) =>
      setTimeout(() => setPhase(step.phase), step.at),
    );
    timers.push(setTimeout(finish, INTRO_TOTAL_MS));
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [reduced]);

  // 优先使用用户提供的全屏视频；用 HEAD 探测，避免缺失素材时在控制台留下资源错误。
  useEffect(() => {
    if (reduced) return undefined;
    if (introVideoLoadMode(window.location.protocol) === 'direct') {
      setVideoReady(true);
      return undefined;
    }
    let cancelled = false;
    fetch(INTRO_SRC, { method: 'HEAD' })
      .then((response) => {
        const type = response.headers.get('content-type') ?? '';
        if (!cancelled && response.ok && type.startsWith('video/')) setVideoReady(true);
      })
      .catch(() => {
        /* 缺失 → 回退全屏 SVG */
      });
    return () => {
      cancelled = true;
    };
  }, [reduced]);

  const isTyping = phase === 'typing';
  const inScene = phase !== 'boot';
  const phaseLabel: Record<IntroPhase, string> = {
    boot: '启动自检',
    seat: '用户入座',
    typing: '用户正在输入',
    look: '用户看向屏幕',
    core: 'AGENT 核心启动',
    pan: '镜头推进',
    dock: '画面停靠',
    reveal: '主界面展开',
    static: '静态开场',
  };

  return (
    <ModalDialog
      className={`intro intro--${phase}${reduced ? ' intro--reduced' : ''}${
        videoReady ? ' intro--video' : ' intro--fallback'
      }`}
      labelledBy="intro-dialog-title"
      onClose={finish}
      initialFocusRef={skipRef}
      data-testid="intro-sequence"
      data-phase={phase}
      data-reduced={reduced ? 'true' : 'false'}
      data-media={videoReady ? 'video' : 'svg'}
      onClick={finish}
    >
      <h2 id="intro-dialog-title" className="visually-hidden">
        开场动画
      </h2>
      <div className="intro__vignette" aria-hidden="true" />
      <div className="intro__scan" aria-hidden="true" />

      {phase === 'boot' ? (
        <div className="intro__boot" data-testid="intro-boot">
          <p className="mono-label">AGENT INTERNALS 2.0 // BOOT</p>
          <p className="intro__link">USER LINK: SEARCHING…</p>
          <p className="intro__boot-foot mono-label">CHECKSUM OK · CORE 2.0.0 · CONTEXT 10–16</p>
        </div>
      ) : null}

      {inScene ? (
        <div className="intro__scene" data-testid="intro-scene">
          <div className="intro__media">
            <div className="intro__fallback" data-testid="intro-fallback-scene">
              <UserScene typing={isTyping} reducedMotion={reduced} />
            </div>
            {!reduced && videoReady ? (
              <video
                className={`intro__video${videoFrameReady ? ' intro__video--ready' : ''}`}
                data-testid="intro-video"
                src={INTRO_SRC}
                autoPlay
                muted
                playsInline
                preload="auto"
                aria-hidden="true"
                onLoadedData={() => setVideoFrameReady(true)}
                onPlaying={() => setVideoFrameReady(true)}
                onError={() => {
                  setVideoReady(false);
                  setVideoFrameReady(false);
                }}
                onTimeUpdate={(event) => {
                  const video = event.currentTarget;
                  if (video.currentTime >= INTRO_VIDEO_TRIM_SECONDS) video.pause();
                }}
              />
            ) : null}
            <div className="intro__hud intro__hud--tl" aria-hidden="true">
              <span className="intro__hud-label">USER LINK</span>
              <span className="intro__hud-state">{STATE_TEXT[phase]}</span>
            </div>
            <div className="intro__hud intro__hud--tr" aria-hidden="true">
              <span className="intro__hud-noise">SIGNAL 0.82 // NOISE 0.04</span>
              <span className="intro__timecode">{TIMECODE[phase]}</span>
            </div>
            <div className="intro__hud intro__hud--bl" aria-hidden="true">
              <span className="intro__rec">● REC</span>
              <span>CAM 01 // FIRST PERSON</span>
            </div>
            <div className="intro__hud intro__hud--br" aria-hidden="true">
              <span>AGENT OS 2.0</span>
              <span className="intro__timecode">{TIMECODE[phase]}</span>
            </div>

            <p className="intro__typed" data-testid="intro-typed">
              <span className="intro__typed-caret" aria-hidden="true">
                &gt;
              </span>
              <span className="intro__typed-lines">
                <span className="intro__typed-line" data-line="1">
                  {INTRO_TYPED_TEXT}
                </span>
                <span className="intro__typed-line intro__typed-line--second" data-line="2">
                  {INTRO_TYPED_TEXT_2}
                </span>
              </span>
              <span className="intro__typed-cursor" aria-hidden="true">
                ▌
              </span>
            </p>

            {phase === 'core' ? (
              <div className="intro__core" data-testid="intro-core">
                <span className="mono-label">AGENT CORE BOOT</span>
                <span className="intro__core-track" aria-hidden="true">
                  <span className="intro__core-fill" />
                </span>
                <span className="mono-label">64%</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {reduced ? (
        <p className="intro__reduced-note mono-label" data-testid="intro-reduced-note">
          REDUCED MOTION // STATIC LINK
        </p>
      ) : null}

      <button
        ref={skipRef}
        type="button"
        className="btn intro__skip"
        data-testid="intro-skip"
        onClick={(event) => {
          event.stopPropagation();
          finish();
        }}
      >
        SKIP ▸
      </button>
      <span className="intro__hint mono-label" data-testid="intro-hint">
        {phase === 'reveal' ? 'ESC / SKIP 跳过' : 'ESC / 点击任意处跳过'}
      </span>
      <p className="visually-hidden" aria-live="polite">
        {phaseLabel[phase]}
      </p>
    </ModalDialog>
  );
}
