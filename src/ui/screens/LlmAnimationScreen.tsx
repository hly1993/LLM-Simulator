import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { ConceptEpisodePlayer } from '../../features/animation-series/ConceptEpisodePlayer';
import { APP_EPISODE, SERIES_EPISODES, SERIES_META } from '../../features/animation-series/episodes';
import {
  nextRecommendedEpisodeId,
  unlockHint,
  unlockedEpisodeCount,
} from '../../features/animation-series/progress';
import { filterSeriesEpisodes } from '../../features/animation-series/search';
import type {
  EpisodeViewId,
  SeriesEpisode,
  SeriesEpisodeId,
} from '../../features/animation-series/types';
import { LlmProcessAnimation } from '../../features/llm-animation/LlmProcessAnimation';
import { LIGHTHOUSE_SCENARIO, PRESETS, type LlmAnimationPreset } from '../../features/llm-animation/presets';
import { compileScenario, sanitizeImageName } from '../../features/llm-animation/scenario';
import type { LlmAnimationScenario, ScenarioImage } from '../../features/llm-animation/types';
import {
  hasSeenEpisode,
  hasSeenGameAnimation,
  markEpisodeSeen,
  markGameAnimationSeen,
} from '../../storage/gameAnimationSeen';
import { emptyProgress, type Progress } from '../../storage/save';

export interface LlmAnimationScreenProps {
  onBack: () => void;
  backLabel?: string;
  /** 来自 App 的减弱动态偏好（系统 prefers-reduced-motion 或存档 reduceMotion）。 */
  reduced?: boolean;
  /** 来自 App 的存档进度；省略时按 emptyProgress()（仅第 1 集解锁）。 */
  progress?: Progress;
}

interface Draft {
  prompt: string;
  answer: string;
  image: ScenarioImage;
  imageName: string;
  patchLabels?: string[];
}

