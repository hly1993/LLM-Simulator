import { useEffect, useRef, useState } from 'react';
import { BADGE_NAMES, BADGE_ORDER } from '../../engine/constants';
import type { BadgeState } from '../../engine/types';

export interface BadgeStripProps {
  badges: BadgeState[];
}

function badgeStateOf(badge: BadgeState | undefined): 'earned' | 'lost' | 'locked' {
  if (!badge || badge.earnedAtStep === null) return 'locked';
  return badge.lostAtStep !== null ? 'lost' : 'earned';
}

/** 习惯徽章条（A4）：8 格，实时触发 + aria-live 播报；徽章不加分。 */
export function BadgeStrip({ badges }: BadgeStripProps): JSX.Element {
  const previous = useRef<string[] | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const earned = badges.filter((badge) => badgeStateOf(badge) === 'earned').map((badge) => badge.id);
    // 首次挂载只记录基线，不播报（避免进入关卡瞬间误报「获得徽章」）。
    if (previous.current === null) {
      previous.current = earned;
      return;
    }
    const fresh = earned.filter((id) => !previous.current?.includes(id));
    previous.current = earned;
    if (fresh.length > 0) {
      setAnnouncement(`获得徽章：${fresh.map((id) => BADGE_NAMES[id]).join('、')}`);
    }
  }, [badges]);

  return (
    <section className="badges" aria-label="习惯徽章" data-testid="badges">
      <span className="badges__label mono-label" aria-hidden="true">
        COMMENDATIONS
      </span>
      {BADGE_ORDER.map((id) => {
        const badge = badges.find((item) => item.id === id);
        const state = badgeStateOf(badge);
        const suffix = state === 'earned' ? '已获得' : state === 'lost' ? '已失去' : '未达成';
        return (
          <span
            key={id}
            className={`badge badge--${state}`}
            data-testid={`badge-${id}`}
            data-state={state}
            tabIndex={0}
            aria-label={`徽章：${BADGE_NAMES[id]}（${suffix}）`}
            title={`${BADGE_NAMES[id]}：${badge?.reason ?? suffix}`}
          >
            <span className="badge__name">{BADGE_NAMES[id]}</span>
          </span>
        );
      })}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}
