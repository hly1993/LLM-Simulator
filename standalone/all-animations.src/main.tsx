import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { SERIES_EPISODES, SERIES_META, APP_EPISODE } from '../../src/features/animation-series/episodes';
import { ConceptEpisodePlayer } from '../../src/features/animation-series/ConceptEpisodePlayer';
import { LlmProcessAnimation } from '../../src/features/llm-animation/LlmProcessAnimation';
import { PRESETS } from '../../src/features/llm-animation/presets';
import { compileScenario } from '../../src/features/llm-animation/scenario';
import '../../src/styles/tokens.css';
import '../../src/styles/base.css';
import '../../src/styles/llm-animation.css';
import './gallery.css';

interface AppCard {
  id: string;
  label: string;
  scenario: (typeof PRESETS)[number]['scenario'];
  durationSeconds: number | null;
  sceneCount: number;
}

const APP_CARDS: AppCard[] = PRESETS.map((preset) => {
  const compiled = compileScenario(preset.scenario);
  return {
    id: preset.id,
    label: preset.label,
    scenario: preset.scenario,
    durationSeconds: compiled.ok ? Math.round(compiled.data.meta.totalDuration) : null,
    sceneCount: compiled.ok ? compiled.data.scenes.length : 7,
  };
});

/** 概念短片范围由数据推导（当前 7 集：46–54 秒、5–6 幕），避免硬编码旧规格。 */
const CONCEPT_DURATIONS = SERIES_EPISODES.map((episode) => episode.duration);
const CONCEPT_SCENE_COUNTS = SERIES_EPISODES.map((episode) => episode.scenes.length);
const CONCEPT_DURATION_MIN = Math.min(...CONCEPT_DURATIONS);
const CONCEPT_DURATION_MAX = Math.max(...CONCEPT_DURATIONS);
const CONCEPT_SCENE_MIN = Math.min(...CONCEPT_SCENE_COUNTS);
const CONCEPT_SCENE_MAX = Math.max(...CONCEPT_SCENE_COUNTS);
const CONCEPT_RANGE_LABEL = `每集 ${CONCEPT_DURATION_MIN}–${CONCEPT_DURATION_MAX} 秒 · ${CONCEPT_SCENE_MIN}–${CONCEPT_SCENE_MAX} 幕`;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * 多播放器页面里的键盘隔离：
 * 单个动画组件会在 focus 位于 body 时响应 Space/←/→/R；如果 9 个组件都挂在同一页，
 * 按一次 Space 会同时切换全部播放器。这里在 body 焦点下拦下这些键，只有先聚焦某个播放器后，
 * 快捷键才作用于该播放器（各组件自己的「仅焦点在组件内」判断会处理其余播放器）。
 */
