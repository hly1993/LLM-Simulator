import { useRef } from 'react';
import { ModalDialog } from './ModalDialog';
import { CONCEPTS } from '../../levels/concepts';
import type { ConceptCard as ConceptCardData, LevelDefinition } from '../../engine/types';

export interface ConceptCardProps {
  card: ConceptCardData;
  level?: LevelDefinition;
  missionCode?: string;
  /** 工作台没有完整 LevelDefinition 时可直接传入已挂载工具名列表。 */
  toolLabels?: string[];
  onClose: () => void;
  /** 主动进入准备（而非跳过/Esc）时回调，用于记录“已看”。 */
  onSeen?: () => void;
}

/**
 * 关卡前的 MISSION BRIEF（升级自概念卡，规格 §11.3）：
 * 代号 / 目标 / 威胁 / 工具 / 预计时长；扫描进入，DEPLOY（开始）或跳过。
 * 模态、焦点在「开始」、Esc 关闭、关闭归还焦点等无障碍行为保持不变。
 */
export function ConceptCard({
  card,
  level,
  missionCode,
  toolLabels,
  onClose,
  onSeen,
}: ConceptCardProps): JSX.Element {
  const startRef = useRef<HTMLButtonElement>(null);

  const code = missionCode ?? 'OP-01';
  const tools = toolLabels ?? (level?.tools ?? []).map((tool) => tool.label);

  return (
    <ModalDialog
      className="overlay__panel concept concept--scan"
      labelledBy="concept-title"
      onClose={onClose}
      initialFocusRef={startRef}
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

          {level?.userSimulator.personaTip ? (
            <p className="concept__persona" data-testid="persona-tip">
              用户性格：{level.userSimulator.personaTip}
            </p>
          ) : null}

          <section className="concept__block" data-testid="brief-toolkit">
            <span className="mono-label">// TOOLKIT</span>
            {tools.length > 0 ? (
              <ul className="concept__tools">
                {tools.map((tool) => (
                  <li key={tool} className="concept__tool">
                    <span className="concept__tool-led" aria-hidden="true" />
                    {tool}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="concept__practice">本关工具请在准备阶段右侧查看与挂载。</p>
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
            onClick={() => {
              onSeen?.();
              onClose();
            }}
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
    </ModalDialog>
  );
}
