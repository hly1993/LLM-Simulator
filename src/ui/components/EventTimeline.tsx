import { useRef } from 'react';
import type { GameEvent } from '../../engine/types';
import { describeEvent } from '../eventText';

export interface EventTimelineProps {
  events: GameEvent[];
}

/** 底栏事件时间线：按 step 升序，横向滚动；淘汰事件用红色标记。 */
export function EventTimeline({ events }: EventTimelineProps): JSX.Element {
  const ref = useRef<HTMLOListElement>(null);
  const sorted = [...events].sort((a, b) => a.step - b.step);

  return (
    <section className="timeline-wrap" aria-label="事件时间线">
      <span className="mono-label timeline__label">事件时间线</span>
      {/* 单一 polite 播报口：只播新增事件（aria-atomic=false），事件项自身不再声明 live。 */}
      <ol
        className="timeline"
        data-testid="timeline"
        ref={ref}
        tabIndex={-1}
        aria-live="polite"
        aria-atomic="false"
        aria-relevant="additions"
      >
        {sorted.map((event, index) => {
          const info = describeEvent(event);
          return (
            <li
              key={`${event.id}-${index}`}
              className={`timeline__item timeline__item--${info.tone}`}
              data-step={event.step}
            >
              <span className="timeline__step">步骤 {event.step}</span>
              <span className="timeline__icon" aria-hidden="true">
                {info.icon}
              </span>
              <span className="timeline__text">{info.text}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
