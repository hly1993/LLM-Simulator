import type { SlotView } from '../../engine/view';

const SOURCE_LABEL: Record<SlotView['source'], string> = {
  system: '系统',
  user: '用户',
  tool: '工具',
  memory: '记忆',
  external: '外部',
};

const TRUST_LABEL: Record<string, string> = {
  trusted: '可信',
  unverified: '待核实',
  untrusted: '不可信',
  unknown: '?',
};

export interface SlotCardProps {
  slot: SlotView;
  /** 弹仓序号（1 起）；仅用于视觉编号。 */
  index?: number;
  onFocus: (slotId: string) => void;
  /** 等待/准备阶段禁用点击（卡片仍可见）。 */
  disabled?: boolean;
  /** 聚焦选择器/文件定位高亮。 */
  selected?: boolean;
}

/**
 * 上下文槽卡片。折叠时只给 preview（真实窗口的截断感）；
 * 信任档位默认遮蔽，聚焦后显示徽标与来源。
 */
export function SlotCard({
  slot,
  index = 0,
  onFocus,
  disabled = false,
  selected = false,
}: SlotCardProps): JSX.Element {
  const className = [
    'slot',
    slot.system ? 'slot--system' : '',
    slot.focused ? 'slot--focused' : '',
    slot.stale ? 'slot--stale' : '',
    selected ? 'slot--selected' : '',
    disabled ? 'slot--locked' : '',
    slot.trust === 'unknown' ? '' : `slot--${slot.trust}`,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      className={className}
      data-slot-card="true"
      data-slot-id={slot.id}
      data-testid={`slot-${slot.id}`}
      data-stale={slot.stale ? 'true' : 'false'}
      data-selected={selected ? 'true' : 'false'}
      aria-label={`上下文槽：${slot.title}${slot.stale ? '（已过期）' : ''}`}
      aria-pressed={slot.focused}
      disabled={disabled}
      onClick={() => onFocus(slot.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onFocus(slot.id);
        }
      }}
    >
      <span className="slot__head">
        <span className="slot__seq mono-label" aria-hidden="true">
          {index > 0 ? `#${String(index).padStart(2, '0')}` : '#--'}
        </span>
        <span className="slot__source">{SOURCE_LABEL[slot.source]}</span>
        <span
          className={`slot__led slot__led--${slot.trust}`}
          data-testid="slot-led"
          aria-hidden="true"
        />
        <span className="slot__trust" data-testid="slot-trust">
          {TRUST_LABEL[slot.trust] ?? '?'}
        </span>
        <span className="slot__tokens" data-testid="slot-tokens">
          {slot.tokens}t
        </span>
        {slot.system ? <span className="slot__sys">▩ 固定</span> : null}
        {slot.stale ? <span className="slot__stale">已过期</span> : null}
      </span>
      <span className="slot__title">{slot.title}</span>
      <span className="slot__preview">{slot.preview}</span>
      {slot.focused && slot.body !== null ? (
        <span className="slot__body">{slot.body}</span>
      ) : null}
      {slot.focused && slot.from ? <span className="slot__from">来源：{slot.from}</span> : null}
      {slot.factLabels.length > 0 ? (
        <span className="slot__facts">
          {slot.factLabels.map((label, index) => (
            <span className="slot__fact" key={`${slot.id}-fact-${index}`}>
              {label}
            </span>
          ))}
        </span>
      ) : null}
    </button>
  );
}
