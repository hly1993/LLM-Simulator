import { useEffect, useRef } from 'react';
import { CONCEPTS } from '../../levels/concepts';
import type { ConceptCard as ConceptCardData, LevelDefinition } from '../../engine/types';

export interface ConceptCardProps {
  card: ConceptCardData;
  level?: LevelDefinition;
  missionCode?: string;
  onClose: () => void;
}

/**
 * 关卡前的 MISSION BRIEF（升级自概念卡，规格 §11.3）：
 * 代号 / 目标 / 威胁 / 工具 / 预计时长；扫描进入，DEPLOY（开始）或跳过。
 * 模态、焦点在「开始」、Esc 关闭、关闭归还焦点等无障碍行为保持不变。
 */
export function ConceptCard({ card, level, missionCode, onClose }: ConceptCardProps): JSX.Element {
  const startRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    startRef.current?.focus();
    return () => {
      previous?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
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
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const code = missionCode ?? 'OP-01';
  const tools = level?.tools ?? [];

  return (
    <div className="overlay" role="presentation">
      <div
        className="overlay__panel concept concept--scan"
        role="dialog"
        aria-modal="true"
        aria-labelledby="concept-title"
        ref={dialogRef}
        data-testid="concept-card"
        data-mission={code}
      >
        <header className="concept__bar">
          <span className="mono-label">MISSION BRIEF</span>
          <span className="mono-label concept__code" data-testid="brief-code">
            {code}
          </span>
          <span className="concept__bar-led" aria-hidden="true" />
        </header>

        <h2 className="overlay__title" id="concept-title">
          {card.title}
        </h2>

        <div className="concept__grid">
          <section className="concept__block" data-testid="brief-objective">
            <span className="mono-label">// OBJECTIVE</span>
            <ol className="concept__points">
              {card.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ol>
            <ul className="concept__concepts">
              {card.concepts.map((id) => (
                <li key={id}>
                  <span className="mono-label">{id}</span> {CONCEPTS[id]}
                </li>
              ))}
            </ul>
          </section>

          <section className="concept__block" data-testid="brief-threat">
            <span className="mono-label">// THREAT</span>
            <p className="concept__counter">{card.counterexample}</p>
          </section>

          <section className="concept__block" data-testid="brief-toolkit">
            <span className="mono-label">// TOOLKIT</span>
            {tools.length > 0 ? (
              <ul className="concept__tools">
                {tools.map((tool) => (
                  <li key={tool.id} className="concept__tool">
                    <span className="concept__tool-led" aria-hidden="true" />
                    {tool.label}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="concept__practice">{card.practice}</p>
            )}
            <p className="concept__practice">
              <span className="mono-label">// PROTOCOL</span> {card.practice}
            </p>
          </section>
        </div>

        <p className="concept__minutes mono-label">
          EST. {card.estimatedMinutes[0]}–{card.estimatedMinutes[1]} MIN · LINK ENCRYPTED
        </p>

        <div className="overlay__actions concept__actions">
          <button
            type="button"
            className="btn btn--primary concept__deploy"
            ref={startRef}
            data-testid="brief-deploy"
            aria-label="开始"
            onClick={onClose}
          >
            开始
            <span className="concept__deploy-tag mono-label">DEPLOY</span>
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            data-testid="brief-skip"
            onClick={onClose}
          >
            跳过简报
          </button>
        </div>
      </div>
    </div>
  );
}
