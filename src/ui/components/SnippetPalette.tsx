import type { SnippetView } from '../../engine/view';

export interface SnippetPaletteProps {
  snippets: SnippetView[];
  onInsert: (text: string) => void;
}

/** 参考句面板：点选插入到光标处（不覆盖已输入内容）。 */
export function SnippetPalette({ snippets, onInsert }: SnippetPaletteProps): JSX.Element {
  if (snippets.length === 0) return <span className="mono-label">没有参考句</span>;
  return (
    <div className="snippets" aria-label="参考句">
      <span className="mono-label">参考句</span>
      {snippets.map((snippet) => (
        <button
          key={snippet.id}
          type="button"
          className="chip"
          disabled={snippet.disabled}
          title={snippet.disabledReason ?? '插到输入框光标处'}
          aria-label={
            snippet.disabled
              ? `参考句不可用：${snippet.text}（${snippet.disabledReason ?? '需要先读取原文'}）`
              : `插入参考句：${snippet.text}`
          }
          onClick={() => onInsert(snippet.text)}
        >
          {snippet.text}
        </button>
      ))}
    </div>
  );
}
