import { useRef, useState } from 'react';
import type { Prefs, Progress } from '../../storage/save';
import { LEVELS } from '../../levels';
import { BADGE_ORDER } from '../../engine/constants';
import { HabitTrend } from '../components/HabitTrend';
import { ModalDialog } from '../components/ModalDialog';

export interface TitleScreenProps {
  progress: Progress;
  prefs: Prefs;
  hasRun: boolean;
  notice: string | null;
  onStart: () => void;
  onDaily?: () => void;
  onLevels: () => void;
  onOpenAnimation?: () => void;
  onContinue: () => void;
  onReset: () => void;
  onReplayIntro: () => void;
  onToggleLlmAssist: () => void;
  onToggleDetail: () => void;
  onToggleQuick?: () => void;
  /** 可选档案摘要（Token 余额/知识收藏/上次满意度）；缺省不渲染。 */
  profileSummary?: { tokenWallet: number; intelligence: number; lastSatisfaction: number | null } | null;
  /** 可选覆盖能力标签；缺省取 level-1 的能力标签。 */
  capabilityLabel?: string | null;
  /** 主按钮文案（缺省「开始主线任务」；有进度时由 App 传入「继续主线：…」）。 */
  startLabel?: string;
  /** 当前用户模拟来源说明（真实 LLM / 脚本回退 / 纯离线）。 */
  llmStatusLabel?: string | null;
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
  onOpenAnimation,
  onContinue,
  onReset,
  onReplayIntro,
  onToggleLlmAssist,
  onToggleDetail,
  onToggleQuick,
  profileSummary = null,
  capabilityLabel = null,
  startLabel = '开始主线任务',
  llmStatusLabel = null,
}: TitleScreenProps): JSX.Element {
  const [resetOpen, setResetOpen] = useState(false);
  const cancelResetRef = useRef<HTMLButtonElement>(null);
  const cleared = Object.values(progress.best).filter((best) => (best?.stars ?? 0) > 0).length;
  const badgeCount = Object.keys(progress.badges ?? {}).filter((id) =>
    (BADGE_ORDER as string[]).includes(id),
  ).length;
  const expertCount = Object.keys(progress.challenge.expertBest).length;
  const drillCount = Object.keys(progress.challenge.drillBest).length;
  const dailyDays = progress.challenge.dailyCompleted;
  const levelOneCapability = LEVELS['level-1'].capability;
  const capabilityLine =
    capabilityLabel ??
    (levelOneCapability ? `能力测试：${levelOneCapability.label}` : null);

  return (
    <>
    <main className="screen screen--title" data-testid="title-screen">
      <div className="title__grid" aria-hidden="true" />
      <div className="title__status mono-label">
        <span className="title__status-led">●</span>
        <span>AGENT OS 2.0 // NOMINAL</span>
        <span className="user-link-indicator" data-testid="user-link-indicator">
          USER LINK ●
        </span>
        <span>OPS LINK · STABLE</span>
        <span>CONTEXT 10–16</span>
      </div>
      <p className="mono-label title__eyebrow">AGENT INTERNALS 2.0</p>
      <h1 className="title__wordmark">AGENT INTERNALS</h1>
      <p className="title__cn-name" data-testid="title-cn-name">
        Agent 内部 2.0
      </p>
      <p className="title__tagline">
        你扮演 LLM：真实 LLM 扮演你的用户。打字回话、用 JSON 调工具、在会被挤掉的窗口里找依据；
        每一回合都会有「之前 → 之后」的效果窗。
      </p>
      {capabilityLine ? (
        <p className="title__capability mono-label" data-testid="title-capability">
          {capabilityLine}
        </p>
      ) : null}
      {profileSummary ? (
        <p className="profile-summary mono-label" data-testid="profile-summary">
          Token 余额 {profileSummary.tokenWallet} · 知识收藏 {profileSummary.intelligence}/13（不计分）
          {' '}· 上次满意度{' '}
          {profileSummary.lastSatisfaction === null ? '—' : profileSummary.lastSatisfaction}
        </p>
      ) : null}
      {profileSummary && profileSummary.intelligence >= 13 ? (
        <p
          className="profile-summary mono-label"
          data-testid="collection-complete"
          role="status"
        >
          ★ 知识收藏 13/13 · 全部推理短片与概念卡已集齐
        </p>
      ) : null}
      <div className="title__actions">
        <button type="button" className="btn btn--primary" data-testid="title-primary" onClick={onStart}>
          {startLabel}
        </button>
        {onDaily ? (
          <button
            type="button"
            className="btn"
            title="沙盒世界规则变体题，建议先通过第 3 关熟悉工具后再挑战"
            onClick={onDaily}
          >
            今日挑战
          </button>
        ) : null}
        <button type="button" className="btn" onClick={onLevels}>
          选择关卡
        </button>
        {onOpenAnimation ? (
          <button
            type="button"
            className="btn"
            data-testid="open-llm-animation"
            onClick={onOpenAnimation}
          >
            推理动画
          </button>
        ) : null}
        <button type="button" className="btn" onClick={onContinue} disabled={!hasRun}>
          继续上次
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => setResetOpen(true)}>
          重置存档
        </button>
      </div>
      <div className="title__toggles">
        {llmStatusLabel ? (
          <span className="title__llm-status mono-label" data-testid="title-llm-status" role="status">
            {llmStatusLabel}
          </span>
        ) : null}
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
        <div>
          <dt className="mono-label">徽章</dt>
          <dd>{badgeCount} / 8</dd>
        </div>
        <div>
          <dt className="mono-label">专家 / 短训 / 每日</dt>
          <dd>
            {expertCount} / {drillCount} / {dailyDays}
          </dd>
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
    {resetOpen ? (
      <ModalDialog
        className="overlay__panel confirm-dialog"
        labelledBy="reset-confirm-title"
        onClose={() => setResetOpen(false)}
        initialFocusRef={cancelResetRef}
        data-testid="reset-confirm-dialog"
      >
        <h2 id="reset-confirm-title" className="overlay__title">
          重置存档？
        </h2>
        <p className="overlay__note">
          将清除全部关卡进度、最佳成绩、Token 钱包、习惯承诺与已看标记，且无法撤销。
        </p>
        <div className="overlay__actions">
          <button
            ref={cancelResetRef}
            type="button"
            className="btn"
            onClick={() => setResetOpen(false)}
          >
            取消
          </button>
          <button
            type="button"
            className="btn btn--danger"
            data-testid="confirm-reset"
            onClick={() => {
              setResetOpen(false);
              onReset();
            }}
          >
            确认重置
          </button>
        </div>
      </ModalDialog>
    ) : null}
    </>
  );
}
