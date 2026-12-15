import type { Prefs, Progress } from '../../storage/save';
import { HabitTrend } from '../components/HabitTrend';

export interface TitleScreenProps {
  progress: Progress;
  prefs: Prefs;
  hasRun: boolean;
  notice: string | null;
  onStart: () => void;
  onDaily?: () => void;
  onLevels: () => void;
  onContinue: () => void;
  onReset: () => void;
  onReplayIntro: () => void;
  onToggleLlmAssist: () => void;
  onToggleDetail: () => void;
  onToggleQuick?: () => void;
}

/** 标题屏：产品名 + 一句世界观 + 入口与两个选项。 */
export function TitleScreen({
  progress,
  prefs,
  hasRun,
  notice,
  onStart,
  onDaily,
  onLevels,
  onContinue,
  onReset,
  onReplayIntro,
  onToggleLlmAssist,
  onToggleDetail,
  onToggleQuick,
}: TitleScreenProps): JSX.Element {
  const cleared = Object.values(progress.best).filter((best) => (best?.stars ?? 0) > 0).length;

  return (
    <main className="screen screen--title" data-testid="title-screen">
      <div className="title__grid" aria-hidden="true" />
      <div className="title__status mono-label">
        <span className="title__status-led">●</span>
        <span>AGENT OS 2.0 // NOMINAL</span>
        <span className="user-link-indicator" data-testid="user-link-indicator">
          USER LINK ●
        </span>
        <span>OPS LINK · STABLE</span>
        <span>8-SLOT CONTEXT</span>
      </div>
      <p className="mono-label title__eyebrow">AGENT INTERNALS 2.0</p>
      <h1 className="title__wordmark">AGENT INTERNALS</h1>
      <p className="title__tagline">
        你扮演 LLM：真实 LLM 扮演你的用户。打字回话、用 JSON 调工具、在会被挤掉的窗口里找依据；
        每一回合都会有「之前 → 之后」的效果窗。
      </p>
      <div className="title__actions">
        <button type="button" className="btn btn--primary" onClick={onStart}>
          进入运行时
        </button>
        {onDaily ? (
          <button type="button" className="btn" onClick={onDaily}>
            今日挑战
          </button>
        ) : null}
        <button type="button" className="btn" onClick={onLevels}>
          选择关卡
        </button>
        <button type="button" className="btn" onClick={onContinue} disabled={!hasRun}>
          继续上次
        </button>
        <button type="button" className="btn btn--ghost" onClick={onReset}>
          重置存档
        </button>
      </div>
      <div className="title__toggles">
        <button
          type="button"
          className="btn btn--tiny"
          aria-pressed={prefs.llmAssist}
          onClick={onToggleLlmAssist}
        >
          LLM 辅助：{prefs.llmAssist ? '开' : '关（纯离线）'}
        </button>
        <button
          type="button"
          className="btn btn--tiny"
          aria-pressed={prefs.detailMode}
          onClick={onToggleDetail}
        >
          详细模式：{prefs.detailMode ? '开' : '关'}
        </button>
        {onToggleQuick ? (
          <button type="button" className="btn btn--tiny" aria-pressed={prefs.quickMode} onClick={onToggleQuick}>
            快速模式：{prefs.quickMode ? '开' : '关'}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn--ghost"
          data-testid="replay-intro"
          onClick={onReplayIntro}
        >
          重看开场
        </button>
      </div>
      <dl className="title__stats">
        <div>
          <dt className="mono-label">已通关</dt>
          <dd>
            {cleared} / 6
          </dd>
        </div>
        <div>
          <dt className="mono-label">沙盒最高</dt>
          <dd>{progress.sandbox.best}</dd>
        </div>
        <div>
          <dt className="mono-label">沙盒轮次</dt>
          <dd>{progress.sandbox.runs}</dd>
        </div>
      </dl>
      {notice ? (
        <p className="title__notice" role="status">
          {notice}
        </p>
      ) : null}
      <HabitTrend history={progress.habitHistory} />
      <p className="title__foot mono-label">
        键盘 1–5 · Enter 发送 · Alt+1/2 切页签 · Alt+D 详细 · u 撤回 · s 提交 · ? 帮助
      </p>
      <p className="title__foot mono-label">
        无 key 也能完整玩：用户台词与建议会自动回退到确定性脚本。
      </p>
    </main>
  );
}
