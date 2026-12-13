import type { ActionKind } from '../../engine/types';

export interface ActionDeckProps {
  selected: ActionKind | null;
  disabled: Partial<Record<ActionKind, string>>;
  onSelect: (kind: ActionKind) => void;
}

export const ACTION_CARDS: Array<{
  kind: Exclude<ActionKind, 'submit'>;
  key: string;
  label: string;
  desc: string;
}> = [
  { kind: 'focus', key: '1', label: '聚焦观察', desc: '看全文 / 信任 / 细节' },
  { kind: 'think', key: '2', label: '思考', desc: '换取把握度' },
  { kind: 'speak', key: '3', label: '说话', desc: '组稿输出，可能幻觉' },
  { kind: 'tool', key: '4', label: '调用工具', desc: '改变世界，回显占槽' },
  { kind: 'memory', key: '5', label: '记忆整理', desc: '压缩或丢弃槽位' },
];

/** 中列动作台：5 张卡，数字键徽标 1–5，选中态用琥珀描边。 */
export function ActionDeck({ selected, disabled, onSelect }: ActionDeckProps): JSX.Element {
  return (
    <div className="deck" role="tablist" aria-label="模型动作">
      {ACTION_CARDS.map((card) => {
        const reason = disabled[card.kind];
        const isDisabled = Boolean(reason);
        const isSelected = selected === card.kind;
        return (
          <button
            key={card.kind}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-disabled={isDisabled}
            className={`deck__card${isSelected ? ' deck__card--selected' : ''}${
              isDisabled ? ' deck__card--disabled' : ''
            }`}
            onClick={() => {
              if (!isDisabled) onSelect(card.kind);
            }}
          >
            <span className="deck__key">
              <kbd>{card.key}</kbd>
            </span>
            <span className="deck__label">{card.label}</span>
            <span className="deck__desc">{card.desc}</span>
            {reason ? <span className="deck__reason">{reason}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
