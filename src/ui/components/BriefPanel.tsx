import type { ObjectiveView } from '../../engine/view';
import type { LevelDefinition } from '../../engine/types';

export interface BriefPanelProps {
  brief: LevelDefinition['brief'];
  objectives?: ObjectiveView[];
}

const STATE_ICON: Record<ObjectiveView['state'], string> = {
  met: '✔',
  unmet: '○',
  unknown: '?',
};

/** 右列任务简报：简报正文 + 目标清单（live 目标实时打勾，非 live 显示 ?）+ 进度条。 */
export function BriefPanel({ brief, objectives = [] }: BriefPanelProps): JSX.Element {
  return (
    <section className="panel brief" data-testid="brief">
      <header className="panel__head">
        <span className="mono-label">MISSION // 任务简报</span>
      </header>
      <h2 className="brief__headline">{brief.headline}</h2>
      <p className="brief__body">{brief.body}</p>
      <p className="brief__request">{brief.request}</p>
      {objectives.length > 0 ? (
        <>
          <p className="mono-label brief__objectives-label">目标 // OBJECTIVES</p>
          <ul className="brief__objectives" aria-label="目标清单" data-testid="goal-list">
            {objectives.map((objective) => (
              <li
                key={objective.id}
                className="brief__objective"
                data-objective-id={objective.id}
                data-testid={`objective-${objective.id}`}
                data-state={objective.state}
              >
                <span className="brief__req" aria-label={objective.required ? '必需' : '可选'}>
                  {objective.required ? '◆' : '◇'}
                </span>
                <span className="brief__state" aria-hidden="true">
                  {STATE_ICON[objective.state]}
                </span>
                <span className="brief__label">{objective.label}</span>
                {objective.scoreGroup ? (
                  <span
                    className="brief__group mono-label"
                    title="同组目标在可选分中合并计 1 项：组内任一达成即算该组达成"
                  >
                    组内任一
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
