import type { StaticLevelId } from '../../engine/types';
import { LEVELS, LEVEL_ORDER } from '../../levels';
import type { Progress } from '../../storage/save';
import { unlockedAfter } from '../../storage/progress';

export interface LevelSelectScreenProps {
  progress: Progress;
  sandboxBest: number;
  onPick: (id: StaticLevelId) => void;
  onPickSandbox?: () => void;
  onBack: () => void;
  notice?: string | null;
}

function starsOf(count: number): string {
  return '★'.repeat(count) + '☆'.repeat(Math.max(0, 3 - count));
}

/** 关卡选择：5 个主线 + 无尽沙盒，锁态与最佳成绩一眼可见。 */
export function LevelSelectScreen({
  progress,
  sandboxBest,
  onPick,
  onPickSandbox,
  onBack,
  notice,
}: LevelSelectScreenProps): JSX.Element {
  const unlocked = unlockedAfter(progress);
  const sandboxLocked = !unlocked.includes('sandbox');

  return (
    <main className="screen screen--levels">
      <header className="levels__head">
        <p className="mono-label">关卡选择</p>
        <h1 className="levels__title">五个夜晚，一条内部管线</h1>
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          返回标题
        </button>
      </header>
      {notice ? (
        <p className="levels__notice" role="status">
          {notice}
        </p>
      ) : null}
      <ul className="levels__grid">
        {LEVEL_ORDER.map((id, index) => {
          const level = LEVELS[id];
          const isUnlocked = unlocked.includes(id);
          const best = progress.best[id];
          return (
            <li key={id}>
              <button
                type="button"
                className={`level-card${isUnlocked ? '' : ' level-card--locked'}`}
                disabled={!isUnlocked}
                onClick={() => onPick(id)}
              >
                <span className="level-card__index mono-label">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="level-card__title">{level.title}</span>
                <span className="level-card__sub">{level.subtitle}</span>
                <span className="level-card__state" data-testid={`best-${id}`}>
                  {isUnlocked
                    ? best
                      ? `${starsOf(best.stars)} ${best.total} 分`
                      : '未通关'
                    : '锁 · 需先通过上一关'}
                </span>
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            className={`level-card level-card--sandbox${sandboxLocked ? ' level-card--locked' : ''}`}
            disabled={sandboxLocked}
            onClick={() => (onPickSandbox ? onPickSandbox() : undefined)}
          >
            <span className="level-card__index mono-label">∞</span>
            <span className="level-card__title">无尽夜班</span>
            <span className="level-card__sub">沙盒：修复 / 注入 / 摘录三套模板</span>
            <span className="level-card__state" data-testid="best-sandbox">
              {sandboxLocked ? '锁 · 需先在第 3 关拿到 1 星' : `最高 ${sandboxBest} 分 · ${progress.sandbox.runs} 轮`}
            </span>
          </button>
        </li>
      </ul>
    </main>
  );
}
