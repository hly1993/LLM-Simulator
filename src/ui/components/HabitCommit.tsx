import { useState } from 'react';
import type { HabitId } from '../../engine/types';
import type { HabitDef } from '../../levels/habits';

export interface HabitCommitProps {
  candidates: HabitDef[];
  committedId: HabitId | null;
  onCommit: (id: HabitId | null) => void;
}

/** A6：结算选一条「下次改一个习惯」（可跳过，不加分）。 */
export function HabitCommit({ candidates, committedId, onCommit }: HabitCommitProps): JSX.Element {
  const [selected, setSelected] = useState<HabitId | null>(candidates[0]?.id ?? null);

  return (
    <section className="habit" data-testid="habit-commit">
      <h3 className="mono-label">下次改一个习惯</h3>
      {committedId ? (
        <p className="habit__done" role="status">
          已记下：{candidates.find((habit) => habit.id === committedId)?.promise ?? committedId}
        </p>
      ) : (
        <>
          <ul className="habit__options">
            {candidates.map((habit) => (
              <li key={habit.id}>
                <label
                  className={`habit__option${selected === habit.id ? ' is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="habit"
                    checked={selected === habit.id}
                    onChange={() => setSelected(habit.id)}
                  />
                  <span className="habit__promise">{habit.promise}</span>
                  <span className="habit__label mono-label">{habit.label}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="habit__actions">
            <button
              type="button"
              className="btn btn--primary"
              disabled={selected === null}
              onClick={() => onCommit(selected)}
            >
              就这么改
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => onCommit(null)}>
              这次不改
            </button>
          </div>
        </>
      )}
    </section>
  );
}
