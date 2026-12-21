import type { RefObject } from 'react';
import { EventTimeline } from '../components/EventTimeline';
import { ResourceBar } from '../components/ResourceBar';
import type { PlayerAttributesView, WorkbenchGameView } from './types';

export interface AttributeBarProps {
  player: PlayerAttributesView;
  game: WorkbenchGameView | null;
  footerRef: RefObject<HTMLElement>;
  timelineOpen: boolean;
  onToggleTimeline: () => void;
}

/** 底部属性区（全宽、始终可见）：玩家属性 + 本局资源 + 可展开事件时间线抽屉。 */
export function AttributeBar({
  player,
  game,
  footerRef,
  timelineOpen,
  onToggleTimeline,
}: AttributeBarProps): JSX.Element {
  return (
    <footer
      className="wb-footer"
      data-testid="footer"
      aria-label="属性"
      ref={footerRef}
      tabIndex={-1}
    >
      <div className="wb-attributes" data-testid="attribute-bar">
        <div className="wb-attributes__players" aria-label="玩家属性">
          <span className="wb-attr" data-testid="context-usage">
            上下文 {player.contextUsed}/{player.contextCapacity}
          </span>
          <span className="wb-attr" data-testid="player-speed">
            推理速度 {player.reasoningSpeed.toFixed(1)}x
          </span>
          <span className="wb-attr" data-testid="player-intelligence">
            知识收藏 {player.intelligence}/{player.maxIntelligence}（不计分）
          </span>
          <span className="wb-attr" data-testid="player-token">
            Token 余额 {player.tokenWallet} · 本关可用 {player.tokensAvailable}（上限{' '}
            {player.tokenLimit} · 建议 {player.suggestedBudget}）
          </span>
          <span className="wb-attr" data-testid="player-last-satisfaction">
            上次满意度 {player.lastSatisfaction === null ? '—' : player.lastSatisfaction}
          </span>
        </div>
        <div className="wb-attributes__resources" aria-label="本局资源">
          {game ? (
            <ResourceBar
              resources={game.view.resources}
              step={game.view.meta.step}
              maxSteps={game.view.meta.maxSteps}
            />
          ) : (
            <p className="mono-label wb-resources-empty" data-testid="resource-bar-empty">
              本局资源：开始任务后显示
            </p>
          )}
        </div>
        <div className="wb-footer__timeline">
          <button
            type="button"
            className="btn btn--tiny btn--ghost"
            data-testid="timeline-toggle"
            aria-expanded={timelineOpen}
            onClick={onToggleTimeline}
          >
            {timelineOpen ? '收起事件时间线' : '事件时间线'}
          </button>
        </div>
      </div>
      {timelineOpen ? (
        <div className="wb-timeline-drawer" data-testid="timeline-drawer">
          {game ? (
            <EventTimeline events={game.view.events} />
          ) : (
            <p className="wb-files__empty">开始任务后显示事件时间线。</p>
          )}
        </div>
      ) : null}
    </footer>
  );
}
