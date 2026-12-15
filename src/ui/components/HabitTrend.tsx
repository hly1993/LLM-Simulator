import { habitById } from '../../levels/habits';
import type { HabitHistoryRecord } from '../../storage/save';

export function HabitTrend({ history }: { history: HabitHistoryRecord[] }): JSX.Element | null {
  if (history.length === 0) return null;
  return (
    <section className="habit-trend" data-testid="habit-trend" aria-label="习惯成长趋势">
      <h2 className="mono-label">最近习惯</h2>
      <ul>
        {history.slice(-3).map((record, index) => {
          const habit = habitById(record.habitId);
          return (
            <li key={`${record.at}-${index}`} data-testid="habit-history-item">
              <span>{habit?.label ?? record.habitId}</span>
              <span>{record.achieved ? '做到' : '没做到'}</span>
              <span>{habit?.promise}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
