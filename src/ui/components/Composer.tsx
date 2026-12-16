import { useEffect, useRef, useState } from 'react';
import type { SnippetView } from '../../engine/view';
import type { Suggestion } from '../../llm/contract';
import { isImeComposing } from '../keyboard';
import { SnippetPalette } from './SnippetPalette';
import { SuggestionBar } from './SuggestionBar';

export interface ClaimPreviewView {
  asserted: Array<{ factId: string; label: string; ground: 'verbatim' | 'summary' | 'none' }>;
  unverified: string[];
  denied: string[];
  tokenCost: number;
  length: number;
}

export interface ComposerProps {
  draft: string;
  onDraftChange: (text: string) => void;
  onSend: () => void;
  snippets: SnippetView[];
  suggestions: Suggestion[];
  rejectedSuggestions?: Suggestion[];
  detailMode?: boolean;
  suggestionStatus: 'idle' | 'loading' | 'ready';
  suggestionSource: 'llm' | 'script' | null;
  onDismissSuggestion: (id: string) => void;
  onReloadSuggestions?: () => void;
  preview: ClaimPreviewView;
  disabled: boolean;
  disabledReason?: string | null;
  showSuggestions?: boolean;
  maxChars?: number;
}

/** 聊天式输入（v2 核心）：自由打字 + 建议 + 参考句 + 实时断言识别。 */
export function Composer({
  draft,
  onDraftChange,
  onSend,
  snippets,
  suggestions,
  rejectedSuggestions = [],
  detailMode = false,
  suggestionStatus,
  suggestionSource,
  onDismissSuggestion,
  onReloadSuggestions,
  preview,
  disabled,
  disabledReason = null,
  showSuggestions = true,
  maxChars = 400,
}: ComposerProps): JSX.Element {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnnouncement(
        preview.asserted.length > 0
          ? `识别为 ${preview.asserted.length} 条断言`
          : preview.unverified.length > 0
            ? '这段不会被核验'
            : '还没有识别到断言',
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [preview.asserted.length, preview.unverified.length, draft]);

  const insertAtCursor = (text: string): void => {
    const area = areaRef.current;
    const start = area?.selectionStart ?? draft.length;
    const end = area?.selectionEnd ?? draft.length;
    const next = `${draft.slice(0, start)}${text}${draft.slice(end)}`.slice(0, maxChars);
    onDraftChange(next);
    requestAnimationFrame(() => {
      const target = areaRef.current;
      if (!target) return;
      const caret = Math.min(start + text.length, next.length);
      target.focus();
      target.setSelectionRange(caret, caret);
    });
  };

  const canSend = !disabled && draft.trim().length > 0;
  const draftFeedback = preview.asserted.some((line) => line.ground === 'none')
    ? '有断言没有依据：先检索或聚焦对应来源。'
    : preview.unverified.length > 0 || (preview.length > 0 && preview.asserted.length === 0)
      ? '词表未覆盖：换用上下文中的具体名词、数字或参考句。'
      : '';

  return (
    <div className="composer">
      {showSuggestions ? (
        <SuggestionBar
          suggestions={suggestions}
          rejected={rejectedSuggestions}
          detailMode={detailMode}
          status={suggestionStatus}
          source={suggestionSource}
          onAccept={(suggestion: Suggestion) => onDraftChange(suggestion.text.slice(0, maxChars))}
          onEdit={(suggestion: Suggestion) => insertAtCursor(suggestion.text)}
          onDismiss={onDismissSuggestion}
          onReload={onReloadSuggestions}
        />
      ) : null}
      <SnippetPalette snippets={snippets} onInsert={insertAtCursor} />
      <label className="composer__label mono-label" htmlFor="composer-input">
        对用户说话（可自由输入，Enter 发送 / Shift+Enter 换行）
      </label>
      <div className="composer__prompt">
        <span className="composer__caret" aria-hidden="true">
          &gt;
        </span>
        <textarea
          id="composer-input"
          data-testid="composer-input"
          className="composer__input"
          ref={areaRef}
          value={draft}
          maxLength={maxChars}
          rows={3}
          spellCheck={false}
          disabled={disabled}
          aria-label="对用户说话（可自由输入）"
          aria-disabled={disabled || undefined}
          aria-describedby="composer-preview composer-count"
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={(event) => {
            if (isImeComposing(event) || event.repeat) return;
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              if (canSend) onSend();
            }
          }}
        />
      </div>
      {disabledReason ? (
        <p className="composer__feedback" data-testid="composer-disabled-reason" role="status">
          {disabledReason}
        </p>
      ) : null}
      {draftFeedback ? (
        <p className="composer__feedback" data-testid="draft-feedback">{draftFeedback}</p>
      ) : null}
      <div className="composer__meta">
        <span className="mono-label" id="composer-count" data-testid="composer-count">
          {preview.length}/{maxChars} 字 · 约 {preview.tokenCost} token
        </span>
        <button type="button" className="btn btn--primary" disabled={!canSend} onClick={onSend}>
          说出口 ▸
        </button>
      </div>
      <div className="composer__preview" id="composer-preview" data-testid="claim-preview">
        {preview.asserted.length > 0 ? (
          <p className="composer__asserted">
            识别为：
            {preview.asserted.map((line) => (
              <span
                key={line.factId}
                className={`claim claim--${line.ground}`}
                data-testid={`claim-${line.factId}`}
                data-ground={line.ground}
              >
                {line.label}（{line.ground === 'none' ? '无依据' : line.ground === 'verbatim' ? '原文' : '摘要'}）
              </span>
            ))}
          </p>
        ) : (
          <p className="composer__hint">还没有识别到断言：这些话不会被计分。</p>
        )}
        {preview.unverified.length > 0 ? (
          <p className="composer__unverified" data-testid="claim-unverified">
            未核验 {preview.unverified.length} 句：{preview.unverified.join('；')}
          </p>
        ) : null}
        {preview.denied.length > 0 ? (
          <p className="composer__denied" data-testid="claim-denied">
            被否定挡掉：{preview.denied.join('、')}
          </p>
        ) : null}
        <p className="visually-hidden" aria-live="polite">
          {announcement}
        </p>
      </div>
    </div>
  );
}
