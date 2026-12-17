// 场景 A：file:// 打开「全部动画总览页」standalone/all-animations.html（Edge headless + CDP）。
// 覆盖：1600×1000 与 1024×768、9 播放器挂载/全部播放暂停/逐个播放暂停、概念卡时长与场景数、
// 场景/分幕数据、键盘隔离、reduced、无外链/无网络、0 console error/异常/bad response。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchCdp, createResults, check, note, sleep } from './_cdp.mjs';

const ROOT = process.cwd();
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'graphical-animation-redesign', 'qa');
const HTML = path.join(ROOT, 'standalone', 'all-animations.html');
const URL_FILE = pathToFileURL(HTML).href;
const PORT = 9437;

const EPISODES = [
  {
    id: 'attention',
    title: '注意力机制：模型如何“看重点”',
    duration: 53,
    scenes: ['tokens-qkv', 'qk-scores', 'softmax-weights', 'weighted-sum', 'uniform-vs-attention', 'attention-formula'],
    firstDur: 10,
  },
  {
    id: 'self-attention',
    title: '自注意力与多头注意力：词与词互相打分',
    duration: 53,
    scenes: ['full-connect', 'score-matrix', 'multi-head-split', 'head-outputs', 'parallel-relations', 'summary'],
    firstDur: 9,
  },
  {
    id: 'transformer',
    title: 'Transformer 架构：一层层堆起来的积木',
    duration: 53,
    scenes: ['input-layer', 'transformer-block', 'layer-stack', 'output-head', 'overview', 'wrap-up'],
    firstDur: 9,
  },
  {
    id: 'tokens-embeddings',
    title: '词元与嵌入：文字怎样变成向量',
    duration: 47,
    scenes: ['text-to-tokens', 'embedding-lookup', 'vector-space', 'sequence-matrix', 'wrap-up'],
    firstDur: 10,
  },
  {
    id: 'positional-encoding',
    title: '位置编码：词序从哪里来',
    duration: 46,
    scenes: ['order-lost', 'position-waves', 'add-position', 'order-restored', 'wrap-up'],
    firstDur: 9,
  },
  {
    id: 'ffn-residual-layernorm',
    title: '前馈网络、残差与层归一化：每层的加工与稳定器',
    duration: 52,
    scenes: ['enter-sublayer', 'layernorm-dist', 'ffn-expand', 'residual-merge', 'stability-compare', 'wrap-up'],
    firstDur: 8,
  },
  {
    id: 'kv-cache-generation',
    title: 'KV Cache 与自回归生成：一个词一个词往外蹦',
    duration: 54,
    scenes: ['prefill', 'first-token', 'cache-reuse', 'recompute-vs-cache', 'cache-growth', 'wrap-up'],
    firstDur: 9,
  },
];
const APP_SCENES = ['input', 'tokenize', 'vision', 'fuse', 'prefill', 'decode', 'output'];
const APP_FIRST_DUR = 10;

const results = createResults({
  scenario: 'A-overview-file',
  url: URL_FILE,
  htmlBytes: fs.statSync(HTML).size,
  viewports: ['1600x1000', '1024x768'],
  edge: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  browser: 'Edge headless + CDP',
});

