/**
 * 第一人称「从显示器里看用户」的纯 SVG 场景（无外部素材）。
 * 用于首次启动开场（t17 起不再常驻主界面）。
 */
export interface UserSceneProps {
  /** 用户正在打字：手指/键盘有机械动画（reduced-motion 下自动关闭）。 */
  typing?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

export function UserScene({
  typing = false,
  reducedMotion = false,
  compact = false,
}: UserSceneProps): JSX.Element {
  const animated = typing && !reducedMotion;
  return (
    <svg
      className={`user-scene${animated ? ' user-scene--typing' : ''}${
        compact ? ' user-scene--compact' : ''
      }${reducedMotion ? ' user-scene--static' : ''}`}
      viewBox="0 0 640 400"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="第一人称视角：昏暗房间里，用户坐在显示器前打字"
      data-testid={compact ? 'user-scene-compact' : 'user-scene'}
    >
      <defs>
        <radialGradient id="scene-glow" cx="50%" cy="62%" r="62%">
          <stop offset="0%" stopColor="#2a5f7a" stopOpacity="0.55" />
          <stop offset="45%" stopColor="#123047" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#02050b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="scene-desk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#16233a" />
          <stop offset="100%" stopColor="#070b13" />
        </linearGradient>
        <linearGradient id="scene-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0a1220" />
          <stop offset="100%" stopColor="#02040a" />
        </linearGradient>
        <linearGradient id="scene-keyboard" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#243b57" />
          <stop offset="100%" stopColor="#0b1524" />
        </linearGradient>
        <pattern id="scene-scan" width="4" height="4" patternUnits="userSpaceOnUse">
          <rect width="4" height="1" fill="#9fe8ff" opacity="0.05" />
        </pattern>
      </defs>

      {/* 房间背景 */}
      <rect width="640" height="400" fill="#03060d" />
      <rect width="640" height="400" fill="url(#scene-glow)" />
      <path d="M0 252 L640 252" stroke="#15243b" strokeWidth="1" opacity="0.7" />
      {[80, 160, 240, 400, 480, 560].map((x) => (
        <line key={x} x1={x} y1="40" x2={x} y2="252" stroke="#0d1728" strokeWidth="1" />
      ))}
      {[80, 140, 200].map((y) => (
        <line key={y} x1="0" y1={y} x2="640" y2={y} stroke="#0d1728" strokeWidth="1" />
      ))}

      {/* 用户剪影：头 / 肩 / 手臂（不写实人脸） */}
      <g className="user-scene__body">
        <path
          d="M232 262 C232 214 266 186 320 186 C374 186 408 214 408 262 L408 320 L232 320 Z"
          fill="url(#scene-body)"
        />
        <circle cx="320" cy="142" r="54" fill="#050a13" stroke="#1e3a58" strokeWidth="2" />
        <path d="M266 138 C266 96 296 82 320 82 C344 82 374 96 374 138" fill="#060c17" />
        {/* 屏幕反光轮廓 */}
        <path
          d="M278 118 C292 100 348 100 362 118"
          stroke="#7fdcff"
          strokeOpacity="0.18"
          strokeWidth="3"
          fill="none"
        />
        {/* 手臂到键盘 */}
        <path
          className="user-scene__arm user-scene__arm--left"
          d="M250 236 C214 268 206 292 232 310"
          stroke="#050a13"
          strokeWidth="26"
          strokeLinecap="round"
          fill="none"
        />
        <path
          className="user-scene__arm user-scene__arm--right"
          d="M390 236 C426 268 434 292 408 310"
          stroke="#050a13"
          strokeWidth="26"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* 桌面与键盘 */}
      <rect x="0" y="308" width="640" height="92" fill="url(#scene-desk)" />
      <rect x="0" y="306" width="640" height="3" fill="#284766" opacity="0.8" />
      <g className="user-scene__keyboard">
        <rect x="214" y="296" width="212" height="42" rx="6" fill="url(#scene-keyboard)" stroke="#2d4d70" />
        {Array.from({ length: 12 }).map((_, index) => (
          <rect
            key={index}
            x={224 + index * 16}
            y="304"
            width="12"
            height="9"
            rx="2"
            fill="#0a1422"
            stroke="#33587c"
            strokeWidth="0.8"
            className={animated && index % 3 === 0 ? 'user-scene__key user-scene__key--typing' : 'user-scene__key'}
          />
        ))}
        {Array.from({ length: 11 }).map((_, index) => (
          <rect
            key={`b-${index}`}
            x={230 + index * 16}
            y="318"
            width="12"
            height="8"
            rx="2"
            fill="#08111d"
            stroke="#243f5c"
            strokeWidth="0.8"
          />
        ))}
      </g>

      {/* 双手 */}
      <ellipse
        className="user-scene__hand user-scene__hand--left"
        cx="268"
        cy="300"
        rx="24"
        ry="12"
        fill="#0a1320"
        stroke="#2b4a6b"
      />
      <ellipse
        className="user-scene__hand user-scene__hand--right"
        cx="374"
        cy="300"
        rx="24"
        ry="12"
        fill="#0a1320"
        stroke="#2b4a6b"
      />

      {/* 屏幕光 / 扫描线 / 暗角 */}
      <rect width="640" height="400" fill="url(#scene-scan)" />
      <rect width="640" height="400" fill="url(#scene-glow)" opacity="0.55" />
      <rect width="640" height="400" fill="none" stroke="#1b3a55" strokeWidth="2" opacity="0.6" />
    </svg>
  );
}
