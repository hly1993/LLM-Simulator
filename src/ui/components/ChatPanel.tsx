import { useEffect, useRef } from 'react';
import type { TranscriptTurn } from '../../engine/types';

export interface ChatPanelProps {
  transcript: TranscriptTurn[];
  userTurnPending: boolean;
}

/** 聊天稿：玩家靠右（青边）、用户靠左（灰边）、系统/工具整行（等宽/琥珀）。 */
export function ChatPanel({ transcript, userTurnPending }: ChatPanelProps): JSX.Element {
  const listRef = useRef<HTMLOListElement>(null);
  const lastId = transcript[transcript.length - 1]?.id;

  useEffect(() => {
    listRef.current?.scrollTo?.({ top: listRef.current.scrollHeight });
  }, [lastId, userTurnPending]);

  return (
    <section className="panel chat" aria-label="对话" data-testid="chat">
      <header className="panel__head">
        <span className="mono-label">TERMINAL // 对话</span>
        <span className="chat__meta mono-label" aria-hidden="true">
          RX/TX · {transcript.length} FRAMES
        </span>
      </header>
      <ol className="chat__list" ref={listRef}>
        {transcript.map((turn) => (
          <li
            className={`chat__turn chat__turn--${turn.role}`}
            key={turn.id}
            data-testid={`chat-${turn.role}`}
            data-source={turn.source ?? 'player'}
          >
            {turn.role === 'player' ? <span className="chat__who">你</span> : null}
            {turn.role === 'user' ? <span className="chat__who">用户</span> : null}
            {turn.role === 'tool' ? <span className="chat__who">工具</span> : null}
            {turn.role === 'system' ? <span className="chat__who">系统</span> : null}
            <span className="chat__text">{turn.text}</span>
          </li>
        ))}
        {userTurnPending ? (
          <li className="chat__turn chat__turn--pending" data-testid="user-typing">
            <span className="chat__who">用户</span>
            <span className="chat__text">对方正在输入…</span>
          </li>
        ) : null}
      </ol>
    </section>
  );
}
