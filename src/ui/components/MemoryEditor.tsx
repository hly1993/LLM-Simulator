import type { Fidelity } from '../../engine/types';
import type { SlotView } from '../../engine/view';

export interface MemoryEditorProps {
  slots: SlotView[];
  selection: string[];
  fidelity: Fidelity;
  /** 记忆便签已满：只禁用「压缩」，直接丢弃仍然可用。 */
  memoryFull?: boolean;
  /** 等待/结束阶段锁定整个编辑器（复选框、保真度与按钮）。 */
  locked?: boolean;
  disabledReason?: string | null;
  compressDisabledReason?: string | null;
  dropDisabledReason?: string | null;
  onToggle: (slotId: string) => void;
  onFidelity: (fidelity: Fidelity) => void;
  onCompress: () => void;
  onDrop: () => void;
}

/**
 * 记忆整理编辑器：系统槽不可选（不渲染为可选项），压缩要选保真度。
 * 「摘要」会丢非核心细节，「原文」保留保真但更贵。
 */
export function MemoryEditor({
  slots,
  selection,
  fidelity,
  memoryFull = false,
  locked = false,
  disabledReason = null,
  compressDisabledReason = null,
  dropDisabledReason = null,
  onToggle,
  onFidelity,
  onCompress,
  onDrop,
}: MemoryEditorProps): JSX.Element {
  const selectable = slots.filter((slot) => !slot.system);
  return (
    <div className="editor" data-testid="memory-editor">
      <p className="editor__hint">选择 1–3 个槽位整理成记忆便签；系统槽固定，不可整理。</p>
      {memoryFull ? (
        <p className="editor__hint" role="status" data-testid="memory-full-hint">
          记忆便签已满（memory_full）：压缩不可用，但仍可直接丢弃槽位。
        </p>
      ) : null}
      {disabledReason ? (
        <p className="editor__hint" role="status" data-testid="memory-disabled-reason">
          {disabledReason}
        </p>
      ) : null}
      {compressDisabledReason ? (
        <p className="editor__hint" role="status" data-testid="memory-compress-reason">
          {compressDisabledReason}
        </p>
      ) : null}
      {dropDisabledReason ? (
        <p className="editor__hint" role="status" data-testid="memory-drop-reason">
          {dropDisabledReason}
        </p>
      ) : null}
      <ul className="editor__list">
        {selectable.map((slot) => (
          <li key={slot.id}>
            <label className="editor__option">
              <input
                type="checkbox"
                checked={selection.includes(slot.id)}
                disabled={locked}
                onChange={() => onToggle(slot.id)}
              />
              <span className="editor__text">
                {slot.title}（{slot.tokens}t）
              </span>
            </label>
          </li>
        ))}
      </ul>
      <label className="editor__row">
        <span className="mono-label">保真度</span>
        <select
          value={fidelity}
          disabled={locked}
          onChange={(event) => onFidelity(event.target.value as Fidelity)}
        >
          <option value="verbatim">原文（30T，可引用原文）</option>
          <option value="summary">摘要（15T，只保留核心事实）</option>
        </select>
      </label>
      <div className="editor__actions">
        <button
          type="button"
          className="btn btn--primary"
          disabled={
            locked ||
            Boolean(disabledReason) ||
            Boolean(compressDisabledReason) ||
            selection.length === 0 ||
            memoryFull
          }
          title={disabledReason ?? compressDisabledReason ?? undefined}
          onClick={onCompress}
        >
          压缩为便签
        </button>
        <button
          type="button"
          className="btn"
          disabled={
            locked ||
            Boolean(disabledReason) ||
            Boolean(dropDisabledReason) ||
            selection.length === 0
          }
          title={disabledReason ?? dropDisabledReason ?? undefined}
          onClick={onDrop}
        >
          直接丢弃
        </button>
      </div>
    </div>
  );
}
