// LLM 基础概念短片系列：真实浏览器验收（Edge headless + CDP）。
// 覆盖：系列页 7 集锁定/解锁/已看/搜索/进度、默认推荐、应用篇既有预设/编辑/上传、
// 7 集概念短片播放与 reduced、游戏内自动推荐逐集解锁、无可推荐不弹、浮层搜索/切换/关闭/已看、
// 重置存档、quickMode、键盘/焦点、1600×1000 与 1024×768 布局、0 console error/异常/远程请求。
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://127.0.0.1:5173/';
const PORT = 9431;
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'animation-series', 'qa');
const UDD = path.join(os.tmpdir(), 'edge-anim-series-qa-' + Date.now());
fs.mkdirSync(QA_DIR, { recursive: true });
fs.mkdirSync(UDD, { recursive: true });
// 修复 F-01/F-02 后重命名/移除的旧截图，避免遗留过期文件。
for (const stale of ['02-series-player-1600x1000.png', '34-modal-auto-1024x768-bottom.png']) {
  fs.rmSync(path.join(QA_DIR, stale), { force: true });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SAVE_KEY = 'llm-agent-sim/save';
const OLD_KEY = 'llm-agent-sim/game-animation-seen';
const SEEN_PREFIX = 'llm-agent-sim/animation-series-seen/';
const EP_IDS = [
  'attention',
  'self-attention',
  'transformer',
  'tokens-embeddings',
  'positional-encoding',
  'ffn-residual-layernorm',
  'kv-cache-generation',
];
const EP = {
  attention: {
    order: 1,
    title: '注意力机制：模型如何“看重点”',
    short: '注意力',
    conceptTag: '注意力机制 · Attention',
    hookTitle: '模型该看哪儿？',
  },
  'self-attention': {
    order: 2,
    title: '自注意力与多头注意力：词与词互相打分',
    short: '自注意力',
    conceptTag: '自注意力与多头注意力 · Self-Attention & Multi-Head',
    hookTitle: '谁在注意谁？',
  },
  transformer: {
    order: 3,
    title: 'Transformer 架构：一层层堆起来的积木',
    short: 'Transformer',
    conceptTag: 'Transformer 架构 · Architecture',
    hookTitle: '模型长什么样？',
  },
  'tokens-embeddings': {
    order: 4,
    title: '词元与嵌入：文字怎样变成向量',
    short: '词元与嵌入',
    conceptTag: '词元与嵌入 · Tokens & Embeddings',
    hookTitle: '文字怎么进模型？',
  },
  'positional-encoding': {
    order: 5,
    title: '位置编码：词序从哪里来',
    short: '位置编码',
    conceptTag: '位置编码 · Positional Encoding',
    hookTitle: '顺序去哪儿了？',
  },
  'ffn-residual-layernorm': {
    order: 6,
    title: '前馈网络、残差与层归一化：每层的加工与稳定器',
    short: '前馈与残差',
    conceptTag: '前馈网络 · 残差 · LayerNorm',
    hookTitle: '一层里除了注意力还有什么？',
  },
  'kv-cache-generation': {
    order: 7,
    title: 'KV Cache 与自回归生成：一个词一个词往外蹦',
    short: 'KV Cache',
    conceptTag: 'KV Cache 与自回归生成',
    hookTitle: '回答为什么一个词一个词出来？',
  },
};
const ALL_LEVELS = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6'];
const settledRun = JSON.parse(
  fs.readFileSync(path.join(QA_DIR, 'settled-run-fixture.json'), 'utf8'),
);

// 上传用 1×1 PNG（本地测试文件）
const uploadPng = path.join(QA_DIR, 'qa-upload.png');
fs.writeFileSync(
  uploadPng,
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
);

const screenshotNames = [];
const results = {
  meta: {
    startedAt: new Date().toISOString(),
    base: BASE,
    edge: EDGE,
    viewports: ['1600x1000', '1024x768'],
    checks: [],
    states: {},
    screenshots: [],
    consoleErrors: [],
    exceptions: [],
    logErrors: [],
    externalRequests: [],
  },
};
function check(name, cond, detail) {
  const pass = Boolean(cond);
  results.meta.checks.push({ name, pass, ...(pass ? {} : { detail: detail === undefined ? null : detail }) });
  console.log((pass ? 'PASS ' : 'FAIL ') + name);
  if (!pass && detail !== undefined) {
    console.log('  detail=' + JSON.stringify(detail).slice(0, 600));
  }
}
function note(key, value) {
  results.meta.states[key] = value;
}
/** F-03：控件在视口内必须同时满足 x>=0、y>=0、right<=innerW、bottom<=innerH。 */
function inViewport(r, innerW, innerH) {
  return !!r && r.x >= 0 && r.y >= 0 && r.right <= innerW + 1 && r.bottom <= innerH + 1;
}
/** F-01：系列主页 1600×1000（编辑器关闭）首屏一屏可见且关键控件/页脚都在视口内。 */
function seriesFirstScreen(s) {
  const l = s.layout;
  const rects = {
    back: l.backRect,
    progress: l.progressRect,
    search: l.searchRect,
    catalog: l.catalogRect,
    app: l.appRect,
    detail: l.detailHeadRect,
    player: l.playerRect,
    canvas: l.canvasRect,
    caption: l.captionBarRect,
    tabs: l.tabsRect,
    controls: l.controlsRect,
    play: l.playRect,
    foot: l.footRect,
  };
  const missing = Object.entries(rects).filter(([, r]) => !r).map(([k]) => k);
  const outside = Object.entries(rects).filter(([, r]) => !inViewport(r, l.innerW, l.innerH)).map(([k, r]) => ({ k, r }));
  return {
    ok: missing.length === 0 && outside.length === 0 && l.scrollH <= l.innerH + 1 && l.scrollW <= l.innerW + 1 && l.scrollY === 0,
    missing,
    outside,
    scrollH: l.scrollH,
    scrollY: l.scrollY,
    innerH: l.innerH,
    innerW: l.innerW,
    scrollW: l.scrollW,
    rects,
  };
}
/** F-02/F-03：浮层初始打开态（不做 scrollTop=0 掩盖）内容适配 dialog 且关键控件全在视口内。 */
function modalInitialFit(m) {
  const l = m.layout;
  const rects = [
    m.modalRect,
    m.titleRect,
    m.currentRect,
    m.closeRect,
    m.searchRect,
    m.appRect,
    m.playRect,
    ...(m.chipRects || []),
    ...(m.presetRects || []),
  ];
  const bad = rects.filter((r) => !inViewport(r, l.innerW, l.innerH)).length;
  return {
    ok:
      m.open &&
      m.scrollTop === 0 &&
      m.modalScroll &&
      m.modalScroll.scrollH <= m.modalScroll.clientH + 1 &&
      m.modalScroll.scrollW <= m.modalScroll.clientW + 1 &&
      m.chipRects &&
      m.chipRects.length === 7 &&
      bad === 0,
    bad,
    scrollTop: m.scrollTop,
    modalScroll: m.modalScroll,
    innerW: l.innerW,
    innerH: l.innerH,
    modalRect: m.modalRect,
    titleRect: m.titleRect,
    currentRect: m.currentRect,
    closeRect: m.closeRect,
    searchRect: m.searchRect,
    appRect: m.appRect,
    playRect: m.playRect,
    chipRects: m.chipRects,
    presetRects: m.presetRects,
  };
}

// ---------- CDP ----------
const child = spawn(
  EDGE,
  [
    '--headless=new',
    '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + UDD,
    '--window-size=1600,1000',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function getTarget() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await sleep(200);
  }
  throw new Error('Edge CDP target not found');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
const events = { consoleErrors: [], exceptions: [], logErrors: [], consoleWarnings: [], badResponses: [], requests: [] };
ws.addEventListener('message', (evt) => {
  const msg = JSON.parse(evt.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    events.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'warning') {
    events.consoleWarnings.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    events.exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    const entry = msg.params.entry;
    events.logErrors.push({ text: entry.text, url: entry.url || null, source: entry.source || null });
  }
  if (msg.method === 'Network.responseReceived' && msg.params.response && msg.params.response.status >= 400) {
    events.badResponses.push({ url: msg.params.response.url, status: msg.params.response.status });
  }
  if (msg.method === 'Network.requestWillBeSent') events.requests.push(msg.params.request.url);
});
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) {
    throw new Error(
      'eval: ' +
        ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text),
    );
  }
  return r.result.value;
}
async function waitFor(expression, timeout = 10000, label = expression) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await ev(expression)) return true;
    } catch {}
    await sleep(60);
  }
  throw new Error('waitFor timeout: ' + label);
}
async function setViewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(220);
}
async function setMedia(value) {
  await send('Emulation.setEmulatedMedia', {
    features: value === null ? [] : [{ name: 'prefers-reduced-motion', value }],
  });
  await sleep(140);
}
async function realClick(selector, text = null) {
  const info = await ev(`(() => {
    const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
    const el = ${
      text === null
        ? 'els[0]'
        : `els.find((e) => (e.textContent || '').includes(${JSON.stringify(text)}))`
    };
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, text: (el.textContent || '').trim().slice(0, 50), disabled: !!el.disabled, testid: el.getAttribute('data-testid') };
  })()`);
  if (!info) throw new Error('click target missing: ' + selector + (text ? ' text=' + text : ''));
  if (info.w === 0 || info.h === 0) throw new Error('zero-size click target: ' + selector);
  await sleep(40);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(180);
  return info;
}
async function setInputValue(selector, value) {
  const res = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  if (!res) throw new Error('input missing: ' + selector);
  await sleep(160);
}
async function setFiles(selector, files) {
  await send('DOM.enable');
  const { root } = await send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
  if (!nodeId) throw new Error('file input missing: ' + selector);
  await send('DOM.setFileInputFiles', { nodeId, files });
  await sleep(500);
}
async function pressKey(key, code, vk, text = undefined) {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await send('Input.dispatchKeyEvent', {
    type: text ? 'keyDown' : 'rawKeyDown',
    ...base,
    ...(text ? { text } : {}),
  });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(200);
}
async function shot(name) {
  await sleep(120);
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(QA_DIR, name + '.png'), Buffer.from(res.data, 'base64'));
  screenshotNames.push(name + '.png');
  console.log('SHOT ' + name);
}
async function clearScroll() {
  await ev('window.scrollTo(0, 0)');
  await sleep(120);
}

