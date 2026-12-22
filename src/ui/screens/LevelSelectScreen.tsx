import { useState } from 'react';
import { DRILL_LABELS, DRILL_SCENARIOS, type DrillScenario } from '../../engine/modes';
import type { StaticLevelId } from '../../engine/types';
import { CONCEPT_CARDS } from '../../levels/concepts';
import { LEVELS, LEVEL_ORDER } from '../../levels';
import type { Progress } from '../../storage/save';
import { unlockedAfter } from '../../storage/progress';

export interface LevelSelectScreenProps {
  progress: Progress;
  sandboxBest: number;
  onPick: (id: StaticLevelId) => void;
  onPickSandbox?: () => void;
  onBack: () => void;
  onOpenAnimation?: () => void;
  notice?: string | null;
  onDaily?: () => void;
  onExpert?: (id: StaticLevelId) => void;
  onDrill?: (scenario: DrillScenario) => void;
  /** 可选档案摘要（Token 余额/知识收藏/上次满意度）；缺省不渲染。 */
  profileSummary?: { tokenWallet: number; intelligence: number; lastSatisfaction: number | null } | null;
}

function starsOf(count: number): string {
  return '★'.repeat(count) + '☆'.repeat(Math.max(0, 3 - count));
}

/** 关卡选择：作战地图式任务节点（6 主线 + 无尽沙盒），锁态与最佳成绩一眼可见。 */
export function LevelSelectScreen({
  progress,
  sandboxBest,
  onPick,
  onPickSandbox,
  onBack,
  onOpenAnimation,
  notice,
  onDaily,
  onExpert,
  onDrill,
  profileSummary = null,
}: LevelSelectScreenProps): JSX.Element {
  const [expertLevel, setExpertLevel] = useState<StaticLevelId>('level-1');
  const unlocked = unlockedAfter(progress);
  const sandboxLocked = !unlocked.includes('sandbox');
  const badgeCount = Object.keys(progress.badges ?? {}).length;
  const expertCount = Object.keys(progress.challenge.expertBest).length;
  const drillCount = Object.keys(progress.challenge.drillBest).length;
  const dailyDays = progress.challenge.dailyCompleted;

  return (
    <main className="screen screen--levels hud-screen" data-testid="level-select">
      <header className="levels__head">
        <div className="levels__headline">
          <p className="mono-label">OPERATIONS MAP // 关卡选择</p>
          <h1 className="levels__title">六个真实任务，一条内部管线</h1>
          <p className="levels__sub mono-label">
            SELECT NODE · CLEARANCE {unlocked.filter((id) => id !== 'sandbox').length}/6 · SANDBOX{' '}
            {sandboxLocked ? 'LOCKED' : 'READY'}
          </p>
          <p className="levels__sub mono-label" data-testid="challenge-summary">
            徽章 {badgeCount}/8 · 专家 {expertCount}/6 · 短训 {drillCount}/4 · 每日已完成 {dailyDays} 天
          </p>
        </div>
        {onOpenAnimation ? (
          <button
            type="button"
            className="btn"
            data-testid="open-llm-animation"
            onClick={onOpenAnimation}
          >
            推理动画
          </button>
        ) : null}
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          返回标题
        </button>
      </header>
      {notice ? (
        <p className="levels__notice" role="status">
          {notice}
        </p>
      ) : null}
      {profileSummary ? (
        <p className="profile-summary mono-label" data-testid="profile-summary">
          Token 余额 {profileSummary.tokenWallet} · 知识收藏 {profileSummary.intelligence}/13（不计分）
          {' '}· 上次满意度{' '}
          {profileSummary.lastSatisfaction === null ? '—' : profileSummary.lastSatisfaction}
        </p>
      ) : null}
      <div className="ops-map" data-testid="ops-map">
        <div className="ops-map__route" aria-hidden="true">
          <span className="ops-map__line" />
          <span className="ops-map__line ops-map__line--dim" />
        </div>
        <ul className="levels__grid ops-map__grid">
          {LEVEL_ORDER.map((id, index) => {
            const level = LEVELS[id];
            const isUnlocked = unlocked.includes(id);
            const best = progress.best[id];
            return (
              <li className="ops-map__node" key={id}>
                <button
                  type="button"
                  className={`level-card level-card--node${isUnlocked ? '' : ' level-card--locked'}`}
                  disabled={!isUnlocked}
                  data-node={id}
                  data-unlocked={isUnlocked ? 'true' : 'false'}
                  onClick={() => onPick(id)}
                >
                  <span className="level-card__node-head">
                    <span className="level-card__index mono-label">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="level-card__code mono-label">
                      {isUnlocked ? `OP-${String(index + 1).padStart(2, '0')}` : '▩ LOCKED'}
                    </span>
                    <span className="level-card__led" aria-hidden="true" />
                  </span>
                  <span className="level-card__title">{level.title}</span>
                  <span className="level-card__sub">{level.subtitle}</span>
                  {level.capability ? (
                    <span
                      className="level-card__capability mono-label"
                      data-testid={`capability-${id}`}
                    >
                      能力测试：{level.capability.label}
                    </span>
                  ) : null}
                  <span className="level-card__state" data-testid={`best-${id}`}>
                    {isUnlocked
                      ? best
                        ? `${starsOf(best.stars)} ${best.total} 分`
                        : '未通关 · READY'
                      : '锁定 · 需先通过上一关'}
                  </span>
                  <span className="level-card__concept mono-label">{CONCEPT_CARDS[id].title}</span>
                </button>
              </li>
            );
          })}
          <li className="ops-map__node ops-map__node--sandbox">
            <button
              type="button"
              className={`level-card level-card--node level-card--sandbox${
                sandboxLocked ? ' level-card--locked' : ''
              }`}
              disabled={sandboxLocked}
              data-node="sandbox"
              data-unlocked={sandboxLocked ? 'false' : 'true'}
              onClick={() => (onPickSandbox ? onPickSandbox() : undefined)}
            >
              <span className="level-card__node-head">
                <span className="level-card__index mono-label">∞</span>
                <span className="level-card__code mono-label">
                  {sandboxLocked ? '▩ LOCKED' : 'ENDLESS OPS'}
                </span>
                <span className="level-card__led" aria-hidden="true" />
              </span>
              <span className="level-card__title">无尽夜班</span>
              <span className="level-card__sub">沙盒：问答 / 文档 / 代码三套真实模板</span>
              <span className="level-card__state" data-testid="best-sandbox">
                {sandboxLocked
                  ? '锁定 · 需先在第 3 关拿到 1 星'
                  : `最高 ${sandboxBest} 分 · ${progress.sandbox.runs} 轮`}
              </span>
            </button>
          </li>
        </ul>
      </div>
      {onDaily || onExpert || onDrill ? (
        <section className="challenge-modes" aria-label="挑战与短训">
          <h2 className="mono-label">CHALLENGE MODES</h2>
          {onDaily ? (
            <button
              type="button"
              className="btn btn--primary"
              title="沙盒世界规则变体题，建议先通过第 3 关熟悉工具后再挑战"
              onClick={onDaily}
            >
              今日挑战
            </button>
          ) : null}
          {onExpert ? (
            <span className="challenge-modes__expert">
              <label>
              专家关卡
                <select
                  aria-label="专家关卡"
                  value={expertLevel}
                  onChange={(event) => setExpertLevel(event.target.value as StaticLevelId)}
                >
                  {unlocked.filter((id): id is StaticLevelId => id !== 'sandbox').map((id) => (
                    <option key={id} value={id}>{LEVELS[id].title}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn" onClick={() => onExpert(expertLevel)}>
                专家模式
              </button>
            </span>
          ) : null}
          {onDrill ? (
            <div className="challenge-modes__drills">
              {DRILL_SCENARIOS.map((scenario) => (
                <button
                  key={scenario}
                  type="button"
                  className="btn btn--tiny"
                  data-testid={`drill-${scenario}`}
                  onClick={() => onDrill(scenario)}
                >
                  短训 · {DRILL_LABELS[scenario]}
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
