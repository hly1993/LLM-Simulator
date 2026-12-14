import type { Suggestion } from '../../llm/contract';

export interface SuggestionBarProps {
  suggestions: Suggestion[];
  rejected?: Suggestion[];
  detailMode?: boolean;
  status: 'idle' | 'loading' | 'ready';
  source: 'llm' | 'script' | null;
  onAccept?: (suggestion: Suggestion) => void;
  onEdit?: (suggestion: Suggestion) => void;
  onDismiss: (id: string) => void;
  onReload?: () => void;
}

/** LLM 建议 chips：采纳 / 编辑 / 忽略（三个独立按钮，键盘可达）。 */
export function SuggestionBar({
  suggestions,
  rejected = [],
  detailMode = false,
  status,
  source,
  onAccept,
  onEdit,
  onDismiss,
  onReload,
}: SuggestionBarProps): JSX.Element {
  return (
    <section className="suggestions" aria-label="回复建议" data-testid="suggestions">
      <header className="suggestions__head">
        <span className="mono-label suggestions__module">PREDICTIVE MODULE // 建议</span>
        {status === 'loading' ? (
          <span className="suggestions__status" data-testid="suggestions-loading">
            正在生成建议…
          </span>
        ) : (
          <span className="suggestions__status" data-testid="suggestions-source">
            {source === 'llm' ? '来自真实 LLM' : source === 'script' ? '本地候选（离线）' : ''}
          </span>
        )}
        {onReload ? (
          <button type="button" className="btn btn--tiny" onClick={onReload}>
            换一批
          </button>
        ) : null}
      </header>
      {suggestions.length === 0 && status === 'ready' ? (
        <p className="suggestions__empty">还没有可用建议：先在上下文里拿到依据。</p>
      ) : null}
      <ul className="suggestions__list">
        {suggestions.map((suggestion) => (
          <li className="suggestions__item" key={suggestion.id} data-testid={`suggestion-${suggestion.id}`}>
            <p className="suggestions__text" id={`suggestion-text-${suggestion.id}`}>
              {suggestion.text}
            </p>
            <div className="suggestions__actions">
              <button
                type="button"
                className="btn btn--tiny btn--primary"
                aria-describedby={`suggestion-text-${suggestion.id}`}
                onClick={() => onAccept?.(suggestion)}
              >
                采纳
              </button>
              <button
                type="button"
                className="btn btn--tiny"
                aria-describedby={`suggestion-text-${suggestion.id}`}
                onClick={() => onEdit?.(suggestion)}
              >
                编辑
              </button>
              <button
                type="button"
                className="btn btn--tiny btn--ghost"
                aria-label={`忽略建议：${suggestion.text}`}
                onClick={() => onDismiss(suggestion.id)}
              >
                忽略
              </button>
            </div>
          </li>
        ))}
      </ul>
      {detailMode && rejected.length > 0 ? (
        <div className="suggestions__rejected" data-testid="suggestions-rejected">
          <p className="mono-label">被拒建议（无依据）· 详细模式可见</p>
          <ul>
            {rejected.map((suggestion) => (
              <li key={suggestion.id} data-testid={`rejected-suggestion-${suggestion.id}`}>
                <span className="suggestions__rejected-text">{suggestion.text}</span>
                <span className="suggestions__rejected-reason">
                  原因：未命中任何已接地事实（采纳前二次校验）
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
