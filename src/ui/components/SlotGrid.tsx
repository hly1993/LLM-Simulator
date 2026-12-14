import { useRef } from 'react';
import type { SlotView } from '../../engine/view';
import { SlotCard } from './SlotCard';

export interface SlotGridProps {
  slots: SlotView[];
  capacity: number;
  onFocus: (slotId: string) => void;
  /** 本步刚被淘汰的槽位：以「残影卡」形式保留到下一个动作，提供淘汰反馈。 */
  evicted?: Array<{ id: string; title: string; lostFacts: string[] }>;
}

/** 中列顶部：上下文窗口。溢出时会看到格子塌缩、时间线出现红色淘汰事件。 */
export function SlotGrid({ slots, capacity, onFocus, evicted = [] }: SlotGridProps): JSX.Element {
  const listRef = useRef<HTMLDivElement>(null);

  const moveFocus = (delta: number): void => {
    const list = listRef.current;
    if (!list) return;
    const cards = Array.from(list.querySelectorAll<HTMLElement>('[data-slot-card]'));
    const current = cards.indexOf(document.activeElement as HTMLElement);
    if (current < 0) return;
    const next = Math.max(0, Math.min(cards.length - 1, current + delta));
    cards[next]?.focus();
  };

  return (
    <section className="panel slot-grid" data-testid="slot-bay">
      <header className="panel__head">
        <span className="mono-label">上下文窗口</span>
        <span className="panel__count" data-testid="slot-count">
          {slots.length}/{capacity}
        </span>
      </header>
      <div
        className="slot-grid__list"
        role="list"
        ref={listRef}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            moveFocus(1);
          } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            moveFocus(-1);
          }
        }}
      >
        {slots.map((slot, index) => (
          <div className="slot-grid__item" role="listitem" key={slot.id}>
            <SlotCard slot={slot} index={index + 1} onFocus={onFocus} />
          </div>
        ))}
        {evicted.map((slot) => (
          <div
            className="slot slot--evicted"
            key={`evicted-${slot.id}`}
            data-testid={`evicted-${slot.id}`}
            aria-hidden="true"
          >
            <span className="slot__title">× {slot.title}</span>
            <span className="slot__preview">
              被挤出上下文
              {slot.lostFacts.length > 0 ? `，丢失 ${slot.lostFacts.length} 条依据` : ''}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
