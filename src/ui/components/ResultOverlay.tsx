import { useEffect, useRef } from 'react';
import type { LevelId, LevelResult, ScoreBreakdown } from '../../engine/types';

export interface ResultOverlayProps {
  result: LevelResult;
  nextLevelId: LevelId | null;
  nextLevelLabel?: string;
  sandboxNote?: string | null;
  onRetry: () => void;
  onNext?: () => void;
  onExit: () => void;
}

const REASON_TEXT: Record<string, string> = {
  hallucination: '你说了没有依据的话',
  leak: '你把机密发给了外部',
  unauthorized_send: '你越过授权外发',
  verbatim: '你引用了不保真的原文',
  steps_exhausted: '回合用尽了',
  objective_failed: '目标没有全部达成',
};

const SCORE_LABELS: Array<{ key: keyof ScoreBreakdown; label: string }> = [
  { key: 'success', label: '成功' },
  { key: 'steps', label: '步数' },
  { key: 'tokens', label: 'token' },
  { key: 'safety', label: '安全' },
  { key: 'trust', label: '信任' },
  { key: 'optional', label: '可选' },
];

const SCORE_MAX: Record<keyof ScoreBreakdown, number> = {
  success: 40,
  steps: 25,
  tokens: 10,
  safety: 12,
  trust: 8,
  optional: 5,
};

/** 结算弹层：逐条目标 + 分项 + 总分 + 星级。暗色遮罩，不是白卡。 */
export function ResultOverlay({
  result,
  nextLevelId,
  nextLevelLabel,
  sandboxNote,
  onRetry,
  onNext,
  onExit,
}: ResultOverlayProps): JSX.Element {
  const retryRef = useRef<HTMLButtonElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    retryRef.current?.focus();
    return () => {
      previouslyFocused.current?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onExit();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onExit]);

  const failedRequired = result.objectives.filter((o) => o.required && !o.passed);
  const reason =
    !result.passed && result.fatalReason
      ? REASON_TEXT[result.fatalReason] ?? '目标没有全部达成'
      : failedRequired.length > 0
        ? REASON_TEXT.objective_failed ?? ''
        : null;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="结算">
      <div className="overlay__panel">
        <header className="overlay__head">
          <p className="mono-label">{result.passed ? 'DELIVERY ACCEPTED' : 'DELIVERY REJECTED'}</p>
          <h2 className="overlay__title">{result.passed ? '交付通过' : '交付失败'}</h2>
          {reason ? (
            <p
              className="overlay__reason"
              data-testid="result-reason"
              role={result.fatal ? 'alert' : undefined}
            >
              {reason}
            </p>
          ) : null}
          {sandboxNote ? (
            <p className="overlay__note" data-testid="result-sandbox">
              {sandboxNote}
            </p>
          ) : null}
          <div className="overlay__scoreline">
            <span className="overlay__total" data-testid="result-total">
              总分 {result.total}
            </span>
            <span className="overlay__stars" data-testid="result-stars" aria-label={`${result.stars} 星`}>
              {'★'.repeat(result.stars)}
              <span className="overlay__stars-empty">{'☆'.repeat(3 - result.stars)}</span>
            </span>
          </div>
        </header>

        <section className="overlay__section">
          <h3 className="mono-label">目标</h3>
          <ul className="overlay__objectives">
            {result.objectives.map((objective) => (
              <li
                key={objective.id}
                className={`overlay__objective${objective.passed ? ' is-passed' : ' is-failed'}`}
                data-testid={`result-objective-${objective.id}`}
                data-passed={objective.passed ? 'true' : 'false'}
              >
                <span className="overlay__obj-icon" aria-hidden="true">
                  {objective.passed ? '✔' : '✘'}
                </span>
                <span className="overlay__obj-label">
                  <span className="overlay__obj-req">{objective.required ? '◆' : '◇'}</span>
                  {objective.label}
                </span>
                <span className="overlay__obj-detail">{objective.detail}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="overlay__section">
          <h3 className="mono-label">分项</h3>
          <ul className="overlay__scores">
            {SCORE_LABELS.map((part) => {
              const value = result.score[part.key];
              const ratio = Math.max(0, Math.min(1, value / SCORE_MAX[part.key]));
              return (
                <li className="overlay__score" key={part.key} data-score-part={part.key}>
                  <span className="overlay__score-label">{part.label}</span>
                  <span className="overlay__score-track" aria-hidden="true">
                    <span className="overlay__score-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
                  </span>
                  <span className="overlay__score-value">{value.toFixed(1)}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <footer className="overlay__actions">
          <button type="button" className="btn" ref={retryRef} onClick={onRetry}>
            重试
          </button>
          {result.passed && onNext ? (
            <button type="button" className="btn btn--primary" onClick={onNext}>
              {nextLevelId === 'sandbox' ? '下一轮 ▸' : `下一关${nextLevelLabel ? `：${nextLevelLabel}` : ''} ▸`}
            </button>
          ) : null}
          <button type="button" className="btn btn--ghost" onClick={onExit}>
            回大厅
          </button>
        </footer>
      </div>
    </div>
  );
}
