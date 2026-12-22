// 复现：工作台进入任务（playing）后聊天流高度被挤压。
// 用法：node .superpowers/sdd/chat-squeeze-fix/repro.mjs [--out=name.json]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const rootArg = process.argv.find((a) => a.startsWith('--root='));
const ROOT = rootArg ? rootArg.slice(7) : process.cwd();
const OUT_DIR = path.join(ROOT, '.superpowers', 'sdd', 'chat-squeeze-fix');
mkdirSync(OUT_DIR, { recursive: true });
const SHOT_DIR = path.join(OUT_DIR, 'shots');
mkdirSync(SHOT_DIR, { recursive: true });
const PREVIEW_PORT = 4317;
const CDP_PORT = 9433;
const BASE = `http://127.0.0.1:${PREVIEW_PORT}/`;
const SAVE_KEY = 'llm-agent-sim/save';
const EP_IDS = ['attention', 'self-attention', 'transformer', 'tokens-embeddings', 'positional-encoding', 'ffn-residual-layernorm', 'kv-cache-generation'];
const outArg = process.argv.find((a) => a.startsWith('--out='));
const OUT_NAME = outArg ? outArg.slice(6) : 'repro-results.json';
const VIEWPORTS = [
  [1024, 768],
  [1280, 720],
  [1280, 800],
  [1366, 768],
  [1600, 900],
  [1600, 1000],
  [1920, 1080],
  [2560, 1440],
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
    try { child.kill(); } catch {}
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
  '--hide-scrollbars',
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
    await delay(60);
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
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, vw: innerWidth, vh: innerHeight };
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
  prefs: { sound: false, reduceMotion: true, detailMode: false, llmAssist: false, quickMode: true },
  profile: { tokenWallet: 500, lastSatisfaction: null },
};

const metrics = () => ev(`(() => {
  const q = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), scrollH: e.scrollHeight, clientH: e.clientHeight, overflowY: cs.overflowY, flex: cs.flex, maxHeight: cs.maxHeight };
  };
  return {
    viewport: [innerWidth, innerHeight],
    doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    workbench: q('.workbench'),
    center: q('.wb-center'),
    bar: q('.wb-center__bar'),
    brief: q('.wb-brief'),
    stream: q('.wb-stream'),
    chat: q('.wb-stream .chat'),
    chatList: q('.wb-stream .chat__list'),
    effect: q('.wb-stream .effect'),
    dock: q('.wb-input-dock'),
    editor: q('.wb-editor'),
    footer: q('.wb-footer'),
    topbar: q('.wb-topbar'),
    left: q('.wb-left'),
    right: q('.wb-right'),
    transcript: document.querySelectorAll('.wb-stream .chat__turn').length,
    briefInLeft: !!document.querySelector('.wb-left .wb-brief'),
    briefInCenter: !!document.querySelector('.wb-center .wb-brief'),
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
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

const results = { meta: { at: new Date().toISOString(), base: BASE }, cases: [], errors };
try {
for (const [width, height] of VIEWPORTS) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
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
  // 关闭可能出现的动画/概念浮层
  for (let i = 0; i < 3; i += 1) {
    const hasModal = await ev(`!!document.querySelector('[data-testid="game-animation-modal"]')`);
    if (hasModal) { await realClick('[data-testid="game-animation-close"]'); await delay(300); }
    const hasConcept = await ev(`!!document.querySelector('[data-testid="concept-card"]')`);
    if (hasConcept) { await realClick('[data-testid="brief-deploy"]'); await delay(300); }
  }
  const prep = await ev(`(() => ({
    phase: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase'),
    prep: !!document.querySelector('[data-testid="prep-phase"]'),
    overlays: {
      anim: !!document.querySelector('[data-testid="game-animation-modal"]'),
      concept: !!document.querySelector('[data-testid="concept-card"]'),
      result: !!document.querySelector('[data-testid="mission-debrief"]'),
    },
    start: (() => { const b = document.querySelector('[data-testid="start-mission"]'); return b ? { disabled: b.disabled, text: b.textContent.trim(), rect: b.getBoundingClientRect().toJSON() } : null; })(),
  }))()`);
  console.log('prep state', JSON.stringify(prep));
  await realClick('[data-testid="mount-toggle-search_docs"]');
  await delay(200);
  await realClick('[data-testid="start-mission"]');
  await delay(1000);
  console.log('after click', await ev(`(() => ({ phase: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase'), href: location.href, body: document.body.innerText.slice(0, 200) }))()`));
  await waitFor(`document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase') === 'playing'`, 8000, 'playing');
  await delay(500);
  const playingDefault = await metrics();
  await ev('window.scrollTo(0, 0)');
  await shot(`after-${width}x${height}.png`);
  // 关掉简报再量一次
  await realClick('[data-testid="brief-toggle"]');
  await delay(250);
  const playingBriefClosed = await metrics();
  await realClick('[data-testid="brief-toggle"]');
  await delay(200);
  // 真实发送一条消息，确认聊天流在出现消息/效果卡后仍可见并可滚动。
  await setReactValue('[data-testid="composer-input"]', '灰度比例是 20%。发布负责人是张伟。');
  await realClick('.composer__meta .btn--primary');
  await waitFor(`document.querySelectorAll('.wb-stream .chat__turn').length > 1`, 8000, 'chat turns after send').catch(() => null);
  await delay(1200);
  const playingAfterSend = await metrics();
  const scrollInfo = await ev(`(() => {
    const stream = document.querySelector('.wb-stream');
    const list = document.querySelector('.wb-stream .chat__list');
    if (!stream) return null;
    const before = stream.scrollTop;
    stream.scrollTop = stream.scrollHeight;
    const after = stream.scrollTop;
    return { streamScrollTop: after, streamScrollable: stream.scrollHeight > stream.clientHeight + 1, listScrollable: !!list && list.scrollHeight > list.clientHeight + 1, turnCount: document.querySelectorAll('.wb-stream .chat__turn').length };
  })()`);
  await shot(`after-send-${width}x${height}.png`);
  results.cases.push({ width, height, prep, playingDefault, playingBriefClosed, playingAfterSend, scrollInfo });
  console.log(`\n=== ${width}x${height} ===`);
  console.log('phase', prep.phase, 'stream', playingDefault.stream?.h, 'brief', playingDefault.brief?.h, 'briefInLeft', playingDefault.briefInLeft, 'dock', playingDefault.dock?.h, 'chat', playingDefault.chat?.h, 'chatList', playingDefault.chatList?.h, 'center', playingDefault.center?.h, 'doc', playingDefault.doc, 'hOverflow', playingDefault.horizontalOverflow);
  console.log('briefClosed: stream', playingBriefClosed.stream?.h, 'dock', playingBriefClosed.dock?.h);
  console.log('afterSend: stream', playingAfterSend.stream?.h, 'chat', playingAfterSend.chat?.h, 'chatList', playingAfterSend.chatList?.h, 'turns', playingAfterSend.transcript, 'scroll', JSON.stringify(scrollInfo));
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
