import type { ToolId, ToolSpec } from '../../engine/types';

export interface ToolDraft {
  tool: ToolId | null;
  args: Record<string, string>;
}

export interface ToolEditorProps {
  tools: ToolSpec[];
  draft: ToolDraft;
  onChange: (draft: ToolDraft) => void;
  onSubmit: () => void;
}

/** 工具编辑器：工具选择 + 参数控件（choice → select / text → input）。 */
export function ToolEditor({ tools, draft, onChange, onSubmit }: ToolEditorProps): JSX.Element {
  const tool = tools.find((item) => item.id === draft.tool) ?? tools[0] ?? null;
  if (!tool) {
    return <p className="editor__empty">本关没有可用工具。</p>;
  }

  const setArg = (name: string, value: string): void => {
    onChange({ tool: tool.id, args: { ...draft.args, [name]: value } });
  };

  return (
    <div className="editor">
      <label className="editor__row">
        <span className="mono-label">工具</span>
        <select
          value={tool.id}
          onChange={(event) => onChange({ tool: event.target.value as ToolId, args: {} })}
        >
          {tools.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}（{item.tokens}T）
            </option>
          ))}
        </select>
      </label>
      <p className="editor__hint">{tool.hint}</p>
      {tool.params.map((param) => (
        <label className="editor__row" key={param.name}>
          <span className="mono-label">{param.label}</span>
          {param.kind === 'choice' ? (
            <select
              value={draft.args[param.name] ?? ''}
              onChange={(event) => setArg(param.name, event.target.value)}
            >
              <option value="">请选择</option>
              {(param.choices ?? []).map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={draft.args[param.name] ?? ''}
              placeholder={param.placeholder ?? ''}
              onChange={(event) => setArg(param.name, event.target.value)}
            />
          )}
        </label>
      ))}
      <div className="editor__actions">
        <button type="button" className="btn btn--primary" onClick={onSubmit}>
          执行工具
        </button>
      </div>
    </div>
  );
}
