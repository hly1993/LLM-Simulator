import type { MemoryNote } from '../../engine/types';

export interface MemoryPanelProps {
  notes: MemoryNote[];
  capacity: number;
}

/** 右列记忆便签：verbatim / summary 用不同徽标，玩家能一眼分辨保真度。 */
export function MemoryPanel({ notes, capacity }: MemoryPanelProps): JSX.Element {
  return (
    <section className="panel memory">
      <header className="panel__head">
        <span className="mono-label">CACHE // 记忆便签</span>
        <span className="panel__count">
          {notes.length}/{capacity}
        </span>
      </header>
      {notes.length === 0 ? (
        <p className="memory__empty">还没有记忆便签。工具回显占满窗口时，把旧槽压成便签能腾出空间。</p>
      ) : (
        <ul className="memory__list">
          {notes.map((note) => (
            <li className="memory__item" key={note.id} data-testid={`note-${note.id}`}>
              <span className={`memory__badge memory__badge--${note.fidelity}`}>
                {note.fidelity === 'verbatim' ? '原文' : '摘要'}
              </span>
              <span className="memory__label">{note.label}</span>
              <span className="memory__tokens">{note.tokens}t</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
