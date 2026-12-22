import { BADGE_NAMES, BADGE_ORDER } from '../../engine/constants';
import type { DebriefReport, HabitId, LevelDefinition } from '../../engine/types';
import { habitCandidates } from '../../levels/habits';
import { LEVELS } from '../../levels';
import type { StaticLevelId } from '../../engine/types';
import { AutopsyList } from './AutopsyList';
import { HabitCommit } from './HabitCommit';

export interface PreviousHabitView {
  label: string;
  promise: string;
  achieved: boolean;
}

export interface DebriefPanelProps {
  debrief: DebriefReport;
  notes: LevelDefinition['debriefNotes'];
  previousHabit: PreviousHabitView | null;
  committedHabitId: HabitId | null;
  showHabitCommit?: boolean;
  nextLevelId?: StaticLevelId | 'sandbox' | null;
  onCommitHabit: (id: HabitId | null) => void;
}

/** 复盘分页（规格 §11.4）：指标卡 → 验尸 → 建议 → 徽章墙 → 承诺 → 结语。 */
export function DebriefPanel({
  debrief,
  notes,
  previousHabit,
  committedHabitId,
  showHabitCommit = true,
  nextLevelId = null,
  onCommitHabit,
}: DebriefPanelProps): JSX.Element {
  const nextTools =
    nextLevelId !== null && nextLevelId !== 'sandbox'
      ? LEVELS[nextLevelId as StaticLevelId].tools.map((tool) => tool.id)
      : undefined;
  const candidates = habitCandidates(debrief.advice, nextTools, debrief.metHabitIds);
  return (
    <div className="debrief" data-testid="debrief">
      {previousHabit ? (
        <p className={`debrief__habit-check${previousHabit.achieved ? ' is-good' : ' is-bad'}`}>
          上次承诺：{previousHabit.label} — {previousHabit.achieved ? '做到' : '没做到'}
        </p>
      ) : null}

      <section className="debrief__metrics">
        <h3 className="mono-label">指标</h3>
        <ul className="debrief__metric-grid">
          {debrief.metrics.map((metric) => (
            <li
              key={metric.id}
              className={`metric metric--${metric.grade}`}
              data-testid={`metric-${metric.id}`}
              title={metric.hint}
            >
              <span className="metric__label">{metric.label}</span>
              <span className="metric__value">{metric.value}</span>
            </li>
          ))}
        </ul>
      </section>

      <AutopsyList items={debrief.autopsy} />

      <section className="debrief__advice">
        <h3 className="mono-label">习惯建议</h3>
        {debrief.advice.length === 0 ? (
          <p>{debrief.passed ? '这一局没有需要改的地方。' : '先完成未达成的必需目标，再提交。'}</p>
        ) : (
          <ul>
            {debrief.advice.map((advice) => (
              <li key={advice.ruleId} data-testid={`advice-${advice.ruleId}`}>
                {advice.text}
                <span className="mono-label"> · {advice.conceptId}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="debrief__badges">
        <h3 className="mono-label">徽章墙（只展示，不加分）</h3>
        <ul className="badge-wall">
          {BADGE_ORDER.map((id) => {
            const badge = debrief.badges.find((item) => item.id === id);
            const state =
              badge && badge.earnedAtStep !== null
                ? badge.lostAtStep !== null
                  ? 'lost'
                  : 'earned'
                : 'locked';
            return (
              <li
                key={id}
                className={`badge-wall__item badge--${state}`}
                data-testid={`wall-badge-${id}`}
                data-state={state}
              >
                <span>{BADGE_NAMES[id]}</span>
                <span className="badge-wall__reason">{badge?.reason ?? ''}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {showHabitCommit ? (
        candidates.length > 0 || committedHabitId ? (
          <HabitCommit
            candidates={candidates}
            committedId={committedHabitId}
            onCommit={onCommitHabit}
          />
        ) : (
          <section className="habit" data-testid="habit-commit">
            <h3 className="mono-label">下次改一个习惯</h3>
            <p className="habit__done">本局这些习惯都已做到，无需新增承诺。</p>
            <button type="button" className="btn btn--ghost" onClick={() => onCommitHabit(null)}>
              这次不改
            </button>
          </section>
        )
      ) : null}

      <p className="debrief__summary" data-testid="debrief-summary">
        {debrief.summary}
      </p>
      <p className="debrief__notes">{debrief.passed ? notes.pass : notes.fail}</p>
    </div>
  );
}
