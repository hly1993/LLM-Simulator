import { REJECTION_TEXT } from '../../engine/constants';
import type { RejectionCode } from '../../engine/types';

export interface RejectionToastProps {
  rejection: { code: RejectionCode; at: number } | null;
}

/** 动作被拒绝时的一句话提示（不打断操作、不扣资源）。 */
export function RejectionToast({ rejection }: RejectionToastProps): JSX.Element | null {
  if (!rejection) return null;
  return (
    <div className="toast" data-testid="rejection-toast" role="status" aria-live="polite">
      <span className="toast__icon" aria-hidden="true">
        !
      </span>
      {REJECTION_TEXT[rejection.code] ?? '动作被拒绝。'}
    </div>
  );
}
