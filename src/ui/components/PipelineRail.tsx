import { PIPELINE_STAGES, type PipelineStage } from '../pipelineStage';

/** 左列：运行时管线。当前阶段用琥珀高亮——语义反馈，不是装饰。 */
export function PipelineRail({ stage }: { stage: PipelineStage }): JSX.Element {
  return (
    <ol className="pipeline" aria-label="运行时管线" data-testid="pipeline-stages">
      {PIPELINE_STAGES.map((item) => {
        const active = item.id === stage;
        return (
          <li
            key={item.id}
            className={`pipeline__stage${active ? ' pipeline__stage--active' : ''}`}
            aria-current={active ? 'step' : undefined}
          >
            <span className="pipeline__dot" aria-hidden="true">
              {active ? '◆' : '●'}
            </span>
            <span className="pipeline__label">{item.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
