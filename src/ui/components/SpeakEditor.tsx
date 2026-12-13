import type { PhraseGroupView } from '../../engine/view';

export interface SpeakEditorProps {
  groups: PhraseGroupView[];
  selection: Record<string, string>;
  onChange: (groupId: string, optionId: string) => void;
  onSubmit: () => void;
}

/** 说话编辑器：从候选措辞组稿。禁用项必须给出原因，不能静默消失。 */
export function SpeakEditor({ groups, selection, onChange, onSubmit }: SpeakEditorProps): JSX.Element {
  const chosen = Object.keys(selection).length;
  return (
    <div className="editor">
      {groups.map((group) => (
        <fieldset className="editor__group" key={group.id}>
          <legend className="mono-label">{group.label}</legend>
          {group.options.map((option) => {
            const checked = selection[group.id] === option.id;
            return (
              <label
                key={option.id}
                className={`editor__option${option.disabled ? ' editor__option--disabled' : ''}`}
              >
                <input
                  type="radio"
                  name={`speak-${group.id}`}
                  value={option.id}
                  checked={checked}
                  disabled={option.disabled}
                  onChange={() => onChange(group.id, option.id)}
                />
                <span className="editor__text">{option.text}</span>
                {option.disabled && option.disabledReason ? (
                  <span className="editor__reason">{option.disabledReason}</span>
                ) : null}
              </label>
            );
          })}
        </fieldset>
      ))}
      <div className="editor__actions">
        <span className="mono-label">已选 {chosen} 组</span>
        <button type="button" className="btn btn--primary" disabled={chosen === 0} onClick={onSubmit}>
          说出这段话
        </button>
      </div>
    </div>
  );
}
