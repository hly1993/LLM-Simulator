// 场景 B/C/D：游戏内系列主页、逐集概念短片、游戏内浮层、应用篇动态回归（Edge headless + CDP）。
// 覆盖：逐集 5–6 幕机制帧/字幕/速度/重播/键盘/reduced、系列页目录与搜索、浮层自动/手动/预设/关闭写已看/
// 焦点/搜索隔离、应用篇预设/编辑/上传校验/动态时长与 KV 读数/取消/恢复、1024×768、0 console error/异常/外部请求。
import fs from 'node:fs';
import path from 'node:path';
import { launchCdp, createResults, check, note, sleep } from './_cdp.mjs';

const ROOT = process.cwd();
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'graphical-animation-redesign', 'qa');
const FIX = path.join(ROOT, '.superpowers', 'sdd', 'graphical-animation-redesign', 'qa-tools', 'fixtures');
const BASE = 'http://127.0.0.1:5197/';
const PORT = 9438;
const SAVE_KEY = 'llm-agent-sim/save';
const OLD_KEY = 'llm-agent-sim/game-animation-seen';
const SEEN_PREFIX = 'llm-agent-sim/animation-series-seen/';
const LEVELS = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6'];

const EPISODES = [
  {
    id: 'attention',
    order: 1,
    title: '注意力机制：模型如何“看重点”',
    short: '注意力',
    duration: 53,
    scenes: ['tokens-qkv', 'qk-scores', 'softmax-weights', 'weighted-sum', 'uniform-vs-attention', 'attention-formula'],
    sceneTitles: ['词元与 Q/K/V', 'Q 与 K 打分', 'softmax 权重', 'V 的加权汇合', '平均 vs 重点', '动作公式'],
    sceneDurs: [10, 9, 10, 9, 8, 7],
  },
  {
    id: 'self-attention',
    order: 2,
    title: '自注意力与多头注意力：词与词互相打分',
    short: '自注意力',
    duration: 53,
    scenes: ['full-connect', 'score-matrix', 'multi-head-split', 'head-outputs', 'parallel-relations', 'summary'],
    sceneTitles: ['全连接', '矩阵', '拆分多头', '每头的输出', '并行看关系', '小结'],
    sceneDurs: [9, 9, 10, 9, 9, 7],
  },
  {
    id: 'transformer',
    order: 3,
    title: 'Transformer 架构：一层层堆起来的积木',
    short: 'Transformer',
    duration: 53,
    scenes: ['input-layer', 'transformer-block', 'layer-stack', 'output-head', 'overview', 'wrap-up'],
    sceneTitles: ['输入层', '一个 Block', '堆叠', '输出头', '全景', '收束'],
    sceneDurs: [9, 10, 9, 9, 9, 7],
  },
  {
    id: 'tokens-embeddings',
    order: 4,
    title: '词元与嵌入：文字怎样变成向量',
    short: '词元与嵌入',
    duration: 47,
    scenes: ['text-to-tokens', 'embedding-lookup', 'vector-space', 'sequence-matrix', 'wrap-up'],
    sceneTitles: ['从文字到词元', '查嵌入表', '向量空间', '序列矩阵', '收束'],
    sceneDurs: [10, 10, 10, 9, 8],
  },
  {
    id: 'positional-encoding',
    order: 5,
    title: '位置编码：词序从哪里来',
    short: '位置编码',
    duration: 46,
    scenes: ['order-lost', 'position-waves', 'add-position', 'order-restored', 'wrap-up'],
    sceneTitles: ['顺序丢失', '位置波', '加到词元上', '顺序恢复', '收束'],
    sceneDurs: [9, 10, 10, 10, 7],
  },
  {
    id: 'ffn-residual-layernorm',
    order: 6,
    title: '前馈网络、残差与层归一化：每层的加工与稳定器',
    short: '前馈与残差',
    duration: 52,
    scenes: ['enter-sublayer', 'layernorm-dist', 'ffn-expand', 'residual-merge', 'stability-compare', 'wrap-up'],
    sceneTitles: ['进入子层', 'LayerNorm', 'FFN 展宽收缩', '残差汇合', '有无稳定器', '收束'],
    sceneDurs: [8, 10, 9, 9, 9, 7],
  },
  {
    id: 'kv-cache-generation',
    order: 7,
    title: 'KV Cache 与自回归生成：一个词一个词往外蹦',
    short: 'KV Cache',
    duration: 54,
    scenes: ['prefill', 'first-token', 'cache-reuse', 'recompute-vs-cache', 'cache-growth', 'wrap-up'],
    sceneTitles: ['预填充', '生成第一个新 token', '循环与缓存复用', '重算 vs 缓存', '缓存增长', '收束'],
    sceneDurs: [9, 10, 10, 10, 9, 6],
  },
];
const EP_IDS = EPISODES.map((e) => e.id);
const APP_SCENES = ['input', 'tokenize', 'vision', 'fuse', 'prefill', 'decode', 'output'];
const APP_DURS = [10, 14, 16, 12, 18, 24, 14];
const pad2 = (n) => String(n).padStart(2, '0');

const results = createResults({
  scenario: 'B/C/D-game',
  base: BASE,
  viewports: ['1600x1000', '1024x768'],
  edge: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  browser: 'Edge headless + CDP',
});

const READ_ROOT = `(() => {
  const root = document.querySelector('[data-testid="llm-anim"]');
  if (!root) return null;
  const tabs = Array.from(root.querySelectorAll('.llm-anim__scene-tab'));
  const play = root.querySelector('.llm-anim__play');
  const speed = root.querySelector('.llm-anim__controls button[aria-label^="播放速度"]');
  const caption = root.querySelector('[data-testid="concept-anim-caption"], [data-testid="llm-anim-caption"]');
  const title = root.querySelector('[data-testid="concept-anim-scene-title"], [data-testid="llm-anim-scene-title"]');
  const counter = root.querySelector('[data-testid="concept-anim-scene-counter"], [data-testid="llm-anim-scene-counter"]');
  const summary = root.querySelector('[data-testid="concept-anim-summary"], [data-testid="llm-anim-summary"]');
  const time = root.querySelector('.llm-anim__time-readout');
  const hint = root.querySelector('.llm-anim__reduced-hint');
  const canvas = root.querySelector('canvas');
  const rect = root.getBoundingClientRect();
  return {
    kind: root.getAttribute('data-anim-kind'),
    episodeId: root.getAttribute('data-episode-id'),
    sceneId: root.getAttribute('data-scene-id'),
    sceneIndex: root.getAttribute('data-scene-index'),
    t: parseFloat(root.getAttribute('data-t')),
    tRaw: root.getAttribute('data-t'),
    playing: root.getAttribute('data-playing'),
    reduced: root.getAttribute('data-reduced'),
    speed: root.getAttribute('data-speed'),
    pauseHint: root.getAttribute('data-pause-hint'),
    tabCount: tabs.length,
    tabScenes: tabs.map((t) => t.getAttribute('data-scene')),
    tabRects: tabs.map((t) => { const b = t.getBoundingClientRect(); return { x: Math.round(b.x), w: Math.round(b.width), right: Math.round(b.right) }; }),
    playText: play ? play.textContent.trim() : null,
    playMode: play ? play.getAttribute('data-mode') : null,
    playAria: play ? play.getAttribute('aria-label') : null,
    speedText: speed ? speed.textContent.trim() : null,
    speedAria: speed ? speed.getAttribute('aria-label') : null,
    caption: caption ? caption.textContent.trim() : null,
    captionLive: caption ? caption.getAttribute('aria-live') : null,
    sceneTitle: title ? title.textContent.trim() : null,
    counter: counter ? counter.textContent.trim() : null,
    summary: summary ? summary.textContent.trim() : null,
    timeText: time ? time.textContent.trim() : null,
    hint: hint ? { hidden: hint.hidden, text: hint.textContent.trim() } : null,
    canvas: canvas ? { width: canvas.width, height: canvas.height, role: canvas.getAttribute('role'), ariaLabel: canvas.getAttribute('aria-label') } : null,
    rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
  };
})()`;

const READ_PIXELS = `(() => {
  const c = document.querySelector('[data-testid="llm-anim"] canvas');
  if (!c) return null;
  let data;
  try {
    const ctx = c.getContext('2d');
    data = ctx.getImageData(0, 0, c.width, c.height).data;
  } catch (err) {
    return { error: String(err) };
  }
  const w = c.width;
  const h = c.height;
  let total = 0;
  let nonDark = 0;
  let bright = 0;
  const buckets = new Set();
  let hash = 2166136261;
  const stepX = Math.max(4, Math.floor(w / 160));
  const stepY = Math.max(4, Math.floor(h / 90));
  for (let y = 0; y < h; y += stepY) {
    for (let x = 0; x < w; x += stepX) {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      total += 1;
      const mx = Math.max(r, g, b);
      if (mx > 70) nonDark += 1;
      if (mx > 160) bright += 1;
      buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
      hash ^= (r * 3 + g * 5 + b * 7 + x + y * 3) & 0xffff;
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  }
  return {
    w,
    h,
    total,
    nonDarkRatio: +(nonDark / total).toFixed(4),
    brightRatio: +(bright / total).toFixed(4),
    colorBuckets: buckets.size,
    hash: hash >>> 0,
  };
})()`;

function buildSave({ prefs = {} } = {}) {
  const best = {};
  for (const id of LEVELS) {
    best[id] = { total: 30, stars: 1, steps: 4, tokens: 120, at: '2026-12-16T00:00:00.000Z' };
  }
  return {
    version: 3,
    savedAt: '2026-12-16T00:00:00.000Z',
    progress: {
      unlocked: [...LEVELS, 'sandbox'],
      best,
      sandbox: { best: 0, runs: 0 },
      seenIntro: true,
      seenConceptCards: [...LEVELS],
      habit: null,
      habitHistory: [],
      migratedFromV1: false,
    },
    run: null,
    prefs: {
      sound: false,
      reduceMotion: false,
      detailMode: false,
      llmAssist: false,
      quickMode: false,
      ...prefs,
    },
    profile: { tokenWallet: 500, lastSatisfaction: null },
  };
}

const h = await launchCdp({ port: PORT, width: 1600, height: 1000, uddPrefix: 'edge-gfx-game-', qaDir: QA_DIR });
const { send, ev, waitFor, setViewport, setMedia, realClick, pressKey, shot, setInputValue, setFiles } = h;

async function seed({ seen = [], prefs = {}, oldSeen = null } = {}) {
  const originOk = await ev(`location.origin === 'http://127.0.0.1:5197'`).catch(() => false);
  if (!originOk) {
    await send('Page.navigate', { url: BASE });
    await sleep(700);
    await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 20000, 'title before seed');
  }
  const save = buildSave({ prefs });
  await ev(`(() => {
    localStorage.clear();
    localStorage.setItem('llm-agent-sim/intro-seen', '1');
    localStorage.setItem(${JSON.stringify(SAVE_KEY)}, ${JSON.stringify(JSON.stringify(save))});
    for (const id of ${JSON.stringify(seen)}) localStorage.setItem(${JSON.stringify(SEEN_PREFIX)} + id, '1');
    ${oldSeen === null ? '' : `localStorage.setItem(${JSON.stringify(OLD_KEY)}, ${JSON.stringify(String(oldSeen))});`}
  })()`);
  await send('Page.reload', { ignoreCache: true });
  await sleep(550);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 20000, 'title after seed');
  await sleep(350);
}

const seenKeys = () =>
  ev(`(() => {
    const out = { old: localStorage.getItem(${JSON.stringify(OLD_KEY)}) };
    for (const id of ${JSON.stringify(EP_IDS)}) out[id] = localStorage.getItem(${JSON.stringify(SEEN_PREFIX)} + id);
    return out;
  })()`);

async function openSeries() {
  await realClick('[data-testid="open-llm-animation"]', { after: 300 });
  await waitFor(`document.querySelector('[data-testid="llm-animation-screen"]') !== null`, 10000, 'series screen');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]') !== null`, 8000, 'series player');
  await sleep(500);
}

async function enterGame() {
  await realClick('.title__actions .btn--primary', { after: 450 });
  await waitFor(
    `document.querySelector('[data-testid="composer-input"]') !== null || document.querySelector('[data-testid="game-animation-modal"]') !== null`,
    12000,
    'game screen or modal',
  );
  await sleep(650);
}

async function ensurePaused() {
  const st = await ev(READ_ROOT);
  if (st && st.playing === 'true') {
    await realClick('.llm-anim__play', { after: 140 });
    await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing') === 'false'`, 3000, 'ensurePaused');
    await sleep(90);
  }
}