// ---------- 状态读取 ----------
const playerInfoJs = `(() => {
  const root = document.querySelector('[data-testid="llm-anim"]');
  if (!root) return null;
  const isConcept = root.getAttribute('data-anim-kind') === 'concept';
  const canvas = root.querySelector('canvas');
  const sceneTitle = root.querySelector('[data-testid="concept-anim-scene-title"], [data-testid="llm-anim-scene-title"]');
  const summary = root.querySelector('[data-testid="concept-anim-summary"], [data-testid="llm-anim-summary"]');
  const caption = root.querySelector('[data-testid="concept-anim-caption"], [data-testid="llm-anim-caption"]');
  const play = root.querySelector('.llm-anim__play');
  const hint = root.querySelector('.llm-anim__reduced-hint');
  const time = root.querySelector('.llm-anim__time-readout');
  const tabs = Array.from(root.querySelectorAll('.llm-anim__scene-tab'));
  const descIds = (canvas ? (canvas.getAttribute('aria-describedby') || '') : '').split(/\\s+/).filter(Boolean);
  const active = document.activeElement;
  return {
    kind: root.getAttribute('data-anim-kind'),
    episodeId: root.getAttribute('data-episode-id'),
    sceneId: root.getAttribute('data-scene-id'),
    sceneIndex: root.getAttribute('data-scene-index'),
    t: root.getAttribute('data-t'),
    playing: root.getAttribute('data-playing'),
    speed: root.getAttribute('data-speed'),
    reduced: root.getAttribute('data-reduced'),
    pauseHint: root.getAttribute('data-pause-hint'),
    isConcept,
    sceneTitleTag: sceneTitle ? sceneTitle.tagName : null,
    sceneTitle: sceneTitle ? (sceneTitle.textContent || '').trim() : null,
    summary: summary ? (summary.textContent || '').trim() : null,
    caption: caption ? (caption.textContent || '').trim() : null,
    captionLive: caption ? caption.getAttribute('aria-live') : null,
    playText: play ? (play.textContent || '').trim() : null,
    playAria: play ? play.getAttribute('aria-label') : null,
    playMode: play ? play.getAttribute('data-mode') : null,
    reducedHintHidden: hint ? hint.hasAttribute('hidden') : null,
    reducedHintText: hint ? (hint.textContent || '').trim() : null,
    timeText: time ? (time.textContent || '').trim() : null,
    tabs: tabs.map((tab) => ({ scene: tab.getAttribute('data-scene'), current: tab.getAttribute('aria-current'), text: (tab.textContent || '').trim() })),
    canvas: canvas ? {
      width: canvas.getAttribute('width'),
      height: canvas.getAttribute('height'),
      role: canvas.getAttribute('role'),
      ariaLabel: canvas.getAttribute('aria-label'),
      describedBy: descIds,
      descTargetsExist: descIds.every((id) => !!document.getElementById(id)),
    } : null,
    hasEditor: !!root.querySelector('[data-testid="llm-anim-editor"]'),
    fileInputs: root.querySelectorAll('input[type="file"]').length,
    innerMains: root.querySelectorAll('main').length,
    focus: active ? { tag: active.tagName, cls: String(active.className || ''), testid: active.getAttribute('data-testid') || null, text: (active.textContent || '').trim().slice(0, 30) } : null,
  };
})()`;

const seenKeysJs = `(() => {
  const out = { old: localStorage.getItem(${JSON.stringify(OLD_KEY)}) };
  for (const id of ${JSON.stringify(EP_IDS)}) out[id] = localStorage.getItem(${JSON.stringify(SEEN_PREFIX)} + id);
  return out;
})()`;

const readSeries = () =>
  ev(`(() => {
    const q = (s) => document.querySelector(s);
    const qa = (s) => Array.from(document.querySelectorAll(s));
    const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; };
    const episodeButtons = qa('[data-testid^="series-episode-"]').map((el) => ({
      id: (el.getAttribute('data-testid') || '').replace('series-episode-', ''),
      state: el.getAttribute('data-state'),
      disabled: !!el.disabled,
      ariaCurrent: el.getAttribute('aria-current'),
      hint: el.querySelector('.llm-anim-series__episode-hint') ? (el.querySelector('.llm-anim-series__episode-hint').textContent || '').trim() : null,
      text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 100),
    }));
    const app = q('[data-testid="series-app-entry"]');
    const editor = q('[data-testid="llm-anim-editor"]');
    const label = q('label[for]');
    const searchInput = q('[data-testid="series-search"]');
    const labelForSearch = searchInput ? q('label[for="' + searchInput.id + '"]') : null;
    return {
      h1s: qa('h1').map((e) => (e.textContent || '').trim()),
      h2s: qa('h2').map((e) => (e.textContent || '').trim()),
      h3s: qa('h3').map((e) => (e.textContent || '').trim()),
      mainsCount: qa('main').length,
      progress: (q('[data-testid="series-progress"]') || {}).textContent || null,
      searchStatus: (q('[data-testid="series-search-status"]') || {}).textContent || null,
      searchStatusRole: q('[data-testid="series-search-status"]') ? q('[data-testid="series-search-status"]').getAttribute('role') : null,
      searchStatusLive: q('[data-testid="series-search-status"]') ? q('[data-testid="series-search-status"]').getAttribute('aria-live') : null,
      searchValue: searchInput ? searchInput.value : null,
      searchType: searchInput ? searchInput.getAttribute('type') : null,
      searchPlaceholder: searchInput ? searchInput.getAttribute('placeholder') : null,
      searchLabelText: labelForSearch ? (labelForSearch.textContent || '').trim() : null,
      searchClear: !!q('[data-testid="series-search-clear"]'),
      searchEmpty: q('[data-testid="series-search-empty"]') ? (q('[data-testid="series-search-empty"]').textContent || '').trim() : null,
      episodes: episodeButtons,
      appEntry: app ? {
        state: app.getAttribute('data-state'),
        ariaCurrent: app.getAttribute('aria-current'),
        text: (app.textContent || '').trim().replace(/\\s+/g, ' '),
      } : null,
      detailTitle: q('.llm-anim-series__detail-title') ? (q('.llm-anim-series__detail-title').textContent || '').trim() : null,
      detailMeta: q('.llm-anim-series__detail-meta') ? (q('.llm-anim-series__detail-meta').textContent || '').trim().replace(/\\s+/g, ' ') : null,
      tagline: q('.llm-anim-series__tagline') ? (q('.llm-anim-series__tagline').textContent || '').trim() : null,
      fixedNote: q('.llm-anim-series__fixed-note') ? (q('.llm-anim-series__fixed-note').textContent || '').trim() : null,
      presets: qa('[data-testid^="llm-anim-preset-"]').map((el) => ({ testid: el.getAttribute('data-testid'), pressed: el.getAttribute('aria-pressed'), text: (el.textContent || '').trim() })),
      editToggle: q('[data-testid="llm-anim-edit-toggle"]') ? { text: (q('[data-testid="llm-anim-edit-toggle"]').textContent || '').trim(), expanded: q('[data-testid="llm-anim-edit-toggle"]').getAttribute('aria-expanded') } : null,
      editor: editor ? {
        prompt: q('[data-testid="llm-anim-prompt-input"]') ? q('[data-testid="llm-anim-prompt-input"]').value : null,
        answer: q('[data-testid="llm-anim-answer-input"]') ? q('[data-testid="llm-anim-answer-input"]').value : null,
        errors: q('[data-testid="llm-anim-editor-errors"]') ? (q('[data-testid="llm-anim-editor-errors"]').textContent || '').trim() : null,
        applyDisabled: q('[data-testid="llm-anim-apply"]') ? !!q('[data-testid="llm-anim-apply"]').disabled : null,
        imageName: q('[data-testid="llm-anim-image-name"]') ? (q('[data-testid="llm-anim-image-name"]').textContent || '').trim() : null,
        previewImg: !!q('[data-testid="llm-anim-image-preview"] img'),
        fileInputs: qa('[data-testid="llm-anim-editor"] input[type="file"]').length,
        rect: rect(editor),
      } : null,
      applyStatus: q('[data-testid="llm-anim-apply-status"]') ? (q('[data-testid="llm-anim-apply-status"]').textContent || '').trim() : null,
      foot: q('.llm-anim-screen__foot') ? (q('.llm-anim-screen__foot').textContent || '').trim() : null,
      backText: q('[data-testid="llm-anim-back"]') ? (q('[data-testid="llm-anim-back"]').textContent || '').trim() : null,
      player: (${playerInfoJs}),
      seenKeys: ${seenKeysJs},
      saveRaw: localStorage.getItem(${JSON.stringify(SAVE_KEY)}),
      layout: {
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
        scrollH: document.documentElement.scrollHeight,
        bodyScrollW: document.body.scrollWidth,
        scrollY: Math.round(window.scrollY),
        screenRect: rect(q('[data-testid="llm-animation-screen"]')),
        backRect: rect(q('[data-testid="llm-anim-back"]')),
        progressRect: rect(q('[data-testid="series-progress"]')),
        searchRect: rect(q('[data-testid="series-search"]')),
        catalogRect: rect(q('.llm-anim-series__catalog')),
        appRect: rect(q('[data-testid="series-app-entry"]')),
        detailRect: rect(q('.llm-anim-series__detail')),
        detailHeadRect: rect(q('.llm-anim-series__detail-head')),
        playerRect: rect(q('[data-testid="llm-anim"]')),
        canvasRect: rect(q('[data-testid="llm-anim"] canvas')),
        captionBarRect: rect(q('.llm-anim__caption-bar')),
        tabsRect: rect(q('.llm-anim__scene-tabs')),
        controlsRect: rect(q('.llm-anim__controls')),
        playRect: rect(q('.llm-anim__play')),
        footRect: rect(q('.llm-anim-screen__foot')),
      },
    };
  })()`);

const readModal = () =>
  ev(`(() => {
    const q = (s) => document.querySelector(s);
    const qa = (s) => Array.from(document.querySelectorAll(s));
    const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; };
    const modal = q('[data-testid="game-animation-modal"]');
    const chips = qa('[data-testid^="game-animation-episode-"]').map((el) => ({
      id: (el.getAttribute('data-testid') || '').replace('game-animation-episode-', ''),
      state: el.getAttribute('data-state'),
      disabled: !!el.disabled,
      ariaCurrent: el.getAttribute('aria-current'),
      hint: el.querySelector('.llm-anim-game__episode-hint') ? (el.querySelector('.llm-anim-game__episode-hint').textContent || '').trim() : null,
      text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 100),
    }));
    const app = q('[data-testid="game-animation-app"]');
    const searchInput = q('[data-testid="game-animation-search"]');
    const labelForSearch = searchInput ? q('label[for="' + searchInput.id + '"]') : null;
    return {
      open: modal ? modal.hasAttribute('open') : false,
      present: !!modal,
      title: q('#game-animation-title') ? (q('#game-animation-title').textContent || '').trim() : null,
      titleTag: q('#game-animation-title') ? q('#game-animation-title').tagName : null,
      current: q('[data-testid="game-animation-current"]') ? (q('[data-testid="game-animation-current"]').textContent || '').trim() : null,
      closeText: q('[data-testid="game-animation-close"]') ? (q('[data-testid="game-animation-close"]').textContent || '').trim() : null,
      chips,
      appChip: app ? {
        ariaCurrent: app.getAttribute('aria-current'),
        text: (app.textContent || '').trim(),
        disabled: !!app.disabled,
      } : null,
      searchValue: searchInput ? searchInput.value : null,
      searchPlaceholder: searchInput ? searchInput.getAttribute('placeholder') : null,
      searchLabelText: labelForSearch ? (labelForSearch.textContent || '').trim() : null,
      searchStatus: q('[data-testid="game-animation-search-status"]') ? (q('[data-testid="game-animation-search-status"]').textContent || '').trim() : null,
      searchStatusRole: q('[data-testid="game-animation-search-status"]') ? q('[data-testid="game-animation-search-status"]').getAttribute('role') : null,
      searchClear: !!q('[data-testid="game-animation-search-clear"]'),
      searchEmpty: q('[data-testid="game-animation-search-empty"]') ? (q('[data-testid="game-animation-search-empty"]').textContent || '').trim() : null,
      presets: qa('[data-testid^="game-animation-preset-"]').map((el) => ({ testid: el.getAttribute('data-testid'), pressed: el.getAttribute('aria-pressed'), text: (el.textContent || '').trim() })),
      editorPresent: !!q('[data-testid="llm-anim-editor"]'),
      fileInputs: qa('input[type="file"]').length,
      player: (${playerInfoJs}),
      seenKeys: ${seenKeysJs},
      saveRaw: localStorage.getItem(${JSON.stringify(SAVE_KEY)}),
      gamePresent: !!q('[data-testid="agent-os-status"]'),
      conceptCard: !!q('[data-testid="concept-card"]'),
      modalRect: rect(modal),
      modalScroll: modal ? { scrollW: modal.scrollWidth, clientW: modal.clientWidth, scrollH: modal.scrollHeight, clientH: modal.clientHeight } : null,
      scrollTop: modal ? Math.round(modal.scrollTop) : null,
      titleRect: rect(q('#game-animation-title')),
      currentRect: rect(q('[data-testid="game-animation-current"]')),
      chipRects: qa('[data-testid^="game-animation-episode-"]').map((el) => rect(el)),
      appRect: rect(app),
      presetRects: qa('[data-testid^="game-animation-preset-"]').map((el) => rect(el)),
      playerRect: rect(q('[data-testid="llm-anim"]')),
      searchRect: rect(searchInput),
      closeRect: rect(q('[data-testid="game-animation-close"]')),
      playRect: rect(q('.llm-anim__play')),
      layout: {
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
        scrollH: document.documentElement.scrollHeight,
        bodyScrollW: document.body.scrollWidth,
      },
    };
  })()`);

