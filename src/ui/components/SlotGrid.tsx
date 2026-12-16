import { useRef } from 'react';
import type { SlotView } from '../../engine/view';
import { SlotCard } from './SlotCard';

export interface SlotGridProps {
  slots: SlotView[];
  capacity: number;
  onFocus: (slotId: string) => void;
  /** 本步刚被淘汰的槽位：以「残影卡」形式保留到下一个动作，提供淘汰反馈。 */
  evicted?: Array<{ id: string; title: string; lostFacts: string[] }>;
  /** 工作台：固定挂载工具卡（占 1 格、不可淘汰、排在最前）。 */
  mountedTools?: Array<{ id: string; label: string }>;
  /** 工作台：上下文总占用显示（挂载数 + 动态槽数 / 玩家属性容量）。 */
  usage?: { used: number; capacity: number };
  /** 聚焦选择器/文件定位高亮的槽位。 */
  selectedSlotId?: string | null;
  /** 等待/准备阶段禁用槽位点击。 */
  locked?: boolean;
}

/** 中列顶部：上下文窗口。溢出时会看到格子塌缩、时间线出现红色淘汰事件。 */
export function SlotGrid({
  slots,
  capacity,
  onFocus,
  evicted = [],
  mountedTools = [],
  usage,
  selectedSlotId = null,
  locked = false,
}: SlotGridProps): JSX.Element {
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
          {usage ? `${usage.used}/${usage.capacity}` : `${slots.length}/${capacity}`}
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
        {mountedTools.map((tool) => (
          <div className="slot-grid__item" role="listitem" key={`mounted-${tool.id}`}>
            <div
              className="slot slot--mounted slot--system"
              data-testid={`mounted-tool-card-${tool.id}`}
              title="固定挂载工具：占 1 格，不参与淘汰"
            >
              <span className="slot__head">
                <span className="slot__source">工具</span>
                <span className="slot__sys">▩ 固定</span>
              </span>
              <span className="slot__title">{tool.label}</span>
              <span className="slot__preview">占 1 格 · 不可淘汰</span>
            </div>
          </div>
        ))}
        {slots.map((slot, index) => (
          <div className="slot-grid__item" role="listitem" key={slot.id}>
            <SlotCard
              slot={slot}
              index={index + 1}
              onFocus={onFocus}
              disabled={locked}
              selected={selectedSlotId === slot.id}
            />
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