async function setSpeed(target) {
  for (let i = 0; i < 6; i += 1) {
    const st = await ev(READ_ROOT);
    if (st && st.speed === String(target)) return true;
    await realClick('.llm-anim__controls button[aria-label^="播放速度"]', { after: 120 });
  }
  const st = await ev(READ_ROOT);
  return st && st.speed === String(target);
}

function pixelCheck(label, px, minNonDark = 0.012, minBuckets = 5) {
  return (
    px &&
    !px.error &&
    px.nonDarkRatio >= minNonDark &&
    px.colorBuckets >= minBuckets &&
    px.w > 0 &&
    px.h > 0
  );
}

async function scenario(name, fn) {
  console.log('=== SCENARIO ' + name + ' ===');
  try {
    await fn();
  } catch (err) {
    check(results, `scenario:${name}`, false, String((err && err.stack) || err).slice(0, 1600));
    console.error('SCENARIO FAILED ' + name + ': ' + ((err && err.stack) || err));
  }
}

// ============================================================
// 场景 B：系列主页 + 逐集概念短片
// ============================================================
await scenario('series', async () => {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: "try { localStorage.setItem('llm-agent-sim/intro-seen', '1'); } catch (e) {}",
  });
  await setMedia('no-preference');
  await setViewport(1600, 1000);
  await seed({ seen: [] });
  await openSeries();
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing') === 'true'`, 4000, 'ep1 autoplay');
  const saveBefore = await ev(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`);

  const initialDom = await ev(`(() => {
    const buttons = Array.from(document.querySelectorAll('[data-testid^="series-episode-"]'));
    const app = document.querySelector('[data-testid="series-app-entry"]');
    const detailMeta = document.querySelector('[data-testid="series-detail-meta"]');
    const search = document.querySelector('[data-testid="series-search"]');
    return {
      h1: document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : null,
      progress: document.querySelector('[data-testid="series-progress"]').textContent.replace(/\\s+/g, ' ').trim(),
      buttons: buttons.map((b) => ({
        testid: b.getAttribute('data-testid'),
        meta: b.querySelector('.llm-anim-series__episode-meta') ? b.querySelector('.llm-anim-series__episode-meta').textContent.trim() : null,
        short: b.querySelector('.llm-anim-series__episode-short') ? b.querySelector('.llm-anim-series__episode-short').textContent.trim() : null,
        state: b.getAttribute('data-state'),
        disabled: b.disabled,
        current: b.getAttribute('aria-current'),
      })),
      appText: app ? app.textContent.replace(/\\s+/g, ' ').trim() : null,
      appState: app ? app.getAttribute('data-state') : null,
      appCurrent: app ? app.getAttribute('aria-current') : null,
      detailTitle: document.querySelector('.llm-anim-series__detail-title') ? document.querySelector('.llm-anim-series__detail-title').textContent.trim() : null,
      detailMeta: detailMeta ? detailMeta.textContent.replace(/\\s+/g, ' ').trim() : null,
      h2s: Array.from(document.querySelectorAll('h2')).map((x) => x.textContent.trim()),
      fileInputs: document.querySelectorAll('input[type="file"]').length,
      editor: !!document.querySelector('[data-testid="llm-anim-editor"]'),
      searchStatus: document.querySelector('[data-testid="series-search-status"]').textContent.trim(),
      searchType: search ? search.getAttribute('type') : null,
      searchLabel: search && search.labels && search.labels[0] ? search.labels[0].textContent.trim() : null,
    };
  })()`);
  note(results, 'seriesInitialDom', initialDom);
  check(results, 'series: 唯一 h1 为系列标题、进度 已解锁 7 / 7 · 已看 0 / 7', initialDom.h1 === 'LLM 基础概念短片系列' && initialDom.progress === '已解锁 7 / 7 · 已看 0 / 7', initialDom.progress);
  check(
    results,
    'series: 7 集目录顺序/短标签/时长（53/53/53/47/46/52/54 秒）/可点击且未看',
    initialDom.buttons.length === 7 &&
      initialDom.buttons.every((b, i) => {
        const ep = EPISODES[i];
        return (
          b.testid === `series-episode-${ep.id}` &&
          b.meta === `${ep.duration} 秒` &&
          b.short === ep.short &&
          b.state === 'unseen' &&
          b.disabled === false
        );
      }),
    initialDom.buttons,
  );
  check(
    results,
    'series: 应用篇入口独立（7 幕 · 108 秒 / 未看 / 不计入 7 集进度）',
    initialDom.appText.includes('应用篇 · 多模态读图') && initialDom.appText.includes('7 幕 · 108 秒') && initialDom.appState === 'unseen' && initialDom.appCurrent === null,
    { text: initialDom.appText, state: initialDom.appState },
  );
  check(
    results,
    'series: 默认选中第 1 集「注意力机制」，详情显示 53 秒 / 6 幕 / 概念 01 / 07',
    initialDom.detailTitle === EPISODES[0].title &&
      initialDom.detailMeta.includes('概念 01 / 07') &&
      initialDom.detailMeta.includes('53 秒') &&
      initialDom.detailMeta.includes('6 幕') &&
      initialDom.h2s[0] === EPISODES[0].title,
    { title: initialDom.detailTitle, meta: initialDom.detailMeta, h2s: initialDom.h2s },
  );
  check(
    results,
    'series: 概念集无编辑器/上传入口；搜索框 type=search 且默认状态 共 7 集',
    initialDom.fileInputs === 0 && !initialDom.editor && initialDom.searchType === 'search' && initialDom.searchStatus === '共 7 集' && initialDom.searchLabel === '搜索剧集',
    initialDom,
  );

  const root0 = await ev(READ_ROOT);
  const px0 = await ev(READ_PIXELS);
  note(results, 'seriesInitialRoot', { root: root0, pixels: px0 });
  check(
    results,
    'series: 第 1 集播放器 data-anim-kind=concept / episodeId / 6 个分幕 tab 与契约场景 id 一致',
    root0.kind === 'concept' &&
      root0.episodeId === 'attention' &&
      root0.tabCount === 6 &&
      JSON.stringify(root0.tabScenes) === JSON.stringify(EPISODES[0].scenes) &&
      root0.sceneId === 'tokens-qkv' &&
      root0.sceneIndex === '1',
    { kind: root0.kind, episodeId: root0.episodeId, tabs: root0.tabScenes, sceneId: root0.sceneId },
  );
  check(
    results,
    'series: 播放器字幕条 aria-live=polite 非空、场景标题/计数/摘要/画布 role=img 与 aria-label 有效',
    root0.captionLive === 'polite' &&
      root0.caption &&
      root0.caption.length > 5 &&
      root0.sceneTitle === '01 · 词元与 Q/K/V' &&
      root0.counter === '01 / 06' &&
      root0.summary &&
      root0.summary.length > 10 &&
      root0.canvas &&
      root0.canvas.role === 'img' &&
      root0.canvas.ariaLabel.includes('第 1 幕') &&
      root0.canvas.ariaLabel.includes('示意画面'),
    { caption: root0.caption, sceneTitle: root0.sceneTitle, counter: root0.counter, canvas: root0.canvas, captionLive: root0.captionLive },
  );
  check(
    results,
    'series: 第 1 集画布已绘制机制图形（非空像素/多色/非纯背景）',
    pixelCheck('initial', px0),
    px0,
  );

  // ----- 搜索回归 -----
  await realClick('[data-testid="series-search"]', { after: 120 });
  await setInputValue('[data-testid="series-search"]', 'KV Cache');
  await sleep(200);
  const search1 = await ev(`(() => ({
    status: document.querySelector('[data-testid="series-search-status"]').textContent.trim(),
    buttons: Array.from(document.querySelectorAll('[data-testid^="series-episode-"]')).map((b) => b.getAttribute('data-testid')),
    app: !!document.querySelector('[data-testid="series-app-entry"]'),
    root: ${READ_ROOT},
  }))()`);
  check(
    results,
    'series 搜索: 「KV Cache」命中 1 集且应用篇仍可见、当前播放不变',
    search1.status === '找到 1 集' && JSON.stringify(search1.buttons) === JSON.stringify(['series-episode-kv-cache-generation']) && search1.app && search1.root.episodeId === 'attention' && search1.root.sceneId === 'tokens-qkv',
    { status: search1.status, buttons: search1.buttons, root: search1.root && { id: search1.root.episodeId, sceneId: search1.root.sceneId } },
  );
  await pressKey('ArrowRight', 'ArrowRight', 39, undefined, 200);
  const searchKey = await ev(READ_ROOT);
  check(results, 'series 搜索: 搜索框聚焦时 → 不触发动画快捷键（场景不变）', searchKey.sceneId === 'tokens-qkv', searchKey.sceneId);
  await setInputValue('[data-testid="series-search"]', '不存在的概念xyz');
  await sleep(200);
  const search2 = await ev(`(() => ({
    status: document.querySelector('[data-testid="series-search-status"]').textContent.trim(),
    empty: document.querySelector('[data-testid="series-search-empty"]') ? document.querySelector('[data-testid="series-search-empty"]').textContent.replace(/\\s+/g, ' ').trim() : null,
    buttons: document.querySelectorAll('[data-testid^="series-episode-"]').length,
  }))()`);
  check(
    results,
    'series 搜索: 无结果时有独立空态与中文状态且 0 个剧集按钮',
    search2.status === '没有匹配「不存在的概念xyz」的剧集' && search2.empty && search2.empty.includes('没有匹配「不存在的概念xyz」的剧集') && search2.buttons === 0,
    search2,
  );
  await realClick('[data-testid="series-search-clear"]', { after: 200 });
  const search3 = await ev(`(() => ({
    status: document.querySelector('[data-testid="series-search-status"]').textContent.trim(),
    buttons: document.querySelectorAll('[data-testid^="series-episode-"]').length,
    activeTestid: document.activeElement ? document.activeElement.getAttribute('data-testid') : null,
  }))()`);
  check(
    results,
    'series 搜索: 清除搜索恢复 7 集、状态 共 7 集、焦点回到搜索框',
    search3.status === '共 7 集' && search3.buttons === 7 && search3.activeTestid === 'series-search',
    search3,
  );

  // ----- 分幕/速度/键盘/重播 -----
  await ensurePaused();
  await realClick('.llm-anim__stage-frame', { after: 200 });
  const focusRoot = await ev(`({ isRoot: document.activeElement === document.querySelector('[data-testid="llm-anim"]'), tag: document.activeElement && document.activeElement.tagName })`);
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(320);
  const afterSpace = await ev(READ_ROOT);
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(200);
  const afterSpacePause = await ev(READ_ROOT);
  check(
    results,
    'series 键盘: 聚焦播放器舞台后 Space 播放/暂停',
    focusRoot.isRoot && afterSpace.playing === 'true' && afterSpace.t > 0 && afterSpacePause.playing === 'false',
    { focusRoot, play: { playing: afterSpace.playing, t: afterSpace.t }, pause: afterSpacePause.playing },
  );
  await pressKey('ArrowRight', 'ArrowRight', 39, undefined, 250);
  const afterRight = await ev(READ_ROOT);
  await pressKey('ArrowLeft', 'ArrowLeft', 37, undefined, 250);
  const afterLeft = await ev(READ_ROOT);
  check(
    results,
    'series 键盘: → 下一幕（02/06 qk-scores）、← 返回上一幕（01/06 tokens-qkv）',
    afterRight.sceneId === 'qk-scores' && afterRight.counter === '02 / 06' && afterRight.sceneTitle === '02 · Q 与 K 打分' && afterLeft.sceneId === 'tokens-qkv' && afterLeft.counter === '01 / 06',
    { right: { id: afterRight.sceneId, counter: afterRight.counter, title: afterRight.sceneTitle }, left: { id: afterLeft.sceneId, counter: afterLeft.counter } },
  );
  await pressKey('r', 'KeyR', 82, 'r', 260);
  const afterR = await ev(READ_ROOT);
  check(
    results,
    'series 键盘: R 从第 1 幕重播并播放',
    afterR.sceneId === 'tokens-qkv' && afterR.playing === 'true' && afterR.t < 1.2,
    { sceneId: afterR.sceneId, playing: afterR.playing, t: afterR.t },
  );
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(200);

  // 速度循环 0.5 → 1 → 1.5 → 2 的按钮循环顺序：1 → 1.5 → 2 → 0.5 → 1
  const speedSeq = [];
  for (let i = 0; i < 4; i += 1) {
    await realClick('.llm-anim__controls button[aria-label^="播放速度"]', { after: 160 });
    const st = await ev(READ_ROOT);
    speedSeq.push({ speed: st.speed, text: st.speedText, aria: st.speedAria, playing: st.playing });
  }
  check(
    results,
    'series 速度按钮: 1 → 1.5 → 2 → 0.5 → 1 循环，按钮文案/aria 同步且不改变暂停态',
    JSON.stringify(speedSeq.map((s) => s.speed)) === JSON.stringify(['1.5', '2', '0.5', '1']) &&
      speedSeq.every((s, i) => s.text === `速度 ×${['1.5', '2', '0.5', '1'][i]}` && s.playing === 'false'),
    speedSeq,
  );

  // ----- 逐集逐幕 -----
  const episodeSummary = [];
  for (const ep of EPISODES) {
    await realClick(`[data-testid="series-episode-${ep.id}"]`, { after: 350 });
    await waitFor(
      `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); return r && r.getAttribute('data-episode-id') === ${JSON.stringify(ep.id)} && r.getAttribute('data-scene-id') === ${JSON.stringify(ep.scenes[0])}; })()`,
      8000,
      'episode select ' + ep.id,
    );
    // 第 1 集默认已挂载：此前键盘测试把它暂停在首幕，点击同一集不会重挂载；此处用播放按钮开始（其余集由 selected key 重挂载自动播放）。
    const playingNow = await ev(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing')`);
    if (playingNow !== 'true') {
      await realClick('.llm-anim__play', { after: 200 });
    }
    await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing') === 'true'`, 4000, 'episode playing ' + ep.id);
    await sleep(280);
    const dom = await ev(`(() => ({
      h2: document.querySelector('.llm-anim-series__detail-title') ? document.querySelector('.llm-anim-series__detail-title').textContent.trim() : null,
      meta: document.querySelector('[data-testid="series-detail-meta"]') ? document.querySelector('[data-testid="series-detail-meta"]').textContent.replace(/\\s+/g, ' ').trim() : null,
      progress: document.querySelector('[data-testid="series-progress"]').textContent.replace(/\\s+/g, ' ').trim(),
      seenKey: localStorage.getItem(${JSON.stringify(SEEN_PREFIX)} + ${JSON.stringify(ep.id)}),
    }))()`);
    const st = await ev(READ_ROOT);
    const selOk =
      dom.h2 === ep.title &&
      dom.meta.includes(`${ep.duration} 秒`) &&
      dom.meta.includes(`${ep.scenes.length} 幕`) &&
      dom.meta.includes(`概念 ${pad2(ep.order)} / 07`) &&
      dom.progress === `已解锁 7 / 7 · 已看 ${ep.order} / 7` &&
      dom.seenKey === '1';
    const tabsOk =
      st.episodeId === ep.id &&
      st.kind === 'concept' &&
      st.tabCount === ep.scenes.length &&
      JSON.stringify(st.tabScenes) === JSON.stringify(ep.scenes) &&
      st.sceneTitle === `01 · ${ep.sceneTitles[0]}` &&
      st.summary &&
      st.summary.length > 10;
    check(results, `ep${pad2(ep.order)} ${ep.id}: 目录选择/已看/进度/详情（${ep.duration} 秒 · ${ep.scenes.length} 幕）/分幕数据正确`, selOk && tabsOk, { dom, root: { episodeId: st.episodeId, tabs: st.tabScenes, tabCount: st.tabCount, sceneTitle: st.sceneTitle } });

    const speedOk = await setSpeed(2);
    if (!speedOk) check(results, `ep${pad2(ep.order)}: 设置 2 倍速失败`, false);

    const sceneResults = [];
    let episodeMidOk = true;
    let episodePixelsOk = true;
    let captionChanges = 0;
    for (let i = 0; i < ep.scenes.length; i += 1) {
      const sid = ep.scenes[i];
      const dur = ep.sceneDurs[i];
      const isFirst = i === 0;
      const isLast = i === ep.scenes.length - 1;
      await ensurePaused();
      await realClick(`.llm-anim__scene-tab[data-scene="${sid}"]`, { after: 170 });
      await waitFor(
        `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); return r && r.getAttribute('data-scene-id') === ${JSON.stringify(sid)} && r.getAttribute('data-scene-index') === '${i + 1}'; })()`,
        4000,
        `scene ${sid}`,
      );
      await sleep(130);
      const stStart = await ev(READ_ROOT);
      const pxStart = await ev(READ_PIXELS);
      const startOk =
        stStart.sceneId === sid &&
        stStart.sceneIndex === String(i + 1) &&
        stStart.counter === `${pad2(i + 1)} / ${pad2(ep.scenes.length)}` &&
        stStart.sceneTitle === `${pad2(i + 1)} · ${ep.sceneTitles[i]}` &&
        stStart.t <= 0.05 &&
        stStart.caption &&
        stStart.caption.length > 4;
      if (!startOk) episodeMidOk = false;

      let earlyState = null;
      if (isFirst) {
        await realClick('.llm-anim__play', { after: 140 });
        await waitFor(`parseFloat(document.querySelector('[data-testid="llm-anim"]').getAttribute('data-t')) >= 1.0`, 7000, 'early t ' + sid);
        await ensurePaused();
        await sleep(110);
        earlyState = await ev(READ_ROOT);
        const pxEarly = await ev(READ_PIXELS);
        await shot(`ep${pad2(ep.order)}-${ep.id}-s1-early`, { scrollSelector: '[data-testid="llm-anim"]' });
        if (!pixelCheck('early', pxEarly)) episodePixelsOk = false;
        // 早期采样（t≈1.0s）仍可能处于首条字幕区间内（首条字幕可覆盖 1.8–2.8s），
        // 因此只要求字幕非空；「字幕随时间变化」由每幕 55% 采样与起始字幕不同来验证。
        if (!earlyState.caption || earlyState.caption.length <= 4) episodeMidOk = false;
        await realClick('.llm-anim__play', { after: 140 });
      } else {
        await realClick('.llm-anim__play', { after: 140 });
      }

      await waitFor(
        `parseFloat(document.querySelector('[data-testid="llm-anim"]').getAttribute('data-t')) >= ${(dur * 0.55).toFixed(2)}`,
        Math.ceil((dur * 1000) / 2) + 6000,
        `mid ${sid}`,
      );
      await ensurePaused();
      await sleep(130);
      const stMid = await ev(READ_ROOT);
      const pxMid = await ev(READ_PIXELS);
      await shot(`ep${pad2(ep.order)}-${ep.id}-s${i + 1}-${sid}-mid`, { scrollSelector: '[data-testid="llm-anim"]' });
      const midOk =
        stMid.sceneId === sid &&
        stMid.t >= dur * 0.5 &&
        stMid.t < dur &&
        stMid.playing === 'false' &&
        stMid.caption &&
        stMid.caption.length > 4 &&
        stMid.caption !== stStart.caption;
      if (!midOk) episodeMidOk = false;
      if (stMid.caption !== stStart.caption) captionChanges += 1;
      if (!pixelCheck('mid', pxMid)) episodePixelsOk = false;
      if (pxStart && pxMid && pxStart.hash === pxMid.hash) episodePixelsOk = false;

      const sceneRec = {
        i: i + 1,
        sid,
        title: ep.sceneTitles[i],
        dur,
        startCaption: stStart.caption,
        startHash: pxStart && pxStart.hash,
        startPixels: pxStart && { nonDark: pxStart.nonDarkRatio, buckets: pxStart.colorBuckets },
        midT: stMid.t,
        midCaption: stMid.caption,
        midPixels: pxMid && { nonDark: pxMid.nonDarkRatio, buckets: pxMid.colorBuckets, hash: pxMid.hash },
        early: earlyState ? { t: earlyState.t, caption: earlyState.caption } : null,
      };

      if (isLast) {
        await realClick('.llm-anim__play', { after: 140 });
        await waitFor(
          `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); return r.getAttribute('data-scene-id') === ${JSON.stringify(sid)} && r.getAttribute('data-playing') === 'false' && parseFloat(r.getAttribute('data-t')) >= ${(dur - 0.02).toFixed(2)}; })()`,
          Math.ceil((dur * 1000) / 2) + 7000,
          `ended ${sid}`,
        );
        await sleep(180);
        const stEnd = await ev(READ_ROOT);
        const pxEnd = await ev(READ_PIXELS);
        await shot(`ep${pad2(ep.order)}-${ep.id}-s${ep.scenes.length}-${sid}-end`, { scrollSelector: '[data-testid="llm-anim"]' });
        const seenNow = await ev(`localStorage.getItem(${JSON.stringify(SEEN_PREFIX)} + ${JSON.stringify(ep.id)})`);
        const endOk =
          stEnd.playing === 'false' &&
          Math.abs(stEnd.t - dur) < 0.02 &&
          stEnd.playText === '重播' &&
          stEnd.playMode === 'ended' &&
          stEnd.caption &&
          stEnd.caption.length > 4 &&
          stEnd.caption !== stMid.caption &&
          stEnd.sceneId === sid &&
          seenNow === '1';
        if (!endOk) episodeMidOk = false;
        if (pixelCheck('end', pxEnd) && pxEnd.hash !== pxMid.hash) {
          // ok
        } else {
          episodePixelsOk = false;
        }
        sceneRec.end = {
          t: stEnd.t,
          playText: stEnd.playText,
          playMode: stEnd.playMode,
          caption: stEnd.caption,
          pixels: pxEnd && { nonDark: pxEnd.nonDarkRatio, buckets: pxEnd.colorBuckets, hash: pxEnd.hash },
          seenKey: seenNow,
        };
      }
      sceneResults.push(sceneRec);
    }

    const lastEndMode = await ev(`({ playText: document.querySelector('.llm-anim__play').textContent.trim(), mode: document.querySelector('.llm-anim__play').getAttribute('data-mode') })`);
    episodeSummary.push({
      episode: ep.id,
      order: ep.order,
      duration: ep.duration,
      sceneCount: ep.scenes.length,
      sumSceneDur: ep.sceneDurs.reduce((a, b) => a + b, 0),
      midOk: episodeMidOk,
      pixelsOk: episodePixelsOk,
      captionChanges,
      scenes: sceneResults,
      end: lastEndMode,
    });
    check(
      results,
      `ep${pad2(ep.order)} ${ep.id}: ${ep.scenes.length} 幕全部场景 id/标题/计数正确，字幕随时间变化，画布非空且帧间变化`,
      episodeMidOk && episodePixelsOk,
      { midOk: episodeMidOk, pixelsOk: episodePixelsOk, captionChanges, scenes: sceneResults.map((s) => ({ sid: s.sid, midOk: s.midT != null, midPixels: s.midPixels, end: s.end })) },
    );
  }
  note(results, 'episodes', episodeSummary);

  const afterEpisodes = await seenKeys();
  const progressAfter = await ev(`document.querySelector('[data-testid="series-progress"]').textContent.replace(/\\s+/g, ' ').trim()`);
  const saveAfter = await ev(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`);
  check(
    results,
    'series: 播放完/点击 7 集后按集已看键全部写入，旧应用篇键未写入，进度 已看 7 / 7',
    EP_IDS.every((id) => afterEpisodes[id] === '1') && afterEpisodes.old === null && progressAfter === '已解锁 7 / 7 · 已看 7 / 7',
    { afterEpisodes, progressAfter },
  );
  check(results, 'series: 浏览/播放概念短片不写存档（save 原文前后一致）', saveBefore === saveAfter, { beforeLen: saveBefore && saveBefore.length, afterLen: saveAfter && saveAfter.length });

  // ----- 1024×768 系列页 -----
  await setViewport(1024, 768);
  await setMedia('no-preference');
  await sleep(450);
  await realClick('[data-testid="series-episode-transformer"]', { after: 400 });
  await waitFor(
    `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); return r && r.getAttribute('data-episode-id') === 'transformer'; })()`,
    6000,
    'transformer 1024',
  );
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing') === 'true'`, 4000, 'transformer 1024 play');
  await sleep(350);
  await ensurePaused();
  const layout1024 = await ev(`(() => {
    const root = document.querySelector('[data-testid="llm-anim"]');
    const rb = root.getBoundingClientRect();
    const tabs = Array.from(root.querySelectorAll('.llm-anim__scene-tab')).map((t) => { const b = t.getBoundingClientRect(); return { x: Math.round(b.x), right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; });
    const canvas = root.querySelector('canvas');
    const cb = canvas.getBoundingClientRect();
    const tabsNav = root.querySelector('.llm-anim__scene-tabs');
    const nb = tabsNav.getBoundingClientRect();
    return {
      viewport: { w: innerWidth, h: innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight },
      root: { x: Math.round(rb.x), right: Math.round(rb.right), w: Math.round(rb.width), h: Math.round(rb.height) },
      canvas: { x: Math.round(cb.x), right: Math.round(cb.right), w: Math.round(cb.width), h: Math.round(cb.height) },
      tabsNav: { x: Math.round(nb.x), right: Math.round(nb.right), w: Math.round(nb.width), overflowX: getComputedStyle(tabsNav).overflowX, scrollW: tabsNav.scrollWidth, clientW: tabsNav.clientWidth },
      tabs,
      tabCount: tabs.length,
      caption: root.querySelector('[data-testid="concept-anim-caption"]') ? root.querySelector('[data-testid="concept-anim-caption"]').textContent.trim() : null,
      playVisible: (() => { const p = root.querySelector('.llm-anim__play').getBoundingClientRect(); return p.width > 0 && p.height > 0; })(),
    };
  })()`);
  note(results, 'series1024Layout', layout1024);
  check(
    results,
    'series-1024: 无横向溢出、播放器/画布/6 个分幕 tab 均在视口内且无隐藏溢出',
    layout1024.viewport.scrollW <= layout1024.viewport.w + 1 &&
      layout1024.root.x >= -1 &&
      layout1024.root.right <= layout1024.viewport.w + 1 &&
      layout1024.canvas.x >= -1 &&
      layout1024.canvas.right <= layout1024.viewport.w + 1 &&
      layout1024.tabCount === 6 &&
      layout1024.tabs.every((t) => t.w > 0 && t.h > 0 && t.x >= -1 && t.right <= layout1024.viewport.w + 1) &&
      layout1024.tabsNav.overflowX !== 'scroll' ? true : layout1024.tabsNav.scrollW <= layout1024.tabsNav.clientW + 1,
    layout1024,
  );
  await shot('series-transformer-1024x768', { scrollSelector: '[data-testid="llm-anim"]' });
  await shot('series-1024x768-top');
  await setViewport(1600, 1000);

  // ----- reduced（系统 prefers-reduced-motion）+ opt-in -----
  await setMedia('reduce');
  await seed({ seen: EP_IDS });
  await openSeries();
  await sleep(500);
  const reducedInit = await ev(READ_ROOT);
  check(
    results,
    'series reduced: 初始静帧（reduced=true / playing=false / t=首幕终态 10.00 / 按钮「播放动效」/ 提示可见）',
    reducedInit.reduced === 'true' &&
      reducedInit.playing === 'false' &&
      Math.abs(reducedInit.t - 10) < 0.02 &&
      reducedInit.playText === '播放动效' &&
      reducedInit.playMode === 'reduced' &&
      reducedInit.hint &&
      reducedInit.hint.hidden === false &&
      reducedInit.hint.text.includes('减弱动态'),
    { reduced: reducedInit.reduced, playing: reducedInit.playing, t: reducedInit.t, playText: reducedInit.playText, hint: reducedInit.hint },
  );
  await shot('series-reduced-1600x1000', { scrollSelector: '[data-testid="llm-anim"]' });
  await realClick('.llm-anim__play', { after: 450 });
  await sleep(450);
  const reducedOptIn = await ev(READ_ROOT);
  check(
    results,
    'series reduced: 点击「播放动效」后退出 reduced 并从下一幕播放',
    reducedOptIn.reduced === 'false' && reducedOptIn.playing === 'true' && reducedOptIn.sceneId === 'qk-scores' && reducedOptIn.t > 0,
    { reduced: reducedOptIn.reduced, playing: reducedOptIn.playing, sceneId: reducedOptIn.sceneId, t: reducedOptIn.t },
  );

  // ----- 存档 reduceMotion 偏好（系统 no-preference 时）-----
  await setMedia('no-preference');
  await seed({ seen: EP_IDS, prefs: { reduceMotion: true } });
  await openSeries();
  await sleep(450);
  const prefReduced = await ev(READ_ROOT);
  check(
    results,
    'series 偏好 reduceMotion: 系统 no-preference 时仍初始静帧（reduced=true / playing=false / 播放动效）',
    prefReduced.reduced === 'true' && prefReduced.playing === 'false' && prefReduced.playText === '播放动效' && Math.abs(prefReduced.t - 10) < 0.02,
    { reduced: prefReduced.reduced, playing: prefReduced.playing, playText: prefReduced.playText, t: prefReduced.t },
  );
});

