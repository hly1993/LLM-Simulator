// 复现：工作台运行阶段（level-1 第 1 步调用 search_docs 后）各区域「显示不全 / 被裁切」。
// 用法：node .superpowers/sdd/display-cut-fix/repro.mjs [--out=name.json] [--dpr=1]
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, '.superpowers', 'sdd', 'workbench-natural-flow');
mkdirSync(OUT_DIR, { recursive: true });
const SHOT_DIR = path.join(OUT_DIR, 'shots');
mkdirSync(SHOT_DIR, { recursive: true });
const PREVIEW_PORT = 4318;
const CDP_PORT = 9434;
const BASE = `http://127.0.0.1:${PREVIEW_PORT}/`;
const SAVE_KEY = 'llm-agent-sim/save';
const EP_IDS = ['attention', 'self-attention', 'transformer', 'tokens-embeddings', 'positional-encoding', 'ffn-residual-layernorm', 'kv-cache-generation'];
const outArg = process.argv.find((a) => a.startsWith('--out='));
const OUT_NAME = outArg ? outArg.slice(6) : 'repro-results.json';
const dprArg = process.argv.find((a) => a.startsWith('--dpr='));
const DPR = dprArg ? Number(dprArg.slice(6)) : 1;
const cssArg = process.argv.find((a) => a.startsWith('--css='));
const CSS_OVERRIDE = cssArg ? readFileSync(cssArg.slice(6), 'utf8') : null;
const vpArg = process.argv.find((a) => a.startsWith('--vp='));
const VIEWPORTS = vpArg
  ? vpArg.slice(5).split(',').map((s) => s.split('x').map(Number))
  : [
      [1286, 1054],
      [1600, 1000],
      [1440, 900],
      [1366, 768],
      [1920, 1080],
    ];

const procs = [];
function track(label, child) {
  procs.push({ label, child });
  child.on('error', (e) => console.error(`[${label}] spawn error`, e));
  return child;
}
async function stopAll() {
  for (const { child } of procs.reverse()) {
    if (child.exitCode !== null) continue;
    try {
      if (process.platform === 'win32' && child.pid) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        child.kill();
      }
    } catch {}
    await Promise.race([new Promise((r) => child.once('exit', r)), delay(2000)]);
  }
}

const preview = track('preview', spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' }));
let previewReady = false;
for (let i = 0; i < 80; i += 1) {
  try {
    const r = await fetch(BASE);
    if (r.ok) { previewReady = true; break; }
  } catch {}
  await delay(150);
}
if (!previewReady) { await stopAll(); throw new Error('preview not ready: ' + BASE); }

const userDataDir = path.join(OUT_DIR, 'edge-profile');
const edge = track('edge', spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--remote-debugging-port=' + CDP_PORT,
  '--user-data-dir=' + userDataDir,
  '--window-size=1600,1000',
  'about:blank',
], { stdio: 'ignore' }));

async function getTarget() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await delay(200);
  }
  throw new Error('Edge CDP target not found');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (evt) => {
  const m = JSON.parse(evt.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
});
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
await send('Page.enable');
await send('Runtime.enable');
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result?.value;
};
async function waitFor(expr, timeout = 10000, label = expr) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await ev(expr)) return true; } catch {}
    await delay(80);
  }
  throw new Error('waitFor timeout: ' + label);
}
async function realClick(selector, text = null) {
  const info = await ev(`(() => {
    const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
    let el = ${text === null ? 'els[0]' : `els.find((e) => (e.textContent || '').includes(${JSON.stringify(text)}) && !e.disabled)`};
    if (!el) return { missing: true };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height };
  })()`);
  if (info.missing) throw new Error('missing click target ' + selector);
  if (info.w === 0 || info.h === 0) throw new Error('zero-size click target ' + selector);
  await delay(30);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await delay(150);
}

const now = '2026-12-22T00:00:00.000Z';
const save = {
  version: 3,
  savedAt: now,
  progress: {
    unlocked: ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6', 'sandbox'],
    best: {},
    sandbox: { best: 0, runs: 0 },
    seenIntro: true,
    seenConceptCards: ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6'],
    habit: null,
    habitHistory: [],
    migratedFromV1: false,
  },
  run: null,
  prefs: { sound: false, reduceMotion: true, detailMode: false, llmAssist: false, quickMode: false },
  profile: { tokenWallet: 500, lastSatisfaction: null },
};