function useGalleryKeyboardGuard(): void {
  useEffect(() => {
    const guarded = new Set([' ', 'Spacebar', 'ArrowLeft', 'ArrowRight', 'r', 'R']);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!guarded.has(event.key)) return;
      const target = event.target;
      if (target === document.body || target === document.documentElement) {
        event.stopImmediatePropagation();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);
}

/** 通过点击各播放器自己的播放/暂停按钮来统一开始或暂停；不绕过组件自身的 reduced-motion opt-in。 */
function setAllPlaying(play: boolean): void {
  const roots = document.querySelectorAll<HTMLElement>('.gallery-page .llm-anim');
  roots.forEach((root) => {
    const playing = root.getAttribute('data-playing') === 'true';
    if (playing === play) return;
    const button = root.querySelector<HTMLButtonElement>('.llm-anim__play');
    if (button && !button.disabled) button.click();
  });
}

function GalleryHeader(): JSX.Element {
  return (
    <header className="gallery-hero">
      <div className="gallery-eyebrow">AGENT INTERNALS // ANIMATION ARCHIVE</div>
      <h1 className="gallery-title">推理动画总览</h1>
      <p className="gallery-lead">
        一页查看全部动画：<strong>{SERIES_META.title}</strong>（{SERIES_EPISODES.length} 集 ·{' '}
        {CONCEPT_RANGE_LABEL}）与
        <strong>应用篇《{APP_EPISODE.title}》</strong>的 2 个内容预设。所有播放器已同时加载，可各自独立播放。
      </p>
      <div className="gallery-counts" aria-label="动画数量">
        <span>7 集基础概念短片</span>
        <span>1 集应用篇</span>
        <span>2 个应用预设</span>
        <span>共 9 个动画</span>
      </div>
      <nav className="gallery-jump" aria-label="页面分区">
        <a href="#concept-series">基础概念短片 · 7 集</a>
        <a href="#application-series">应用篇 · 多模态读图</a>
      </nav>
    </header>
  );
}

function Gallery(): JSX.Element {
  useGalleryKeyboardGuard();

  return (
    <div className="gallery-page">
      <GalleryHeader />

      <div className="gallery-toolbar" role="group" aria-label="全局播放控制">
        <button
          type="button"
          className="gallery-btn gallery-btn--primary"
          data-gallery="play-all"
          onClick={() => setAllPlaying(true)}
        >
          全部播放
        </button>
        <button
          type="button"
          className="gallery-btn"
          data-gallery="pause-all"
          onClick={() => setAllPlaying(false)}
        >
          全部暂停
        </button>
        <span className="gallery-toolbar__hint">
          默认暂停，避免 9 个 Canvas 同时运行；点这里可一次开始或暂停全部。点击单个播放器后，Space / ← / → / R 只控制该播放器。
        </span>
      </div>

      <section className="gallery-section" id="concept-series" aria-labelledby="concept-heading">
        <div className="gallery-section__head">
          <div>
            <div className="gallery-kicker">SERIES // {SERIES_META.kicker}</div>
            <h2 id="concept-heading">{SERIES_META.title} · 7 集</h2>
          </div>
          <span className="gallery-section__meta">
            {CONCEPT_RANGE_LABEL} · 一个短片只讲透一个基础概念
          </span>
        </div>
        <div className="gallery-grid gallery-grid--concept">
          {SERIES_EPISODES.map((episode) => (
            <article
              className="gallery-card"
              key={episode.id}
              data-gallery-episode={episode.id}
              aria-labelledby={`episode-title-${episode.id}`}
            >
              <div className="gallery-card__kicker">
                EPISODE {pad2(episode.order)} / {pad2(SERIES_EPISODES.length)}
              </div>
              <h3 className="gallery-card__title" id={`episode-title-${episode.id}`}>
                {episode.title}
              </h3>
              <p className="gallery-card__tagline">{episode.tagline}</p>
              <div className="gallery-card__meta">
                <span>{episode.duration} 秒</span>
                <span>{episode.scenes.length} 幕</span>
                <span>{episode.short}</span>
              </div>
              <div className="gallery-card__player">
                <ConceptEpisodePlayer episode={episode} autoplay={false} headingLevel={3} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="gallery-section" id="application-series" aria-labelledby="application-heading">
        <div className="gallery-section__head">
          <div>
            <div className="gallery-kicker">APPLICATION // 多模态读图 · 同一流程 · 两种预设</div>
            <h2 id="application-heading">应用篇 · {APP_EPISODE.title}</h2>
          </div>
          <span className="gallery-section__meta">7 幕 · 图文问答完整流程 · 两个内容预设</span>
        </div>
        <div className="gallery-grid gallery-grid--app">
          {APP_CARDS.map((card, index) => (
            <article
              className="gallery-card gallery-card--app"
              key={card.id}
              data-gallery-app={card.id}
              aria-labelledby={`app-title-${card.id}`}
            >
              <div className="gallery-card__kicker">
                APPLICATION {pad2(index + 1)} / {pad2(APP_CARDS.length)}
              </div>
              <h3 className="gallery-card__title" id={`app-title-${card.id}`}>
                应用篇 · {card.label}
              </h3>
              <p className="gallery-card__tagline">
                {APP_EPISODE.title} · 同一套 7 幕流程的预设「{card.label}」
              </p>
              <div className="gallery-card__meta">
                <span>{card.sceneCount} 幕</span>
                {card.durationSeconds !== null ? <span>约 {card.durationSeconds} 秒</span> : null}
                <span>预设：{card.label}</span>
              </div>
              <div className="gallery-card__player">
                <LlmProcessAnimation scenario={card.scenario} showHeader={false} headingLevel={3} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className="gallery-footer">
        <p>
          示意动画 · 所有层数 / 维度 / patch 数 / 权重均为教学简化，不代表真实模型参数；本页为离线单文件，不发起网络请求。
        </p>
        <p>
          共 {SERIES_EPISODES.length + APP_CARDS.length} 个播放器 · 基础概念短片来自系列页，应用篇保留月夜灯塔 / 橘猫窗台两个预设。
        </p>
      </footer>
    </div>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('missing #root');
createRoot(container).render(<Gallery />);