// ============================================================
// 场景 C：游戏内自动/手动浮层
// ============================================================
const READ_MODAL = `(() => {
  const modal = document.querySelector('[data-testid="game-animation-modal"]');
  if (!modal) return null;
  const root = modal.querySelector('[data-testid="llm-anim"]');
  const tabs = root ? Array.from(root.querySelectorAll('.llm-anim__scene-tab')) : [];
  const active = document.activeElement;
  const rect = modal.getBoundingClientRect();
  const chips = Array.from(modal.querySelectorAll('[data-testid^="game-animation-episode-"]')).map((b) => ({
    id: b.getAttribute('data-testid'),
    state: b.getAttribute('data-state'),
    disabled: b.disabled,
    current: b.getAttribute('aria-current'),
  }));
  return {
    open: modal.open === true || modal.hasAttribute('open'),
    current: modal.querySelector('[data-testid="game-animation-current"]') ? modal.querySelector('[data-testid="game-animation-current"]').textContent.trim() : null,
    searchStatus: modal.querySelector('[data-testid="game-animation-search-status"]') ? modal.querySelector('[data-testid="game-animation-search-status"]').textContent.trim() : null,
    root: root ? {
      kind: root.getAttribute('data-anim-kind'),
      episodeId: root.getAttribute('data-episode-id'),
      sceneId: root.getAttribute('data-scene-id'),
      sceneIndex: root.getAttribute('data-scene-index'),
      t: parseFloat(root.getAttribute('data-t')),
      playing: root.getAttribute('data-playing'),
      reduced: root.getAttribute('data-reduced'),
      speed: root.getAttribute('data-speed'),
      playText: root.querySelector('.llm-anim__play') ? root.querySelector('.llm-anim__play').textContent.trim() : null,
      playAria: root.querySelector('.llm-anim__play') ? root.querySelector('.llm-anim__play').getAttribute('aria-label') : null,
      tabScenes: tabs.map((t) => t.getAttribute('data-scene')),
      tabCount: tabs.length,
      sceneTitle: root.querySelector('[data-testid="concept-anim-scene-title"], [data-testid="llm-anim-scene-title"]') ? root.querySelector('[data-testid="concept-anim-scene-title"], [data-testid="llm-anim-scene-title"]').textContent.trim() : null,
      caption: root.querySelector('[data-testid="concept-anim-caption"], [data-testid="llm-anim-caption"]') ? root.querySelector('[data-testid="concept-anim-caption"], [data-testid="llm-anim-caption"]').textContent.trim() : null,
      summary: root.querySelector('[data-testid="concept-anim-summary"], [data-testid="llm-anim-summary"]') ? root.querySelector('[data-testid="concept-anim-summary"], [data-testid="llm-anim-summary"]').textContent.trim() : null,
    } : null,
    active: active ? { tag: active.tagName, className: String(active.className || ''), testid: active.getAttribute('data-testid'), text: (active.textContent || '').trim().slice(0, 30) } : null,
    activeIsPlay: !!(active && active.classList && active.classList.contains('llm-anim__play')),
    chips,
    chipCount: chips.length,
    appChip: !!modal.querySelector('[data-testid="game-animation-app"]'),
    presets: {
      lighthouse: modal.querySelector('[data-testid="game-animation-preset-lighthouse"]') ? modal.querySelector('[data-testid="game-animation-preset-lighthouse"]').getAttribute('aria-pressed') : null,
      cat: modal.querySelector('[data-testid="game-animation-preset-cat"]') ? modal.querySelector('[data-testid="game-animation-preset-cat"]').getAttribute('aria-pressed') : null,
    },
    editor: !!modal.querySelector('[data-testid="llm-anim-editor"]'),
    fileInputs: modal.querySelectorAll('input[type="file"]').length,
    rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
    scroll: { sh: modal.scrollHeight, ch: modal.clientHeight, sw: modal.scrollWidth, cw: modal.clientWidth },
    viewport: { w: innerWidth, h: innerHeight, scrollW: document.documentElement.scrollWidth },
  };
})()`;

