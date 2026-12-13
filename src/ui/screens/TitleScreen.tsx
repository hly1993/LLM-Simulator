import type { Progress } from '../../storage/save';

export interface TitleScreenProps {
  progress: Progress;
  hasRun: boolean;
  notice: string | null;
  onStart: () => void;
  onLevels: () => void;
  onContinue: () => void;
  onReset: () => void;
}

/** 标题屏：产品名 + 一句世界观 + 四个入口。 */
export function TitleScreen({
  progress,
  hasRun,
  notice,
  onStart,
  onLevels,
  onContinue,
  onReset,
}: TitleScreenProps): JSX.Element {
  const cleared = Object.values(progress.best).filter((best) => (best?.stars ?? 0) > 0).length;

  return (
    <main className="screen screen--title">
      <div className="title__grid" aria-hidden="true" />
      <p className="mono-label title__eyebrow">LLM 模拟器：Agent 内部</p>
      <h1 className="title__wordmark">AGENT INTERNALS</h1>
      <p className="title__tagline">
        你是一枚被装进 Agent 运行时的大语言模型核心。上下文、注意力、工具、记忆、输出——每一样都有限。
      </p>
      <div className="title__actions">
        <button type="button" className="btn btn--primary" onClick={onStart}>
          进入运行时
        </button>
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
      <dl className="title__stats">
        <div>
          <dt className="mono-label">已通关</dt>
          <dd>{cleared} / 5</dd>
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
      <p className="title__foot mono-label">键盘 1–5 · Enter · s 提交 · ? 帮助</p>
    </main>
  );
}
