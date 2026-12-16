import type { WaitingView } from './types';

export interface ResponsePendingProps {
  waiting: WaitingView;
  /** reduceMotion || quickMode：只静态化进度呈现，不缩短时长。 */
  disableMotion: boolean;
}

/**
 * 真实等待的可见进度（聊天流内）：role=status / aria-live=polite。
 * 进度条宽度动画时长来自 waiting.totalSeconds；静态模式无动画 class/内联时长。
 */
export function ResponsePending({ waiting, disableMotion }: ResponsePendingProps): JSX.Element {
  const animated = !disableMotion;
  return (
    <div
      className="wb-response panel"
      role="status"
      aria-live="polite"
      data-testid="response-pending"
      data-action={waiting.actionKind}
    >
      <span className="wb-response__label mono-label">
        {`响应中 · ${waiting.label} · 预计 ${waiting.totalSeconds.toFixed(1)} 秒`}
      </span>
      <div className="wb-response__track" aria-hidden="true">
        <div
          data-testid="response-progress"
          className={`wb-response__bar ${
            animated ? 'wb-response__bar--animated' : 'wb-response__bar--static'
          }`}
          style={animated ? { animationDuration: `${waiting.totalSeconds}s` } : { width: '100%' }}
        />
      </div>
    </div>
  );
}