await scenario('modal', async () => {
  await setMedia('no-preference');
  await setViewport(1600, 1000);
  await seed({ seen: [] });
  await enterGame();
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 8000, 'auto modal');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]') !== null`, 5000, 'modal player');
  await sleep(650);

  const m1 = await ev(READ_MODAL);
  note(results, 'modalAutoInitial', m1);
  check(
    results,
    'modal 自动推荐: 进入关卡自动叠加浮层，推荐第 1 集注意力（6 幕 tokens-qkv），播放中，焦点在 .llm-anim__play',
    m1 &&
      m1.open &&
      m1.current.includes('第 1 / 7 集') &&
      m1.root &&
      m1.root.kind === 'concept' &&
      m1.root.episodeId === 'attention' &&
      m1.root.tabCount === 6 &&
      JSON.stringify(m1.root.tabScenes) === JSON.stringify(EPISODES[0].scenes) &&
      m1.root.sceneId === 'tokens-qkv' &&
      m1.root.playing === 'true' &&
      m1.activeIsPlay &&
      m1.chipCount === 7 &&
      m1.appChip,
    m1 && { current: m1.current, root: m1.root, active: m1.active, chips: m1.chipCount },
  );
  check(
    results,
    'modal 概念集: 无编辑/上传/预设入口，浮层在 1600×1000 内无横向溢出',
    m1.editor === false && m1.fileInputs === 0 && m1.presets.lighthouse === null && m1.scroll.sw <= m1.scroll.cw + 1 && m1.rect.x >= 0 && m1.rect.y >= 0 && m1.rect.w <= 1600 && m1.viewport.scrollW <= m1.viewport.w + 1,
    { editor: m1.editor, fileInputs: m1.fileInputs, presets: m1.presets, rect: m1.rect, scroll: m1.scroll },
  );
  await shot('modal-auto-ep1-1600x1000');

  // 搜索只过滤概念 chips；搜索框聚焦时快捷键不作用于动画
  await realClick('[data-testid="game-animation-search"]', { after: 120 });
  await setInputValue('[data-testid="game-animation-search"]', 'KV Cache');
  await sleep(200);
  const mSearch = await ev(READ_MODAL);
  check(
    results,
    'modal 搜索: 只过滤概念 chips（找到 1 集），不改变当前播放',
    mSearch.searchStatus === '找到 1 集' && mSearch.chipCount === 1 && mSearch.chips[0].id === 'game-animation-episode-kv-cache-generation' && mSearch.root.episodeId === 'attention' && mSearch.root.sceneId === 'tokens-qkv',
    { status: mSearch.searchStatus, chips: mSearch.chips, root: { id: mSearch.root.episodeId, scene: mSearch.root.sceneId } },
  );
  await pressKey('ArrowRight', 'ArrowRight', 39, undefined, 200);
  const mSearchKey = await ev(READ_MODAL);
  check(results, 'modal 搜索: 搜索框聚焦时 → 不切换动画场景', mSearchKey.root.sceneId === 'tokens-qkv', mSearchKey.root.sceneId);
  await setInputValue('[data-testid="game-animation-search"]', '不存在xyz');
  await sleep(180);
  const mSearchEmpty = await ev(READ_MODAL);
  check(
    results,
    'modal 搜索: 无结果时状态中文提示、0 概念 chips、应用篇入口仍可用',
    mSearchEmpty.searchStatus === '没有匹配「不存在xyz」的剧集' && mSearchEmpty.chipCount === 0 && mSearchEmpty.appChip && mSearchEmpty.root.episodeId === 'attention',
    { status: mSearchEmpty.searchStatus, chipCount: mSearchEmpty.chipCount, appChip: mSearchEmpty.appChip },
  );
  await setInputValue('[data-testid="game-animation-search"]', '');
  await sleep(180);

  // 切换第 2 集
  await realClick('[data-testid="game-animation-episode-self-attention"]', { after: 320 });
  await waitFor(
    `(() => { const m = document.querySelector('[data-testid="game-animation-modal"]'); const r = m && m.querySelector('[data-testid="llm-anim"]'); return r && r.getAttribute('data-episode-id') === 'self-attention' && r.getAttribute('data-scene-id') === 'full-connect'; })()`,
    6000,
    'modal ep2',
  );
  await sleep(320);
  const mEp2 = await ev(READ_MODAL);
  check(
    results,
    'modal 切集: 第 2 集自注意力重挂载（6 幕 full-connect / 从头播放 / 焦点回到 .llm-anim__play）',
    mEp2.current.includes('第 2 / 7 集') &&
      mEp2.root.episodeId === 'self-attention' &&
      mEp2.root.tabCount === 6 &&
      JSON.stringify(mEp2.root.tabScenes) === JSON.stringify(EPISODES[1].scenes) &&
      mEp2.root.sceneId === 'full-connect' &&
      mEp2.root.playing === 'true' &&
      mEp2.root.t < 1.5 &&
      mEp2.activeIsPlay,
    { current: mEp2.current, root: mEp2.root, active: mEp2.active },
  );
  await shot('modal-ep2-1600x1000');

  // 切换应用篇 + 预设
  await realClick('[data-testid="game-animation-app"]', { after: 320 });
  await waitFor(
    `(() => { const m = document.querySelector('[data-testid="game-animation-modal"]'); const r = m && m.querySelector('[data-testid="llm-anim"]'); const s = m && m.querySelector('[data-testid="llm-anim-summary"]'); return r && r.querySelectorAll('.llm-anim__scene-tab').length === 7 && r.getAttribute('data-scene-id') === 'input' && s && s.textContent.includes('月夜灯塔'); })()`,
    7000,
    'modal app lighthouse',
  );
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"] [data-testid="llm-anim"]').getAttribute('data-playing') === 'true'`, 4000, 'modal app playing');
  await sleep(360);
  const mApp = await ev(READ_MODAL);
  const seenBeforeClose = await seenKeys();
  check(
    results,
    'modal 应用篇: 7 幕（input..output）、月夜灯塔预设选中、播放中、无编辑/上传入口',
    mApp.current.includes('应用篇') &&
      mApp.root.kind === null &&
      mApp.root.tabCount === 7 &&
      JSON.stringify(mApp.root.tabScenes) === JSON.stringify(APP_SCENES) &&
      mApp.root.playing === 'true' &&
      mApp.presets.lighthouse === 'true' &&
      mApp.presets.cat === 'false' &&
      mApp.editor === false &&
      mApp.fileInputs === 0 &&
      mApp.root.summary.includes('月夜灯塔') &&
      mApp.activeIsPlay,
    { current: mApp.current, root: mApp.root, presets: mApp.presets, editor: mApp.editor, fileInputs: mApp.fileInputs, active: mApp.active },
  );
  check(
    results,
    'modal: 打开/切换期间不写已看（关闭前旧键与按集键均为空）',
    seenBeforeClose.old === null && EP_IDS.every((id) => seenBeforeClose[id] === null),
    seenBeforeClose,
  );
  await shot('modal-app-1600x1000');
  await realClick('[data-testid="game-animation-preset-cat"]', { after: 320 });
  await waitFor(
    `(() => { const m = document.querySelector('[data-testid="game-animation-modal"]'); const r = m && m.querySelector('[data-testid="llm-anim"]'); const s = m && m.querySelector('[data-testid="llm-anim-summary"]'); return r && r.getAttribute('data-scene-id') === 'input' && s && s.textContent.includes('窗台上的橘猫'); })()`,
    7000,
    'modal app cat',
  );
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"] [data-testid="llm-anim"]').getAttribute('data-playing') === 'true'`, 4000, 'modal cat playing');
  await sleep(420);
  const mCat = await ev(READ_MODAL);
  check(
    results,
    'modal 应用篇预设: 切橘猫重挂载（月夜灯塔→窗台上的橘猫 / cat 选中 / 从头播放 / 无编辑上传）',
    mCat.presets.cat === 'true' &&
      mCat.presets.lighthouse === 'false' &&
      mCat.root.sceneId === 'input' &&
      mCat.root.summary.includes('窗台上的橘猫') &&
      mCat.root.summary.includes('窗台上有什么？它在看什么？') &&
      mCat.editor === false &&
      mCat.fileInputs === 0,
    { presets: mCat.presets, root: mCat.root, editor: mCat.editor, fileInputs: mCat.fileInputs },
  );
  await shot('modal-app-cat-1600x1000');

  // 关闭（当前展示应用篇）→ 只写旧键
  await realClick('[data-testid="game-animation-close"]', { after: 320 });
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'modal closed app');
  await sleep(260);
  const closedApp = await seenKeys();
  const gameAfterClose = await ev(`(() => { const raw = localStorage.getItem(${JSON.stringify(SAVE_KEY)}) || ''; return { game: !!document.querySelector('[data-testid="open-game-animation"]'), modal: !!document.querySelector('[data-testid="game-animation-modal"]'), saveHasAnimationKey: raw.includes('game-animation-seen') || raw.includes('animation-series-seen') }; })()`);
  check(
    results,
    'modal 关闭（应用篇）: 只写旧键（应用篇已看），按集键不写，返回关卡不卸载游戏',
    closedApp.old === '1' && EP_IDS.every((id) => closedApp[id] === null) && gameAfterClose.game && !gameAfterClose.modal && gameAfterClose.saveHasAnimationKey === false,
    { closedApp, gameAfterClose },
  );

  // 点击「开始任务」进入进行阶段：GameScreen 从准备分支切到 PlayingGame（重新挂载 Workbench），
  // 若存在未看的已解锁集，会按下一集未看再次自动弹出浮层（既有阶段切换 × 自动浮层行为，记录为范围外观察）。
  await realClick('[data-testid="start-mission"]', { after: 550 });
  await waitFor(`document.querySelector('[data-testid="composer-input"]') !== null`, 10000, 'composer after start');
  await sleep(700);
  let secondAuto = null;
  if (await ev(`document.querySelector('[data-testid="game-animation-modal"]') !== null`)) {
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"] [data-testid="llm-anim"]') !== null`, 5000, 'second auto player');
    await sleep(450);
    secondAuto = await ev(READ_MODAL);
    note(results, 'secondAutoAfterStart', {
      current: secondAuto.current,
      root: { episodeId: secondAuto.root.episodeId, sceneId: secondAuto.root.sceneId, tabCount: secondAuto.root.tabCount },
      activeIsPlay: secondAuto.activeIsPlay,
      note: '准备阶段关闭自动浮层后点击「开始任务」会重挂载 Workbench，按下一集未看再次自动弹出；属既有 Workbench/GameScreen 阶段切换与自动浮层的集成行为（t8 不改产品代码），记录为范围外观察。',
    });
    await realClick('[data-testid="game-animation-close"]', { after: 380 });
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'second auto closed');
    await sleep(300);
    const afterSecondAuto = await seenKeys();
    check(
      results,
      'modal 进行阶段自动浮层（推荐第 1 集注意力）: 焦点在播放器按钮、关闭后按当前集写按集键',
      secondAuto.root.episodeId === 'attention' &&
        secondAuto.root.sceneId === 'tokens-qkv' &&
        secondAuto.root.tabCount === 6 &&
        secondAuto.activeIsPlay &&
        afterSecondAuto.attention === '1' &&
        afterSecondAuto['self-attention'] === null &&
        afterSecondAuto.old === '1',
      { current: secondAuto.current, root: secondAuto.root && { episodeId: secondAuto.root.episodeId, sceneId: secondAuto.root.sceneId }, activeIsPlay: secondAuto.activeIsPlay, afterSecondAuto },
    );
  } else {
    note(results, 'secondAutoAfterStart', null);
  }

  // 手动重开（进行阶段，推荐下一集未看第 2 集自注意力）→ 保留输入草稿 → Esc 关闭写第 2 集键并归还焦点
  const composerOk = await ev(`(() => { const el = document.querySelector('[data-testid="composer-input"]'); if (!el) return false; el.scrollIntoView({ block: 'center' }); const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const setter = Object.getOwnPropertyDescriptor(proto, 'value').set; setter.call(el, '闯关草稿'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(150);
  await realClick('[data-testid="open-game-animation"]', { after: 350 });
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 6000, 'manual modal');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]') !== null`, 5000, 'manual modal player');
  await sleep(450);
  const mManual = await ev(READ_MODAL);
  check(
    results,
    'modal 手动重开（进行阶段）: 推荐下一集未看第 2 集（6 幕 full-connect）、焦点在 .llm-anim__play、可再次打开',
    mManual && mManual.root && mManual.root.episodeId === 'self-attention' && mManual.root.sceneId === 'full-connect' && mManual.activeIsPlay && mManual.root.tabCount === 6,
    mManual && { current: mManual.current, root: mManual.root, active: mManual.active },
  );
  await sleep(260);
  await pressKey('Escape', 'Escape', 27, undefined, 350);
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'modal closed esc');
  await sleep(300);
  const closedEsc = await seenKeys();
  const focusAfter = await ev(`({ testid: document.activeElement ? document.activeElement.getAttribute('data-testid') : null, composer: (() => { const el = document.querySelector('[data-testid="composer-input"]'); return el ? el.value : null; })() })`);
  check(
    results,
    'modal Esc 关闭: 按当前展示第 2 集写按集键（第 1 集已由前一次自动浮层写入、其余不写、旧键保持），焦点归还「推理动画」按钮',
    closedEsc.attention === '1' && closedEsc['self-attention'] === '1' && closedEsc.old === '1' && closedEsc.transformer === null && closedEsc['kv-cache-generation'] === null && focusAfter.testid === 'open-game-animation',
    { closedEsc, focusAfter },
  );
  if (composerOk) {
    check(results, 'modal: 打开/关闭浮层不丢局内输入草稿', focusAfter.composer === '闯关草稿', focusAfter.composer);
  } else {
    note(results, 'composerNote', '未找到 composer-input，跳过草稿保留检查');
  }

  // reduced 浮层：静帧 + opt-in + Esc 写已看
  await setMedia('reduce');
  await seed({ seen: [] });
  await enterGame();
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 8000, 'reduced modal');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]') !== null`, 5000, 'reduced modal player');
  await sleep(550);
  const mReduced = await ev(READ_MODAL);
  check(
    results,
    'modal reduced: 初始静帧（reduced=true / playing=false / t=10.00 / 播放动效）',
    mReduced &&
      mReduced.root.reduced === 'true' &&
      mReduced.root.playing === 'false' &&
      Math.abs(mReduced.root.t - 10) < 0.02 &&
      mReduced.root.playText === '播放动效' &&
      mReduced.root.sceneId === 'tokens-qkv',
    mReduced && mReduced.root,
  );
  await shot('modal-reduced-1600x1000');
  await realClick('[data-testid="game-animation-modal"] .llm-anim__play', { after: 450 });
  await sleep(500);
  const mOptIn = await ev(READ_MODAL);
  check(
    results,
    'modal reduced: 点击「播放动效」后退出 reduced 并从下一幕播放',
    mOptIn.root.reduced === 'false' && mOptIn.root.playing === 'true' && mOptIn.root.sceneId === 'qk-scores' && mOptIn.root.t > 0,
    mOptIn.root,
  );
  await pressKey('Escape', 'Escape', 27, undefined, 350);
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'reduced modal closed');
  await sleep(250);
  const closedReduced = await seenKeys();
  check(results, 'modal reduced: Esc 关闭按当前第 1 集写按集键', closedReduced.attention === '1' && closedReduced.old === null, closedReduced);

  // 1024×768 浮层
  await setMedia('no-preference');
  await setViewport(1024, 768);
  await seed({ seen: [] });
  await enterGame();
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 8000, '1024 modal');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]') !== null`, 5000, '1024 modal player');
  await sleep(600);
  const m1024 = await ev(READ_MODAL);
  check(
    results,
    'modal-1024: 无横向溢出、浮层/播放器在视口内、6 个分幕 tab 存在',
    m1024.rect.x >= 0 && m1024.rect.y >= 0 && m1024.rect.w <= 1024 && m1024.scroll.sw <= m1024.scroll.cw + 1 && m1024.viewport.scrollW <= m1024.viewport.w + 1 && m1024.root.tabCount === 6,
    { rect: m1024.rect, scroll: m1024.scroll, viewport: m1024.viewport, tabs: m1024.root.tabCount },
  );
  await shot('modal-auto-1024x768');
  await realClick('[data-testid="game-animation-app"]', { after: 350 });
  await waitFor(
    `(() => { const r = document.querySelector('[data-testid="game-animation-modal"] [data-testid="llm-anim"]'); return r && r.querySelectorAll('.llm-anim__scene-tab').length === 7 && r.getAttribute('data-scene-id') === 'input'; })()`,
    7000,
    '1024 modal app',
  );
  await sleep(550);
  const m1024app = await ev(READ_MODAL);
  check(
    results,
    'modal-1024 应用篇: 7 幕图形渲染、无横向溢出',
    m1024app.root.tabCount === 7 && m1024app.scroll.sw <= m1024app.scroll.cw + 1 && m1024app.viewport.scrollW <= m1024app.viewport.w + 1 && m1024app.presets.lighthouse === 'true',
    { rootTabs: m1024app.root.tabCount, scroll: m1024app.scroll },
  );
  await shot('modal-app-1024x768');
  await pressKey('Escape', 'Escape', 27, undefined, 350);
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, '1024 modal closed');
  await setViewport(1600, 1000);
});

