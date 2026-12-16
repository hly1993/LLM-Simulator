import type { UndoCheck } from '../../engine/undo';
import { UNDO_REASON_TEXT } from '../../engine/undo';
import type { UndoInfo } from '../hooks/useGame';

export interface UndoButtonProps {
  check: UndoCheck;
  refundPreview: number;
  step: number;
  undoInfo: UndoInfo | null;
  pending: boolean;
  /** 工作台锁定（准备/等待阶段）时覆盖不可用原因。 */
  lockedReason?: string | null;
  onRequest: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}

/** 撤回一步（A5）：二次确认，文案带实时 token 数；不可用时说明原因。 */
export function UndoButton({
  check,
  refundPreview,
  step,
  undoInfo,
  pending,
  lockedReason = null,
  onRequest,
  onCancel,
  onConfirm,
}: UndoButtonProps): JSX.Element {
  const reason = lockedReason ?? (check.ok ? null : UNDO_REASON_TEXT[check.reason] ?? '现在不能撤回。');

  return (
    <span className="undo">
      {pending ? (
        <>
          <span className="undo__confirm" data-testid="undo-confirm">
            撤回第 {step} 步？会退回一半 token（−{refundPreview}），步数不退。
          </span>
          <button
            type="button"
            className="btn btn--danger"
            onClick={onConfirm}
          >
            确认撤回
          </button>
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            取消
          </button>
        </>
      ) : (
        <button
          type="button"
          className="btn btn--ghost"
          disabled={!check.ok || lockedReason !== null}
          title={reason ?? (undoInfo ? '每局只能撤回一次' : '回滚上一步（每局一次）')}
          data-testid="undo-button"
          onClick={onRequest}
        >
          <span className="undo__tag mono-label">REWIND</span> 撤回一步
        </button>
      )}
    </span>
  );
}