const metrics = () => ev(`(() => {
  const round = (n) => Math.round(n * 10) / 10;
  const desc = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    // 只统计「非文档滚动」的祖先 overflow 裁切；视口裁切单独记为 inView。
    let clipTop = -Infinity, clipBottom = Infinity, clipLeft = -Infinity, clipRight = Infinity;
    let clipper = null;
    let node = el.parentElement;
    while (node && node !== document.documentElement && node !== document.body) {
      const ncs = getComputedStyle(node);
      if (/(auto|scroll|hidden|clip)/.test(ncs.overflowX + ' ' + ncs.overflowY)) {
        const nr = node.getBoundingClientRect();
        const top = Math.max(clipTop, nr.top);
        const bottom = Math.min(clipBottom, nr.bottom);
        if (bottom - top < clipBottom - clipTop) clipper = (node.className || node.tagName) + '';
        clipTop = top; clipBottom = bottom;
        clipLeft = Math.max(clipLeft, nr.left);
        clipRight = Math.min(clipRight, nr.right);
      }
      node = node.parentElement;
    }
    const visH = Math.max(0, Math.min(r.bottom, clipBottom) - Math.max(r.top, clipTop));
    const inView = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return {
      x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height), bottom: round(r.bottom), right: round(r.right),
      scrollH: el.scrollHeight, clientH: el.clientHeight, scrollW: el.scrollWidth, clientW: el.clientWidth,
      scrollTop: el.scrollTop, scrollLeft: el.scrollLeft,
      overflowY: cs.overflowY, overflowX: cs.overflowX, flex: cs.flex, minH: cs.minHeight, maxH: cs.maxHeight,
      visH: round(visH), visFrac: r.height > 0 ? round(visH / r.height) : null,
      clippedBy: visH < r.height - 1 ? clipper : null,
      inView: round(inView), inViewFrac: r.height > 0 ? round(inView / r.height) : null,
    };
  };
  const pick = (sel) => document.querySelector(sel);
  const all = (sel) => Array.from(document.querySelectorAll(sel));
  const streamChildren = all('.wb-stream > *').map((el) => ({ cls: el.className, ...desc(el) }));
  const dockChildren = all('.wb-input-dock > *').map((el) => ({ cls: el.className, ...desc(el) }));
  const toolParts = [
    '.tool-editor',
    '.tool-editor__tabs',
    '.tool-editor__hint',
    '.tool-editor__schema',
    '.tool-editor__params',
    '.tool-editor__terminal',
    '.tool-editor__input',
    '.tool-editor__status',
    '.tool-editor__actions',
    '.tool-editor__history',
  ].map((sel) => ({ sel, ...(desc(pick(sel)) || {}) }));
  const leftChildren = all('.wb-left > *').map((el) => ({ cls: el.className, ...desc(el) }));
  const briefParts = [
    '.wb-brief',
    '.wb-brief .brief',
    '.wb-brief .brief .panel__head',
    '.wb-brief .brief__headline',
    '.wb-brief .brief__body',
    '.wb-brief .brief__request',
    '.wb-brief .brief__objectives',
    '.wb-brief .brief__objective',
  ].map((sel) => ({ sel, ...(desc(pick(sel)) || {}) }));
  const rightChildren = all('.wb-right > *').map((el) => ({ cls: el.className, ...desc(el) }));
  const contextChildren = all('.wb-context > *, .wb-context .slot-grid__list > *').map((el) => ({ cls: el.className, ...desc(el) }));
  const topbarChildren = all('.wb-topbar > *').map((el) => ({ cls: el.className, ...desc(el) }));
  return {
    viewport: [innerWidth, innerHeight],
    dpr: devicePixelRatio,
    doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    workbench: desc(pick('.workbench')),
    center: desc(pick('.wb-center')),
    centerBar: desc(pick('.wb-center__bar')),
    centerBarChildren: all('.wb-center__bar > *').map((el) => ({ cls: el.className, ...desc(el) })),
    centerTools: desc(pick('.wb-center__tools')),
    centerToolButtons: all('.wb-center__tools > button').map((el) => ({ text: el.textContent, ...desc(el) })),
    stream: desc(pick('.wb-stream')),
    streamChildren,
    chat: desc(pick('.wb-stream .chat')),
    chatList: desc(pick('.wb-stream .chat__list')),
    badges: desc(pick('.wb-stream .badges')),
    effect: desc(pick('.wb-stream .effect')),
    effectSections: all('.wb-stream .effect > *').map((el) => ({ tag: el.tagName + '.' + el.className, ...desc(el) })),
    dock: desc(pick('.wb-input-dock')),
    dockChildren,
    deck: desc(pick('.wb-input-dock .deck')),
    editor: desc(pick('.wb-editor')),
    toolParts,
    left: desc(pick('.wb-left')),
    leftChildren,
    briefParts,
    context: desc(pick('.wb-context')),
    contextChildren,
    right: desc(pick('.wb-right')),
    rightChildren,
    topbar: desc(pick('.wb-topbar')),
    topbarChildren,
    footer: desc(pick('.wb-footer')),
    transcript: document.querySelectorAll('.wb-stream .chat__turn').length,
  };
})()`);