// ============================================================
// 场景 D：应用篇动态回归（系列页）
// ============================================================
const READ_EDITOR = `(() => {
  const editor = document.querySelector('[data-testid="llm-anim-editor"]');
  if (!editor) return null;
  const prompt = document.querySelector('[data-testid="llm-anim-prompt-input"]');
  const answer = document.querySelector('[data-testid="llm-anim-answer-input"]');
  const apply = document.querySelector('[data-testid="llm-anim-apply"]');
  const errors = document.querySelector('[data-testid="llm-anim-editor-errors"]');
  const imageName = document.querySelector('[data-testid="llm-anim-image-name"]');
  const preview = document.querySelector('[data-testid="llm-anim-image-preview"]');
  const active = document.activeElement;
  const er = editor.getBoundingClientRect();
  return {
    prompt: prompt ? prompt.value : null,
    answer: answer ? answer.value : null,
    promptCounter: document.querySelector('[data-testid="llm-anim-prompt-counter"]') ? document.querySelector('[data-testid="llm-anim-prompt-counter"]').textContent.trim() : null,
    answerCounter: document.querySelector('[data-testid="llm-anim-answer-counter"]') ? document.querySelector('[data-testid="llm-anim-answer-counter"]').textContent.trim() : null,
    errors: errors ? errors.textContent.replace(/\\s+/g, ' ').trim() : null,
    applyDisabled: apply ? apply.disabled : null,
    promptInvalid: prompt ? prompt.getAttribute('aria-invalid') : null,
    imageName: imageName ? imageName.textContent.trim() : null,
    previewImg: !!(preview && preview.querySelector('img')),
    previewSrcPrefix: preview && preview.querySelector('img') ? (preview.querySelector('img').getAttribute('src') || '').slice(0, 30) : null,
    activeTestid: active ? active.getAttribute('data-testid') : null,
    editorRect: { x: Math.round(er.x), w: Math.round(er.width) },
    viewport: { w: innerWidth, scrollW: document.documentElement.scrollWidth },
  };
})()`;

