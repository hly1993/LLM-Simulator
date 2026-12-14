import { useState } from 'react';

export interface CurveballBannerProps {
  warned: boolean;
}

/** A1 预警条：不剧透内容，只给「有变化要来了」的准备时间。 */
export function CurveballBanner({ warned }: CurveballBannerProps): JSX.Element | null {
  const [dismissed, setDismissed] = useState(false);
  if (!warned || dismissed) return null;
  return (
    <div className="curveball-warn" role="status" data-testid="curveball-warn">
      <span className="curveball-warn__tag mono-label">ANOMALY</span>
      <span aria-hidden="true">⚠</span>
      <span>有变化要来了</span>
      <button type="button" className="btn btn--tiny btn--ghost" onClick={() => setDismissed(true)}>
        知道了
      </button>
    </div>
  );
}