interface Applied {
  scenario: LlmAnimationScenario;
  rev: number;
  presetId: 'lighthouse' | 'cat' | null;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function searchStatusText(trimmedQuery: string, count: number): string {
  if (trimmedQuery === '') return '共 7 集';
  if (count > 0) return `找到 ${count} 集`;
  return `没有匹配「${trimmedQuery}」的剧集`;
}

function copyImage(image: ScenarioImage | undefined): ScenarioImage {
  if (!image || image.kind === 'lighthouse') return { kind: 'lighthouse' };
  return { kind: 'src', src: image.src, alt: image.alt, name: image.name };
}

function resolvedImageName(scenario: LlmAnimationScenario): string {
  const image = scenario.image ?? { kind: 'lighthouse' as const };
  const explicit = scenario.imageName?.trim();
  if (explicit) return explicit;
  if (image.kind === 'lighthouse') return '月夜灯塔';
  return sanitizeImageName(image.name ?? '', '上传图片');
}

function draftFromScenario(scenario: LlmAnimationScenario): Draft {
  const image = copyImage(scenario.image);
  return {
    prompt: scenario.prompt,
    answer: scenario.answer,
    image,
    imageName: resolvedImageName(scenario),
    patchLabels: scenario.patchLabels ? [...scenario.patchLabels] : undefined,
  };
}

function sameImage(a: ScenarioImage | undefined, b: ScenarioImage): boolean {
  const left = a ?? { kind: 'lighthouse' as const };
  if (left.kind !== b.kind) return false;
  if (left.kind === 'src' && b.kind === 'src') return left.src === b.src;
  return true;
}

function matchingPreset(draft: Draft): LlmAnimationPreset | undefined {
  const prompt = draft.prompt.trim();
  const answer = draft.answer.trim();
  const imageName = draft.imageName.trim();
  return PRESETS.find((preset) => {
    const scenario = preset.scenario;
    return (
      scenario.prompt === prompt &&
      scenario.answer === answer &&
      resolvedImageName(scenario) === imageName &&
      sameImage(scenario.image, draft.image)
    );
  });
}

/** 系列主页：7 集基础概念短片目录（解锁/已看/搜索）+ 独立应用篇（既有多模态编辑/上传）。 */
export function LlmAnimationScreen({
  onBack,
  backLabel = '返回标题',
  reduced,
  progress,
}: LlmAnimationScreenProps): JSX.Element {
  const ids = useId();
  const editorId = `${ids}-editor`;
  const promptId = `${ids}-prompt`;
  const answerId = `${ids}-answer`;
  const imageId = `${ids}-image`;
  const promptCounterId = `${ids}-prompt-counter`;
  const answerCounterId = `${ids}-answer-counter`;
  const errorId = `${ids}-errors`;
  const searchId = `${ids}-search`;

  const effectiveProgress = useMemo(() => progress ?? emptyProgress(), [progress]);
  const unlockedCount = unlockedEpisodeCount(effectiveProgress);

  // 默认选中在挂载时只计算一次：下一集已解锁未看，否则第 1 集；永不默认选中应用篇，不写已看。
  const [view, setView] = useState<EpisodeViewId>(() => {
    const recommended = nextRecommendedEpisodeId(unlockedCount, hasSeenEpisode);
    return recommended ?? SERIES_EPISODES[0].id;
  });
  const [query, setQuery] = useState('');
  const [, setSeenVersion] = useState(0);

  const [applied, setApplied] = useState<Applied>({
    scenario: LIGHTHOUSE_SCENARIO,
    rev: 0,
    presetId: 'lighthouse',
  });
  const [draft, setDraft] = useState<Draft>(() => draftFromScenario(LIGHTHOUSE_SCENARIO));
  const [editorOpen, setEditorOpen] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [applyStatus, setApplyStatus] = useState<string | null>(null);

  const promptInputRef = useRef<HTMLInputElement>(null);
  const editToggleRef = useRef<HTMLButtonElement>(null);
  const playerRef = useRef<HTMLElement>(null);
  const uploadSeqRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isApp = view === APP_EPISODE.id;
  const selectedEpisode: SeriesEpisode =
    SERIES_EPISODES.find((episode) => episode.id === view) ?? SERIES_EPISODES[0];

  const trimmedQuery = query.trim();
  const results = useMemo(() => filterSeriesEpisodes(query), [query]);
  const statusText = searchStatusText(trimmedQuery, results.length);
  const seenCount = SERIES_EPISODES.filter((episode) => hasSeenEpisode(episode.id)).length;
  const appSeen = hasSeenGameAnimation();
  const conceptSeen = hasSeenEpisode(selectedEpisode.id);

  // progress 变化导致当前选中的概念集变锁定：回退第 1 集（正常流程不会出现），不写已看。
  useEffect(() => {
    if (view === APP_EPISODE.id) return;
    const current = SERIES_EPISODES.find((episode) => episode.id === view);
    if (current && current.order > unlockedCount) {
      setView(SERIES_EPISODES[0].id);
    }
  }, [unlockedCount, view]);

  const preview = useMemo(
    () =>
      compileScenario({
        prompt: draft.prompt,
        answer: draft.answer,
        image: draft.image,
        imageName: draft.imageName.trim() || undefined,
        patchLabels: draft.patchLabels,
      }),
    [draft],
  );
  const editorErrors = useMemo(
    () => [
      ...(imageError ? [imageError] : []),
      ...(preview.ok ? [] : preview.errors),
    ],
    [imageError, preview],
  );
  const promptChars = Array.from(draft.prompt.trim()).length;
  const answerChars = Array.from(draft.answer.trim()).length;
  const promptTokens = preview.ok ? preview.data.textTokens.length : null;
  const answerTokens = preview.ok ? preview.data.outputTokens.length : null;
  const hasErrors = editorErrors.length > 0 || !preview.ok;

  useEffect(() => {
    if (editorOpen) promptInputRef.current?.focus();
  }, [editorOpen]);

  function refreshSeen(): void {
    setSeenVersion((version) => version + 1);
  }

  function scrollPlayerIntoView(): void {
    const player = playerRef.current;
    if (player && typeof player.scrollIntoView === 'function') {
      player.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    }
  }

  function closeEditor(restoreFocus = true): void {
    uploadSeqRef.current += 1;
    setEditorOpen(false);
    setImageError(null);
    if (restoreFocus) editToggleRef.current?.focus();
  }

  function handleToggleEditor(): void {
    uploadSeqRef.current += 1;
    setImageError(null);
    if (editorOpen) {
      setEditorOpen(false);
      return;
    }
    setDraft(draftFromScenario(applied.scenario));
    setEditorOpen(true);
  }

  function handlePickPreset(preset: LlmAnimationPreset): void {
    uploadSeqRef.current += 1;
    setApplied((current) => ({
      scenario: preset.scenario,
      rev: current.rev + 1,
      presetId: preset.id,
    }));
    setDraft(draftFromScenario(preset.scenario));
    closeEditor(false);
    setApplyStatus(`已切换到「${preset.label}」演示，正在从头播放。`);
    scrollPlayerIntoView();
  }

  function handleResetImage(): void {
    uploadSeqRef.current += 1;
    const base = draftFromScenario(applied.scenario);
    setDraft((current) => ({
      ...current,
      image: base.image,
      imageName: base.imageName,
      patchLabels: base.patchLabels,
    }));
    setImageError(null);
  }

  function handleApply(): void {
    if (hasErrors) return;
    const prompt = draft.prompt.trim();
    const answer = draft.answer.trim();
    const matched = matchingPreset(draft);
    const scenario: LlmAnimationScenario = matched
      ? matched.scenario
      : {
          id: 'custom',
          prompt,
          answer,
          image: copyImage(draft.image),
          imageName: draft.imageName.trim() || undefined,
          ...(draft.patchLabels && draft.patchLabels.length === 16
            ? { patchLabels: [...draft.patchLabels] }
            : {}),
        };
    uploadSeqRef.current += 1;
    setApplied((current) => ({
      scenario,
      rev: current.rev + 1,
      presetId: matched ? matched.id : null,
    }));
    setEditorOpen(false);
    setImageError(null);
    setApplyStatus(
      matched
        ? `已应用「${matched.label}」演示，正在从头播放。`
        : '已应用自定义演示，正在从头播放。',
    );
    editToggleRef.current?.focus();
    scrollPlayerIntoView();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const seq = uploadSeqRef.current + 1;
    uploadSeqRef.current = seq;
    if (!file.type.startsWith('image/')) {
      setImageError('只支持图片文件（PNG / JPG / WebP / SVG 等）。');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('图片过大：请选择不超过 5MB 的本地图片。');
      return;
    }
    if (typeof FileReader === 'undefined') {
      setImageError('当前环境不支持本地图片读取。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (seq !== uploadSeqRef.current) return;
      const result = reader.result;
      if (typeof result === 'string' && result.startsWith('data:image/')) {
        const display = sanitizeImageName(file.name || '', '上传图片');
        const rawName = file.name?.trim() || '上传图片';
        setDraft((current) => ({
          ...current,
          image: { kind: 'src', src: result, alt: rawName, name: rawName },
          imageName: display,
          patchLabels: undefined,
        }));
        setImageError(null);
      } else {
        setImageError('图片读取失败，请重试。');
      }
    };
    reader.onerror = () => {
      if (seq !== uploadSeqRef.current) return;
      setImageError('图片读取失败，请重试。');
    };
    reader.readAsDataURL(file);
  }

  function handleSelectEpisode(episode: SeriesEpisode): void {
    if (episode.order > unlockedCount) return;
    if (isApp && editorOpen) closeEditor(false);
    setView(episode.id);
    markEpisodeSeen(episode.id);
    refreshSeen();
  }

  function handleSelectApp(): void {
    setView(APP_EPISODE.id);
    markGameAnimationSeen();
    // 从头播放应用篇：递增 rev 让播放器以同一 applied 场景重新挂载。
    setApplied((current) => ({ ...current, rev: current.rev + 1 }));
    refreshSeen();
  }

  function handleConceptEnd(episodeId: SeriesEpisodeId): void {
    markEpisodeSeen(episodeId);
    refreshSeen();
  }

  function handleAppEnd(): void {
    markGameAnimationSeen();
    refreshSeen();
  }

  function handleClearSearch(): void {
    setQuery('');
    searchInputRef.current?.focus();
  }

  return (
    <main className="llm-anim-screen llm-anim-series" data-testid="llm-animation-screen">
      <header className="llm-anim-screen__bar llm-anim-series__bar">
        <button
          type="button"
          className="btn btn--ghost llm-anim-screen__back"
          data-testid="llm-anim-back"
          onClick={onBack}
        >
          ← {backLabel}
        </button>
        <div className="llm-anim-screen__heading">
          <p className="mono-label llm-anim-screen__kicker">{SERIES_META.kicker}</p>
          <h1 className="llm-anim-screen__title">{SERIES_META.title}</h1>
          <p className="llm-anim-series__subtitle">{SERIES_META.subtitle}</p>
        </div>
        <p className="mono-label llm-anim-series__progress" data-testid="series-progress">
          已解锁 {unlockedCount} / 7 · 已看 {seenCount} / 7
        </p>
      </header>

      <section className="llm-anim-series__search" aria-label="搜索与过滤剧集">
        <div className="llm-anim-series__search-row">
          <label className="llm-anim-series__search-label" htmlFor={searchId}>
            搜索剧集
          </label>
          <input
            ref={searchInputRef}
            id={searchId}
            className="llm-anim-series__search-input"
            data-testid="series-search"
            type="search"
            value={query}
            placeholder="搜索概念：注意力 / Transformer / KV Cache"
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
          />
          {query.length > 0 ? (
            <button
              type="button"
              className="btn llm-anim-series__search-clear"
              data-testid="series-search-clear"
              aria-label="清除搜索"
              onClick={handleClearSearch}
            >
              清除搜索
            </button>
          ) : null}
        </div>
        <p
          className="mono-label llm-anim-series__search-status"
          role="status"
          aria-live="polite"
          data-testid="series-search-status"
        >
          {statusText}
        </p>
      </section>

      <section className="llm-anim-series__catalog" aria-label="剧集目录">
        <div className="llm-anim-series__episodes" role="group" aria-label="选择剧集">
          {results.length === 0 ? (
            <p className="llm-anim-series__empty" data-testid="series-search-empty">
              没有匹配「{trimmedQuery}」的剧集，试试「注意力」「位置」「KV Cache」。
            </p>
          ) : (
            results.map((episode) => {
              const unlocked = episode.order <= unlockedCount;
              const seen = unlocked && hasSeenEpisode(episode.id);
              const state = unlocked ? (seen ? 'seen' : 'unseen') : 'locked';
              const hint = unlockHint(episode);
              return (
                <button
                  key={episode.id}
                  type="button"
                  className="llm-anim-series__episode"
                  data-testid={`series-episode-${episode.id}`}
                  data-state={state}
                  aria-current={view === episode.id ? 'true' : undefined}
                  disabled={!unlocked}
                  onClick={() => handleSelectEpisode(episode)}
                >
                  <span className="llm-anim-series__episode-num" aria-hidden="true">
                    {pad2(episode.order)}
                  </span>
                  <span className="llm-anim-series__episode-short">{episode.short}</span>
                  <span className="llm-anim-series__episode-meta">{episode.duration} 秒</span>
                  <span className="llm-anim-series__episode-status">
                    {state === 'locked' ? '锁定' : seen ? '已看' : '未看'}
                  </span>
                  {state === 'locked' && hint ? (
                    <span className="llm-anim-series__episode-hint">锁定 · {hint}</span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </section>

      <section className="llm-anim-series__app" aria-label="应用篇">
        <p className="mono-label llm-anim-series__app-label">应用篇 · 不计入 7 集进度</p>
        <button
          type="button"
          className="llm-anim-series__app-entry"
          data-testid="series-app-entry"
          data-state={appSeen ? 'seen' : 'unseen'}
          aria-current={isApp ? 'true' : undefined}
          onClick={handleSelectApp}
        >
          <span className="llm-anim-series__app-title">{APP_EPISODE.label}</span>
          <span className="llm-anim-series__app-desc">
            {APP_EPISODE.title} · 7 幕 · 108 秒
          </span>
          <span className="llm-anim-series__app-status">{appSeen ? '已看' : '未看'}</span>
        </button>
      </section>

      {isApp ? (
        <section className="llm-anim-series__detail" aria-label="当前剧集">
          <div className="llm-anim-series__detail-head">
            <div className="llm-anim-series__detail-info">
              <h2 className="llm-anim-series__detail-title">应用篇：{APP_EPISODE.title}</h2>
              <p className="llm-anim-series__detail-meta mono-label">
                <span>应用篇</span>
                <span>7 幕</span>
                <span>{appSeen ? '已看' : '未看'}</span>
              </p>
            </div>
            <div className="llm-anim-screen__actions" role="group" aria-label="演示场景与编辑">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="btn llm-anim-screen__preset"
                  data-testid={`llm-anim-preset-${preset.id}`}
                  aria-pressed={applied.presetId === preset.id}
                  onClick={() => handlePickPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}
              <button
                ref={editToggleRef}
                type="button"
                className="btn btn--primary llm-anim-screen__edit-toggle"
                data-testid="llm-anim-edit-toggle"
                aria-expanded={editorOpen}
                aria-controls={editorId}
                onClick={handleToggleEditor}
              >
                {editorOpen ? '收起编辑' : '编辑文案与图片'}
              </button>
            </div>
          </div>

          {applyStatus ? (
            <p className="llm-anim-screen__status" role="status" data-testid="llm-anim-apply-status">
              {applyStatus}
            </p>
          ) : null}

          {editorOpen ? (
            <section
              id={editorId}
              className="llm-anim-screen__editor"
              data-testid="llm-anim-editor"
              aria-label="编辑演示文案与图片"
            >
              <div className="llm-anim-screen__field">
                <label className="llm-anim-screen__label" htmlFor={promptId}>
                  <span>用户提问</span>
                  <span
                    id={promptCounterId}
                    className="llm-anim-screen__counter"
                    data-testid="llm-anim-prompt-counter"
                  >
                    {promptChars}/14 字{promptTokens !== null ? ` · ${promptTokens}/11 token` : ''}
                  </span>
                </label>
                <input
                  ref={promptInputRef}
                  id={promptId}
                  className="llm-anim-screen__input"
                  data-testid="llm-anim-prompt-input"
                  type="text"
                  value={draft.prompt}
                  placeholder="例如：这张图里有什么？光从哪里来？"
                  autoComplete="off"
                  aria-invalid={hasErrors ? true : undefined}
                  aria-describedby={`${promptCounterId}${hasErrors ? ` ${errorId}` : ''}`}
                  onChange={(event) => {
                    const value = event.target.value.replace(/[\r\n]+/g, '');
                    setDraft((current) => ({ ...current, prompt: value }));
                  }}
                />
              </div>

              <div className="llm-anim-screen__field">
                <label className="llm-anim-screen__label" htmlFor={answerId}>
                  <span>模型回答</span>
                  <span
                    id={answerCounterId}
                    className="llm-anim-screen__counter"
                    data-testid="llm-anim-answer-counter"
                  >
                    {answerChars}/24 字{answerTokens !== null ? ` · ${answerTokens}/12 token` : ''}
                  </span>
                </label>
                <input
                  id={answerId}
                  className="llm-anim-screen__input"
                  data-testid="llm-anim-answer-input"
                  type="text"
                  value={draft.answer}
                  placeholder="例如：一只橘猫趴在窗台上。"
                  autoComplete="off"
                  aria-invalid={hasErrors ? true : undefined}
                  aria-describedby={`${answerCounterId}${hasErrors ? ` ${errorId}` : ''}`}
                  onChange={(event) => {
                    const value = event.target.value.replace(/[\r\n]+/g, '');
                    setDraft((current) => ({ ...current, answer: value }));
                  }}
                />
              </div>

              <div className="llm-anim-screen__field">
                <label className="llm-anim-screen__label" htmlFor={imageId}>
                  <span>演示图片</span>
                  <span className="llm-anim-screen__counter">本地读取 · 不上传</span>
                </label>
                <input
                  id={imageId}
                  className="llm-anim-screen__file"
                  data-testid="llm-anim-image-input"
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                />
                <div className="llm-anim-screen__image-current" data-testid="llm-anim-image-preview">
                  {draft.image.kind === 'src' ? (
                    <img className="llm-anim-screen__image-thumb" src={draft.image.src} alt="" />
                  ) : (
                    <span className="llm-anim-screen__image-placeholder" aria-hidden="true">
                      程序绘制
                    </span>
                  )}
                  <span>
                    当前图片：
                    <strong data-testid="llm-anim-image-name">{draft.imageName}</strong>
                  </span>
                </div>
              </div>

              {hasErrors ? (
                <div
                  id={errorId}
                  className="llm-anim-screen__errors"
                  role="alert"
                  data-testid="llm-anim-editor-errors"
                >
                  {editorErrors.map((error) => (
                    <span key={error}>{error}</span>
                  ))}
                </div>
              ) : null}

              <div className="llm-anim-screen__editor-actions">
                <button
                  type="button"
                  className="btn btn--primary"
                  data-testid="llm-anim-apply"
                  disabled={hasErrors}
                  onClick={handleApply}
                >
                  生成并播放
                </button>
                <button
                  type="button"
                  className="btn"
                  data-testid="llm-anim-cancel"
                  onClick={() => closeEditor()}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  data-testid="llm-anim-reset-image"
                  onClick={handleResetImage}
                >
                  恢复当前演示图片
                </button>
                <span className="llm-anim-screen__counter">
                  提问 1–14 字；回答 ≤24 字且 ≤12 个 token；仅使用本地图片，不会上传网络（≤5MB）
                </span>
              </div>
            </section>
          ) : null}

          <section
            ref={playerRef}
            className="llm-anim-screen__player llm-anim-series__player"
            aria-label="多模态推理动画"
          >
            <LlmProcessAnimation
              key={`app-${applied.rev}`}
              scenario={applied.scenario}
              autoplay
              reduced={reduced}
              showHeader={false}
              headingLevel={3}
              onEnd={handleAppEnd}
            />
          </section>
        </section>
      ) : (
        <section className="llm-anim-series__detail" aria-label="当前剧集">
          <div className="llm-anim-series__detail-head">
            <div className="llm-anim-series__detail-info">
              <h2 className="llm-anim-series__detail-title">{selectedEpisode.title}</h2>
              <p className="llm-anim-series__detail-meta mono-label" data-testid="series-detail-meta">
                <span>概念 {pad2(selectedEpisode.order)} / 07</span>
                <span>{selectedEpisode.conceptTag}</span>
                <span>{selectedEpisode.duration} 秒</span>
                <span>{selectedEpisode.scenes.length} 幕</span>
                <span>{conceptSeen ? '已看' : '未看'}</span>
              </p>
              <p className="llm-anim-series__tagline">{selectedEpisode.tagline}</p>
              <p className="mono-label llm-anim-series__fixed-note">系列固定内容（无编辑/上传）</p>
            </div>
          </div>
          <section
            ref={playerRef}
            className="llm-anim-screen__player llm-anim-series__player"
            aria-label="概念短片播放器"
          >
            <ConceptEpisodePlayer
              key={selectedEpisode.id}
              episode={selectedEpisode}
              autoplay
              reduced={reduced}
              headingLevel={3}
              onEnd={() => handleConceptEnd(selectedEpisode.id)}
            />
          </section>
        </section>
      )}

      <p className="llm-anim-screen__foot mono-label">
        所有短片均为教学示意，数字不代表真实模型参数；已看标记仅保存在本机浏览器，不写入存档；概念短片为固定内容，不提供编辑/上传。
      </p>
    </main>
  );
}