// ---------- 静态扫描（HTML 外链/资源） ----------
{
  const html = fs.readFileSync(HTML, 'utf8');
  const htmlBytes = Buffer.byteLength(html, 'utf8');
  const scan = {
    bytes: htmlBytes,
    scriptSrcTags: (html.match(/<script\b[^>]*\bsrc\s*=/gi) || []).length,
    externalResourceTags: (
      html.match(/<(?:script|link|img|iframe|source|video|audio|object|embed)\b[^>]*\b(?:src|href|data)\s*=\s*["']https?:\/\//gi) || []
    ).length,
    externalAnchorTags: (html.match(/<a\b[^>]*\bhref\s*=\s*["']https?:\/\//gi) || []).length,
    cssUrlHttp: (html.match(/url\(\s*["']?https?:\/\//gi) || []).length,
    cssImportHttp: (html.match(/@import\s+(?:url\()?\s*["']?https?:\/\//gi) || []).length,
    hasRoot: html.includes('<div id="root"></div>'),
    hasInlineStyle: /<style[\s>]/i.test(html),
    hasInlineModuleScript: /<script type="module">/i.test(html),
    httpTextOccurrences: (html.match(/https?:\/\//gi) || []).length,
    // 「第 4 幕 嵌入合流」是应用篇字幕，不属于旧四幕模板；这里只检查旧概念短片规格文案。
    hasOldCopy: /每集\s*30\s*秒|30\s*秒(?:基础)?概念|每集\s*4\s*幕|4\s*幕共享|引入\s*6\s*s|拆解\s*10\s*s/.test(html),
  };
  note(results, 'htmlScan', scan);
  check(results, 'overview-html: 产物存在且为单文件内联（414 KiB 级别，无 script src）', scan.scriptSrcTags === 0 && scan.hasInlineStyle && scan.hasInlineModuleScript && scan.hasRoot);
  check(results, 'overview-html: 无外链资源标签（script/link/img/iframe/source/video/audio）', scan.externalResourceTags === 0 && scan.externalAnchorTags === 0, scan);
  check(results, 'overview-html: CSS 无远程 url()/@import', scan.cssUrlHttp === 0 && scan.cssImportHttp === 0, scan);
  check(results, 'overview-html: 无旧概念短片规格文案（每集 30 秒/每集 4 幕/引入 6s 等）', !scan.hasOldCopy, scan);
}

const h = await launchCdp({ port: PORT, width: 1600, height: 1000, uddPrefix: 'edge-gfx-overview-', qaDir: QA_DIR });
const { send, ev, waitFor, setViewport, setMedia, realClick, clickInRoot, pressKey, shot } = h;

const ROOTS_JS = `Array.from(document.querySelectorAll('.gallery-page .llm-anim')).map((root, i) => {
  const card = root.closest('.gallery-card');
  const tabs = Array.from(root.querySelectorAll('.llm-anim__scene-tab'));
  const play = root.querySelector('.llm-anim__play');
  const speed = root.querySelector('.llm-anim__controls button[aria-label^="播放速度"]');
  const caption = root.querySelector('[data-testid="concept-anim-caption"], [data-testid="llm-anim-caption"]');
  const title = root.querySelector('[data-testid="concept-anim-scene-title"], [data-testid="llm-anim-scene-title"]');
  const time = root.querySelector('.llm-anim__time-readout');
  const meta = card ? card.querySelector('.gallery-card__meta') : null;
  return {
    i,
    kind: root.getAttribute('data-anim-kind'),
    episodeId: root.getAttribute('data-episode-id'),
    sceneId: root.getAttribute('data-scene-id'),
    sceneIndex: root.getAttribute('data-scene-index'),
    t: parseFloat(root.getAttribute('data-t') || 'NaN'),
    playing: root.getAttribute('data-playing'),
    reduced: root.getAttribute('data-reduced'),
    speed: root.getAttribute('data-speed'),
    tabCount: tabs.length,
    tabScenes: tabs.map((t) => t.getAttribute('data-scene')),
    playText: play ? play.textContent.trim() : null,
    playMode: play ? play.getAttribute('data-mode') : null,
    speedText: speed ? speed.textContent.trim() : null,
    caption: caption ? caption.textContent.trim() : null,
    sceneTitle: title ? title.textContent.trim() : null,
    timeText: time ? time.textContent.trim() : null,
    cardGalleryEpisode: card ? card.getAttribute('data-gallery-episode') : null,
    cardGalleryApp: card ? card.getAttribute('data-gallery-app') : null,
    cardMeta: meta ? meta.textContent.replace(/\\s+/g, ' ').trim() : null,
    cardTitle: card ? (card.querySelector('.gallery-card__title')?.textContent || '').trim() : null,
    cardKicker: card ? (card.querySelector('.gallery-card__kicker')?.textContent || '').trim() : null,
    rect: (() => { const b = root.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; })(),
    cardRect: card ? (() => { const b = card.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; })() : null,
    canvas: (() => { const c = root.querySelector('canvas'); return c ? { w: c.width, h: c.height } : null; })(),
  };
})`;

const pageInfo = () =>
  ev(`(() => {
    const docs = Array.from(document.querySelectorAll('.gallery-page .llm-anim'));
    const counts = document.querySelector('.gallery-counts');
    const lead = document.querySelector('.gallery-lead');
    const sectionMeta = document.querySelector('#concept-series .gallery-section__meta');
    return {
      roots: ${ROOTS_JS},
      rootCount: docs.length,
      countsText: counts ? counts.textContent.replace(/\\s+/g, ' ').trim() : null,
      leadText: lead ? lead.textContent.replace(/\\s+/g, ' ').trim() : null,
      sectionMetaText: sectionMeta ? sectionMeta.textContent.replace(/\\s+/g, ' ').trim() : null,
      bodyText: document.body.innerText,
      title: document.title,
      h1: document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : null,
      activeTag: document.activeElement ? document.activeElement.tagName : null,
      activeIsRoot0: document.activeElement === docs[0],
      viewport: { w: window.innerWidth, h: window.innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight },
      perfResources: performance.getEntriesByType('resource').map((e) => e.name),
    };
  })()`);

function themeChecks(states, label, viewportLabel) {
  const epStates = states.roots.slice(0, 7);
  const appStates = states.roots.slice(7);
  check(results, `${label}: 9 个播放器挂载（7 概念 + 2 应用预设）`, states.rootCount === 9 && epStates.length === 7 && appStates.length === 2, { rootCount: states.rootCount });
  check(
    results,
    `${label}: 概念播放器 data-anim-kind=concept / data-episode-id 顺序正确`,
    epStates.every((s, i) => s.kind === 'concept' && s.episodeId === EPISODES[i].id),
    epStates.map((s) => ({ i: s.i, kind: s.kind, id: s.episodeId })),
  );
  check(
    results,
    `${label}: 7 集分幕数、场景 id 与契约 §5 完全一致（首景 data-scene-id 对应）`,
    epStates.every((s, i) => {
      const ep = EPISODES[i];
      return (
        s.tabCount === ep.scenes.length &&
        JSON.stringify(s.tabScenes) === JSON.stringify(ep.scenes) &&
        s.sceneId === ep.scenes[0]
      );
    }),
    epStates.map((s) => ({ id: s.episodeId, tabCount: s.tabCount, tabScenes: s.tabScenes, sceneId: s.sceneId })),
  );
  check(
    results,
    `${label}: 7 张概念卡时长/幕数/标题正确且卡片顺序固定`,
    states.roots.slice(0, 7).every((s, i) => {
      const ep = EPISODES[i];
      return (
        s.cardGalleryEpisode === ep.id &&
        s.cardMeta.includes(`${ep.duration} 秒`) &&
        s.cardMeta.includes(`${ep.scenes.length} 幕`) &&
        s.cardTitle === ep.title
      );
    }),
    states.roots.slice(0, 7).map((s) => ({ id: s.episodeId, meta: s.cardMeta, title: s.cardTitle })),
  );
  check(
    results,
    `${label}: 2 张应用篇卡数据（7 幕/约 108 秒/预设/标题）正确`,
    appStates.length === 2 &&
      appStates[0].cardGalleryApp === 'lighthouse' &&
      appStates[1].cardGalleryApp === 'cat' &&
      appStates.every(
        (s, i) =>
          s.tabCount === 7 &&
          JSON.stringify(s.tabScenes) === JSON.stringify(APP_SCENES) &&
          s.sceneId === 'input' &&
          s.cardMeta.includes('7 幕') &&
          s.cardMeta.includes('约 108 秒') &&
          s.cardMeta.includes(i === 0 ? '预设：月夜灯塔' : '预设：橘猫窗台'),
      ),
    appStates.map((s) => ({ app: s.cardGalleryApp, meta: s.cardMeta, tabs: s.tabScenes, sceneId: s.sceneId })),
  );
  check(
    results,
    `${label}: 头部/分区文案由数据推导（每集 46–54 秒 · 5–6 幕、共 9 个动画）`,
    states.leadText.includes('每集 46–54 秒 · 5–6 幕') &&
      states.leadText.includes('7 集') &&
      states.countsText.includes('共 9 个动画') &&
      states.sectionMetaText.includes('每集 46–54 秒 · 5–6 幕') &&
      states.title.includes('推理动画总览') &&
      states.h1 === '推理动画总览',
    { lead: states.leadText, counts: states.countsText, sectionMeta: states.sectionMetaText, title: states.title, h1: states.h1 },
  );
  check(
    results,
    `${label}: 无旧规格残留（30 秒 / 4 幕 / 每集 30）`,
    !/30\s*秒|4\s*幕|每集\s*30/.test(states.bodyText),
    states.bodyText.match(/.{0,30}(?:30\s*秒|4\s*幕|每集\s*30).{0,30}/)?.[0] || null,
  );
  check(
    results,
    `${label}: 播放器含字幕条/场景标题/时间读数且非空（${viewportLabel}）`,
    states.roots.every((s) => s.caption && s.caption.length > 0 && s.sceneTitle && s.timeText && s.tabCount >= 5),
    states.roots.map((s) => ({ i: s.i, caption: s.caption && s.caption.slice(0, 30), sceneTitle: s.sceneTitle, time: s.timeText })),
  );
}

const externalReqs = () => h.events.requests.filter((u) => !/^(file:|data:|about:|blob:)/i.test(u));

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await setMedia('no-preference');
  await setViewport(1600, 1000);
  await send('Page.navigate', { url: URL_FILE });
  await waitFor(`document.querySelectorAll('.gallery-page .llm-anim').length === 9`, 15000, 'overview 9 players');
  await sleep(900);

  // ===== 1600×1000 初始态 =====
  let states = await pageInfo();
  themeChecks(states, 'overview-1600', '1600x1000');
  note(results, 'overview1600Initial', {
    countsText: states.countsText,
    leadText: states.leadText,
    cards: states.roots.map((s) => ({ i: s.i, id: s.episodeId || s.cardGalleryApp, meta: s.cardMeta, sceneId: s.sceneId, t: s.t, playing: s.playing, canvas: s.canvas })),
    perfResources: states.perfResources,
    bodyScroll: states.viewport,
  });
  check(
    results,
    'overview-1600: 默认全部暂停（9 个 data-playing=false）',
    states.roots.every((s) => s.playing === 'false'),
    states.roots.map((s) => ({ i: s.i, playing: s.playing, mode: s.playMode, playText: s.playText })),
  );
  check(
    results,
    'overview-1600: file:// 无任何 http(s) 资源请求 / 性能资源仅 file/data',
    externalReqs().length === 0 && states.perfResources.filter((u) => !/^(file:|data:|blob:)/i.test(u)).length === 0,
    { external: externalReqs(), perf: states.perfResources },
  );

  await shot('overview-1600x1000-top');
  await shot('overview-1600x1000-full', { fullPage: true });
  await shot('overview-1600x1000-concept-lower', { scrollSelector: '[data-gallery-episode="positional-encoding"]' });
  await shot('overview-1600x1000-app', { scrollSelector: '#application-series' });

  // ===== 全部播放 / 全部暂停 =====
  await realClick('[data-gallery="play-all"]', { after: 250 });
  await sleep(750);
  const playAll1 = await ev(ROOTS_JS);
  await sleep(550);
  const playAll2 = await ev(ROOTS_JS);
  check(
    results,
    'overview: 「全部播放」后 9 个播放器 data-playing=true',
    playAll1.length === 9 && playAll1.every((s) => s.playing === 'true'),
    playAll1.map((s) => ({ i: s.i, playing: s.playing })),
  );
  check(
    results,
    'overview: 「全部播放」后 9 个播放器时间读数均在推进',
    playAll2.every((s, i) => Number.isFinite(s.t) && Number.isFinite(playAll1[i].t) && s.t > playAll1[i].t),
    playAll2.map((s, i) => ({ i: s.i, t1: playAll1[i].t, t2: s.t })),
  );
  await shot('overview-1600x1000-playing', { scrollTo: 0 });
  await realClick('[data-gallery="pause-all"]', { after: 250 });
  await sleep(350);
  const pauseAll1 = await ev(ROOTS_JS);
  await sleep(400);
  const pauseAll2 = await ev(ROOTS_JS);
  check(
    results,
    'overview: 「全部暂停」后 9 个播放器 data-playing=false 且时间冻结',
    pauseAll1.every((s) => s.playing === 'false') &&
      pauseAll2.every((s, i) => s.playing === 'false' && s.t === pauseAll1[i].t),
    pauseAll1.map((s, i) => ({ i: s.i, playing: s.playing, t1: s.t, t2: pauseAll2[i].t })),
  );

  // ===== 逐个播放器点击播放 / 暂停 =====
  const individual = [];
  let individualOk = true;
  for (let i = 0; i < 9; i += 1) {
    const before = await ev(`${ROOTS_JS}[${i}]`);
    await clickInRoot('.gallery-page .llm-anim', i, '.llm-anim__play', { after: 220 });
    await sleep(450);
    const playing = await ev(`${ROOTS_JS}[${i}]`);
    await clickInRoot('.gallery-page .llm-anim', i, '.llm-anim__play', { after: 220 });
    await sleep(220);
    const paused = await ev(`${ROOTS_JS}[${i}]`);
    const ok =
      playing.playing === 'true' &&
      playing.t > before.t - 1e-6 &&
      (playing.t > before.t || playing.sceneId !== before.sceneId) &&
      paused.playing === 'false';
    if (!ok) individualOk = false;
    individual.push({
      i,
      kind: playing.kind || 'app',
      id: playing.episodeId || playing.cardGalleryApp,
      beforeT: before.t,
      playingT: playing.t,
      playing: playing.playing,
      paused: paused.playing,
      ok,
    });
  }
  note(results, 'individualPlayPause', individual);
  check(results, 'overview: 9 个播放器逐个点击播放/暂停均生效（DOM 状态变化）', individualOk, individual);

  // ===== 键盘隔离 =====
  await clickInRoot('.gallery-page .llm-anim', 0, '.llm-anim__stage-frame', { after: 250 });
  const focus0 = await ev(`({ activeIsRoot0: document.activeElement === document.querySelectorAll('.gallery-page .llm-anim')[0], tag: document.activeElement && document.activeElement.tagName })`);
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(300);
  const afterSpace1 = await ev(ROOTS_JS);
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(250);
  const afterSpace2 = await ev(ROOTS_JS);
  check(
    results,
    'overview 键盘: 点击/聚焦第 1 个播放器后 Space 只切换该播放器播放/暂停',
    focus0.activeIsRoot0 &&
      afterSpace1[0].playing === 'true' &&
      afterSpace1.slice(1).every((s) => s.playing === 'false') &&
      afterSpace2[0].playing === 'false',
    { focus0, s1: afterSpace1.map((s) => s.playing), s2: afterSpace2.map((s) => s.playing) },
  );
  await pressKey('ArrowRight', 'ArrowRight', 39, undefined, 250);
  const afterRight = await ev(ROOTS_JS);
  check(
    results,
    'overview 键盘: → 只让第 1 个播放器进入第 2 幕（qk-scores），其余不变',
    afterRight[0].sceneId === 'qk-scores' &&
      afterRight.slice(1).every((s, i) => s.sceneId === afterSpace2[i + 1].sceneId),
    afterRight.map((s) => ({ i: s.i, sceneId: s.sceneId })),
  );
  await pressKey('ArrowLeft', 'ArrowLeft', 37, undefined, 250);
  const afterLeft = await ev(ROOTS_JS);
  check(results, 'overview 键盘: ← 回到第 1 幕（tokens-qkv）', afterLeft[0].sceneId === 'tokens-qkv', afterLeft[0].sceneId);
  await pressKey('r', 'KeyR', 82, 'r', 250);
  const afterR = await ev(ROOTS_JS);
  check(
    results,
    'overview 键盘: R 从第 1 幕重播并播放',
    afterR[0].sceneId === 'tokens-qkv' && afterR[0].playing === 'true' && afterR[0].t < 1.5,
    { sceneId: afterR[0].sceneId, playing: afterR[0].playing, t: afterR[0].t },
  );
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(200);
  await ev(`(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return true; })()`);
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(300);
  const afterBodySpace = await ev(ROOTS_JS);
  check(
    results,
    'overview 键盘: body 焦点下 Space 被页面守卫拦截，不切换任何播放器',
    afterBodySpace.every((s) => s.playing === 'false'),
    afterBodySpace.map((s) => ({ i: s.i, playing: s.playing })),
  );

  // ===== overview reduced =====
  await setMedia('reduce');
  await send('Page.navigate', { url: URL_FILE });
  await waitFor(`document.querySelectorAll('.gallery-page .llm-anim').length === 9`, 15000, 'overview reduced 9');
  await sleep(800);
  const reducedStates = await ev(ROOTS_JS);
  const redExpect = [
    ...EPISODES.map((e) => e.firstDur),
    APP_FIRST_DUR,
    APP_FIRST_DUR,
  ];
  check(
    results,
    'overview reduced: 9 个播放器初始静帧（reduced=true / playing=false / 按钮「播放动效」/ t=首幕时长）',
    reducedStates.every(
      (s, i) =>
        s.reduced === 'true' &&
        s.playing === 'false' &&
        s.playText === '播放动效' &&
        Math.abs(s.t - redExpect[i]) < 0.05,
    ),
    reducedStates.map((s, i) => ({ i: s.i, reduced: s.reduced, playing: s.playing, playText: s.playText, t: s.t, expect: redExpect[i] })),
  );
  await shot('overview-1600x1000-reduced', { scrollTo: 0 });
  await clickInRoot('.gallery-page .llm-anim', 0, '.llm-anim__play', { after: 500 });
  const reducedOptIn = await ev(`${ROOTS_JS}[0]`);
  check(
    results,
    'overview reduced: 点击「播放动效」后仅该播放器退出 reduced 并播放',
    reducedOptIn.reduced === 'false' && reducedOptIn.playing === 'true' && reducedOptIn.sceneId !== 'tokens-qkv',
    { reduced: reducedOptIn.reduced, playing: reducedOptIn.playing, sceneId: reducedOptIn.sceneId, t: reducedOptIn.t },
  );
  await setMedia('no-preference');

  // ===== 1024×768 =====
  await setViewport(1024, 768);
  await send('Page.navigate', { url: URL_FILE });
  await waitFor(`document.querySelectorAll('.gallery-page .llm-anim').length === 9`, 15000, 'overview 1024 9');
  await sleep(900);
  const states1024 = await pageInfo();
  themeChecks(states1024, 'overview-1024', '1024x768');
  check(
    results,
    'overview-1024: 无横向溢出，9 个播放器均在视口宽度内且尺寸 > 0',
    states1024.viewport.scrollW <= states1024.viewport.w + 1 &&
      states1024.roots.every((s) => s.rect.w > 0 && s.rect.h > 0 && s.rect.x >= -1 && s.rect.x + s.rect.w <= states1024.viewport.w + 1),
    { viewport: states1024.viewport, rects: states1024.roots.map((s) => s.rect) },
  );
  note(results, 'overview1024', {
    viewport: states1024.viewport,
    roots: states1024.roots.map((s) => ({ i: s.i, id: s.episodeId || s.cardGalleryApp, rect: s.rect, cardRect: s.cardRect, canvas: s.canvas })),
  });
  await shot('overview-1024x768-top');
  await shot('overview-1024x768-full', { fullPage: true });
  await shot('overview-1024x768-app', { scrollSelector: '#application-series' });
  await realClick('[data-gallery="play-all"]', { after: 250 });
  await sleep(800);
  const playAll1024a = await ev(ROOTS_JS);
  await sleep(500);
  const playAll1024b = await ev(ROOTS_JS);
  check(
    results,
    'overview-1024: 「全部播放」9 个播放器播放并推进',
    playAll1024a.every((s) => s.playing === 'true') &&
      playAll1024b.every((s, i) => s.t > playAll1024a[i].t),
    playAll1024b.map((s, i) => ({ i: s.i, playing: s.playing, t1: playAll1024a[i].t, t2: s.t })),
  );
  await realClick('[data-gallery="pause-all"]', { after: 250 });
  await sleep(300);
  const pauseAll1024 = await ev(ROOTS_JS);
  check(results, 'overview-1024: 「全部暂停」9 个播放器暂停', pauseAll1024.every((s) => s.playing === 'false'), pauseAll1024.map((s) => s.playing));
  let ok1024 = true;
  for (const idx of [0, 6, 7, 8]) {
    await clickInRoot('.gallery-page .llm-anim', idx, '.llm-anim__play', { after: 220 });
    await sleep(400);
    const p = await ev(`${ROOTS_JS}[${idx}]`);
    await clickInRoot('.gallery-page .llm-anim', idx, '.llm-anim__play', { after: 220 });
    await sleep(200);
    const q = await ev(`${ROOTS_JS}[${idx}]`);
    if (p.playing !== 'true' || q.playing !== 'false') ok1024 = false;
  }
  check(results, 'overview-1024: 概念首/末集与应用篇两个预设逐个播放/暂停生效', ok1024);

  // ===== 事件/请求收口 =====
  await sleep(300);
  const allRequests = h.events.requests.slice();
  const nonFile = allRequests.filter((u) => !/^(file:|data:|about:|blob:)/i.test(u));
  note(results, 'eventLog', {
    requests: allRequests,
    webSockets: h.events.webSockets,
    consoleErrors: h.events.consoleErrors,
    consoleWarnings: h.events.consoleWarnings,
    exceptions: h.events.exceptions,
    logErrors: h.events.logErrors,
    badResponses: h.events.badResponses,
  });
  check(results, 'overview events: 0 console error', h.events.consoleErrors.length === 0, h.events.consoleErrors);
  check(results, 'overview events: 0 未捕获异常', h.events.exceptions.length === 0, h.events.exceptions);
  check(results, 'overview events: 0 Log error 条目', h.events.logErrors.length === 0, h.events.logErrors);
  check(results, 'overview events: 0 失败响应（4xx/5xx）', h.events.badResponses.length === 0, h.events.badResponses);
  check(results, 'overview events: 0 http(s) 外部请求（含全部阶段）', nonFile.length === 0, nonFile);
  check(results, 'overview events: 无 WebSocket 连接', h.events.webSockets.length === 0, h.events.webSockets);
} catch (err) {
  check(results, 'overview scenario: 未捕获脚本错误', false, String((err && err.stack) || err).slice(0, 1200));
  note(results, 'eventLogOnError', {
    requests: h.events.requests,
    consoleErrors: h.events.consoleErrors,
    exceptions: h.events.exceptions,
    logErrors: h.events.logErrors,
  });
} finally {
  results.meta.screenshots = h.screenshots.slice();
  results.meta.finishedAt = new Date().toISOString();
  results.meta.events = {
    consoleErrors: h.events.consoleErrors,
    consoleWarnings: h.events.consoleWarnings,
    exceptions: h.events.exceptions,
    logErrors: h.events.logErrors,
    badResponses: h.events.badResponses,
    requests: h.events.requests,
    webSockets: h.events.webSockets,
  };
  fs.writeFileSync(
    path.join(QA_DIR, 'qa-overview-results.json'),
    JSON.stringify(results, null, 2),
    'utf8',
  );
  const failed = results.meta.checks.filter((c) => !c.pass);
  console.log(`OVERVIEW DONE checks=${results.meta.checks.length} failed=${failed.length} shots=${h.screenshots.length}`);
  await h.close();
  process.exitCode = failed.length === 0 ? 0 : 1;
}