await scenario('app', async () => {
  await setMedia('no-preference');
  await setViewport(1600, 1000);
  await seed({ seen: EP_IDS });
  await openSeries();
  await realClick('[data-testid="series-app-entry"]', { after: 350 });
  await waitFor(
    `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); return r && r.querySelectorAll('.llm-anim__scene-tab').length === 7 && r.getAttribute('data-scene-id') === 'input' && r.getAttribute('data-playing') === 'true'; })()`,
    8000,
    'app player',
  );
  await sleep(500);
  const appInitial = await ev(`(() => {
    const root = ${READ_ROOT};
    const detailMeta = document.querySelector('[data-testid="series-detail-meta"], .llm-anim-series__detail-meta');
    const app = document.querySelector('[data-testid="series-app-entry"]');
    const h2 = document.querySelector('.llm-anim-series__detail-title');
    return {
      root,
      detailMeta: detailMeta ? detailMeta.textContent.replace(/\\s+/g, ' ').trim() : null,
      h2: h2 ? h2.textContent.trim() : null,
      appState: app ? app.getAttribute('data-state') : null,
      appText: app ? app.textContent.replace(/\\s+/g, ' ').trim() : null,
      progress: document.querySelector('[data-testid="series-progress"]').textContent.replace(/\\s+/g, ' ').trim(),
      presets: {
        lighthouse: document.querySelector('[data-testid="llm-anim-preset-lighthouse"]') ? document.querySelector('[data-testid="llm-anim-preset-lighthouse"]').getAttribute('aria-pressed') : null,
        cat: document.querySelector('[data-testid="llm-anim-preset-cat"]') ? document.querySelector('[data-testid="llm-anim-preset-cat"]').getAttribute('aria-pressed') : null,
      },
      editor: !!document.querySelector('[data-testid="llm-anim-editor"]'),
      saveHasAnimationKey: (() => { const raw = localStorage.getItem(${JSON.stringify(SAVE_KEY)}) || ''; return raw.includes('game-animation-seen') || raw.includes('animation-series-seen'); })(),
    };
  })()`);
  note(results, 'appInitial', { root: appInitial.root, detailMeta: appInitial.detailMeta, h2: appInitial.h2, presets: appInitial.presets });
  check(
    results,
    'app: 应用篇入口选中并写旧键，h2 为应用篇标题，7 幕 input..output，月夜灯塔预设选中',
    appInitial.h2 === '应用篇：多模态大模型如何读懂一张图' &&
      appInitial.detailMeta.includes('应用篇') &&
      appInitial.detailMeta.includes('7 幕') &&
      appInitial.appState === 'seen' &&
      appInitial.root.kind === null &&
      appInitial.root.tabCount === 7 &&
      JSON.stringify(appInitial.root.tabScenes) === JSON.stringify(APP_SCENES) &&
      appInitial.root.sceneId === 'input' &&
      appInitial.root.playing === 'true' &&
      appInitial.presets.lighthouse === 'true' &&
      appInitial.presets.cat === 'false' &&
      appInitial.progress === '已解锁 7 / 7 · 已看 7 / 7',
    { h2: appInitial.h2, detailMeta: appInitial.detailMeta, root: { tabs: appInitial.root.tabScenes, sceneId: appInitial.root.sceneId }, presets: appInitial.presets, progress: appInitial.progress },
  );
  const seenApp = await seenKeys();
  check(results, 'app: 进入应用篇写旧键但不写概念按集键，不写存档（save 无动画已看键）', seenApp.old === '1' && EP_IDS.every((id) => seenApp[id] === '1') && appInitial.saveHasAnimationKey === false, { old: seenApp.old, saveHasAnimationKey: appInitial.saveHasAnimationKey });

  // 7 幕逐幕帧（月夜灯塔，2 倍速）
  const appOk = await setSpeed(2);
  if (!appOk) check(results, 'app: 设置 2 倍速失败', false);
  const appScenes = [];
  let appFramesOk = true;
  for (let i = 0; i < APP_SCENES.length; i += 1) {
    const sid = APP_SCENES[i];
    const dur = APP_DURS[i];
    const isLast = i === APP_SCENES.length - 1;
    await ensurePaused();
    await realClick(`.llm-anim__scene-tab[data-scene="${sid}"]`, { after: 180 });
    await waitFor(
      `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); return r && r.getAttribute('data-scene-id') === ${JSON.stringify(sid)} && r.getAttribute('data-scene-index') === '${i + 1}'; })()`,
      5000,
      'app scene ' + sid,
    );
    await sleep(140);
    const st0 = await ev(READ_ROOT);
    const px0 = await ev(READ_PIXELS);
    const expectedDenom = `${dur.toFixed(1)} s`;
    const startOk =
      st0.sceneId === sid &&
      st0.sceneIndex === String(i + 1) &&
      st0.tabCount === 7 &&
      st0.t <= 0.05 &&
      st0.timeText.startsWith('0.0 / ') &&
      st0.timeText.includes(expectedDenom) &&
      st0.caption &&
      st0.caption.length > 4;
    await realClick('.llm-anim__play', { after: 140 });
    await waitFor(
      `parseFloat(document.querySelector('[data-testid="llm-anim"]').getAttribute('data-t')) >= ${(dur * 0.5).toFixed(2)}`,
      Math.ceil((dur * 1000) / 2) + 6000,
      'app mid ' + sid,
    );
    await ensurePaused();
    await sleep(130);
    const stMid = await ev(READ_ROOT);
    const pxMid = await ev(READ_PIXELS);
    await shot(`app-lighthouse-s${i + 1}-${sid}-mid`, { scrollSelector: '[data-testid="llm-anim"]' });
    const midOk =
      stMid.sceneId === sid &&
      stMid.t >= dur * 0.45 &&
      stMid.t < dur &&
      stMid.caption &&
      stMid.caption.length > 4 &&
      stMid.caption !== st0.caption &&
      stMid.summary &&
      stMid.summary.length > 20;
    const pixelsOk = pixelCheck('app', pxMid) && pixelCheck('app0', px0, 0.005, 4) && px0.hash !== pxMid.hash;
    if (!startOk || !midOk || !pixelsOk) appFramesOk = false;
    const rec = { i: i + 1, sid, dur, timeStart: st0.timeText, timeMid: stMid.timeText, captionStart: st0.caption, captionMid: stMid.caption, title: stMid.sceneTitle, summaryHead: stMid.summary.slice(0, 70), midPixels: pxMid, startOk, midOk, pixelsOk };
    if (sid === 'decode') {
      rec.decodeSummary = stMid.summary;
      check(results, 'app decode: 月夜灯塔 12 步 / KV 174→246 读数与图形数据（应用篇动态数据未变）', stMid.summary.includes('共 12 步') && stMid.summary.includes('KV 由 174 格增至 246 格'), stMid.summary.slice(0, 260));
    }
    if (isLast) {
      await realClick('.llm-anim__play', { after: 140 });
      await waitFor(
        `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); return r.getAttribute('data-scene-id') === 'output' && r.getAttribute('data-playing') === 'false' && parseFloat(r.getAttribute('data-t')) >= ${(dur - 0.02).toFixed(2)}; })()`,
        Math.ceil((dur * 1000) / 2) + 7000,
        'app ended output',
      );
      await sleep(180);
      const stEnd = await ev(READ_ROOT);
      const pxEnd = await ev(READ_PIXELS);
      await shot('app-lighthouse-s7-output-end', { scrollSelector: '[data-testid="llm-anim"]' });
      rec.end = { t: stEnd.t, playText: stEnd.playText, playMode: stEnd.playMode, caption: stEnd.caption, pixels: pxEnd };
      if (!(stEnd.playText === '重播' && stEnd.playMode === 'ended' && Math.abs(stEnd.t - dur) < 0.02 && pixelCheck('appEnd', pxEnd) && pxEnd.hash !== pxMid.hash)) {
        appFramesOk = false;
      }
    }
    appScenes.push(rec);
  }
  note(results, 'appLighthouseScenes', appScenes);
  check(
    results,
    'app: 月夜灯塔 7 幕全部渲染（场景时长/标题/字幕随时间变化/画布非空且帧间变化/末幕重播态）',
    appFramesOk,
    appScenes.map((s) => ({ sid: s.sid, startOk: s.startOk, midOk: s.midOk, pixelsOk: s.pixelsOk, timeMid: s.timeMid, end: s.end && { playText: s.end.playText, mode: s.end.playMode } })),
  );

  // 橘猫预设
  await realClick('[data-testid="llm-anim-preset-cat"]', { after: 320 });
  await waitFor(
    `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); const s = document.querySelector('[data-testid="llm-anim-summary"]'); return r && r.getAttribute('data-scene-id') === 'input' && s && s.textContent.includes('窗台上的橘猫'); })()`,
    7000,
    'app cat preset',
  );
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing') === 'true'`, 4000, 'app cat playing');
  await sleep(350);
  const catSummary = await ev(`document.querySelector('[data-testid="llm-anim-summary"]').textContent.trim()`);
  const catPresets = await ev(`({ lighthouse: document.querySelector('[data-testid="llm-anim-preset-lighthouse"]').getAttribute('aria-pressed'), cat: document.querySelector('[data-testid="llm-anim-preset-cat"]').getAttribute('aria-pressed') })`);
  check(
    results,
    'app 橘猫预设: 切换后重挂载从头播放，摘要/提示词/预设态更新且无编辑器',
    catPresets.cat === 'true' &&
      catPresets.lighthouse === 'false' &&
      catSummary.includes('窗台上的橘猫') &&
      catSummary.includes('窗台上有什么？它在看什么？') &&
      (await ev(`!document.querySelector('[data-testid="llm-anim-editor"]')`)),
    { catPresets, catSummary: catSummary.slice(0, 160) },
  );
  await setSpeed(2);
  await ensurePaused();
  await realClick('.llm-anim__scene-tab[data-scene="input"]', { after: 160 });
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-scene-id') === 'input'`, 4000, 'cat input');
  await realClick('.llm-anim__play', { after: 140 });
  await waitFor(`parseFloat(document.querySelector('[data-testid="llm-anim"]').getAttribute('data-t')) >= 4.0`, 6000, 'cat input mid');
  await ensurePaused();
  await sleep(120);
  const catInputPx = await ev(READ_PIXELS);
  await shot('app-cat-s1-input-mid', { scrollSelector: '[data-testid="llm-anim"]' });
  await ensurePaused();
  await realClick('.llm-anim__scene-tab[data-scene="vision"]', { after: 160 });
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-scene-id') === 'vision'`, 4000, 'cat vision');
  await realClick('.llm-anim__play', { after: 140 });
  await waitFor(`parseFloat(document.querySelector('[data-testid="llm-anim"]').getAttribute('data-t')) >= 8.0`, 8000, 'cat vision mid');
  await ensurePaused();
  await sleep(120);
  const catVisionPx = await ev(READ_PIXELS);
  await shot('app-cat-s3-vision-mid', { scrollSelector: '[data-testid="llm-anim"]' });
  check(results, 'app 橘猫预设: input 与 vision 画面像素非空（机制图渲染）', pixelCheck('catInput', catInputPx) && pixelCheck('catVision', catVisionPx), { catInputPx, catVisionPx });

  // 回到月夜灯塔，打开编辑器做校验
  await realClick('[data-testid="llm-anim-preset-lighthouse"]', { after: 320 });
  await waitFor(
    `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); const s = document.querySelector('[data-testid="llm-anim-summary"]'); return r && r.getAttribute('data-scene-id') === 'input' && s && s.textContent.includes('这张图里有什么？光从哪里来？'); })()`,
    7000,
    'app lighthouse back',
  );
  await sleep(300);
  await ensurePaused();
  await realClick('[data-testid="llm-anim-edit-toggle"]', { after: 260 });
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 4000, 'editor open');
  await sleep(220);
  const ed0 = await ev(READ_EDITOR);
  const edToggleAria = await ev(`document.querySelector('[data-testid="llm-anim-edit-toggle"]').getAttribute('aria-expanded')`);
  check(
    results,
    'app 编辑器: 打开显示当前月夜灯塔草稿/计数（14/14 字、17/24 字、12/12 token）/焦点在提问框/图片名月夜灯塔',
    ed0 &&
      ed0.prompt === '这张图里有什么？光从哪里来？' &&
      ed0.answer === '灯塔立在礁石上，塔顶的光扫过夜海。' &&
      ed0.promptCounter.includes('14/14 字') &&
      ed0.answerCounter.includes('17/24 字') &&
      ed0.answerCounter.includes('12/12 token') &&
      ed0.applyDisabled === false &&
      ed0.activeTestid === 'llm-anim-prompt-input' &&
      ed0.imageName === '月夜灯塔' &&
      edToggleAria === 'true',
    { ed0, edToggleAria },
  );

  // 校验矩阵
  const validation = [];
  const setPrompt = async (v) => setInputValue('[data-testid="llm-anim-prompt-input"]', v);
  const setAnswer = async (v) => setInputValue('[data-testid="llm-anim-answer-input"]', v);
  await setPrompt('');
  validation.push({ case: 'prompt-empty', ...(await ev(READ_EDITOR)) });
  await setPrompt('一二三四五六七八九十一二三四五');
  validation.push({ case: 'prompt-15', ...(await ev(READ_EDITOR)) });
  await setPrompt('图 里');
  validation.push({ case: 'prompt-space', ...(await ev(READ_EDITOR)) });
  await setPrompt('请描述图片的主要内容');
  validation.push({ case: 'prompt-valid', ...(await ev(READ_EDITOR)) });
  await setAnswer('天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏闰余成岁');
  validation.push({ case: 'answer-28', ...(await ev(READ_EDITOR)) });
  await setAnswer('天地玄黄宇宙洪荒日月盈橘猫辰宿列张寒来暑往秋收冬');
  validation.push({ case: 'answer-13tok', ...(await ev(READ_EDITOR)) });
  await setAnswer('一只橘猫趴在窗台上。');
  validation.push({ case: 'answer-valid', ...(await ev(READ_EDITOR)) });
  const vBy = Object.fromEntries(validation.map((v) => [v.case, v]));
  note(results, 'editorValidation', validation.map((v) => ({ case: v.case, errors: v.errors, applyDisabled: v.applyDisabled, promptCounter: v.promptCounter, answerCounter: v.answerCounter, promptInvalid: v.promptInvalid })));
  check(
    results,
    'app 编辑器校验: 空提问/15 字/含空格/回答过长/13 token 分别给出中文错误并禁用应用',
    vBy['prompt-empty'].errors.includes('提问不能为空') &&
      vBy['prompt-empty'].applyDisabled === true &&
      vBy['prompt-empty'].promptInvalid === 'true' &&
      vBy['prompt-15'].errors.includes('最多 14 个字符') &&
      vBy['prompt-15'].promptCounter.includes('15/14 字') &&
      vBy['prompt-15'].applyDisabled === true &&
      vBy['prompt-space'].errors.includes('空白字符') &&
      vBy['prompt-space'].applyDisabled === true &&
      vBy['answer-28'].errors.includes('回答过长') &&
      vBy['answer-28'].applyDisabled === true &&
      vBy['answer-13tok'].errors.includes('最多 12 个 token') &&
      vBy['answer-13tok'].errors.includes('当前 13 个') &&
      vBy['answer-13tok'].applyDisabled === true,
    validation.map((v) => ({ case: v.case, errors: v.errors, applyDisabled: v.applyDisabled })),
  );
  check(
    results,
    'app 编辑器校验: 合法草稿清除错误、计数 10/24 字 与 7/12 token、恢复可应用',
    vBy['prompt-valid'].errors === null &&
      vBy['prompt-valid'].applyDisabled === false &&
      vBy['answer-valid'].errors === null &&
      vBy['answer-valid'].applyDisabled === false &&
      vBy['answer-valid'].answerCounter.includes('10/24 字') &&
      vBy['answer-valid'].answerCounter.includes('7/12 token'),
    vBy['answer-valid'],
  );

  // 图片上传校验 / 恢复
  await setFiles('[data-testid="llm-anim-image-input"]', [path.join(FIX, 'not-image.txt')]);
  await sleep(250);
  const upBadType = await ev(READ_EDITOR);
  await setFiles('[data-testid="llm-anim-image-input"]', [path.join(FIX, 'too-big.png')]);
  await sleep(350);
  const upTooBig = await ev(READ_EDITOR);
  await setFiles('[data-testid="llm-anim-image-input"]', [path.join(FIX, 'qa-upload-demo.png')]);
  await sleep(300);
  const upValid = await ev(READ_EDITOR);
  await shot('app-editor-upload-1600x1000', { scrollSelector: '[data-testid="llm-anim-editor"]' });
  await realClick('[data-testid="llm-anim-reset-image"]', { after: 260 });
  const upReset = await ev(READ_EDITOR);
  check(
    results,
    'app 上传校验: 非图片提示「只支持图片文件」、>5MB 提示「5MB」并禁用应用；合法 PNG 显示预览/文件名（12 字截断 qa-upload-de）并恢复可应用',
    upBadType.errors && upBadType.errors.includes('只支持图片文件') &&
      upBadType.applyDisabled === true &&
      upTooBig.errors && upTooBig.errors.includes('5MB') &&
      upTooBig.applyDisabled === true &&
      upValid.errors === null &&
      upValid.applyDisabled === false &&
      upValid.imageName === 'qa-upload-de' &&
      upValid.previewImg === true &&
      upValid.previewSrcPrefix.startsWith('data:image/'),
    { badType: upBadType && { errors: upBadType.errors, disabled: upBadType.applyDisabled }, tooBig: upTooBig && { errors: upTooBig.errors, disabled: upTooBig.applyDisabled }, valid: upValid && { errors: upValid.errors, name: upValid.imageName, previewImg: upValid.previewImg, src: upValid.previewSrcPrefix } },
  );
  check(
    results,
    'app 上传: 「恢复当前演示图片」回到月夜灯塔（占位预览）',
    upReset.imageName === '月夜灯塔' && upReset.previewImg === false && upReset.errors === null,
    upReset && { name: upReset.imageName, previewImg: upReset.previewImg, errors: upReset.errors },
  );
  // 重新上传合法图片用于后续自定义应用
  await setFiles('[data-testid="llm-anim-image-input"]', [path.join(FIX, 'qa-upload-demo.png')]);
  await sleep(300);
  const upAgain = await ev(READ_EDITOR);
  check(results, 'app 上传: 重新选择合法图片后文件名（qa-upload-de）/预览恢复', upAgain.imageName === 'qa-upload-de' && upAgain.previewImg === true && upAgain.applyDisabled === false, upAgain);

  // 编辑框聚焦时快捷键不触发动画
  const sceneBeforeTyping = (await ev(READ_ROOT)).sceneId;
  await realClick('[data-testid="llm-anim-prompt-input"]', { after: 100 });
  await pressKey('ArrowRight', 'ArrowRight', 39, undefined, 200);
  const sceneAfterTyping = (await ev(READ_ROOT)).sceneId;
  check(results, 'app 编辑器: 输入框聚焦时 → 不触发动画快捷切换', sceneAfterTyping === sceneBeforeTyping, { before: sceneBeforeTyping, after: sceneAfterTyping });

  // 应用自定义（7 token）
  await realClick('[data-testid="llm-anim-apply"]', { after: 350 });
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 4000, 'editor closed apply');
  await waitFor(
    `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); const s = document.querySelector('[data-testid="llm-anim-summary"]'); return r && r.getAttribute('data-scene-id') === 'input' && r.getAttribute('data-playing') === 'true' && s && s.textContent.includes('请描述图片的主要内容'); })()`,
    7000,
    'custom7 remount',
  );
  await sleep(300);
  const applied7 = await ev(`(() => ({
    status: document.querySelector('[data-testid="llm-anim-apply-status"]') ? document.querySelector('[data-testid="llm-anim-apply-status"]').textContent.trim() : null,
    root: ${READ_ROOT},
    presets: { lighthouse: document.querySelector('[data-testid="llm-anim-preset-lighthouse"]').getAttribute('aria-pressed'), cat: document.querySelector('[data-testid="llm-anim-preset-cat"]').getAttribute('aria-pressed') },
    editor: !!document.querySelector('[data-testid="llm-anim-editor"]'),
  }))()`);
  check(
    results,
    'app 自定义(7 token): 「生成并播放」关闭编辑器、重挂载从头播放、状态行/摘要更新、两个预设均未选中',
    applied7.status && applied7.status.includes('已应用自定义演示') && applied7.status.includes('正在从头播放') &&
      applied7.root.sceneId === 'input' && applied7.root.playing === 'true' && applied7.root.summary.includes('请描述图片的主要内容') && applied7.root.summary.includes('qa-upload-de') &&
      applied7.presets.lighthouse === 'false' && applied7.presets.cat === 'false' && applied7.editor === false,
    { status: applied7.status, root: { sceneId: applied7.root.sceneId, playing: applied7.root.playing, summary: applied7.root.summary.slice(0, 120) }, presets: applied7.presets },
  );
  await ensurePaused();
  await realClick('.llm-anim__scene-tab[data-scene="decode"]', { after: 180 });
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-scene-id') === 'decode'`, 4000, 'custom7 decode');
  await sleep(180);
  const dec7a = await ev(READ_ROOT);
  const decSummary7 = dec7a.summary;
  check(
    results,
    'app 自定义(7 token) decode: 时长 0.0 / 15.3 s、共 7 步、KV 150→192、输出 token 列表正确',
    dec7a.timeText.startsWith('0.0 / 15.3 s') &&
      decSummary7.includes('共 7 步') &&
      decSummary7.includes('KV 由 150 格增至 192 格') &&
      decSummary7.includes('一只、橘猫、趴、在、窗台、上、。'),
    { timeText: dec7a.timeText, summary: decSummary7.slice(0, 260) },
  );
  await setSpeed(2);
  await realClick('.llm-anim__play', { after: 140 });
  await waitFor(`parseFloat(document.querySelector('[data-testid="llm-anim"]').getAttribute('data-t')) >= 7.5`, 9000, 'custom7 decode mid');
  await ensurePaused();
  await sleep(130);
  const dec7mid = await ev(READ_ROOT);
  const dec7px = await ev(READ_PIXELS);
  await shot('app-custom7-decode-mid', { scrollSelector: '[data-testid="llm-anim"]' });
  check(
    results,
    'app 自定义(7 token) decode: 画面渲染（非空像素）且读数随时间推进',
    dec7mid.sceneId === 'decode' && dec7mid.t >= 7.5 && pixelCheck('custom7decode', dec7px) && dec7mid.caption && dec7mid.caption.length > 4,
    { t: dec7mid.t, timeText: dec7mid.timeText, pixels: dec7px },
  );

  // 单 token 边界
  await ensurePaused();
  await realClick('[data-testid="llm-anim-edit-toggle"]', { after: 260 });
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 4000, 'editor reopen');
  await sleep(200);
  const edReopen = await ev(READ_EDITOR);
  check(
    results,
    'app 编辑器: 再次打开恢复为当前已应用自定义值（提问/回答/图片 qa-upload-de）',
    edReopen.prompt === '请描述图片的主要内容' && edReopen.answer === '一只橘猫趴在窗台上。' && edReopen.imageName === 'qa-upload-de',
    edReopen,
  );
  await setInputValue('[data-testid="llm-anim-prompt-input"]', '图里有什么');
  await setInputValue('[data-testid="llm-anim-answer-input"]', '好');
  await sleep(160);
  const ed1 = await ev(READ_EDITOR);
  check(
    results,
    'app 编辑器: 单 token 草稿合法（1/24 字 · 1/12 token，可应用）',
    ed1.errors === null && ed1.applyDisabled === false && ed1.answerCounter.includes('1/24 字') && ed1.answerCounter.includes('1/12 token'),
    { errors: ed1.errors, disabled: ed1.applyDisabled, counter: ed1.answerCounter },
  );
  await realClick('[data-testid="llm-anim-apply"]', { after: 350 });
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 4000, 'editor closed single');
  await waitFor(
    `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); const s = document.querySelector('[data-testid="llm-anim-summary"]'); return r && r.getAttribute('data-scene-id') === 'input' && s && s.textContent.includes('图里有什么'); })()`,
    7000,
    'single remount',
  );
  await sleep(260);
  await ensurePaused();
  await realClick('.llm-anim__scene-tab[data-scene="decode"]', { after: 180 });
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-scene-id') === 'decode'`, 4000, 'single decode');
  await sleep(160);
  const dec1 = await ev(READ_ROOT);
  check(
    results,
    'app 单 token decode: 动态时长 0.0 / 4.8 s、共 1 步、KV 132→138（提示词 token 数同时变化）',
    dec1.timeText.startsWith('0.0 / 4.8 s') && dec1.summary.includes('共 1 步') && dec1.summary.includes('KV 由 132 格增至 138 格'),
    { timeText: dec1.timeText, summary: dec1.summary.slice(0, 220) },
  );
  await setSpeed(2);
  await realClick('.llm-anim__play', { after: 140 });
  await waitFor(`parseFloat(document.querySelector('[data-testid="llm-anim"]').getAttribute('data-t')) >= 2.3`, 7000, 'single decode mid');
  await ensurePaused();
  await sleep(120);
  const dec1mid = await ev(READ_ROOT);
  const dec1px = await ev(READ_PIXELS);
  await shot('app-1token-decode-mid', { scrollSelector: '[data-testid="llm-anim"]' });
  check(results, 'app 单 token decode: 画面渲染（非空像素）且读数在 4.8s 内推进', dec1mid.sceneId === 'decode' && dec1mid.t >= 2.3 && dec1mid.t < 4.8 && pixelCheck('singleDecode', dec1px), { t: dec1mid.t, time: dec1mid.timeText, pixels: dec1px });

  // 取消不应用草稿
  await ensurePaused();
  await realClick('[data-testid="llm-anim-edit-toggle"]', { after: 260 });
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 4000, 'editor for cancel');
  await sleep(160);
  await setInputValue('[data-testid="llm-anim-prompt-input"]', '不该应用的改动');
  const summaryBeforeCancel = await ev(`document.querySelector('[data-testid="llm-anim-summary"]').textContent.trim()`);
  await realClick('[data-testid="llm-anim-cancel"]', { after: 280 });
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 4000, 'editor canceled');
  await sleep(160);
  const canceled = await ev(`({ summary: document.querySelector('[data-testid="llm-anim-summary"]').textContent.trim(), activeTestid: document.activeElement ? document.activeElement.getAttribute('data-testid') : null, editor: !!document.querySelector('[data-testid="llm-anim-editor"]'), sceneId: document.querySelector('[data-testid="llm-anim"]').getAttribute('data-scene-id') })`);
  check(
    results,
    'app 取消: 不应用草稿、保持当前场景摘要、焦点回到编辑按钮',
    canceled.editor === false && canceled.summary === summaryBeforeCancel && !canceled.summary.includes('不该应用的改动') && canceled.activeTestid === 'llm-anim-edit-toggle' && canceled.sceneId === 'decode',
    { canceled, summaryBeforeCancel },
  );

  // 回到月夜灯塔预设（恢复当前演示）
  await realClick('[data-testid="llm-anim-preset-lighthouse"]', { after: 320 });
  await waitFor(
    `(() => { const r = document.querySelector('[data-testid="llm-anim"]'); const s = document.querySelector('[data-testid="llm-anim-summary"]'); return r && r.getAttribute('data-scene-id') === 'input' && s && s.textContent.includes('这张图里有什么？光从哪里来？') && s.textContent.includes('月夜灯塔'); })()`,
    7000,
    'preset lighthouse restore',
  );
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing') === 'true'`, 4000, 'restore playing');
  await sleep(300);
  const restored = await ev(`({ presets: { lighthouse: document.querySelector('[data-testid="llm-anim-preset-lighthouse"]').getAttribute('aria-pressed'), cat: document.querySelector('[data-testid="llm-anim-preset-cat"]').getAttribute('aria-pressed') }, summary: document.querySelector('[data-testid="llm-anim-summary"]').textContent.trim(), status: document.querySelector('[data-testid="llm-anim-apply-status"]') ? document.querySelector('[data-testid="llm-anim-apply-status"]').textContent.trim() : null })`);
  check(results, 'app 预设恢复: 切回月夜灯塔后摘要/预设态恢复（lighthouse 选中）', restored.presets.lighthouse === 'true' && restored.presets.cat === 'false' && restored.summary.includes('月夜灯塔'), restored);

  // 应用篇键盘
  await ensurePaused();
  await realClick('[data-testid="llm-anim"] .llm-anim__stage-frame', { after: 200 });
  const appFocus = await ev(`document.activeElement === document.querySelector('[data-testid="llm-anim"]')`);
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(300);
  const appSpace = await ev(READ_ROOT);
  await pressKey(' ', 'Space', 32, ' ');
  await sleep(200);
  await pressKey('ArrowRight', 'ArrowRight', 39, undefined, 250);
  const appRight = await ev(READ_ROOT);
  await pressKey('ArrowLeft', 'ArrowLeft', 37, undefined, 250);
  const appLeft = await ev(READ_ROOT);
  check(
    results,
    'app 键盘: 聚焦舞台后 Space 播放/暂停、→/← 切换 7 幕',
    appFocus && appSpace.playing === 'true' && appSpace.t > 0 &&
      appRight.sceneId === 'tokenize' && appRight.counter === '02 / 07' &&
      appLeft.sceneId === 'input' && appLeft.counter === '01 / 07',
    { appFocus, space: { playing: appSpace.playing, t: appSpace.t }, right: appRight.sceneId, left: appLeft.sceneId },
  );

  // 1024×768 应用篇 + 编辑器
  await setViewport(1024, 768);
  await sleep(500);
  await ensurePaused();
  const appLayout1024 = await ev(`(() => {
    const root = document.querySelector('[data-testid="llm-anim"]');
    const rb = root.getBoundingClientRect();
    const tabs = Array.from(root.querySelectorAll('.llm-anim__scene-tab')).map((t) => { const b = t.getBoundingClientRect(); return { x: Math.round(b.x), right: Math.round(b.right), w: Math.round(b.width) }; });
    const nav = root.querySelector('.llm-anim__scene-tabs');
    return {
      viewport: { w: innerWidth, h: innerHeight, scrollW: document.documentElement.scrollWidth },
      root: { x: Math.round(rb.x), right: Math.round(rb.right), w: Math.round(rb.width), h: Math.round(rb.height) },
      tabs,
      nav: { scrollW: nav.scrollWidth, clientW: nav.clientWidth },
      tabCount: tabs.length,
    };
  })()`);
  check(
    results,
    'app-1024: 无横向溢出、7 个分幕 tab 在视口内',
    appLayout1024.viewport.scrollW <= appLayout1024.viewport.w + 1 &&
      appLayout1024.root.x >= -1 &&
      appLayout1024.root.right <= appLayout1024.viewport.w + 1 &&
      appLayout1024.tabCount === 7 &&
      appLayout1024.tabs.every((t) => t.w > 0 && t.x >= -1 && t.right <= appLayout1024.viewport.w + 1),
    appLayout1024,
  );
  await shot('app-lighthouse-1024x768', { scrollSelector: '[data-testid="llm-anim"]' });
  await shot('app-1024x768-top');
  await realClick('[data-testid="llm-anim-edit-toggle"]', { after: 300 });
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 4000, '1024 editor');
  await sleep(220);
  const editor1024 = await ev(`(() => { const e = document.querySelector('[data-testid="llm-anim-editor"]').getBoundingClientRect(); return { editor: { x: Math.round(e.x), right: Math.round(e.right), w: Math.round(e.width) }, viewport: { w: innerWidth, scrollW: document.documentElement.scrollWidth } }; })()`);
  check(
    results,
    'app-1024 编辑器: 无横向溢出且在视口内',
    editor1024.editor.x >= -1 && editor1024.editor.right <= editor1024.viewport.w + 1 && editor1024.viewport.scrollW <= editor1024.viewport.w + 1,
    editor1024,
  );
  await shot('app-editor-1024x768', { scrollSelector: '[data-testid="llm-anim-editor"]' });
  await realClick('[data-testid="llm-anim-cancel"]', { after: 250 });
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 4000, '1024 editor closed');
  await setViewport(1600, 1000);

  // ===== 事件/请求收口 =====
  await sleep(300);
  const localPrefix = 'http://127.0.0.1:5197/';
  const nonLocal = h.events.requests.filter((u) => !u.startsWith(localPrefix) && !u.startsWith('ws://127.0.0.1:5197/') && !u.startsWith('data:') && !u.startsWith('blob:'));
  // Vite dev 下浏览器自动请求 /favicon.ico 返回 404（README 已知限制：入口未声明 favicon 的开发服务器资源噪声，
  // 非 console error、非产品网络请求）；只过滤该精确路径，其余日志/失败响应一律要求为 0。
  const isFaviconNoise = (item) => {
    const url = typeof item === 'string' ? item : (item && item.url) || '';
    return /\/favicon\.ico(?:\?|$)/.test(url);
  };
  const realLogErrors = h.events.logErrors.filter((e) => !isFaviconNoise(e));
  const realBadResponses = h.events.badResponses.filter((e) => !isFaviconNoise(e));
  const faviconNoise = {
    logErrors: h.events.logErrors.length - realLogErrors.length,
    badResponses: h.events.badResponses.length - realBadResponses.length,
  };
  note(results, 'eventLog', {
    requestCount: h.events.requests.length,
    nonLocal,
    webSockets: h.events.webSockets,
    consoleErrors: h.events.consoleErrors,
    consoleWarnings: h.events.consoleWarnings,
    exceptions: h.events.exceptions,
    logErrors: h.events.logErrors,
    badResponses: h.events.badResponses,
    faviconNoise,
    realLogErrors,
    realBadResponses,
  });
  check(results, 'game events: 0 console error', h.events.consoleErrors.length === 0, h.events.consoleErrors);
  check(results, 'game events: 0 未捕获异常', h.events.exceptions.length === 0, h.events.exceptions);
  check(results, 'game events: 0 Log error 条目（排除 Vite dev 已知 /favicon.ico 404 资源噪声）', realLogErrors.length === 0, realLogErrors);
  check(results, 'game events: 0 失败响应（4xx/5xx；排除 /favicon.ico 404 噪声）', realBadResponses.length === 0, realBadResponses);
  check(results, 'game events: 0 非本地外部请求（全部请求仅 127.0.0.1:5197 开发服务）', nonLocal.length === 0, nonLocal);
});

// 若 series 场景在早期抛错，仍尝试记录事件并结束
try {
  if (!results.meta.events) {
    results.meta.events = {
      consoleErrors: h.events.consoleErrors,
      consoleWarnings: h.events.consoleWarnings,
      exceptions: h.events.exceptions,
      logErrors: h.events.logErrors,
      badResponses: h.events.badResponses,
      requests: h.events.requests,
      webSockets: h.events.webSockets,
    };
  }
  results.meta.screenshots = h.screenshots.slice();
  results.meta.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(QA_DIR, 'qa-game-results.json'), JSON.stringify(results, null, 2), 'utf8');
  const failed = results.meta.checks.filter((c) => !c.pass);
  console.log(`GAME DONE checks=${results.meta.checks.length} failed=${failed.length} shots=${h.screenshots.length}`);
  await h.close();
  process.exitCode = failed.length === 0 ? 0 : 1;
} catch (err) {
  console.error('WRITE FAILED', err);
  await h.close();
  process.exitCode = 2;
}