// ---------- 种子数据 ----------
function buildSave({ best = {}, prefs = {}, run = null, seenConceptCards = ALL_LEVELS } = {}) {
  const bestMap = {};
  for (const [levelId, stars] of Object.entries(best)) {
    bestMap[levelId] = { total: stars * 10, stars, steps: 1, tokens: 1, at: '2026-12-16T00:00:00.000Z' };
  }
  return {
    version: 2,
    savedAt: '2026-12-16T00:00:00.000Z',
    progress: {
      unlocked: [...ALL_LEVELS, 'sandbox'],
      best: bestMap,
      sandbox: { best: 0, runs: 0 },
      seenIntro: true,
      seenConceptCards,
      habit: null,
      habitHistory: [],
      migratedFromV1: false,
    },
    run,
    prefs: { sound: false, reduceMotion: false, detailMode: false, llmAssist: false, quickMode: false, ...prefs },
  };
}
function bestFromCleared(cleared, stars = 1) {
  const best = {};
  for (const id of ALL_LEVELS.slice(0, cleared)) best[id] = stars;
  return best;
}
async function seed({ best = {}, prefs = {}, run = null, seen = [], oldSeen = null, seenConceptCards = ALL_LEVELS } = {}) {
  const save = buildSave({ best, prefs, run, seenConceptCards });
  const originOk = await ev(`location.origin === 'http://127.0.0.1:5173'`).catch(() => false);
  if (!originOk) {
    await send('Page.navigate', { url: BASE });
    await sleep(350);
    await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 10000, 'title before seed');
    await sleep(150);
  }
  await ev(`(() => {
    localStorage.clear();
    localStorage.setItem('llm-agent-sim/intro-seen', '1');
    localStorage.setItem(${JSON.stringify(SAVE_KEY)}, ${JSON.stringify(JSON.stringify(save))});
    for (const id of ${JSON.stringify(seen)}) localStorage.setItem(${JSON.stringify(SEEN_PREFIX)} + id, '1');
    ${oldSeen === null ? '' : `localStorage.setItem(${JSON.stringify(OLD_KEY)}, ${JSON.stringify(String(oldSeen))});`}
  })()`);
  await send('Page.navigate', { url: BASE });
  await sleep(250);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 10000, 'title screen');
  await sleep(200);
}
async function openSeriesFromTitle() {
  await realClick('[data-testid="open-llm-animation"]');
  await waitFor(`document.querySelector('[data-testid="llm-animation-screen"]') !== null`, 5000, 'series screen');
  await sleep(700);
}
async function enterGameFromTitle() {
  await realClick('.title__actions .btn--primary');
  await sleep(900);
}
async function closeModalIfAny() {
  if (await ev(`!!document.querySelector('[data-testid="game-animation-modal"]')`)) {
    await realClick('[data-testid="game-animation-close"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'modal closed');
    await sleep(200);
  }
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: "try { localStorage.setItem('llm-agent-sim/intro-seen', '1'); } catch (e) {}",
});

// ---------- 静态检查 ----------
const staticChecks = { cssForbidden: {}, cssUnscoped: [], episodePlaceholders: {}, moduleForbidden: [] };
{
  const css = fs.readFileSync(path.join(ROOT, 'src', 'styles', 'llm-animation.css'), 'utf8');
  for (const token of ['color-mix(', ':has(', '@container', 'oklch(', 'light-dark(']) {
    staticChecks.cssForbidden[token] = (css.split(token).length - 1);
  }
  const lines = css.split(/\r?\n/);
  const unscoped = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line.endsWith('{')) continue;
    if (!line.startsWith('.') && !line.startsWith('#') && !line.startsWith('@') && !line.startsWith('from') && !line.startsWith('to') && !/^\d+%/.test(line) && !line.startsWith('/*')) continue;
    if (line.startsWith('@') || /^(from|to|\d+%)/.test(line) || line.startsWith('/*')) continue;
    if (!line.includes('.llm-anim')) unscoped.push(`${i + 1}: ${line}`);
  }
  staticChecks.cssUnscoped = unscoped;
  for (const id of EP_IDS) {
    const file = path.join(ROOT, 'src', 'features', 'animation-series', 'episodes', `${id}.ts`);
    const src = fs.readFileSync(file, 'utf8');
    staticChecks.episodePlaceholders[id] = {
      exists: true,
      placeholder: /脚本占位|待对应剧集作者替换|占位/u.test(src),
      forbidden: ['Math.random', 'Date.now', 'new Date(', 'localStorage', 'fetch('].filter((t) => src.includes(t)),
      exportsDefault: /export default episode;/.test(src),
    };
  }
  const seriesDir = path.join(ROOT, 'src', 'features', 'animation-series');
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  for (const file of walk(seriesDir)) {
    if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;
    const src = fs.readFileSync(file, 'utf8');
    for (const token of ['Math.random', 'Date.now', 'new Date(', 'fetch(', 'XMLHttpRequest', 'WebSocket', 'localStorage']) {
      if (src.includes(token)) staticChecks.moduleForbidden.push(`${path.relative(ROOT, file)}:${token}`);
    }
  }
  const conceptPlayerSrc = fs.readFileSync(path.join(seriesDir, 'ConceptEpisodePlayer.tsx'), 'utf8');
  const e05Src = fs.readFileSync(path.join(seriesDir, 'episodes', 'positional-encoding.ts'), 'utf8');
  const rendererSrc = fs.readFileSync(path.join(seriesDir, 'conceptRenderer.ts'), 'utf8');
  staticChecks.repairFixes = {
    f05RendererFitLine: rendererSrc.includes('fitLine'),
    f06PlayerNoMainTag: !/<main[\s>]/.test(conceptPlayerSrc),
    f06PlayerDivMainClass: conceptPlayerSrc.includes('className="llm-anim__main"'),
    e05NewBullet: e05Src.includes('正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法'),
    e05OldBullet: e05Src.includes('正弦/可学习/RoPE 都是常见做法'),
  };
  note('static', staticChecks);
  check('static: CSS 禁用特性 0 命中', Object.values(staticChecks.cssForbidden).every((n) => n === 0), staticChecks.cssForbidden);
  check('static: CSS 新样式均以 .llm-anim 作用域', staticChecks.cssUnscoped.length === 0, staticChecks.cssUnscoped);
  check(
    'static: 7 集剧集文件无占位文案/无随机墙钟网络存储/默认导出合法',
    EP_IDS.every((id) => staticChecks.episodePlaceholders[id] && !staticChecks.episodePlaceholders[id].placeholder && staticChecks.episodePlaceholders[id].forbidden.length === 0 && staticChecks.episodePlaceholders[id].exportsDefault),
    staticChecks.episodePlaceholders,
  );
  check('static: animation-series 模块不含随机/墙钟/网络/存储', staticChecks.moduleForbidden.length === 0, staticChecks.moduleForbidden);
  check(
    'static: F-05 渲染器安全区适配存在（fitLine）、F-06 概念播放器无 main 标签、E05 新表述已同步',
    staticChecks.repairFixes.f05RendererFitLine && staticChecks.repairFixes.f06PlayerNoMainTag && staticChecks.repairFixes.f06PlayerDivMainClass && staticChecks.repairFixes.e05NewBullet && !staticChecks.repairFixes.e05OldBullet,
    staticChecks.repairFixes,
  );
}

// ---------- 场景 ----------
async function scenario(name, fn) {
  console.log('=== SCENARIO ' + name + ' ===');
  try {
    await fn();
  } catch (err) {
    check(`scenario:${name}`, false, String((err && err.stack) || err).slice(0, 900));
    console.error('SCENARIO FAILED ' + name + ': ' + ((err && err.stack) || err));
  }
}

