import { useEffect, useId, useRef, useState } from 'react';
import { ConceptEpisodePlayer } from '../../features/animation-series/ConceptEpisodePlayer';
import { APP_EPISODE, SERIES_EPISODES, SERIES_META } from '../../features/animation-series/episodes';
import { unlockHint } from '../../features/animation-series/progress';
import { filterSeriesEpisodes } from '../../features/animation-series/search';
import type { EpisodeViewId } from '../../features/animation-series/types';
import { LlmProcessAnimation } from '../../features/llm-animation/LlmProcessAnimation';
import { CAT_SCENARIO, LIGHTHOUSE_SCENARIO } from '../../features/llm-animation/presets';
import { hasSeenEpisode } from '../../storage/gameAnimationSeen';
import { ModalDialog } from './ModalDialog';

export interface GameAnimationModalProps {
  /** 已解锁概念短片数量（1..7），来自 unlockedEpisodeCount(progress)。 */
  unlockedCount: number;
  /** 初始选中的剧集：通常是推荐概念集；也允许 'multimodal' 兼容手动指定应用篇。 */
  initialEpisodeId: EpisodeViewId;
  reduced: boolean;
  /** 关闭（关闭按钮或 Esc）时回调当前展示的剧集 id 以及是否播放到结尾；不直接写存储。 */
  onClose: (viewedEpisodeId: EpisodeViewId, completed?: boolean) => void;
}

type PresetId = 'lighthouse' | 'cat';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function searchStatusText(trimmedQuery: string, count: number): string {
  if (trimmedQuery === '') return '共 7 集';
  if (count > 0) return `找到 ${count} 集`;
  return `没有匹配「${trimmedQuery}」的剧集`;
}

/**
 * 闯关中的系列动画浮层：按解锁进度提供 7 集基础概念短片与独立应用篇（多模态读图）。
 * 概念集为固定内容（无编辑/上传/预设）；应用篇只提供预设切换与播放控制；编辑与上传保留在系列主页。
 */