async function setReactValue(selector, value) {
  const res = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false };
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true, value: el.value };
  })()`);
  if (!res.ok) throw new Error('setReactValue missing: ' + selector);
  await delay(80);
}
const shot = async (name) => {
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(path.join(SHOT_DIR, name), Buffer.from(res.data, 'base64'));
};

const results = { meta: { at: new Date().toISOString(), base: BASE, dpr: DPR }, cases: [], errors };
try {
for (const [width, height] of VIEWPORTS) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: DPR, mobile: false });
  await send('Page.navigate', { url: BASE });
  await waitFor(`location.href.startsWith(${JSON.stringify(BASE)}) && document.readyState === 'complete'`, 15000, 'navigate');
  await delay(300);
  await ev(`(() => {
    localStorage.clear();
    localStorage.setItem('llm-agent-sim/intro-seen', '1');
    localStorage.setItem(${JSON.stringify(SAVE_KEY)}, ${JSON.stringify(JSON.stringify(save))});
    ${EP_IDS.map((id) => `localStorage.setItem(${JSON.stringify('llm-agent-sim/animation-series-seen/' + id)}, '1');`).join('\n    ')}
    localStorage.setItem('llm-agent-sim/game-animation-seen', '1');
    return true;
  })()`);
  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 15000, 'title');
  await delay(200);
  await realClick('.title__actions .btn--primary', '进入运行时');
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 10000, 'workbench');
  await delay(400);
  if (CSS_OVERRIDE) {
    await ev(`(() => { const s = document.createElement('style'); s.id = 'proto-override'; s.textContent = ${JSON.stringify(CSS_OVERRIDE)}; document.head.appendChild(s); return true; })()`);
    await delay(200);
  }
  for (let i = 0; i < 3; i += 1) {
    const hasModal = await ev(`!!document.querySelector('[data-testid="game-animation-modal"]')`);
    if (hasModal) { await realClick('[data-testid="game-animation-close"]'); await delay(300); }
    const hasConcept = await ev(`!!document.querySelector('[data-testid="concept-card"]')`);
    if (hasConcept) { await realClick('[data-testid="brief-deploy"]'); await delay(300); }
  }
  await shot(`prep-${width}x${height}@${DPR}.png`);
  console.log('prep state', JSON.stringify(await ev(`(() => ({
    phase: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase'),
    overlays: {
      anim: !!document.querySelector('[data-testid="game-animation-modal"]'),
      concept: !!document.querySelector('[data-testid="concept-card"]'),
      result: !!document.querySelector('[data-testid="mission-debrief"]'),
    },
    toggles: ['search_docs','ask_user'].map((id) => { const el = document.querySelector('[data-testid="mount-toggle-' + id + '"]'); return el ? { id, checked: el.checked, disabled: el.disabled } : { id, missing: true }; }),
    start: (() => { const b = document.querySelector('[data-testid="start-mission"]'); return b ? { disabled: b.disabled, text: b.textContent.trim(), reason: document.querySelector('[data-testid="prep-start-reason"]')?.textContent } : null; })(),
  }))()`)));
  // 挂载两件工具（与截图一致）
  for (const id of ['search_docs', 'ask_user']) {
    const mounted = await ev(`(() => { const el = document.querySelector('[data-testid="mount-toggle-${id}"]'); return el ? el.checked : null; })()`);
    if (mounted === false) { await realClick(`[data-testid="mount-toggle-${id}"]`); await delay(120); }
  }
  await realClick('[data-testid="start-mission"]');
  await delay(400);
  console.log('after start click', JSON.stringify(await ev(`(() => ({ phase: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase'), body: document.body.innerText.slice(0, 160) }))()`)));
  await waitFor(`document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase') === 'playing'`, 8000, 'playing');
  await delay(500);
  // 选「调用工具」，输入 query，执行
  await realClick('#action-tab-tool');
  await delay(200);
  await setReactValue('[data-testid="tool-args"]', '{"query": "灰度"}');
  await delay(200);
  await realClick('.tool-editor__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="effect-tool"]') !== null`, 20000, 'effect-tool');
  await delay(800);
  const afterTool = await metrics();
  await shot(`after-tool-${width}x${height}@${DPR}.png`);
  const pageScroll0 = await ev(`(() => ({ scrollY: window.scrollY, docH: document.documentElement.scrollHeight, vh: innerHeight, active: document.activeElement?.getAttribute('data-testid') || document.activeElement?.tagName }))()`);
  await ev('window.scrollTo(0, 0)');
  await delay(150);
  const atTop = await metrics();
  await shot(`after-tool-top-${width}x${height}@${DPR}.png`);
  await ev('window.scrollTo(0, 0)');
  // 再把各滚动容器滚到底，看能否看到被裁内容
  const scrollInfo = await ev(`(() => {
    const out = {};
    const stream = document.querySelector('.wb-stream');
    if (stream) {
      out.stream = { scrollH: stream.scrollHeight, clientH: stream.clientHeight, scrollTopBefore: stream.scrollTop };
      stream.scrollTop = stream.scrollHeight;
      out.stream.scrollTopAfter = stream.scrollTop;
    }
    const dock = document.querySelector('.wb-input-dock');
    if (dock) {
      out.dock = { scrollH: dock.scrollHeight, clientH: dock.clientHeight, scrollTopBefore: dock.scrollTop };
    }
    const left = document.querySelector('.wb-left');
    if (left) out.left = { scrollH: left.scrollHeight, clientH: left.clientHeight, scrollTop: left.scrollTop };
    const brief = document.querySelector('.wb-brief');
    if (brief) out.brief = { scrollH: brief.scrollHeight, clientH: brief.clientHeight, scrollTop: brief.scrollTop, scrollW: brief.scrollWidth, clientW: brief.clientWidth, scrollLeft: brief.scrollLeft };
    return out;
  })()`);
  await delay(200);
  const afterStreamBottom = await metrics();
  await shot(`after-tool-stream-bottom-${width}x${height}@${DPR}.png`);
  results.cases.push({ width, height, afterTool, pageScroll0, atTop, scrollInfo, afterStreamBottom });
  const fmt = (o) => o ? `${o.w}x${o.h} y=${o.y} b=${o.bottom} scrollH=${o.scrollH}/${o.clientH} vis=${o.visFrac} inView=${o.inViewFrac}` : 'null';
  console.log('pageScroll0', JSON.stringify(pageScroll0));
  console.log('doc atTop', JSON.stringify(atTop.doc), 'workbench', JSON.stringify({ h: atTop.workbench?.h, scrollH: atTop.workbench?.scrollH }));
  console.log(`\n=== ${width}x${height} @${DPR} ===`);
  console.log('stream:', fmt(afterTool.stream), '| chat:', fmt(afterTool.chat), '| badges:', fmt(afterTool.badges), '| effect:', fmt(afterTool.effect));
  console.log('streamChildren:', afterTool.streamChildren.map((c) => `${c.cls} [${fmt(c)}]`).join('\n  '));
  console.log('dock:', fmt(afterTool.dock), '| deck:', fmt(afterTool.deck), '| editor:', fmt(afterTool.editor));
  console.log('toolParts:', afterTool.toolParts.map((p) => `${p.sel} ${p.h !== undefined ? `h=${p.h} vis=${p.visFrac} clip=${p.clippedBy}` : 'missing'}`).join('\n  '));
  console.log('left:', fmt(afterTool.left), '| brief:', fmt(afterTool.briefParts[0]), '| brief.panel:', fmt(afterTool.briefParts[1]));
  console.log('leftChildren:', afterTool.leftChildren.map((c) => `${c.cls} [${fmt(c)}]`).join('\n  '));
  console.log('right:', fmt(afterTool.right), '| footer:', fmt(afterTool.footer));
  console.log('scrollInfo:', JSON.stringify(scrollInfo));
}
writeFileSync(path.join(OUT_DIR, OUT_NAME), JSON.stringify(results, null, 2));
console.log('\nerrors:', errors.length ? errors : 'none');
console.log('saved', path.join(OUT_DIR, OUT_NAME));
} catch (err) {
  console.error('FAILED:', err);
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch {}
  await stopAll();
}
process.exit(process.exitCode ?? 0);