try {
  await setMedia('no-preference');
  await setViewport(1600, 1000);

  // ===== 场景 1：系列主页默认态（0 通关 / 全新已看） =====
  await scenario('series-default', async () => {
    await seed({ best: {}, seen: [] });
    const before = await ev(seenKeysJs);
    const saveBeforeOpen = await ev(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`);
    await openSeriesFromTitle();
    const s = await readSeries();
    note('seriesDefault', s);
    check('series: 唯一 h1 为系列标题', s.h1s.length === 1 && s.h1s[0] === 'LLM 基础概念短片系列', s.h1s);
    check('series: h2 为默认选中第 1 集标题', s.h2s[0] === EP.attention.title, s.h2s);
    check('series: 播放器场景标题为 h3', s.h3s.length >= 1 && s.h3s[0].startsWith('01 · ') && s.player?.sceneTitleTag === 'H3', s.h3s);
    check('series: 进度为 已解锁 1 / 7 · 已看 0 / 7', s.progress === '已解锁 1 / 7 · 已看 0 / 7', s.progress);
    check('series: 7 集目录按固定顺序渲染', s.episodes.length === 7 && s.episodes.map((e) => e.id).join(',') === EP_IDS.join(','), s.episodes.map((e) => e.id));
    const locked = s.episodes.slice(1);
    check(
      'series: 第 1 集未看可选，第 2–7 集锁定禁用并显示解锁条件',
      s.episodes[0].state === 'unseen' && !s.episodes[0].disabled && s.episodes[0].ariaCurrent === 'true' &&
        locked.every((e, i) => e.state === 'locked' && e.disabled && e.hint === `锁定 · 通关第 ${i + 1} 关解锁`),
      s.episodes,
    );
    check('series: 每集卡片含 30 秒 与短标签', s.episodes.every((e, i) => e.text.includes('30 秒') && e.text.includes(EP[EP_IDS[i]].short)), s.episodes.map((e) => e.text));
    check('series: 搜索默认 共 7 集，label/placeholder/type 正确', s.searchStatus === '共 7 集' && s.searchLabelText === '搜索剧集' && s.searchType === 'search' && s.searchPlaceholder === '搜索概念：注意力 / Transformer / KV Cache', { status: s.searchStatus, label: s.searchLabelText });
    check('series: 搜索状态 role=status aria-live=polite', s.searchStatusRole === 'status' && s.searchStatusLive === 'polite', { role: s.searchStatusRole, live: s.searchStatusLive });
    check('series: 应用篇入口独立且未看', s.appEntry && s.appEntry.state === 'unseen' && s.appEntry.text.includes('应用篇 · 多模态读图') && s.appEntry.text.includes('多模态大模型如何读懂一张图 · 7 幕 · 108 秒'), s.appEntry);
    const p = s.player;
    check(
      'series: 概念播放器默认自动播放第 1 集（data-anim-kind/data-episode-id/playing）',
      p && p.kind === 'concept' && p.episodeId === 'attention' && p.sceneId === 'hook' && p.playing === 'true' && p.reduced === 'false' && p.kind === 'concept',
      p && { kind: p.kind, id: p.episodeId, scene: p.sceneId, playing: p.playing, t: p.t },
    );
    check('series: 播放器时间在推进（data-t > 0）', p && Number(p.t) > 0.2, p && p.t);
    check('series: canvas role=img 16:9 渲染且随幕 aria-label/aria-describedby 有效', p && p.canvas && p.canvas.role === 'img' && Math.abs(Number(p.canvas.width) / Number(p.canvas.height) - 16 / 9) < 0.02 && p.canvas.ariaLabel && p.canvas.ariaLabel.includes('第 1 幕') && p.canvas.descTargetsExist, p && p.canvas);
    check('series: 字幕 aria-live=polite 且摘要/字幕非空', p && p.captionLive === 'polite' && p.summary.length > 0 && p.caption.length > 0, p && { live: p.captionLive, summary: p.summary?.slice(0, 40), caption: p.caption });
    check('series: 4 个分幕 tab 仅当前项 aria-current=step', p && p.tabs.length === 4 && p.tabs.filter((t) => t.current === 'step').length === 1 && p.tabs[0].current === 'step', p && p.tabs);
    check('series: 概念集不显示预设/编辑/上传', s.presets.length === 0 && !s.editToggle && !s.editor && s.player && !s.player.hasEditor && s.player.fileInputs === 0, { presets: s.presets.length, edit: s.editToggle });
    check('series: 页面加载不写任何已看键', JSON.stringify(s.seenKeys) === JSON.stringify(before), { before, after: s.seenKeys });
    check('series: 打开页面不改写存档', s.saveRaw !== null && s.saveRaw === saveBeforeOpen, 'save changed');
    check('series: 页脚含教学示意/已看仅本机/固定内容说明', s.foot && s.foot.includes('教学示意') && s.foot.includes('不写入存档') && s.foot.includes('不提供编辑/上传'), s.foot);
    const first = seriesFirstScreen(s);
    check('series: 1600×1000 首屏高度不超过视口且无横向溢出（一屏可见，F-01）', s.layout.scrollH <= s.layout.innerH + 1 && s.layout.scrollW <= s.layout.innerW + 1 && s.layout.scrollY === 0, { scrollH: s.layout.scrollH, innerH: s.layout.innerH, scrollW: s.layout.scrollW, bodyScrollW: s.layout.bodyScrollW, scrollY: s.layout.scrollY });
    check('series: 1600×1000 顶栏/搜索/目录/应用篇/详情/画布/字幕/分幕/播放控件/页脚全部在视口内（F-01/F-03）', first.ok, first);
    check('series: 仅 1 个 main landmark 且概念播放器内无 main（F-06）', s.mainsCount === 1 && p.innerMains === 0, { mainsCount: s.mainsCount, innerMains: p.innerMains });
    await clearScroll();
    await shot('01-series-default-1600x1000');

    // 分幕 / 播放控制 / 速度
    await realClick('.llm-anim__scene-tab[data-scene="breakdown"]');
    let p2 = await ev(playerInfoJs);
    check('series: 点击拆解 tab 切幕并更新标题/摘要', p2.sceneId === 'breakdown' && p2.sceneTitle.startsWith('02 · ') && p2.tabs.find((t) => t.scene === 'breakdown').current === 'step' && p2.summary.includes('用 Query 和每个 Key 做点积，得到相关性分数。') && p2.summary.includes('分数过 softmax，变成和为 1 的注意力权重。') && p2.summary.includes('用权重对 Value 加权求和，得到这一位置的输出。'), { scene: p2.sceneId, title: p2.sceneTitle, summary: p2.summary });
    await realClick('.llm-anim__scene-tab[data-scene="contrast"]');
    p2 = await ev(playerInfoJs);
    check('series: 对比幕关键文本进入字幕/摘要', p2.sceneId === 'contrast' && p2.summary.includes('每个词一视同仁') && p2.caption.includes('平均地看'), { caption: p2.caption, summary: p2.summary });
    await realClick('.llm-anim__scene-tab[data-scene="takeaway"]');
    p2 = await ev(playerInfoJs);
    check('series: 总结幕摘要含 line/callout', p2.sceneId === 'takeaway' && p2.summary.includes('注意力 = 按相关度') && p2.caption.length > 0, { summary: p2.summary?.slice(0, 120) });
    await shot('02-series-takeaway-1600x1000');
    await realClick('.llm-anim__play');
    await sleep(250);
    const paused = await ev(playerInfoJs);
    const tPaused = paused.t;
    await sleep(350);
    const paused2 = await ev(playerInfoJs);
    check('series: 点击播放/暂停按钮可暂停且时间停住', paused.playing === 'false' && paused.playText === '播放' && paused2.t === tPaused, { playing: paused.playing, playText: paused.playText, t1: tPaused, t2: paused2.t });
    await realClick('.llm-anim__play');
    await sleep(400);
    const resumed = await ev(playerInfoJs);
    check('series: 再次点击恢复播放', resumed.playing === 'true' && Number(resumed.t) > Number(tPaused), { playing: resumed.playing, t: resumed.t });
    const speedBefore = await ev(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-speed')`);
    await realClick('.llm-anim__controls button[aria-label^="播放速度"]');
    const speedAfter = await ev(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-speed')`);
    check('series: 速度按钮循环切换', speedBefore === '1' && speedAfter === '1.5', { speedBefore, speedAfter });
    // 点击第 1 集写已看
    await realClick('[data-testid="series-episode-attention"]');
    const afterSeen = await readSeries();
    check('series: 点击已解锁第 1 集写入按集已看键', afterSeen.seenKeys.attention === '1' && afterSeen.seenKeys.old === null && afterSeen.seenKeys['self-attention'] === null, afterSeen.seenKeys);
    check('series: 进度刷新为 已看 1 / 7，条目状态变为已看', afterSeen.progress === '已解锁 1 / 7 · 已看 1 / 7' && afterSeen.episodes[0].state === 'seen', { progress: afterSeen.progress, ep0: afterSeen.episodes[0] });

    // 搜索：锁定集仍可见、禁用、显示解锁条件
    await setInputValue('[data-testid="series-search"]', 'KV Cache');
    const kvSearch = await readSeries();
    note('seriesSearchKv', kvSearch);
    check(
      'series: 搜索 KV Cache 命中第 7 集且保持锁定禁用+解锁条件',
      kvSearch.episodes.length === 1 && kvSearch.episodes[0].id === 'kv-cache-generation' && kvSearch.episodes[0].disabled && kvSearch.episodes[0].state === 'locked' && kvSearch.episodes[0].hint === '锁定 · 通关第 6 关解锁' && kvSearch.searchStatus === '找到 1 集' && kvSearch.searchClear,
      { eps: kvSearch.episodes, status: kvSearch.searchStatus },
    );
    check('series: 搜索不改变当前选中/详情/播放器', kvSearch.detailTitle === EP.attention.title && kvSearch.player.episodeId === 'attention', { title: kvSearch.detailTitle, ep: kvSearch.player.episodeId });
    await realClick('[data-testid="series-episode-kv-cache-generation"]');
    const afterLockedClick = await readSeries();
    check('series: 点击锁定集无效（仍选中第 1 集且无新已看键）', afterLockedClick.player.episodeId === 'attention' && afterLockedClick.seenKeys['kv-cache-generation'] === null, { ep: afterLockedClick.player.episodeId });
    await shot('03-series-search-locked-1600x1000');
    await setInputValue('[data-testid="series-search"]', 'transformer');
    const trSearch = await readSeries();
    check('series: 搜索 transformer 只命中第 3 集', trSearch.episodes.length === 1 && trSearch.episodes[0].id === 'transformer' && trSearch.searchStatus === '找到 1 集', trSearch.episodes.map((e) => e.id));
    await setInputValue('[data-testid="series-search"]', '位置');
    const posSearch = await readSeries();
    check('series: 搜索 位置 命中第 5/6 集（含锁定提示）', posSearch.episodes.map((e) => e.id).join(',') === 'positional-encoding,ffn-residual-layernorm' && posSearch.episodes.every((e) => e.disabled), posSearch.episodes.map((e) => e.id));
    await setInputValue('[data-testid="series-search"]', '注意力');
    const attSearch = await readSeries();
    check('series: 搜索 注意力 命中第 1/2/3/5 集', attSearch.episodes.map((e) => e.id).join(',') === 'attention,self-attention,transformer,positional-encoding' && attSearch.searchStatus === '找到 4 集', { ids: attSearch.episodes.map((e) => e.id), status: attSearch.searchStatus });
    await setInputValue('[data-testid="series-search"]', '不存在的词zzz');
    const emptySearch = await readSeries();
    check(
      'series: 搜索无结果显示空态与状态文案',
      emptySearch.episodes.length === 0 && emptySearch.searchEmpty === '没有匹配「不存在的词zzz」的剧集，试试「注意力」「位置」「KV Cache」。' && emptySearch.searchStatus === '没有匹配「不存在的词zzz」的剧集',
      { empty: emptySearch.searchEmpty, status: emptySearch.searchStatus },
    );
    await shot('04-series-search-empty-1600x1000');
    await realClick('[data-testid="series-search-clear"]');
    const clearedSearch = await readSeries();
    check('series: 清除搜索恢复 7 集并把焦点放回搜索框', clearedSearch.episodes.length === 7 && clearedSearch.searchStatus === '共 7 集' && clearedSearch.searchValue === '' && clearedSearch.player.focus && clearedSearch.player.focus.testid === 'series-search', { eps: clearedSearch.episodes.length, focus: clearedSearch.player.focus });

    // 搜索框聚焦时键盘不控制播放器（先暂停在 takeaway 幕，避免播放自然结束干扰断言）
    await realClick('.llm-anim__scene-tab[data-scene="takeaway"]');
    let kp = await ev(playerInfoJs);
    if (kp.playing === 'true') {
      await realClick('.llm-anim__play');
      await sleep(200);
    }
    await ev(`document.querySelector('[data-testid="series-search"]').focus()`);
    const beforeKey = await ev(playerInfoJs);
    const searchBeforeKeys = await ev(`document.querySelector('[data-testid="series-search"]')?.value`);
    await pressKey('r', 'KeyR', 82, 'r');
    await pressKey('ArrowRight', 'ArrowRight', 39);
    const afterKey = await ev(playerInfoJs);
    const searchAfterKeys = await ev(`document.querySelector('[data-testid="series-search"]')?.value`);
    check('series: 搜索框内按 R/→ 不触发播放器重播/切幕', beforeKey.playing === 'false' && beforeKey.sceneId === 'takeaway' && afterKey.sceneId === beforeKey.sceneId && afterKey.playing === 'false' && searchAfterKeys.length === searchBeforeKeys.length + 1, { before: { scene: beforeKey.sceneId, playing: beforeKey.playing }, after: { scene: afterKey.sceneId, playing: afterKey.playing }, searchBeforeKeys, searchAfterKeys });
    await setInputValue('[data-testid="series-search"]', '');
    await realClick('[data-testid="series-search-clear"]').catch(() => {});

    // 应用篇既有能力
    await realClick('[data-testid="series-app-entry"]');
    await sleep(600);
    let app = await readSeries();
    note('seriesApp', app);
    check('app: 点击应用篇写入旧键且不计入 7 集已看进度', app.seenKeys.old === '1' && app.seenKeys.attention === '1' && app.progress === '已解锁 1 / 7 · 已看 1 / 7', { keys: app.seenKeys, progress: app.progress });
    check('app: 应用篇 h2/元信息/既有预设与编辑入口保留', app.h2s[0] === '应用篇：多模态大模型如何读懂一张图' && app.detailMeta.includes('应用篇') && app.detailMeta.includes('7 幕') && app.presets.length === 2 && app.editToggle && app.editToggle.text === '编辑文案与图片', { h2: app.h2s, presets: app.presets, toggle: app.editToggle });
    check('app: 应用篇使用既有 LlmProcessAnimation（无 concept 标记，摘要含月夜灯塔）', app.player && !app.player.kind && app.player.summary.includes('月夜灯塔') && app.player.sceneTitleTag === 'H3', app.player && { kind: app.player.kind, summary: app.player.summary?.slice(0, 40) });
    const appFirst = seriesFirstScreen(app);
    check('app: 1600×1000 应用篇（编辑器关闭）首屏高度不超过视口且关键控件/页脚在视口内（F-01/F-03）', appFirst.ok, appFirst);
    await clearScroll();
    await shot('05-series-app-1600x1000');

    // 预设切换
    await realClick('[data-testid="llm-anim-preset-cat"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]')?.textContent?.includes('窗台上的橘猫')`, 5000, 'cat summary');
    app = await readSeries();
    check('app: 切换橘猫窗台预设生效并显示应用状态', app.player.summary.includes('窗台上的橘猫') && app.presets.find((x) => x.testid === 'llm-anim-preset-cat').pressed === 'true' && app.applyStatus.includes('橘猫窗台'), { summary: app.player.summary.slice(0, 40), status: app.applyStatus });

    // 编辑：空内容校验错误
    await realClick('[data-testid="llm-anim-edit-toggle"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor open');
    app = await readSeries();
    check('app: 编辑器展开含提问/回答/图片输入', app.editor && app.editor.prompt.length > 0 && app.editor.answer.length > 0 && app.editor.fileInputs === 1, app.editor);
    await setInputValue('[data-testid="llm-anim-prompt-input"]', '');
    app = await readSeries();
    check('app: 非法提问显示中文错误并禁用生成按钮', app.editor.errors && app.editor.applyDisabled === true, { errors: app.editor.errors, disabled: app.editor.applyDisabled });
    await setInputValue('[data-testid="llm-anim-prompt-input"]', '图里是谁？');
    await setInputValue('[data-testid="llm-anim-answer-input"]', '一只猫。');
    app = await readSeries();
    check('app: 输入合法自定义文案后可应用', app.editor.applyDisabled === false && !app.editor.errors, { disabled: app.editor.applyDisabled, errors: app.editor.errors });
    await realClick('[data-testid="llm-anim-apply"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 3000, 'editor closed after apply');
    app = await readSeries();
    check('app: 应用自定义文案成功并显示应用状态行', app.applyStatus === '已应用自定义演示，正在从头播放。' && app.player.playing === 'true', { status: app.applyStatus, playing: app.player.playing });
    const customFirst = seriesFirstScreen(app);
    check('app: 1600×1000 自定义应用后（编辑器关闭）仍首屏一屏可见且控件在视口内（F-01）', customFirst.ok, customFirst);
    await shot('06-series-app-custom-1600x1000');

    // 上传本地图片
    await realClick('[data-testid="llm-anim-edit-toggle"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor reopen');
    await setFiles('[data-testid="llm-anim-image-input"]', [uploadPng]);
    await waitFor(`document.querySelector('[data-testid="llm-anim-image-name"]')?.textContent?.includes('qa-upload')`, 4000, 'upload name');
    app = await readSeries();
    check('app: 本地上传图片显示预览与文件名', app.editor.previewImg === true && app.editor.imageName === 'qa-upload', { name: app.editor.imageName, preview: app.editor.previewImg });
    await realClick('[data-testid="llm-anim-apply"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 3000, 'editor closed after upload apply');
    app = await readSeries();
    check('app: 上传图片可随自定义场景应用', app.applyStatus === '已应用自定义演示，正在从头播放。' && app.player.playing === 'true', { status: app.applyStatus });

    // 编辑器打开布局无横向溢出
    await realClick('[data-testid="llm-anim-edit-toggle"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor open layout');
    const editorLayout = await ev(`(() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, editor: !!document.querySelector('[data-testid="llm-anim-editor"]') }))()`);
    check('app: 1600×1000 编辑器打开无横向溢出', editorLayout.scrollW <= editorLayout.innerW + 1, editorLayout);
    await shot('07-series-app-editor-1600x1000');
    await realClick('[data-testid="llm-anim-edit-toggle"]');

    // 切回概念集
    await realClick('[data-testid="series-episode-attention"]');
    await sleep(500);
    const backConcept = await readSeries();
    check('app: 切回概念集关闭编辑器并挂载概念播放器', backConcept.player.kind === 'concept' && backConcept.player.episodeId === 'attention' && backConcept.player.playing === 'true' && !backConcept.editor && backConcept.presets.length === 0, { kind: backConcept.player.kind, ep: backConcept.player.episodeId, editor: !!backConcept.editor });
    check('app: 应用篇已看不计入 7 集已看（仍 1/7）', backConcept.progress === '已解锁 1 / 7 · 已看 1 / 7', backConcept.progress);

    // 返回标题，存档未被动画屏改写
    const saveBeforeBack = backConcept.saveRaw;
    await realClick('[data-testid="llm-anim-back"]');
    await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 4000, 'back to title');
    const afterBack = await ev(`({ save: localStorage.getItem(${JSON.stringify(SAVE_KEY)}), title: !!document.querySelector('[data-testid="title-screen"]') })`);
    check('series: 返回标题且动画屏不改写存档', afterBack.title && afterBack.save === saveBeforeBack && afterBack.save === saveBeforeOpen, { same: afterBack.save === saveBeforeBack, sameAsOpen: afterBack.save === saveBeforeOpen });
  });

  // ===== 场景 2：默认推荐（1 通关 / 第 1 集已看）与解锁按通关数 =====
  await scenario('series-default-recommendation', async () => {
    await seed({ best: bestFromCleared(1), seen: ['attention'] });
    await openSeriesFromTitle();
    const s = await readSeries();
    note('seriesRecommended', s);
    check('series: 1 通关解锁 2 集且进度 已看 1 / 7', s.progress === '已解锁 2 / 7 · 已看 1 / 7' && s.episodes[1].state === 'unseen' && !s.episodes[1].disabled && s.episodes[2].disabled, { progress: s.progress, ep2: s.episodes[1] });
    check('series: 默认选中下一集已解锁未看（self-attention）并自动播放', s.episodes[1].ariaCurrent === 'true' && s.player.episodeId === 'self-attention' && s.player.playing === 'true' && s.player.sceneId === 'hook', { player: { id: s.player.episodeId, playing: s.player.playing }, current: s.episodes.filter((e) => e.ariaCurrent === 'true').map((e) => e.id) });
    check('series: 默认选中不写已看键（仅 attention 已看）', s.seenKeys.attention === '1' && s.seenKeys['self-attention'] === null, s.seenKeys);
    check('series: 默认选中第 2 集详情标题/h3 正确', s.h2s[0] === EP['self-attention'].title && s.h3s[0].startsWith('01 · ') && s.h3s[0].includes(EP['self-attention'].hookTitle), { h2: s.h2s[0], h3: s.h3s[0] });
    const recFirst = seriesFirstScreen(s);
    check('series: 推荐页 1600×1000 首屏一屏可见且关键控件在视口内（F-01/F-03）', recFirst.ok, recFirst);
    check('series: 推荐页仅 1 个 main landmark 且概念播放器内无 main（F-06）', s.mainsCount === 1 && s.player.innerMains === 0, { mainsCount: s.mainsCount, innerMains: s.player.innerMains });
    await clearScroll();
    await shot('08-series-recommended-1600x1000');

    // 搜索海（搜索不改变当前选中）
    await setInputValue('[data-testid="series-search"]', '多头');
    const s2 = await readSeries();
    check('series: 搜索 多头 命中第 2 集且当前选中/播放器不变', s2.episodes.length === 1 && s2.episodes[0].id === 'self-attention' && s2.player.episodeId === 'self-attention' && s2.episodes[0].ariaCurrent === 'true', s2.episodes);

    // 只通关 level-2（非前缀）按数量解锁 2 集；0 星不计
    await seed({ best: { 'level-2': 1 }, seen: [] });
    await openSeriesFromTitle();
    const skipped = await readSeries();
    check('series: 只通关 level-2 时按通关数量解锁 2 集', skipped.progress === '已解锁 2 / 7 · 已看 0 / 7' && skipped.episodes[1].disabled === false, skipped.progress);
    await seed({ best: { 'level-1': 0 }, seen: [] });
    await openSeriesFromTitle();
    const zeroStar = await readSeries();
    check('series: 0 星通关不计入解锁（仍仅第 1 集）', zeroStar.progress === '已解锁 1 / 7 · 已看 0 / 7' && zeroStar.episodes[1].disabled, zeroStar.progress);
  });

  // ===== 场景 3：自动推荐逐集解锁（n=0..6）+ 关闭写已看 + 浮层结构 =====
  await scenario('auto-recommendation-unlock-chain', async () => {
    for (let n = 0; n < 7; n += 1) {
      const expectedId = EP_IDS[n];
      const expected = EP[expectedId];
      const seen = EP_IDS.slice(0, n);
      await seed({ best: bestFromCleared(n), seen });
      await enterGameFromTitle();
      await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, `auto modal n=${n}`);
      await sleep(600);
      const m = await readModal();
      note(`autoModalEp${expected.order}`, m);
      check(`auto[${expected.order}]: 自动浮层打开并展示推荐第 ${expected.order} 集`, m.open && m.player && m.player.kind === 'concept' && m.player.episodeId === expectedId, m.player && { id: m.player.episodeId, open: m.open });
      check(`auto[${expected.order}]: 浮层 h2 为系列标题，current 为第 ${expected.order} / 7 集`, m.title === 'LLM 基础概念短片系列' && m.titleTag === 'H2' && m.current === `第 ${expected.order} / 7 集 · ${expected.title}` && m.closeText === '关闭并继续', { title: m.title, current: m.current });
      check(`auto[${expected.order}]: 浮层 chips 状态与锁定提示正确`, m.chips.length === 7 && m.chips.every((c, i) => c.id === EP_IDS[i] && (i < n ? c.state === 'seen' : i === n ? c.state === 'unseen' && c.ariaCurrent === 'true' : c.state === 'locked' && c.disabled && c.hint === `通关第 ${i} 关解锁`)), m.chips);
      check(`auto[${expected.order}]: 玩家自动播放且概念播放器无编辑/上传/预设`, m.player.playing === 'true' && m.editorPresent === false && m.fileInputs === 0 && m.presets.length === 0 && m.player.hasEditor === false, { playing: m.player.playing, files: m.fileInputs, presets: m.presets.length });
      check(`auto[${expected.order}]: 浮层打开时焦点在 .llm-anim__play`, m.player.focus && m.player.focus.cls.includes('llm-anim__play'), m.player.focus);
      check(`auto[${expected.order}]: 打开/展示不写已看键`, EP_IDS.every((id, i) => (i < n ? m.seenKeys[id] === '1' : m.seenKeys[id] === null)) && m.seenKeys.old === null, m.seenKeys);
      const fit = modalInitialFit(m);
      check(`auto[${expected.order}]: 浮层初始打开态无内部滚动且 dialog 内容适配视口（F-02/F-03）`, fit.ok, fit);
      check(`auto[${expected.order}]: 初始打开态（未滚动）标题/当前集/关闭/搜索/7 集 chips/应用篇/播放按钮均在视口内（F-02/F-03）`, m.chipRects.length === 7 && m.chips.length === 7 && inViewport(m.titleRect, m.layout.innerW, m.layout.innerH) && inViewport(m.currentRect, m.layout.innerW, m.layout.innerH) && inViewport(m.closeRect, m.layout.innerW, m.layout.innerH) && inViewport(m.searchRect, m.layout.innerW, m.layout.innerH) && m.chipRects.every((r) => inViewport(r, m.layout.innerW, m.layout.innerH)) && inViewport(m.appRect, m.layout.innerW, m.layout.innerH) && inViewport(m.playRect, m.layout.innerW, m.layout.innerH), { modalRect: m.modalRect, scrollTop: m.scrollTop, titleRect: m.titleRect, currentRect: m.currentRect, closeRect: m.closeRect, searchRect: m.searchRect, chipRects: m.chipRects, appRect: m.appRect, playRect: m.playRect });
      check(`auto[${expected.order}]: 浮层 1600×1000 无横向溢出（文档与 dialog 内部，F-03）`, m.layout.scrollW <= m.layout.innerW + 1 && m.layout.bodyScrollW <= m.layout.innerW + 1 && m.modalScroll.scrollW <= m.modalScroll.clientW + 1, { layout: m.layout, modalScroll: m.modalScroll });
      check(`auto[${expected.order}]: 概念播放器内无 main landmark（F-06）`, m.player.innerMains === 0, m.player.innerMains);
      await shot(`09-modal-auto-ep${expected.order}-1600x1000`);
      if (expected.order === 1) {
        // 概念卡不叠加（seenConceptCards 全含，无概念卡），MISSION BRIEF 队列场景另测
      }
      // 关闭：奇数用 Esc，偶数用关闭按钮（n=0 用按钮）
      if (n === 1) {
        await pressKey('Escape', 'Escape', 27);
        await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, `Esc close n=${n}`);
        await sleep(200);
      } else {
        await realClick('[data-testid="game-animation-close"]');
        await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, `button close n=${n}`);
        await sleep(200);
      }
      const after = await ev(`({ keys: ${seenKeysJs}, game: !!document.querySelector('[data-testid="agent-os-status"]') })`);
      check(`auto[${expected.order}]: 关闭写入当前集已看键且游戏继续`, after.keys[expectedId] === '1' && seen.every((id) => after.keys[id] === '1') && EP_IDS.slice(n + 1).every((id) => after.keys[id] === null) && after.keys.old === null && after.game, after.keys);
    }
  });

  // ===== 场景 4：无可推荐不弹 / 旧键仅映射应用篇 / 已结算存档 / 自动浮层切集与关闭 =====
  await scenario('no-recommendation-and-old-key', async () => {
    // 第 1 集已看且第 2 集锁定 → 不弹
    await seed({ best: {}, seen: ['attention'] });
    await enterGameFromTitle();
    await sleep(400);
    let st = await readModal();
    check('no-auto: 第 1 集已看且第 2 集锁定时不自动弹浮层', !st.present && st.gamePresent, { present: st.present, game: st.gamePresent });
    check('no-auto: 不弹时不写任何已看键（仅 attention 保持 1）', st.seenKeys.attention === '1' && st.seenKeys['self-attention'] === null && st.seenKeys.old === null && st.seenKeys['kv-cache-generation'] === null, st.seenKeys);
    await shot('10-no-auto-no-recommendation-1600x1000');

    // 6 关全通且 7 集全看 → 不弹
    await seed({ best: bestFromCleared(6), seen: EP_IDS });
    await enterGameFromTitle();
    await sleep(400);
    st = await readModal();
    check('no-auto: 7 集均已解锁且已看时不自动弹浮层', !st.present && st.gamePresent, { present: st.present });

    // 旧键存在但按集未看 → 仍推荐第 1 集（旧键只映射应用篇）
    await seed({ best: {}, seen: [], oldSeen: '1' });
    await enterGameFromTitle();
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'old key modal');
    await sleep(400);
    st = await readModal();
    check('old-key: 仅旧键=1 时仍自动推荐第 1 集注意力', st.open && st.player.episodeId === 'attention' && st.seenKeys.old === '1', { ep: st.player && st.player.episodeId, keys: st.seenKeys });
    // 自动浮层里切到应用篇后关闭：写旧键，不写 attention 按集键
    await realClick('[data-testid="game-animation-app"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]')?.textContent?.includes('月夜灯塔')`, 4000, 'modal app');
    await sleep(300);
    const appModal = await readModal();
    check('modal-app: 应用篇显示预设且无编辑/上传', appModal.player.kind === null && appModal.presets.length === 2 && appModal.editorPresent === false && appModal.fileInputs === 0 && appModal.seenKeys.attention === null, { kind: appModal.player.kind, presets: appModal.presets.length, keys: appModal.seenKeys });
    await realClick('[data-testid="game-animation-close"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'app modal closed');
    await sleep(250);
    const afterAppClose = await ev(`({ keys: ${seenKeysJs} })`);
    check('modal-app: 关闭应用篇写旧键且不写当前未看概念集键', afterAppClose.keys.old === '1' && afterAppClose.keys.attention === null, afterAppClose.keys);

    // 已结算存档恢复：不弹不写
    await seed({ best: {}, seen: [], run: settledRun });
    await realClick('.title__actions button', '继续上次');
    await sleep(1200);
    const settled = await readModal();
    note('settledSave', { modal: settled.present, keys: settled.seenKeys, game: settled.gamePresent });
    check('settled: 恢复已结算存档不自动弹浮层也不写已看键', !settled.present && EP_IDS.every((id) => settled.seenKeys[id] === null) && settled.seenKeys.old === null, settled.seenKeys);

    // 手动入口初始为推荐/第 1 集；关闭后可重开；草稿保留；焦点归还
    await seed({ best: {}, seen: ['attention'] });
    await enterGameFromTitle();
    await waitFor(`document.querySelector('#composer-input') !== null`, 4000, 'game composer');
    await setInputValue('#composer-input', '闯关草稿');
    const beforeManual = await ev(`({ keys: ${seenKeysJs}, save: localStorage.getItem(${JSON.stringify(SAVE_KEY)}) })`);
    await realClick('[data-testid="open-game-animation"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'manual modal');
    await sleep(500);
    const manual = await readModal();
    check('manual: 手动入口打开浮层，初始为推荐回退第 1 集', manual.open && manual.player.episodeId === 'attention' && manual.player.playing === 'true', manual.player && { id: manual.player.episodeId, playing: manual.player.playing });
    check('manual: 手动打开不写已看键', manual.seenKeys.attention === '1' && manual.seenKeys['self-attention'] === null && manual.seenKeys.old === null, manual.seenKeys);
    await pressKey('Escape', 'Escape', 27);
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'manual Esc close');
    await sleep(300);
    const afterManual = await ev(`({ draft: document.querySelector('#composer-input') ? document.querySelector('#composer-input').value : null, focus: document.activeElement ? document.activeElement.getAttribute('data-testid') : null, keys: ${seenKeysJs}, modal: !!document.querySelector('[data-testid="game-animation-modal"]'), game: !!document.querySelector('[data-testid="agent-os-status"]') })`);
    check('manual: Esc 关闭归还焦点到手动入口且不丢局内草稿', afterManual.focus === 'open-game-animation' && afterManual.draft === '闯关草稿' && afterManual.game && !afterManual.modal, afterManual);
    check('manual: Esc 关闭不写未展示/当前集已看（保持 attention 已看）', afterManual.keys.attention === '1' && afterManual.keys['self-attention'] === null, afterManual.keys);
    // 重开仍可用
    await realClick('[data-testid="open-game-animation"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'manual reopen');
    await sleep(300);
    const reopened = await readModal();
    check('manual: 关闭后可再次手动重开且初始仍为 attention', reopened.open && reopened.player.episodeId === 'attention', reopened.player && reopened.player.episodeId);
    await realClick('[data-testid="game-animation-close"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'reopen closed');
    await sleep(200);
  });

  // ===== 场景 5：MISSION BRIEF 排队（forcedConcept） =====
  await scenario('mission-brief-queue', async () => {
    await seed({ best: {}, seen: [], seenConceptCards: [] });
    await enterGameFromTitle();
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'auto modal with forcedConcept');
    await sleep(400);
    let st = await readModal();
    check('queue: 自动浮层打开且概念卡未叠加显示', st.open && st.conceptCard === false && st.player.episodeId === 'attention', { open: st.open, concept: st.conceptCard });
    await shot('11-mission-brief-queued-1600x1000');
    await realClick('[data-testid="game-animation-close"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'auto modal closed');
    await waitFor(`document.querySelector('[data-testid="concept-card"]') !== null`, 4000, 'concept card after modal');
    await sleep(300);
    st = await ev(`({ keys: ${seenKeysJs}, concept: !!document.querySelector('[data-testid="concept-card"]') })`);
    check('queue: 关闭浮层后写已看并显示 MISSION BRIEF 概念卡', st.keys.attention === '1' && st.concept, st);
  });

  // ===== 场景 6：quickMode 跳过自动/不写；手动仍写；重置存档清全部键 =====
  await scenario('quick-mode-and-reset', async () => {
    await seed({ best: {}, seen: [], prefs: { quickMode: true } });
    await enterGameFromTitle();
    await sleep(500);
    let st = await readModal();
    check('quickMode: 跳过自动浮层且不写任何已看键', !st.present && st.gamePresent && EP_IDS.every((id) => st.seenKeys[id] === null) && st.seenKeys.old === null, { present: st.present, keys: st.seenKeys });
    await shot('12-quickmode-no-auto-1600x1000');
    await realClick('[data-testid="open-game-animation"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'quick manual modal');
    await sleep(500);
    st = await readModal();
    check('quickMode: 手动打开浮层受快速模式降级（reduced 静帧，按钮为播放动效）', st.open && st.player.reduced === 'true' && st.player.playing === 'false' && st.player.playText === '播放动效' && st.player.t === '6.00', st.player && { reduced: st.player.reduced, playing: st.player.playing, playText: st.player.playText, t: st.player.t });
    check('quickMode: 手动浮层初始态无内部滚动且关键控件在视口内（F-02/F-03）', modalInitialFit(st).ok, modalInitialFit(st));
    await shot('13-quickmode-manual-reduced-1600x1000');
    await realClick('.llm-anim__play');
    await sleep(600);
    st = await readModal();
    check('quickMode: 手动浮层可 opt-in 播放', st.player.reduced === 'false' && st.player.playing === 'true', st.player && { reduced: st.player.reduced, playing: st.player.playing });
    await pressKey('Escape', 'Escape', 27);
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'quick manual closed');
    await sleep(250);
    const afterQuick = await ev(`({ keys: ${seenKeysJs} })`);
    check('quickMode: 手动打开并关闭仍按当前集写已看', afterQuick.keys.attention === '1' && afterQuick.keys['self-attention'] === null && afterQuick.keys.old === null, afterQuick.keys);

    // 重置存档清除 8 个键与进度；再次进入复现首次自动推荐
    await seed({ best: bestFromCleared(2), seen: ['attention', 'self-attention', 'transformer'], oldSeen: '1' });
    await realClick('.title__actions button', '重置存档');
    await sleep(400);
    const afterReset = await ev(`({ keys: ${seenKeysJs}, notice: document.querySelector('.title__notice') ? document.querySelector('.title__notice').textContent : null, saveRaw: localStorage.getItem(${JSON.stringify(SAVE_KEY)}) })`);
    check('reset: 重置存档清除旧键与 7 个按集键', afterReset.keys.old === null && EP_IDS.every((id) => afterReset.keys[id] === null), afterReset.keys);
    await shot('14-reset-save-1600x1000');
    await enterGameFromTitle();
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'auto modal after reset');
    await sleep(500);
    const resetModal = await readModal();
    check('reset: 重置后再次进入关卡自动推荐第 1 集注意力', resetModal.open && resetModal.player.episodeId === 'attention', resetModal.player && resetModal.player.episodeId);
    await realClick('[data-testid="game-animation-close"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'reset modal close');
    await sleep(200);
  });

  // ===== 场景 7：浮层 7 集切换、搜索、播放、应用篇、键盘 =====
  await scenario('modal-all-episodes-and-app', async () => {
    await seed({ best: bestFromCleared(6), seen: EP_IDS });
    await enterGameFromTitle();
    await sleep(500);
    let st = await readModal();
    check('modal: 无可推荐时不自动弹，可手动打开并展示全部 7 集', !st.present && st.gamePresent, { present: st.present });
    await realClick('[data-testid="open-game-animation"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'manual all episodes');
    await sleep(600);
    st = await readModal();
    check('modal: 全部 7 集已解锁已看状态，初始选中 attention', st.chips.length === 7 && st.chips.every((c) => c.state === 'seen' && !c.disabled) && st.player.episodeId === 'attention', st.chips.map((c) => `${c.id}:${c.state}`));
    const manualFit = modalInitialFit(st);
    check('modal: 手动打开初始态（未滚动）无内部滚动且标题/当前集/关闭/搜索/7 chips/应用篇/播放均在视口内（F-02/F-03）', manualFit.ok && st.player.focus && st.player.focus.cls.includes('llm-anim__play'), { fit: manualFit, focus: st.player.focus });
    await shot('15-modal-manual-1600x1000');

    // 搜索：过滤 chips 不影响当前播放；搜索框内按 Space 不切换播放
    await setInputValue('[data-testid="game-animation-search"]', 'KV Cache');
    await sleep(300);
    const searchKv = await readModal();
    check('modal-search: 搜索 KV Cache 仅命中第 7 集且保持可点', searchKv.chips.length === 1 && searchKv.chips[0].id === 'kv-cache-generation' && !searchKv.chips[0].disabled && searchKv.searchStatus === '找到 1 集' && searchKv.searchClear, { chips: searchKv.chips.map((c) => c.id), status: searchKv.searchStatus });
    check('modal-search: 搜索不改变当前展示的剧集与播放', searchKv.player.episodeId === 'attention' && searchKv.current.startsWith('第 1 / 7 集'), { ep: searchKv.player.episodeId, current: searchKv.current });
    const beforeSpace = await ev(playerInfoJs);
    await ev(`document.querySelector('[data-testid="game-animation-search"]').focus()`);
    await pressKey(' ', 'Space', 32, ' ');
    await sleep(300);
    const afterSpace = await ev(playerInfoJs);
    check('modal-search: 搜索框聚焦按 Space 不暂停/播放动画', afterSpace.playing === beforeSpace.playing && afterSpace.sceneId === beforeSpace.sceneId, { before: beforeSpace.playing, after: afterSpace.playing });
    await shot('16-modal-search-1600x1000');
    await setInputValue('[data-testid="game-animation-search"]', '没有这个词zzz');
    await sleep(250);
    const empty = await readModal();
    check('modal-search: 无结果显示模态空态与状态文案', empty.chips.length === 0 && empty.searchEmpty === '没有匹配「没有这个词zzz」的剧集，试试「注意力」「位置」「KV Cache」。' && empty.searchStatus === '没有匹配「没有这个词zzz」的剧集', { empty: empty.searchEmpty, status: empty.searchStatus });
    await realClick('[data-testid="game-animation-search-clear"]');
    await sleep(250);
    const afterClear = await readModal();
    check('modal-search: 清除搜索恢复 7 集', afterClear.chips.length === 7 && afterClear.searchStatus === '共 7 集', afterClear.chips.length);

    // 依次播放 7 集（初始已选中 attention，先切到其它集再切回，确保每次都是真实切集重挂载）
    for (const id of [...EP_IDS.slice(1), EP_IDS[0]]) {
      const expected = EP[id];
      await realClick(`[data-testid="game-animation-episode-${id}"]`);
      await waitFor(`document.querySelector('[data-testid="llm-anim"]')?.getAttribute('data-episode-id') === ${JSON.stringify(id)}`, 3000, `episode ${id} mounted`);
      await sleep(850);
      const info = await readModal();
      const p = info.player;
      const hookOk = p.sceneId === 'hook' && p.sceneTitle.startsWith('01 · ') && p.sceneTitle.includes(expected.hookTitle);
      const fitAfterSwitch = modalInitialFit(info);
      check(
        `modal-ep[${expected.order}]: ${id} 切集后自动播放、4 幕、关键文本正确`,
        p.kind === 'concept' && p.playing === 'true' && Number(p.t) > 0.2 && p.tabs.length === 4 && p.canvas && p.canvas.role === 'img' && Math.abs(Number(p.canvas.width) / Number(p.canvas.height) - 16 / 9) < 0.02 && hookOk && p.summary.includes(expected.conceptTag) && p.caption.length > 0 && !p.summary.includes('占位') && !p.caption.includes('占位') && p.innerMains === 0 && info.current === `第 ${expected.order} / 7 集 · ${expected.title}` && info.chips.find((c) => c.id === id).ariaCurrent === 'true' && info.player.focus && info.player.focus.cls.includes('llm-anim__play'),
        { p: p && { id: p.episodeId, kind: p.kind, playing: p.playing, t: p.t, hookOk, title: p.sceneTitle, canvas: p.canvas, tabs: p.tabs.length, captionLen: p.caption.length, innerMains: p.innerMains, summary: p.summary && p.summary.slice(0, 70) }, current: info.current, chipCurrent: info.chips.find((c) => c.id === id).ariaCurrent, focus: info.player.focus },
      );
      check(`modal-ep[${expected.order}]: 切集后浮层保持无内部滚动且标题/当前集/关闭/搜索/7 chips/应用篇/播放均在视口内（F-02/F-03）`, fitAfterSwitch.ok && p.focus && p.focus.cls.includes('llm-anim__play'), { fit: fitAfterSwitch, focus: p.focus });
      await shot(`17-modal-ep${expected.order}-${id}-1600x1000`);
    }

    // E05 精确表述（F-05 后续同步）在浏览器复核
    await realClick('[data-testid="game-animation-episode-positional-encoding"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim"]')?.getAttribute('data-episode-id') === "positional-encoding"`, 3000, 'e05 select');
    await sleep(350);
    await realClick('.llm-anim__scene-tab[data-scene="takeaway"]');
    const e05 = await ev(playerInfoJs);
    check('modal-ep5: E05 takeaway 新表述（RoPE 旋转 Q/K / 可学习加性）已同步', e05.sceneId === 'takeaway' && e05.summary.includes('正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法'), e05.summary);

    // 第 7 集细项：分幕切换、Arrow 键、重播/暂停、摘要内容
    const ep7 = EP['kv-cache-generation'];
    await realClick('[data-testid="game-animation-episode-kv-cache-generation"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim"]')?.getAttribute('data-episode-id') === "kv-cache-generation"`, 3000, 'ep7 selected for details');
    await sleep(450);
    await realClick('.llm-anim__scene-tab[data-scene="breakdown"]');
    let p7 = await ev(playerInfoJs);
    check('modal-ep7: 拆解幕摘要含三步标签与详情', p7.sceneId === 'breakdown' && p7.summary.includes('预测下一个') && p7.summary.includes('接到末尾') && p7.summary.includes('只算新的') && p7.summary.includes('历史 Key/Value 存入缓存；每步只为新词元算 K/V。'), p7.summary);
    await realClick('.llm-anim__scene-tab[data-scene="contrast"]');
    p7 = await ev(playerInfoJs);
    check('modal-ep7: 对比幕摘要含 bad/good 标签与条目', p7.sceneId === 'contrast' && p7.summary.includes('每步重算整句') && p7.summary.includes('缓存历史 K/V') && p7.summary.includes('预填充算一次，缓存复用') && p7.summary.includes('解码每步只算新词元的 Q/K/V'), p7.summary);
    await realClick('.llm-anim__scene-tab[data-scene="takeaway"]');
    p7 = await ev(playerInfoJs);
    check('modal-ep7: 总结幕摘要含 line/3 bullets/callout', p7.sceneId === 'takeaway' && p7.summary.includes('自回归逐词生成，KV Cache 让历史不再重算。') && p7.summary.includes('每步只预测 1 个新词元') && p7.summary.includes('预填充并行，解码串行') && p7.summary.includes('缓存 Key/Value，不缓存结果') && p7.summary.includes('对话越长、缓存越大，这也是显存的压力来源。'), p7.summary);
    await shot('18-modal-ep7-takeaway-1600x1000');
    await realClick('.llm-anim__play');
    await sleep(200);
    const paused7 = await ev(playerInfoJs);
    check('modal-ep7: 暂停后按钮文案为 播放/重播', paused7.playing === 'false' && (paused7.playText === '播放' || paused7.playText === '重播'), { playing: paused7.playing, playText: paused7.playText });
    await realClick('.llm-anim__scene-tab[data-scene="hook"]');
    await realClick('.llm-anim__play');
    await sleep(500);
    // 焦点在播放按钮（组件内）时按 → 切幕
    await pressKey('ArrowRight', 'ArrowRight', 39);
    const afterArrow = await ev(playerInfoJs);
    check('modal-ep7: 焦点在播放器内按 → 切到下一幕', afterArrow.sceneId === 'breakdown', afterArrow.sceneId);
    await pressKey('r', 'KeyR', 82, 'r');
    await sleep(300);
    const afterR = await ev(playerInfoJs);
    check('modal-ep7: 按 R 重播回到第 1 幕并播放', afterR.sceneId === 'hook' && afterR.playing === 'true', { scene: afterR.sceneId, playing: afterR.playing });

    // 应用篇 chip 与预设保留、切回保留预设、关闭写旧键
    await realClick('[data-testid="game-animation-app"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]')?.textContent?.includes('月夜灯塔')`, 4000, 'modal app player');
    await sleep(350);
    let appModal = await readModal();
    const appModalFit = modalInitialFit(appModal);
    check('modal-app: 应用篇仅预设切换、无编辑/上传', appModal.player.kind === null && appModal.presets.length === 2 && appModal.editorPresent === false && appModal.fileInputs === 0 && appModal.current === '应用篇 · 多模态大模型如何读懂一张图' && appModal.appChip.ariaCurrent === 'true', { presets: appModal.presets, kind: appModal.player.kind, current: appModal.current });
    check('modal-app: 切到应用篇后初始态无内部滚动、标题/当前集/关闭/搜索/7 chips/应用篇/预设/播放均在视口内（F-02/F-03）', appModalFit.ok && appModal.player.focus && appModal.player.focus.cls.includes('llm-anim__play'), { fit: appModalFit, focus: appModal.player.focus });
    await realClick('[data-testid="game-animation-preset-cat"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]')?.textContent?.includes('窗台上的橘猫')`, 4000, 'modal cat');
    await sleep(300);
    appModal = await readModal();
    const appCatFit = modalInitialFit(appModal);
    check('modal-app: 橘猫预设切换生效且焦点仍在播放按钮', appModal.player.summary.includes('窗台上的橘猫') && appModal.presets.find((x) => x.testid === 'game-animation-preset-cat').pressed === 'true' && appModal.player.focus && appModal.player.focus.cls.includes('llm-anim__play'), { summary: appModal.player.summary.slice(0, 40), focus: appModal.player.focus });
    check('modal-app: 切换预设后浮层仍无内部滚动且控件在视口内（F-02）', appCatFit.ok, appCatFit);
    await shot('19-modal-app-cat-1600x1000');
    await realClick('[data-testid="game-animation-episode-attention"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim"]')?.getAttribute('data-episode-id') === 'attention'`, 3000, 'back to ep1');
    await sleep(300);
    await realClick('[data-testid="game-animation-app"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]')?.textContent?.includes('窗台上的橘猫')`, 4000, 'app cat retained');
    const retained = await readModal();
    check('modal-app: 切回概念集再切回应用篇保留橘猫预设', retained.presets.find((x) => x.testid === 'game-animation-preset-cat').pressed === 'true' && retained.player.summary.includes('窗台上的橘猫'), retained.presets);
    await ev(`window.scrollTo(0, 0)`);
    await realClick('[data-testid="game-animation-close"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'all-episodes modal closed');
    await sleep(250);
    const afterModal = await ev(`({ keys: ${seenKeysJs}, game: !!document.querySelector('[data-testid="agent-os-status"]') })`);
    check('modal-app: 关闭应用篇写旧键（不新增按集键）', afterModal.keys.old === '1' && EP_IDS.every((id) => afterModal.keys[id] === '1') && afterModal.game, afterModal.keys);
  });

  // ===== 场景 8：reduced-motion（系统偏好）系列页 7 集静帧 + opt-in；body Space no-op =====
  await scenario('reduced-motion', async () => {
    await setMedia('reduce');
    await seed({ best: bestFromCleared(6), seen: EP_IDS });
    await openSeriesFromTitle();
    await sleep(500);
    let s = await readSeries();
    note('seriesReduced', s);
    check('reduced: 系列页默认选中回退第 1 集（全部已看）', s.episodes[0].ariaCurrent === 'true' && s.player.episodeId === 'attention', { current: s.episodes.filter((e) => e.ariaCurrent === 'true').map((e) => e.id), ep: s.player.episodeId });
    check('reduced: 初始静帧（reduced=true/playing=false/t=6.00/播放动效/提示可见）', s.player.reduced === 'true' && s.player.playing === 'false' && s.player.t === '6.00' && s.player.playText === '播放动效' && s.player.playAria === '播放动效（覆盖减弱动态偏好）' && s.player.reducedHintHidden === false && s.player.reducedHintText === '减弱动态：手动分幕 · 可点播放动效', s.player);
    await sleep(500);
    const still = await ev(playerInfoJs);
    check('reduced: 初始静帧不运行时间（t 保持 6.00）', still.t === '6.00' && still.playing === 'false', { t: still.t, playing: still.playing });
    await clearScroll();
    await shot('20-series-reduced-1600x1000');
    // body Space 不绕过 reduced
    await ev(`document.body.focus()`);
    await pressKey(' ', 'Space', 32, ' ');
    await sleep(400);
    const afterBodySpace = await ev(playerInfoJs);
    check('reduced: body Space 不退出 reduced、不播放', afterBodySpace.reduced === 'true' && afterBodySpace.playing === 'false' && afterBodySpace.t === '6.00', { reduced: afterBodySpace.reduced, playing: afterBodySpace.playing, t: afterBodySpace.t });
    // 7 集在 reduced 下均为静帧且摘要正确
    for (const id of EP_IDS) {
      await realClick(`[data-testid="series-episode-${id}"]`);
      await waitFor(`document.querySelector('[data-testid="llm-anim"]')?.getAttribute('data-episode-id') === ${JSON.stringify(id)}`, 3000, `reduced ep ${id}`);
      await sleep(300);
      const p = await ev(playerInfoJs);
      check(
        `reduced-ep[${EP[id].order}]: ${id} 静帧 t=6.00 无播放、按钮 播放动效、摘要含概念标签`,
        p.reduced === 'true' && p.playing === 'false' && p.t === '6.00' && p.playText === '播放动效' && p.sceneId === 'hook' && p.summary.includes(EP[id].conceptTag) && p.tabs.length === 4 && p.summary.length > 0 && !p.summary.includes('占位'),
        { reduced: p.reduced, playing: p.playing, t: p.t, playText: p.playText, summary: p.summary && p.summary.slice(0, 50) },
      );
    }
    await realClick('[data-testid="series-episode-attention"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim"]')?.getAttribute('data-episode-id') === "attention"`, 3000, 'reduced back ep1');
    await sleep(300);
    await realClick('.llm-anim__play');
    await sleep(750);
    const optin = await ev(playerInfoJs);
    check('reduced: 点击播放动效退出 reduced 并开始播放', optin.reduced === 'false' && optin.playing === 'true' && Number(optin.t) > 0.2 && optin.reducedHintHidden === true, { reduced: optin.reduced, playing: optin.playing, t: optin.t, hintHidden: optin.reducedHintHidden });
    await shot('21-series-reduced-optin-1600x1000');

    // 浮层在 reduced 下静帧 + opt-in
    await seed({ best: {}, seen: [] });
    await enterGameFromTitle();
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'reduced modal');
    await sleep(500);
    let m = await readModal();
    check('reduced-modal: 自动浮层初始静帧且无 rAF 推进', m.open && m.player.reduced === 'true' && m.player.playing === 'false' && m.player.t === '6.00' && m.player.playText === '播放动效', m.player && { reduced: m.player.reduced, t: m.player.t, playText: m.player.playText });
    check('reduced-modal: 初始态无内部滚动且关键控件在视口内（F-02/F-03）', modalInitialFit(m).ok, modalInitialFit(m));
    await shot('22-modal-reduced-1600x1000');
    await realClick('.llm-anim__play');
    await sleep(650);
    m = await readModal();
    check('reduced-modal: 点击播放动效后 opt-in 播放', m.player.reduced === 'false' && m.player.playing === 'true' && Number(m.player.t) > 0.2, m.player && { reduced: m.player.reduced, playing: m.player.playing, t: m.player.t });
    await realClick('[data-testid="game-animation-close"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'reduced modal closed');
    await sleep(200);
    const keysAfter = await ev(`({ keys: ${seenKeysJs} })`);
    check('reduced-modal: 关闭写当前集已看', keysAfter.keys.attention === '1', keysAfter.keys);
    await setMedia('no-preference');
  });

  // ===== 场景 9：关卡选择入口 + 返回关卡；1024×768 布局 =====
  await scenario('level-select-and-1024', async () => {
    await setMedia('no-preference');
    await setViewport(1024, 768);
    await seed({ best: bestFromCleared(6), seen: EP_IDS });
    const saveBefore = await ev(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`);
    await realClick('.title__actions button', '选择关卡');
    await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 4000, 'level select');
    await sleep(300);
    const entry = await ev(`(() => { const b = document.querySelector('[data-testid="open-llm-animation"]'); return b ? (b.textContent || '').trim() : null; })()`);
    check('levels: 关卡选择「推理动画」入口文案不变', entry === '推理动画', entry);
    await realClick('[data-testid="open-llm-animation"]');
    await waitFor(`document.querySelector('[data-testid="llm-animation-screen"]') !== null`, 4000, 'series from levels');
    await sleep(600);
    let s = await readSeries();
    note('series1024', s);
    check('levels: 从关卡选择进入系列页，返回按钮为 返回关卡', s.backText === '← 返回关卡', s.backText);
    check('series1024: 1024×768 无横向溢出', s.layout.scrollW <= s.layout.innerW + 1 && s.layout.bodyScrollW <= s.layout.innerW + 1, s.layout);
    await clearScroll();
    await shot('30-series-1024x768');
    // 应用篇 + 编辑器打开布局
    await realClick('[data-testid="series-app-entry"]');
    await sleep(500);
    await realClick('[data-testid="llm-anim-edit-toggle"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor open 1024');
    await sleep(300);
    const ed1024 = await ev(`(() => { const ed = document.querySelector('[data-testid="llm-anim-editor"]'); const b = ed ? ed.getBoundingClientRect() : null; return { scrollW: document.documentElement.scrollWidth, bodyScrollW: document.body.scrollWidth, innerW: window.innerWidth, editorRect: b ? { x: Math.round(b.x), w: Math.round(b.width), right: Math.round(b.right) } : null, hasFile: !!document.querySelector('[data-testid="llm-anim-image-input"]') }; })()`);
    check('series1024: 编辑器打开无横向溢出且编辑器在视口内', ed1024.scrollW <= ed1024.innerW + 1 && ed1024.bodyScrollW <= ed1024.innerW + 1 && ed1024.editorRect && ed1024.editorRect.x >= 0 && ed1024.editorRect.right <= ed1024.innerW + 1 && ed1024.hasFile, ed1024);
    await clearScroll();
    await shot('31-series-app-editor-1024x768');
    await realClick('[data-testid="llm-anim-edit-toggle"]');
    await ev(`document.querySelector('.llm-anim-series__detail')?.scrollIntoView({ block: 'start' })`);
    await sleep(300);
    await shot('32-series-player-1024x768');
    const back = await readSeries();
    check('levels: 返回关卡回到关卡选择且不改写存档', back.saveRaw === saveBefore, { same: back.saveRaw === saveBefore });
    await ev('window.scrollTo(0, 0)');
    await realClick('[data-testid="llm-anim-back"]');
    await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 4000, 'back to levels');
    await sleep(200);

    // 1024×768 自动浮层布局
    await seed({ best: {}, seen: [] });
    await enterGameFromTitle();
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, '1024 modal');
    await sleep(600);
    const m = await readModal();
    note('modal1024', m);
    check('modal1024: 无横向溢出（文档与 dialog 内部）', m.layout.scrollW <= m.layout.innerW + 1 && m.layout.bodyScrollW <= m.layout.innerW + 1 && m.modalScroll.scrollW <= m.modalScroll.clientW + 1, { layout: m.layout, modalScroll: m.modalScroll });
    const fit1024 = modalInitialFit(m);
    check('modal1024: 初始打开态（未滚动）dialog 内容适配且标题/当前集/关闭/搜索/7 集 chips/应用篇/播放控件均在视口内（F-02/F-03）', fit1024.ok && m.player.focus && m.player.focus.cls.includes('llm-anim__play'), { fit: fit1024, focus: m.player.focus });
    check('modal1024: 概念播放器内无 main landmark（F-06）', m.player.innerMains === 0, m.player.innerMains);
    await shot('33-modal-auto-1024x768');
    // 切到应用篇后 1024 初始可见性（F-02 应用篇）
    await realClick('[data-testid="game-animation-app"]');
    await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]')?.textContent?.includes('月夜灯塔')`, 4000, '1024 modal app');
    await sleep(400);
    const mApp1024 = await readModal();
    const fitApp1024 = modalInitialFit(mApp1024);
    check('modal1024: 切到应用篇后无内部滚动且标题/当前集/关闭/搜索/7 集 chips/应用篇/预设/播放均在视口内（F-02/F-03）', mApp1024.open && mApp1024.presets.length === 2 && fitApp1024.ok && mApp1024.player.focus && mApp1024.player.focus.cls.includes('llm-anim__play'), { fit: fitApp1024, presets: mApp1024.presets.length, focus: mApp1024.player.focus });
    await shot('34-modal-app-1024x768');
    await realClick('[data-testid="game-animation-close"]');
    await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, '1024 modal closed');
    await sleep(150);
    await setViewport(1600, 1000);
  });
} catch (err) {
  results.error = String((err && err.stack) || err);
  console.error('QA TOP-LEVEL FAILED', results.error);
}