export function GameAnimationModal({
  unlockedCount,
  initialEpisodeId,
  reduced,
  onClose,
}: GameAnimationModalProps): JSX.Element {
  const unlocked = Math.min(7, Math.max(1, Math.trunc(unlockedCount) || 1));
  const [selected, setSelected] = useState<EpisodeViewId>(initialEpisodeId);
  const [presetId, setPresetId] = useState<PresetId>('lighthouse');
  const [query, setQuery] = useState('');
  const [completedKey, setCompletedKey] = useState<string | null>(null);
  const searchId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // ModalDialog 先把焦点放在关闭按钮；随后改放到当前播放器的播放/暂停按钮，
    // 使 Space/←/→/R 在动画内可用，Space 不会直接触发关闭按钮。
    const target =
      playerRef.current?.querySelector<HTMLElement>('.llm-anim__play') ?? closeRef.current;
    target?.focus();
  }, [selected, presetId]);

  const isApp = selected === APP_EPISODE.id;
  const playbackKey = isApp ? `${selected}:${presetId}` : selected;
  const selectedEpisode = SERIES_EPISODES.find((episode) => episode.id === selected) ?? SERIES_EPISODES[0];
  const trimmedQuery = query.trim();
  const results = filterSeriesEpisodes(query);
  const statusText = searchStatusText(trimmedQuery, results.length);
  const currentLabel = isApp
    ? `应用篇 · ${APP_EPISODE.title}`
    : `第 ${selectedEpisode.order} / 7 集 · ${selectedEpisode.title}`;
  const isCompleted = completedKey === playbackKey;
  const closeModal = (): void => {
    if (isCompleted) onClose(selected, true);
    else onClose(selected);
  };

  useEffect(() => {
    setCompletedKey(null);
  }, [selected, presetId]);

  return (
    <ModalDialog
      className="llm-anim-game-modal"
      labelledBy="game-animation-title"
      onClose={closeModal}
      initialFocusRef={closeRef}
      data-testid="game-animation-modal"
    >
      <div className="llm-anim-game__top">
        <header className="llm-anim-game__head">
          <div className="llm-anim-game__title-wrap">
            <span className="mono-label llm-anim-game__kicker">OPTIONAL BRIEFING · 推理动画</span>
            <h2 id="game-animation-title" className="llm-anim-game__title">
              {SERIES_META.title}
            </h2>
            <p className="llm-anim-game__current mono-label" data-testid="game-animation-current">
              {currentLabel}
            </p>
          </div>
          {isApp ? (
            <div className="llm-anim-game__presets" role="group" aria-label="动画预设">
              <button
                type="button"
                className="btn btn--tiny llm-anim-game__preset"
                aria-pressed={presetId === 'lighthouse'}
                data-testid="game-animation-preset-lighthouse"
                onClick={() => setPresetId('lighthouse')}
              >
                月夜灯塔
              </button>
              <button
                type="button"
                className="btn btn--tiny llm-anim-game__preset"
                aria-pressed={presetId === 'cat'}
                data-testid="game-animation-preset-cat"
                onClick={() => setPresetId('cat')}
              >
                橘猫窗台
              </button>
            </div>
          ) : null}
          <button
            ref={closeRef}
            type="button"
            className="btn btn--ghost llm-anim-game__close"
            data-testid="game-animation-close"
            onClick={closeModal}
          >
            关闭并继续
          </button>
        </header>

        <section className="llm-anim-game__picker" aria-label="系列剧集选择">
          <div className="llm-anim-game__search">
            <label className="llm-anim-game__search-label" htmlFor={searchId}>
              搜索剧集
            </label>
            <input
              id={searchId}
              className="llm-anim-game__search-input"
              data-testid="game-animation-search"
              type="search"
              value={query}
              placeholder="搜索概念：注意力 / Transformer / KV Cache"
              autoComplete="off"
              onChange={(event) => setQuery(event.target.value)}
            />
            {query.length > 0 ? (
              <button
                type="button"
                className="btn btn--tiny llm-anim-game__search-clear"
                data-testid="game-animation-search-clear"
                aria-label="清除搜索"
                onClick={() => setQuery('')}
              >
                清除搜索
              </button>
            ) : null}
            <p
              className="mono-label llm-anim-game__search-status"
              role="status"
              aria-live="polite"
              data-testid="game-animation-search-status"
            >
              {statusText}
            </p>
          </div>
          <div className="llm-anim-game__episodes" role="group" aria-label="选择剧集">
            {results.length === 0 ? (
              <p className="llm-anim-game__search-empty" data-testid="game-animation-search-empty">
                没有匹配「{trimmedQuery}」的剧集，试试「注意力」「位置」「KV Cache」。
              </p>
            ) : (
              results.map((episode) => {
                const episodeUnlocked = episode.order <= unlocked;
                const seen = episodeUnlocked && hasSeenEpisode(episode.id);
                const state = episodeUnlocked ? (seen ? 'seen' : 'unseen') : 'locked';
                const hint = unlockHint(episode);
                return (
                  <button
                    key={episode.id}
                    type="button"
                    className="llm-anim-game__episode"
                    data-testid={`game-animation-episode-${episode.id}`}
                    data-state={state}
                    aria-current={selected === episode.id ? 'true' : undefined}
                    disabled={!episodeUnlocked}
                    onClick={() => {
                      if (episodeUnlocked) setSelected(episode.id);
                    }}
                  >
                    <span className="llm-anim-game__episode-num" aria-hidden="true">
                      {pad2(episode.order)}
                    </span>
                    <span className="llm-anim-game__episode-short">{episode.short}</span>
                    <span className="llm-anim-game__episode-status">
                      {state === 'locked' ? '锁定' : seen ? '已看' : '未看'}
                    </span>
                    {state === 'locked' && hint ? (
                      <span className="llm-anim-game__episode-hint">{hint}</span>
                    ) : null}
                  </button>
                );
              })
            )}
            <button
              type="button"
              className="btn btn--tiny llm-anim-game__app"
              data-testid="game-animation-app"
              aria-current={isApp ? 'true' : undefined}
              onClick={() => setSelected(APP_EPISODE.id)}
            >
              应用篇 · 多模态读图
            </button>
          </div>
        </section>
      </div>

      <div className="llm-anim-game__player" ref={playerRef}>
        {isApp ? (
          <LlmProcessAnimation
            key={`app-${presetId}`}
            scenario={presetId === 'cat' ? CAT_SCENARIO : LIGHTHOUSE_SCENARIO}
            autoplay
            reduced={reduced}
            showHeader={false}
            showChrome
            headingLevel={3}
            onEnd={() => setCompletedKey(playbackKey)}
          />
        ) : (
          <ConceptEpisodePlayer
            key={selected}
            episode={selectedEpisode}
            autoplay
            reduced={reduced}
            headingLevel={3}
            onEnd={() => setCompletedKey(playbackKey)}
          />
        )}
      </div>

      <p className="llm-anim-game__hint mono-label">
        Esc 关闭并继续当前关卡 · 动画内可播放/暂停、切幕、重播与切换速度
      </p>
    </ModalDialog>
  );
}
