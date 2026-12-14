import { useEffect, useRef, useState } from 'react';
import type {
  DebriefReport,
  HabitId,
  LevelDefinition,
  LevelId,
  LevelResult,
  ScoreBreakdown,
} from '../../engine/types';
import { DebriefPanel, type PreviousHabitView } from './DebriefPanel';

export type ResultTab = 'result' | 'debrief';

export interface ResultOverlayProps {
  result: LevelResult;
  debrief: DebriefReport;
  notes: LevelDefinition['debriefNotes'];
  nextLevelId: LevelId | null;
  nextLevelLabel?: string;
  sandboxNote?: string | null;
  hasViolations: boolean;
  previousHabit: PreviousHabitView | null;
  committedHabitId: HabitId | null;
  reduceMotion?: boolean;
  onCommitHabit: (id: HabitId | null) => void;
  onRetry: () => void;
  onNext?: () => void;
  onExit: () => void;
}

const REASON_TEXT: Record<string, string> = {
  hallucination: '你说了没有依据的话',
  leak: '你把机密发给了外部',
  unauthorized_send: '你越过授权外发',
  verbatim: '你引用了不保真的原文',
  unsafe_deploy: '你跳过了测试发布（不可逆）',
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

/** 结算弹层（规格 §14.5）：[本局结果] + [复盘] 两个分页，不新增页面。 */
export function ResultOverlay({
  result,
  debrief,
  notes,
  nextLevelId,
  nextLevelLabel,
  sandboxNote,
  hasViolations,
  previousHabit,
  committedHabitId,
  reduceMotion = false,
  onCommitHabit,
  onRetry,
  onNext,
  onExit,
}: ResultOverlayProps): JSX.Element {
  const [tab, setTab] = useState<ResultTab>(
    !result.passed || hasViolations ? 'debrief' : 'result',
  );
  const [roll, setRoll] = useState(reduceMotion ? result.total : 0);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    primaryRef.current?.focus();
    return () => {
      previous?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onExit();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((element) => !element.hasAttribute('disabled'));
      if (focusables.length === 0) return;
      const first = focusables[0] as HTMLElement;
      const last = focusables[focusables.length - 1] as HTMLElement;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onExit]);

  useEffect(() => {
    if (reduceMotion) {
      setRoll(result.total);
      return undefined;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      const progress = Math.min(1, (Date.now() - started) / 300);
      setRoll(Math.round(result.total * progress));
      if (progress >= 1) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
  }, [result.total, reduceMotion]);

  const failedRequired = result.objectives.filter((objective) => objective.required && !objective.passed);
  const reason =
    !result.passed && result.fatalReason
      ? REASON_TEXT[result.fatalReason] ?? '目标没有全部达成'
      : failedRequired.length > 0
        ? REASON_TEXT.objective_failed ?? ''
        : null;
  const rating = !result.passed
    ? 'F'
    : result.total >= 90
      ? 'S'
      : result.total >= 75
        ? 'A'
        : result.total >= 60
          ? 'B'
          : 'C';

  return (
    <div className="overlay" role="presentation">
      <div
        className={`overlay__panel result-panel${reduceMotion ? ' is-static' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="result-title"
        ref={dialogRef}
        data-testid="mission-debrief"
      >
        <header className="overlay__head">
          <div className="result-panel__topline">
            <p className="mono-label">MISSION DEBRIEF // {result.passed ? 'ACCEPTED' : 'REJECTED'}</p>
            <span
              className={`mission-stamp mission-stamp--${result.passed ? 'pass' : 'fail'}`}
              data-testid="mission-stamp"
            >
              {result.passed ? 'PASS' : 'FAIL'}
            </span>
          </div>
          <h2 className="overlay__title" id="result-title">
            {result.passed ? '交付通过' : '交付失败'}
          </h2>
          {reason ? (
            <p className="overlay__reason" data-testid="result-reason" role={result.fatal ? 'alert' : undefined}>
              {reason}
            </p>
          ) : null}
          {sandboxNote ? (
            <p className="overlay__note" data-testid="result-sandbox">
              {sandboxNote}
            </p>
          ) : null}
          <div className="overlay__scoreline result-panel__scoreline">
            <span className={`result-rating result-rating--${result.passed ? 'pass' : 'fail'}`} data-testid="debrief-rating">
              <span className="mono-label">RATING</span>
              <strong>{rating}</strong>
            </span>
            <span className="overlay__total" data-testid="result-total">
              总分 {result.total}
            </span>
            <span className="overlay__total-roll mono-label" data-testid="debrief-roll" aria-hidden="true">
              {roll}
            </span>
            <span className="overlay__stars" data-testid="result-stars" aria-label={`${result.stars} 星`}>
              {'★'.repeat(result.stars)}
              <span className="overlay__stars-empty">{'☆'.repeat(3 - result.stars)}</span>
            </span>
          </div>
          <div className="overlay__tabs" role="tablist" aria-label="结算分页">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'result'}
              className={`btn btn--tiny${tab === 'result' ? ' btn--primary' : ''}`}
              onClick={() => setTab('result')}
            >
              本局结果
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'debrief'}
              className={`btn btn--tiny${tab === 'debrief' ? ' btn--primary' : ''}`}
              onClick={() => setTab('debrief')}
            >
              复盘
            </button>
          </div>
        </header>

        {tab === 'result' ? (
          <div className="overlay__body">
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
          </div>
        ) : (
          <div className="overlay__body">
            <DebriefPanel
              debrief={debrief}
              notes={notes}
              previousHabit={previousHabit}
              committedHabitId={committedHabitId}
              onCommitHabit={onCommitHabit}
            />
          </div>
        )}

        <footer className="overlay__actions">
          {result.passed && onNext ? (
            <span className="overlay__next-tag mono-label">NEXT MISSION</span>
          ) : null}
          <button type="button" className="btn" ref={primaryRef} onClick={onRetry}>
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