// ---------- 汇总 ----------
results.meta.consoleErrors = events.consoleErrors;
results.meta.exceptions = events.exceptions;
results.meta.logErrors = events.logErrors;
results.meta.consoleWarnings = events.consoleWarnings;
results.meta.badResponses = events.badResponses;
results.meta.externalRequests = Array.from(
  new Set(events.requests.filter((u) => !u.startsWith('http://127.0.0.1:5173') && !u.startsWith('data:') && !u.startsWith('blob:'))),
);
results.meta.requestCount = events.requests.length;
results.meta.screenshots = screenshotNames;
results.meta.finishedAt = new Date().toISOString();
const failed = results.meta.checks.filter((c) => !c.pass);
results.meta.summary = {
  total: results.meta.checks.length,
  passed: results.meta.checks.length - failed.length,
  failed: failed.length,
  consoleErrors: events.consoleErrors.length,
  exceptions: events.exceptions.length,
  logErrors: events.logErrors.length,
  consoleWarnings: events.consoleWarnings.length,
  badResponses: events.badResponses.length,
  externalRequests: results.meta.externalRequests.length,
};

// 全局错误/远程请求检查也计入
// index.html 未声明 favicon，浏览器默认为每个文档请求 /favicon.ico，Vite dev 返回 404；
// 这是既有入口的浏览器默认请求，记录但不计为 console error/远程请求。
const nonFaviconLogErrors = events.logErrors.filter((e) => {
  const url = e.url || '';
  if (url.includes('favicon.ico')) return false;
  if (!url && /404/.test(e.text) && events.badResponses.length > 0 && events.badResponses.every((r) => r.url.includes('favicon.ico'))) return false;
  return true;
});
const finalPass = failed.length === 0 && events.consoleErrors.length === 0 && events.exceptions.length === 0 && results.meta.externalRequests.length === 0 && nonFaviconLogErrors.length === 0;
check('global: 0 console error', events.consoleErrors.length === 0, events.consoleErrors.slice(0, 5));
check('global: 0 未捕获异常', events.exceptions.length === 0, events.exceptions.slice(0, 5));
check('global: 0 远程请求', results.meta.externalRequests.length === 0, results.meta.externalRequests.slice(0, 5));
check('global: 0 非 favicon 资源日志错误', nonFaviconLogErrors.length === 0, { logErrors: events.logErrors, badResponses: events.badResponses });
results.meta.summary.failed = results.meta.checks.filter((c) => !c.pass).length;
results.meta.summary.passed = results.meta.checks.length - results.meta.summary.failed;
results.meta.summary.total = results.meta.checks.length;
results.meta.summary.nonFaviconLogErrors = nonFaviconLogErrors.length;
results.meta.verdict = results.meta.summary.failed === 0 ? 'pass' : 'fail';
fs.writeFileSync(path.join(QA_DIR, 'qa-results.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('QA DONE ' + JSON.stringify(results.meta.summary));
console.log('verdict=' + results.meta.verdict);
ws.close();
child.kill();
if (!finalPass || results.meta.verdict !== 'pass') process.exitCode = 1;
