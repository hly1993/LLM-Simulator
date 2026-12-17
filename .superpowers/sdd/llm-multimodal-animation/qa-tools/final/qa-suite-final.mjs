// t6 final QA suite: independent re-verification of t4 fixes (F-01..F-05), reduced opt-in, regression.
// Edge headless + CDP. Evidence -> .superpowers/sdd/llm-multimodal-animation/qa-final/qa-suite-results.json
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa-final');
fs.mkdirSync(QA_DIR, { recursive: true });
const htmlPath = path.join(ROOT, 'standalone', 'llm-process-animation.html');
const fileUrl = pathToFileURL(htmlPath).href;
const specText = fs.readFileSync(path.join(ROOT, 'docs', 'superpowers', 'specs', '2026-12-16-llm-multimodal-animation-design.md'), 'utf8');
const specData = JSON.parse(specText.match(/### 7\.7 规范 JSON[\s\S]*?```json\s*\n([\s\S]*?)```/)[1]);

const PORT = 9401;
const UDD = path.join(os.tmpdir(), 'edge-qa-final-suite-' + Date.now());
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const child = spawn(EDGE, [
  '--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1600,1000', 'about:blank'
], { stdio: 'ignore' });

async function getTarget() {
  for (let i = 0; i < 80; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p; } catch {}
    await sleep(200);
  }
  throw new Error('no CDP target');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0; const pending = new Map(); const listeners = new Map();
const consoleErrors = []; const exceptions = []; const allRequests = []; const remoteRequests = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id); pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error))); else p.resolve(msg.result);
    return;
  }
  if (!msg.method) return;
  if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'assert')) {
    consoleErrors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    exceptions.push((msg.params.exceptionDetails.exception && msg.params.exceptionDetails.exception.description) || msg.params.exceptionDetails.text);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') consoleErrors.push('log: ' + msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
  if (msg.method === 'Network.requestWillBeSent') {
    const u = msg.params.request.url; allRequests.push(u);
    if (/^(https?|wss?):/i.test(u)) remoteRequests.push(u);
  }
  if (msg.method === 'Network.responseReceived' && msg.params.response) {
    const u = msg.params.response.url;
    if (!/^(file|data|about|blob):/i.test(u) && !remoteRequests.includes(u)) remoteRequests.push(u);
  }
  const arr = listeners.get(msg.method); if (arr) arr.slice().forEach((fn) => fn(msg.params));
});
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
function send(method, params = {}) {
  return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
}
function onEvent(method, fn) { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(fn); }
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval exception: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
  return r.result.value;
}
async function waitLoaded(url) {
  for (let i = 0; i < 120; i++) {
    try { const info = await evalJs(`({ href: location.href, rs: document.readyState })`); if (info.rs === 'complete' && info.href === url) return; } catch {}
    await sleep(50);
  }
  throw new Error('navigation timeout: ' + url);
}
async function navigate(query, waitMs = 160) {
  const url = query === '' ? fileUrl : fileUrl + (query.startsWith('?') ? query : '?' + query);
  const loadP = new Promise((resolve) => { const fn = () => { resolve(); const arr = listeners.get('Page.loadEventFired'); const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); }; onEvent('Page.loadEventFired', fn); });
  await send('Page.navigate', { url });
  await Promise.race([loadP, sleep(8000)]);
  await waitLoaded(url);
  if (waitMs) await sleep(waitMs);
  return url;
}
async function reload(waitMs = 200) {
  const loadP = new Promise((resolve) => { const fn = () => { resolve(); const arr = listeners.get('Page.loadEventFired'); const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); }; onEvent('Page.loadEventFired', fn); });
  await send('Page.reload', {});
  await Promise.race([loadP, sleep(8000)]);
  await sleep(waitMs + 120);
  await waitLoaded(await evalJs('location.href'));
}
async function setMedia(value) {
  // value: 'reduce' | 'no-preference' | null (clear)
  await send('Emulation.setEmulatedMedia', value === null ? { features: [] } : { features: [{ name: 'prefers-reduced-motion', value }] });
  await sleep(120);
}
async function setViewport(width, height, dsf = 1) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile: false });
  await sleep(200);
}
const STATE = `(() => {
  const s = window.__LLM_ANIM__.getState();
  const app = document.getElementById('app');
  const btn = document.getElementById('btn-play');
  const activeTab = document.querySelector('.scene-tab[aria-current="step"]');
  const hint = document.getElementById('reduced-hint');
  const canvas = document.getElementById('stage');
  const frame = document.querySelector('.stage-frame');
  const fr = frame.getBoundingClientRect();
  const caption = document.getElementById('caption-text');
  const cr = caption.getBoundingClientRect();
  return {
    sceneId: s.sceneId, sceneIndex: s.sceneIndex, sceneNumber: s.sceneNumber, sceneTitle: s.sceneTitle,
    t: s.t, duration: s.duration, playing: s.playing, speed: s.speed, reduced: s.reduced,
    sceneCount: s.sceneCount, totalDuration: s.totalDuration,
    dom: { sceneId: app.getAttribute('data-scene-id'), sceneIndex: app.getAttribute('data-scene-index'), t: app.getAttribute('data-t'), playing: app.getAttribute('data-playing'), speed: app.getAttribute('data-speed'), reduced: app.getAttribute('data-reduced'), pauseHint: app.getAttribute('data-pause-hint') },
    htmlReduced: document.documentElement.getAttribute('data-reduced'),
    title: document.getElementById('scene-title').textContent,
    counter: document.getElementById('scene-counter').textContent,
    caption: caption.textContent,
    captionRect: { top: cr.top, bottom: cr.bottom, scrollH: caption.scrollHeight, clientH: caption.clientHeight },
    summary: document.getElementById('scene-summary').textContent,
    canvasAria: canvas.getAttribute('aria-label'),
    btnLabel: btn.textContent, btnMode: btn.getAttribute('data-mode'), btnAria: btn.getAttribute('aria-label'), btnDisabled: btn.disabled,
    prevDisabled: document.getElementById('btn-prev').disabled, nextDisabled: document.getElementById('btn-next').disabled,
    speedLabel: document.getElementById('btn-speed').textContent, speedAria: document.getElementById('btn-speed').getAttribute('aria-label'),
    hintHidden: hint.hidden, hintText: hint.textContent, timeReadout: document.getElementById('time-readout').textContent,
    activeTab: activeTab ? activeTab.getAttribute('data-scene') : null,
    canvasW: canvas.width, canvasH: canvas.height,
    frameW: Math.round(fr.width * 100) / 100, frameH: Math.round(fr.height * 100) / 100,
    frameTop: Math.round(fr.top * 100) / 100, frameBottom: Math.round(fr.bottom * 100) / 100,
    innerW: window.innerWidth, innerH: window.innerHeight,
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
    scrollY: window.scrollY,
    search: location.search
  };
})()`;
const state = () => evalJs(STATE);
async function click(sel) { await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('not found: ' + ${JSON.stringify(sel)}); el.click(); return true; })()`); }
async function realClick(sel) {
  const r = await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('not found: ' + ${JSON.stringify(sel)}); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, left: b.left, right: b.right, top: b.top, bottom: b.bottom, innerW: innerWidth, innerH: innerHeight, scrollY: window.scrollY, hit: (function () { const h = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return h ? (h === el || el.contains(h) ? 'self' : h.tagName + '#' + h.id) : null; })() }; })()`);
  if (r.x < 0 || r.y < 0 || r.x > r.innerW || r.y > r.innerH) throw new Error(`realClick target ${sel} outside viewport at (${r.x},${r.y}) rect=${JSON.stringify(r)}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await sleep(80);
  return r;
}
async function dispatchKey(key, code, vk, opts = {}) {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: opts.modifiers || 0 };
  if (opts.autoRepeat) base.autoRepeat = true;
  if (opts.text) base.text = opts.text;
  await send('Input.dispatchKeyEvent', { type: opts.type || 'rawKeyDown', ...base });
  if (!opts.noKeyUp) await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base, text: undefined });
}
async function pressSpace(onButton) {
  if (onButton) await dispatchKey(' ', 'Space', 32, { type: 'keyDown', text: ' ' });
  else await dispatchKey(' ', 'Space', 32);
  await sleep(60);
}
async function pressEnter() {
  await dispatchKey('Enter', 'Enter', 13, { type: 'keyDown', text: '\r' });
  await sleep(60);
}
async function blur() { await evalJs(`(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return true; })()`); }
async function fillLog() { return evalJs(`Array.from(new Set(window.__fillLog || []))`); }
async function fillReset() { await evalJs(`(() => { if (window.__fillLog) window.__fillLog.length = 0; return true; })()`); }
async function rafInstall() { await evalJs(`(() => { window.__rafCount = 0; if (!window.__rafOrig) window.__rafOrig = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = function (cb) { window.__rafCount++; return window.__rafOrig(cb); }; return true; })()`); }
async function rafCount() { return evalJs('window.__rafCount || 0'); }
async function rafReset() { await evalJs('window.__rafCount = 0; true'); }

const results = [];
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function near(a, b, tol, msg) { if (Math.abs(a - b) > tol) throw new Error(`${msg}: expected ${b} ± ${tol}, got ${a}`); }
async function check(id, name, fn) {
  try {
    const detail = await fn();
    results.push({ id, name, status: 'passed', detail: detail === undefined ? '' : String(detail) });
    console.log(`PASS ${id} ${name}${detail !== undefined && detail !== '' ? ' :: ' + detail : ''}`);
  } catch (e) {
    results.push({ id, name, status: 'failed', detail: e.message });
    console.log(`FAIL ${id} ${name} :: ${e.message}`);
  }
}
function expectedPauseHint(s) { return (!s.reduced && !s.playing && s.t === 0) ? 'true' : 'false'; }
function domSync(s) {
  assert(s.dom.sceneId === s.sceneId, `data-scene-id ${s.dom.sceneId} != ${s.sceneId}`);
  assert(s.dom.sceneIndex === String(s.sceneNumber), `data-scene-index ${s.dom.sceneIndex} != ${s.sceneNumber}`);
  assert(Math.abs(parseFloat(s.dom.t) - s.t) < 0.0051, `data-t ${s.dom.t} vs state ${s.t}`);
  assert(s.dom.playing === String(s.playing), `data-playing ${s.dom.playing} vs ${s.playing}`);
  assert(s.dom.speed === String(s.speed), `data-speed ${s.dom.speed} vs ${s.speed}`);
  assert(s.dom.reduced === String(s.reduced), `data-reduced ${s.dom.reduced} vs ${s.reduced}`);
  assert(s.htmlReduced === String(s.reduced), `html data-reduced ${s.htmlReduced} vs ${s.reduced}`);
  assert(s.dom.pauseHint === expectedPauseHint(s), `data-pause-hint ${s.dom.pauseHint} vs expected ${expectedPauseHint(s)} (reduced=${s.reduced}, playing=${s.playing}, t=${s.t})`);
}
function sceneById(id) { return specData.scenes.find((s) => s.id === id); }
function expectedCaption(scene, t) { if (t >= scene.duration) return scene.captions[scene.captions.length - 1].text; const c = scene.captions.find((c) => t >= c.from && t < c.to); return c ? c.text : scene.captions[scene.captions.length - 1].text; }
function expectedTimeReadout(t, duration) {
  const p = Math.max(0, t).toFixed(1).split('.'); const s = (p[0].length < 2 ? '0' + p[0] : p[0]) + '.' + p[1];
  const dp = duration.toFixed(1).split('.'); const d = (dp[0].length < 2 ? '0' + dp[0] : dp[0]) + '.' + dp[1];
  return s + ' / ' + d + ' s';
}

await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => {
    window.__fillLog = [];
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      try { if (window.__fillLog.length < 80000) window.__fillLog.push(String(text)); } catch (e) {}
      return orig.apply(this, arguments);
    };
  })();`
});
await setViewport(1600, 1000, 1);
await setMedia('no-preference');

// =====================================================================
// A. F-01 autoplay / clock (emulated no-preference)
// =====================================================================
await check('F01-01', 'No params under emulated no-preference: real autoplay advances; button 暂停; first click pauses', async () => {
  await setMedia('no-preference');
  await navigate('');
  const mm = await evalJs(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  assert(mm === false, 'emulated no-preference not applied: ' + mm);
  const s0 = await state();
  assert(s0.sceneId === 'input' && s0.reduced === false && s0.playing === true, 'init state ' + JSON.stringify({ sceneId: s0.sceneId, reduced: s0.reduced, playing: s0.playing }));
  assert(s0.btnLabel === '暂停' && s0.btnMode === 'playing' && s0.dom.playing === 'true', 'button ' + s0.btnLabel + '/' + s0.btnMode);
  await sleep(1250);
  const s1 = await state();
  assert(s1.playing === true && s1.sceneId === 'input', 'still playing scene 1');
  assert(s1.t > 0.85 && s1.t < 1.8, `t after 1.25s should be ~1.25, got ${s1.t}`);
  domSync(s1);
  // first real click must pause (not need a second click)
  await realClick('#btn-play');
  await sleep(120);
  const s2 = await state();
  assert(s2.playing === false && s2.btnLabel === '播放' && s2.btnMode === 'paused', 'after first click: ' + JSON.stringify({ playing: s2.playing, label: s2.btnLabel, mode: s2.btnMode }));
  assert(s2.t > 0.85, 't preserved on pause: ' + s2.t);
  await sleep(350);
  const s3 = await state();
  assert(Math.abs(s3.t - s2.t) < 1e-9, `paused t must freeze: ${s2.t} -> ${s3.t}`);
  addDetail('F01-01'); // no-op marker
  return `t0=${s0.t.toFixed(2)} t+1.25s=${s1.t.toFixed(2)} firstClickPaused=true frozenAt=${s3.t.toFixed(2)}`;
});
function addDetail() {}

await check('F01-02', 'No params: first body Space pauses (no double-tap needed)', async () => {
  await navigate('');
  await sleep(350);
  const before = await state();
  assert(before.playing === true && before.t > 0.15, 'should be auto-playing: ' + JSON.stringify({ playing: before.playing, t: before.t }));
  await blur();
  await pressSpace(false);
  await sleep(120);
  const s1 = await state();
  assert(s1.playing === false && s1.btnLabel === '播放', 'first Space should pause: ' + JSON.stringify({ playing: s1.playing, label: s1.btnLabel }));
  await sleep(300);
  const s2 = await state();
  assert(Math.abs(s2.t - s1.t) < 1e-9, 'frozen after pause');
  await pressSpace(false);
  await sleep(350);
  const s3 = await state();
  assert(s3.playing === true && s3.t > s2.t + 0.15, 'second Space should resume');
  return `paused at t=${s1.t.toFixed(2)}; resumed t=${s3.t.toFixed(2)}`;
});

await check('F01-03', '?reduced=0 (only reduced param) auto-plays and advances', async () => {
  await navigate('?reduced=0');
  const s0 = await state();
  assert(s0.sceneId === 'input' && s0.reduced === false && s0.playing === true, 'init');
  await sleep(1250);
  const s1 = await state();
  assert(s1.playing === true && s1.sceneId === 'input' && s1.t > 0.85, `t should advance: ${s0.t} -> ${s1.t}`);
  domSync(s1);
  return `t ${s0.t.toFixed(2)} -> ${s1.t.toFixed(2)}`;
});

await check('F01-04', '?reduced=0&scene=prefill&paused=0 auto-plays; ?paused=0 (no reduced) auto-plays under no-preference', async () => {
  await navigate('?reduced=0&scene=prefill&paused=0');
  const a = await state();
  assert(a.sceneId === 'prefill' && a.playing === true, 'prefill paused=0 init');
  await sleep(950);
  const b = await state();
  assert(b.playing === true && b.t > 0.55, `prefill t should advance: ${a.t} -> ${b.t}`);
  await navigate('?scene=prefill&paused=0');
  const c = await state();
  assert(c.sceneId === 'prefill' && c.reduced === false && c.playing === true, 'no-reduced paused=0 init ' + JSON.stringify({ reduced: c.reduced, playing: c.playing }));
  await sleep(800);
  const d = await state();
  assert(d.playing === true && d.t > 0.4, `no-reduced paused=0 t should advance: ${c.t} -> ${d.t}`);
  return `prefill t=${b.t.toFixed(2)} / t=${d.t.toFixed(2)}`;
});

await check('F01-05', 'decode tail 23.8 with paused=0 auto-crosses into output without skipping', async () => {
  await navigate('?reduced=0&scene=decode&t=23.8&paused=0');
  const s0 = await state();
  // autoplay is now active, so t advances immediately after navigation (t was 23.8 at load)
  assert(s0.sceneId === 'decode' && s0.playing === true && s0.t >= 23.8 && s0.t <= 24.0, 'init ' + JSON.stringify({ sceneId: s0.sceneId, t: s0.t, playing: s0.playing }));
  await sleep(1000);
  const s1 = await state();
  assert(s1.sceneId === 'output' && s1.playing === true && s1.t > 0.1 && s1.t < 1.5, 'cross into output: ' + JSON.stringify({ sceneId: s1.sceneId, t: s1.t, playing: s1.playing }));
  assert(s1.btnLabel === '暂停', 'label');
  await realClick('#btn-play');
  return `decode 23.8 -> output t=${s1.t.toFixed(2)} playing`;
});

await check('F01-06', 'window.__LLM_ANIM__.play() while already playing does not create a second loop; pause leaves 0 rAF; play resumes single loop', async () => {
  await navigate('?reduced=0');
  await sleep(300);
  await rafInstall();
  await evalJs(`window.__LLM_ANIM__.play(); true`);
  await sleep(1000);
  const n1 = await rafCount();
  const s1 = await state();
  assert(n1 > 35 && n1 < 85, 'rAF calls over 1s with one loop should be ~60, got ' + n1);
  assert(s1.playing === true && s1.t > 1.0, 'advancing: t=' + s1.t);
  await evalJs(`window.__LLM_ANIM__.pause(); true`);
  await sleep(150);
  await rafReset();
  await sleep(500);
  const nPaused = await rafCount();
  assert(nPaused === 0, 'rAF while paused: ' + nPaused);
  await evalJs(`window.__LLM_ANIM__.play(); true`);
  await sleep(500);
  const n2 = await rafCount();
  const s2 = await state();
  assert(n2 > 12 && n2 < 45, 'rAF after replay/play ~30/500ms, got ' + n2);
  assert(s2.playing === true && s2.t > s1.t - 0.1, 'resumed advancing');
  await evalJs(`window.__LLM_ANIM__.pause(); true`);
  return `rAF 1s=${n1}; paused=0; play 500ms=${n2}`;
});

await check('F01-07', 'End state: output 13.6 plays to 14, stops, button 重播; rAF residue 0 after end', async () => {
  await navigate('?reduced=0&scene=output&t=13.6&paused=0');
  await sleep(950);
  const s = await state();
  assert(s.sceneId === 'output' && s.t === 14 && s.playing === false, 'end ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.btnLabel === '重播' && s.btnAria === '重播（空格）' && s.btnMode === 'ended', 'ended btn ' + s.btnLabel + '/' + s.btnAria + '/' + s.btnMode);
  await rafInstall(); await sleep(100); await rafReset(); await sleep(550);
  const n = await rafCount();
  assert(n === 0, 'rAF after end: ' + n);
  domSync(s);
  return 't=14, playing=false, 重播, rAF=0';
});

await check('F01-08', 'Paused at decode end + play -> enters output t=0 playing (button rule)', async () => {
  await navigate('?reduced=0&scene=decode&t=24&paused=1');
  await click('#btn-play');
  await sleep(180);
  const s = await state();
  assert(s.sceneId === 'output' && s.playing === true && s.t < 0.7, 'enters output: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  await click('#btn-play');
  return 'output t=' + s.t.toFixed(2);
});

await check('F01-09', 'Pause/resume via button from paused URL still works (t advances / freezes)', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await click('#btn-play');
  await sleep(500);
  let s = await state();
  assert(s.playing === true && s.t > 7.55 && s.btnLabel === '暂停', 'resume');
  await click('#btn-play');
  await sleep(150);
  const t1 = (await state()).t;
  await sleep(450);
  s = await state();
  assert(s.playing === false && Math.abs(s.t - t1) < 1e-9 && s.btnLabel === '播放', 'pause freeze');
  return `7.35 -> ${t1.toFixed(2)} frozen`;
});

// =====================================================================
// B. Reduced initial (emulated reduce / ?reduced=1) + explicit opt-in
// =====================================================================
await check('OPT-01', 'Reduced initial (?reduced=1): static, no rAF, opt-in button enabled with new label/aria, hint visible, CSS transitions off', async () => {
  await setMedia('no-preference');
  await navigate('?reduced=1');
  const s = await state();
  assert(s.reduced === true && s.sceneId === 'input' && s.t === 10 && s.playing === false, 'init ' + JSON.stringify({ reduced: s.reduced, sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.btnDisabled === false, 'btn must NOT be disabled');
  assert(s.btnLabel === '播放动效' && s.btnMode === 'reduced', 'btn label/mode ' + s.btnLabel + '/' + s.btnMode);
  assert(s.btnAria === '播放动效（覆盖减弱动态偏好）', 'btn aria ' + s.btnAria);
  assert(s.hintHidden === false && s.hintText === '减弱动态：手动分幕 · 可点播放动效', 'hint ' + s.hintHidden + '/' + s.hintText);
  assert(s.htmlReduced === 'true' && s.dom.reduced === 'true', 'html/data reduced');
  assert(s.dom.pauseHint === 'false', 'pause hint must be false in reduced: ' + s.dom.pauseHint);
  const css = await evalJs(`(() => { const a = getComputedStyle(document.querySelector('.scene-tab')); const b = getComputedStyle(document.getElementById('btn-speed')); return { tab: a.transitionDuration, btn: b.transitionDuration }; })()`);
  assert(/^0s/.test(css.tab) && /^0s/.test(css.btn), 'CSS transitions in reduced: ' + JSON.stringify(css));
  await rafInstall();
  await sleep(700);
  const s2 = await state();
  const n = await rafCount();
  assert(s2.t === 10 && s2.playing === false && s2.reduced === true, 'static frame must not move');
  assert(n === 0, 'reduced rAF loop calls: ' + n);
  domSync(s2);
  return 't=10.00, btn=播放动效 enabled, aria ok, hint ok, rAF=0, transitions=0s';
});

await check('OPT-02', 'Reduced initial from emulated system reduce (no params): static input t=10, no rAF, opt-in UI', async () => {
  await setMedia('reduce');
  await navigate('');
  const mm = await evalJs(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  assert(mm === true, 'emulated reduce not applied');
  const s = await state();
  assert(s.reduced === true && s.sceneId === 'input' && s.t === 10 && s.playing === false, 'state ' + JSON.stringify({ reduced: s.reduced, sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.btnLabel === '播放动效' && s.btnDisabled === false && s.hintHidden === false, 'opt-in UI');
  await rafInstall();
  await sleep(600);
  assert((await rafCount()) === 0, 'rAF should be 0');
  assert((await state()).t === 10, 'static');
  await setMedia('no-preference');
  return 'system reduce -> input t=10 static, opt-in UI, rAF=0';
});

await check('OPT-03', 'Reduced manual tabs / prev / next / replay still show terminal static frames and never opt in', async () => {
  await setMedia('no-preference');
  await navigate('?reduced=1');
  const details = [];
  for (const sc of specData.scenes) {
    await click(`.scene-tab[data-scene="${sc.id}"]`);
    await sleep(50);
    const s = await state();
    assert(s.sceneId === sc.id && s.t === sc.duration && s.playing === false && s.reduced === true, `${sc.id}: ` + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing, reduced: s.reduced }));
    assert(s.btnLabel === '播放动效' && s.activeTab === sc.id, `${sc.id} UI`);
    assert(s.caption === sc.captions[sc.captions.length - 1].text, `${sc.id} terminal caption`);
    domSync(s);
    details.push(sc.id + '=' + s.t);
  }
  await click('#btn-prev'); await sleep(50);
  let s = await state();
  assert(s.sceneId === 'decode' && s.t === 24 && s.reduced === true, 'prev static');
  await click('#btn-next'); await sleep(50);
  s = await state();
  assert(s.sceneId === 'output' && s.t === 14 && s.reduced === true, 'next static');
  await click('#btn-replay'); await sleep(50);
  s = await state();
  assert(s.sceneId === 'input' && s.t === 10 && s.reduced === true && s.playing === false, 'replay static');
  return details.join(' ');
});

await check('OPT-04', 'Reduced explicit t (t=5 / t=21.6) static; play() no-op; body Space no-op; R/Arrow stay reduced terminal', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  let s = await state();
  assert(s.sceneId === 'decode' && s.t === 5 && s.playing === false && s.reduced === true, 't=5');
  await evalJs(`window.__LLM_ANIM__.play(); true`);
  await sleep(250);
  s = await state();
  assert(s.t === 5 && s.playing === false && s.reduced === true, 'play() must be no-op: ' + JSON.stringify({ t: s.t, playing: s.playing, reduced: s.reduced }));
  await blur(); await pressSpace(false); await sleep(200);
  s = await state();
  assert(s.t === 5 && s.playing === false && s.reduced === true, 'body Space must be no-op: ' + JSON.stringify({ t: s.t, playing: s.playing, reduced: s.reduced }));
  await pressKeyR();
  await sleep(150);
  s = await state();
  assert(s.sceneId === 'input' && s.t === 10 && s.playing === false && s.reduced === true, 'R -> input terminal, reduced kept: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, reduced: s.reduced }));
  await blur();
  await dispatchKey('ArrowRight', 'ArrowRight', 39); await sleep(120);
  s = await state();
  assert(s.sceneId === 'tokenize' && s.t === 14 && s.reduced === true, 'ArrowRight -> tokenize terminal, reduced kept');
  await navigate('?reduced=1&scene=decode&t=21.6');
  s = await state();
  assert(Math.abs(s.t - 21.6) < 1e-9 && s.playing === false && s.reduced === true, 't=21.6');
  return 'play()/Space no-op; R/Arrow static; t=21.60 static';
});
async function pressKeyR() { await dispatchKey('r', 'KeyR', 82, { text: 'r' }); }

await check('OPT-05', 'Real mouse click on 「播放动效」 at decode end (t=24): opts in, moves to output t=0 playing; no URL/hash write', async () => {
  await navigate('?reduced=1&scene=decode');
  const before = await state();
  assert(before.sceneId === 'decode' && before.t === 24 && before.reduced === true, 'before');
  const searchBefore = before.search;
  await realClick('#btn-play');
  await sleep(400);
  const s = await state();
  assert(s.reduced === false && s.dom.reduced === 'false' && s.htmlReduced === 'false', 'opted in: ' + JSON.stringify({ reduced: s.reduced, dom: s.dom.reduced, html: s.htmlReduced }));
  assert(s.sceneId === 'output' && s.playing === true && s.t > 0.1 && s.t < 1.2, 'decode end -> output playing: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.btnLabel === '暂停' && s.btnMode === 'playing' && s.btnAria === '暂停播放（空格）', 'button after opt-in: ' + s.btnLabel + '/' + s.btnMode + '/' + s.btnAria);
  assert(s.hintHidden === true, 'hint must hide after opt-in');
  assert(s.search === searchBefore, `URL search changed: ${searchBefore} -> ${s.search}`);
  domSync(s);
  return `decode t=24 -> output t=${s.t.toFixed(2)} playing; reduced=false; hint hidden; URL unchanged`;
});

await check('OPT-06', 'Opt-in at input end (?reduced=1, t=10) -> tokenize t=0 playing', async () => {
  await navigate('?reduced=1');
  await realClick('#btn-play');
  await sleep(450);
  const s = await state();
  assert(s.sceneId === 'tokenize' && s.playing === true && s.reduced === false && s.t > 0.1 && s.t < 1.2, JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing, reduced: s.reduced }));
  assert(s.hintHidden === true, 'hint hidden');
  return `tokenize t=${s.t.toFixed(2)} playing`;
});

await check('OPT-07', 'Opt-in at last scene end (?reduced=1&scene=output, t=14) -> input t=0 playing (replay rule)', async () => {
  await navigate('?reduced=1&scene=output');
  const b = await state();
  assert(b.sceneId === 'output' && b.t === 14 && b.reduced === true, 'before');
  await realClick('#btn-play');
  await sleep(450);
  const s = await state();
  assert(s.sceneId === 'input' && s.playing === true && s.reduced === false && s.t > 0.1 && s.t < 1.2, JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing, reduced: s.reduced }));
  return `input t=${s.t.toFixed(2)} playing`;
});

await check('OPT-08', 'Opt-in at explicit t=5 continues from t=5 in decode (>=5, <6.5)', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  await realClick('#btn-play');
  await sleep(500);
  const s = await state();
  assert(s.sceneId === 'decode' && s.playing === true && s.reduced === false && s.t >= 5 && s.t < 6.5, JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing, reduced: s.reduced }));
  return `decode t=${s.t.toFixed(2)} playing`;
});

await check('OPT-09', 'Opt-in at explicit t=21.6 continues; terminal hold stays in decode (22.5-24.0); crosses into output at decode t=24.0', async () => {
  await navigate('?reduced=1&scene=decode&t=21.6');
  await realClick('#btn-play');
  await sleep(250);
  let s = await state();
  assert(s.sceneId === 'decode' && s.playing === true && s.t >= 21.6 && s.t < 22.4, 'immediately after opt-in: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  // decode scene duration is 24s; 22.5-24.0 is the terminal hold inside decode, output starts only after t reaches 24.0
  await sleep(1000);
  s = await state();
  assert(s.sceneId === 'decode' && s.playing === true && s.t > 22.5 && s.t < 23.4, 'should still be in decode terminal hold after ~1.3s: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  await sleep(1600);
  s = await state();
  assert(s.sceneId === 'output' && s.playing === true && s.reduced === false && s.t > 0.05 && s.t < 1.3, 'crossed into output after decode reaches 24.0: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  await click('#btn-play');
  return `decode 21.6 -> terminal hold inside decode -> output t=${s.t.toFixed(2)} playing (crossing at decode t=24.0)`;
});

await check('OPT-10', 'Opt-in via focused #btn-play + native Space; and focused + native Enter (fresh reduced page)', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  await evalJs(`window.__c = 0; document.getElementById('btn-play').addEventListener('click', function () { window.__c++; }); document.getElementById('btn-play').focus(); true`);
  await pressSpace(true);
  await sleep(400);
  let s = await state();
  let c = await evalJs('window.__c');
  assert(c === 1, 'Space on focused button should trigger exactly 1 click, got ' + c);
  assert(s.reduced === false && s.playing === true && s.sceneId === 'decode' && s.t >= 5, 'after focused Space: ' + JSON.stringify({ reduced: s.reduced, playing: s.playing, sceneId: s.sceneId, t: s.t }));
  assert(s.hintHidden === true, 'hint hidden after opt-in');
  await navigate('?reduced=1&scene=decode&t=5');
  await evalJs(`window.__c = 0; document.getElementById('btn-play').addEventListener('click', function () { window.__c++; }); document.getElementById('btn-play').focus(); true`);
  await pressEnter();
  await sleep(400);
  s = await state();
  c = await evalJs('window.__c');
  assert(c === 1, 'Enter on focused button should trigger exactly 1 click, got ' + c);
  assert(s.reduced === false && s.playing === true && s.sceneId === 'decode' && s.t >= 5, 'after focused Enter: ' + JSON.stringify({ reduced: s.reduced, playing: s.playing, sceneId: s.sceneId, t: s.t }));
  await click('#btn-play');
  return 'focused Space & Enter each opt-in with 1 click';
});

await check('OPT-11', 'After opt-in: normal pause/play button + Space work, reduced stays false; refresh (?reduced=1) returns to reduced static (no persistence, no URL write)', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  await realClick('#btn-play');
  await sleep(350);
  let s = await state();
  assert(s.reduced === false && s.playing === true, 'opted in');
  await realClick('#btn-play');
  await sleep(150);
  s = await state();
  assert(s.playing === false && s.reduced === false && s.btnLabel === '播放' && s.btnMode === 'paused', 'normal pause after opt-in: ' + JSON.stringify({ playing: s.playing, reduced: s.reduced, label: s.btnLabel, mode: s.btnMode }));
  await blur(); await pressSpace(false);
  await sleep(350);
  s = await state();
  assert(s.playing === true && s.reduced === false, 'body Space toggles after opt-in');
  const search = s.search;
  assert(search === '?reduced=1&scene=decode&t=5', 'URL must not be rewritten: ' + search);
  await reload(250);
  s = await state();
  // URL is ?reduced=1&scene=decode&t=5 -> reload restores reduced static frame at explicit t=5
  assert(s.reduced === true && s.sceneId === 'decode' && Math.abs(s.t - 5) < 1e-9 && s.playing === false, 'refresh must restore reduced from URL: ' + JSON.stringify({ reduced: s.reduced, sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.btnLabel === '播放动效', 'button after refresh');
  return 'post-opt-in normal controls; refresh -> reduced static (t=5, URL explicit), URL unchanged';
});

await check('OPT-12', 'Programmatic play() and body Space remain no-op in reduced; button DOM click is the opt-in path (not handled by play())', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  await evalJs(`window.__LLM_ANIM__.play(); true`);
  await sleep(200);
  let s = await state();
  assert(s.playing === false && s.reduced === true && s.t === 5, 'play() no-op');
  await blur(); await pressSpace(false); await sleep(200);
  s = await state();
  assert(s.playing === false && s.reduced === true && s.t === 5, 'body Space no-op');
  // reduced goTo remains static and does not opt in
  await evalJs(`window.__LLM_ANIM__.goTo('vision', 5.75); true`);
  await sleep(120);
  s = await state();
  assert(s.sceneId === 'vision' && Math.abs(s.t - 5.75) < 1e-9 && s.reduced === true && s.playing === false, 'goTo in reduced static: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, reduced: s.reduced }));
  return 'play()/Space/goTo keep reduced; opt-in only via #btn-play activation';
});

await check('OPT-13', '?reduced=0 overrides emulated system reduce (auto-play & paused variants)', async () => {
  await setMedia('reduce');
  await navigate('?reduced=0');
  let s = await state();
  assert(s.reduced === false && s.playing === true && s.sceneId === 'input', 'reduced=0 autoplay under system reduce: ' + JSON.stringify({ reduced: s.reduced, playing: s.playing }));
  await sleep(900);
  s = await state();
  assert(s.playing === true && s.t > 0.55 && s.reduced === false, 'advancing: t=' + s.t);
  await setMedia('reduce');
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  s = await state();
  assert(s.reduced === false && s.sceneId === 'decode' && Math.abs(s.t - 7.35) < 1e-9 && s.playing === false, 'reduced=0 paused under system reduce: ' + JSON.stringify({ reduced: s.reduced, sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.btnLabel === '播放' && s.hintHidden === true, 'normal UI under system reduce: ' + s.btnLabel);
  domSync(s);
  await setMedia('no-preference');
  return 'reduced=0 wins over emulated reduce; autoplay + paused verified';
});

await check('OPT-14', 'Media query change while playing (no URL reduced): reduce pauses and returns opt-in UI; click opt-in resumes; second reduce pauses again; opt-in again works; back to no-preference keeps paused', async () => {
  await setMedia('no-preference');
  await navigate('?paused=0'); // no reduced param -> media driven
  await sleep(500);
  let s = await state();
  assert(s.playing === true && s.reduced === false && s.t > 0.25, 'playing before media change: ' + JSON.stringify({ t: s.t, playing: s.playing }));
  await setMedia('reduce');
  await sleep(250);
  s = await state();
  assert(s.reduced === true && s.playing === false && s.btnLabel === '播放动效' && s.btnDisabled === false && s.hintHidden === false && s.dom.reduced === 'true' && s.htmlReduced === 'true', 'after media->reduce: ' + JSON.stringify({ reduced: s.reduced, playing: s.playing, label: s.btnLabel, hintHidden: s.hintHidden }));
  const tPaused = s.t;
  await sleep(350);
  s = await state();
  assert(Math.abs(s.t - tPaused) < 1e-9, 'frozen after media reduce');
  const css = await evalJs(`getComputedStyle(document.querySelector('.scene-tab')).transitionDuration`);
  assert(/^0s/.test(css), 'transition off in reduced: ' + css);
  await realClick('#btn-play');
  await sleep(420);
  s = await state();
  assert(s.reduced === false && s.playing === true && s.t > tPaused + 0.15, 'opt-in after media reduce: ' + JSON.stringify({ reduced: s.reduced, playing: s.playing, t: s.t }));
  await setMedia('no-preference'); // already overridden; no change expected
  await setMedia('reduce');
  await sleep(250);
  s = await state();
  assert(s.reduced === true && s.playing === false && s.btnLabel === '播放动效', 'second media->reduce pauses again: ' + JSON.stringify({ reduced: s.reduced, playing: s.playing, label: s.btnLabel }));
  await realClick('#btn-play');
  await sleep(350);
  s = await state();
  assert(s.reduced === false && s.playing === true, 'second opt-in works');
  await setMedia('no-preference');
  await sleep(150);
  // force pause for next check, then verify back-to-no-preference does not autoplay
  await realClick('#btn-play');
  await sleep(120);
  s = await state();
  const tStop = s.t;
  await sleep(300);
  s = await state();
  assert(s.playing === false && s.reduced === false && Math.abs(s.t - tStop) < 1e-9, 'paused stays paused after media->no-preference');
  return `playing->reduce pause at t=${tPaused.toFixed(2)}->optIn->reduce pause->optIn; back no-preference no autoplay`;
});

await check('OPT-15', '?reduced=1 only decides initial state: after opt-in, media->reduce does NOT re-enter reduced (URL explicit)', async () => {
  await setMedia('no-preference');
  await navigate('?reduced=1&scene=decode&t=5');
  await realClick('#btn-play');
  await sleep(300);
  let s = await state();
  assert(s.reduced === false && s.playing === true, 'opted in');
  await setMedia('reduce');
  await sleep(350);
  s = await state();
  assert(s.reduced === false && s.playing === true, 'explicit URL reduced=1 must not attach media listener: ' + JSON.stringify({ reduced: s.reduced, playing: s.playing }));
  await setMedia('no-preference');
  await click('#btn-play');
  return 'explicit reduced=1: opt-in persists across media change';
});

await check('OPT-16', 'Reduced hint/button/UI text and aria consistent; normal mode hint hidden & label 播放', async () => {
  await setMedia('no-preference');
  await navigate('?reduced=1&scene=decode&t=5.75');
  const s = await state();
  assert(s.hintHidden === false && s.hintText === '减弱动态：手动分幕 · 可点播放动效', 'hint');
  assert(s.btnDisabled === false && s.btnLabel === '播放动效' && s.btnAria === '播放动效（覆盖减弱动态偏好）' && s.btnMode === 'reduced', 'btn');
  assert(s.dom.pauseHint === 'false', 'no pause hint in reduced');
  const fill = await fillLog();
  assert(!fill.some((t) => t.indexOf('已暂停在起点') >= 0), 'pause hint must not be drawn in reduced');
  await navigate('?reduced=0&scene=decode&t=5.75&paused=1');
  const n = await state();
  assert(n.hintHidden === true && n.btnLabel === '播放' && n.btnDisabled === false, 'normal UI');
  return 'reduced UI ok; no pause-hint text in reduced canvas';
});

// =====================================================================
// C. F-03 pause-at-start hint
// =====================================================================
await check('F03-01', 'Normal paused at t=0 (URL paused=1): data-pause-hint=true + hint text drawn on canvas; no overlap (position 800,556)', async () => {
  await setMedia('no-preference');
  await navigate('?reduced=0&scene=input&paused=1');
  const s = await state();
  assert(s.sceneId === 'input' && s.t === 0 && s.playing === false && s.reduced === false, 'state');
  assert(s.dom.pauseHint === 'true', 'data-pause-hint ' + s.dom.pauseHint);
  const fill = await fillLog();
  assert(fill.includes('已暂停在起点 · 按空格或点击「播放」开始'), 'pause hint text not drawn; sample=' + fill.slice(0, 20).join('|'));
  domSync(s);
  return 'hint drawn; data-pause-hint=true';
});

await check('F03-02', 'Hint disappears after play starts; does not appear when paused at t>0', async () => {
  await navigate('?reduced=0&scene=input&paused=1');
  await click('#btn-play');
  await sleep(400);
  let s = await state();
  assert(s.playing === true && s.t > 0.15 && s.dom.pauseHint === 'false', 'hint flag after play: ' + s.dom.pauseHint);
  await fillReset();
  await sleep(200);
  let fill = await fillLog();
  assert(!fill.some((t) => t.indexOf('已暂停在起点') >= 0), 'hint drawn while playing');
  await click('#btn-play');
  await sleep(150);
  s = await state();
  assert(s.playing === false && s.t > 0.15 && s.dom.pauseHint === 'false', 'paused at t>0 must have no hint: ' + s.dom.pauseHint);
  await fillReset(); await sleep(150);
  fill = await fillLog();
  assert(!fill.some((t) => t.indexOf('已暂停在起点') >= 0), 'hint drawn when paused at t>0');
  return `hint hidden while playing and paused t=${s.t.toFixed(2)}`;
});

await check('F03-03', 'Paused mid-scene tab click & Arrow keys to t=0 -> hint true/drawn; pause-hint flag syncs', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  let s = await state();
  assert(s.dom.pauseHint === 'false', 't>0 no hint initially');
  await click('.scene-tab[data-scene="prefill"]');
  await sleep(120);
  s = await state();
  assert(s.sceneId === 'prefill' && s.t === 0 && s.playing === false && s.dom.pauseHint === 'true', 'tab switch paused -> hint: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, pauseHint: s.dom.pauseHint }));
  let fill = await fillLog();
  assert(fill.includes('已暂停在起点 · 按空格或点击「播放」开始'), 'hint text after tab switch');
  await blur();
  await dispatchKey('ArrowRight', 'ArrowRight', 39);
  await sleep(120);
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 0 && s.dom.pauseHint === 'true', 'ArrowRight paused -> t=0 hint: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, pauseHint: s.dom.pauseHint }));
  await dispatchKey('ArrowLeft', 'ArrowLeft', 37);
  await sleep(120);
  s = await state();
  assert(s.sceneId === 'prefill' && s.t === 0 && s.dom.pauseHint === 'true', 'ArrowLeft paused -> t=0 hint');
  await click('#btn-next'); await sleep(80);
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 0 && s.dom.pauseHint === 'true', 'next button paused -> t=0 hint');
  domSync(s);
  return 'tab/arrow/next paused -> t=0 hint true & drawn';
});

await check('F03-04', 'goTo(scene, 0) shows hint; goTo(scene, t>0) hides; reduced t=0 never shows hint; playing URL never shows', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await evalJs(`window.__LLM_ANIM__.goTo('vision', 0); true`);
  await sleep(120);
  let s = await state();
  assert(s.sceneId === 'vision' && s.t === 0 && s.dom.pauseHint === 'true', 'goTo(vision,0) hint: ' + s.dom.pauseHint);
  await evalJs(`window.__LLM_ANIM__.goTo('vision', 3); true`);
  await sleep(120);
  s = await state();
  assert(s.t === 3 && s.dom.pauseHint === 'false', 'goTo(vision,3) no hint');
  await navigate('?reduced=1&scene=decode&t=0');
  s = await state();
  assert(s.reduced === true && s.t === 0 && s.playing === false && s.dom.pauseHint === 'false', 'reduced t=0 must not show hint: ' + s.dom.pauseHint);
  let fill = await fillLog();
  assert(!fill.some((t) => t.indexOf('已暂停在起点') >= 0), 'hint drawn in reduced t=0');
  await navigate('?reduced=0&scene=prefill&paused=0');
  s = await state();
  assert(s.playing === true && s.dom.pauseHint === 'false', 'playing URL no hint');
  fill = await fillLog();
  assert(!fill.some((t) => t.indexOf('已暂停在起点') >= 0), 'hint drawn on playing autoplay load');
  return 'goTo t=0 hint; t>0 no; reduced t=0 no; playing no';
});

await check('F03-05', 'End state & paused-at-scene-end have no pause hint; flag consistent through transitions', async () => {
  await navigate('?reduced=0&scene=output&t=14&paused=1');
  let s = await state();
  assert(s.dom.pauseHint === 'false', 'ended output no hint');
  await navigate('?reduced=0&scene=decode&t=24&paused=1');
  s = await state();
  assert(s.dom.pauseHint === 'false', 'decode t=24 paused no hint');
  await navigate('?reduced=0&scene=input&paused=1');
  s = await state();
  assert(s.dom.pauseHint === 'true', 'input t=0 hint');
  await click('#btn-play'); await sleep(250);
  s = await state();
  assert(s.dom.pauseHint === 'false', 'after play hint false');
  await click('#btn-play'); await sleep(120);
  s = await state();
  assert(s.playing === false && s.t > 0.1 && s.dom.pauseHint === 'false', 'paused >0 no hint');
  await click('#btn-replay'); await sleep(200);
  s = await state();
  assert(s.sceneId === 'input' && s.playing === true && s.dom.pauseHint === 'false', 'replay playing no hint');
  await click('#btn-play');
  return 'no hint at ends; flag transitions consistent';
});

// =====================================================================
// E. F-05 output IDs O·01–O·12 on canvas; data stays O01–O12
// =====================================================================
await check('F05-01', 'Data outputTokens remain O01–O12; #scene-summary has no O·; spec JSON equality (page side)', async () => {
  await navigate('?reduced=0&scene=decode&t=23.0&paused=1');
  const info = await evalJs(`(() => { const d = JSON.parse(document.getElementById('llm-anim-data').textContent); return { ids: d.outputTokens.map(function (o) { return o.id; }), summary: document.getElementById('scene-summary').textContent, caption: document.getElementById('caption-text').textContent }; })()`);
  eq(info.ids, ['O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07', 'O08', 'O09', 'O10', 'O11', 'O12'], 'data output ids');
  assert(!info.summary.includes('O·') && !info.caption.includes('O·'), 'summary/caption must not contain O· display form');
  assert(info.summary === specData.scenes[5].summary, 'decode summary equals spec');
  return 'data ids O01..O12; summary/caption unchanged (no O·)';
});

await check('F05-02', 'Canvas decode terminal: output row + box A/B use O·01..O·12 (fillText audit); no bare O01..O12 drawn', async () => {
  await navigate('?reduced=0&scene=decode&t=23.0&paused=1');
  const fill = await fillLog();
  const set = new Set(fill);
  const missing = [];
  for (let k = 1; k <= 12; k++) { const id = 'O·' + String(k).padStart(2, '0'); if (!set.has(id)) missing.push(id); }
  assert(missing.length === 0, 'missing O· display IDs on decode terminal canvas: ' + missing.join(','));
  assert(set.has('O·11「夜海」'), 'box A should show 输入：O·11「夜海」');
  assert(set.has('O·12「。」'), 'box B should show 输出：O·12「。」');
  const bare = [];
  for (let k = 1; k <= 12; k++) { const id = 'O' + String(k).padStart(2, '0'); if (set.has(id)) bare.push(id); }
  assert(bare.length === 0, 'bare old-style output IDs still drawn: ' + bare.join(','));
  const suspicious = fill.filter((t) => /^O\d{2}/.test(t));
  assert(suspicious.length === 0, 'strings starting with bare O + 2 digits: ' + suspicious.slice(0, 10).join('|'));
  const boxA = fill.filter((t) => t.includes('O·11「夜海」'));
  const boxB = fill.filter((t) => t.includes('O·12「。」'));
  return `row 12 ids present; boxA=${JSON.stringify(boxA)} boxB=${JSON.stringify(boxB)}; bare ids=0`;
});

await check('F05-03', 'Canvas decode step 12 b: focus list + box A use O· display form for output targets', async () => {
  await navigate('?reduced=0&scene=decode&t=21.60&paused=1');
  const fill = await fillLog();
  const set = new Set(fill);
  // step 12 targets: O01 .18, O04 .16, O07 .16, O09 .16, O10 .14, O11 .12 (self ring), T10 .08
  for (const id of ['O·01', 'O·04', 'O·07', 'O·09', 'O·10', 'O·11']) assert(set.has(id), 'focus list missing ' + id);
  assert(set.has('O·11「夜海」'), 'box A shows 输入：O·11「夜海」');
  assert(set.has('O·06「，」') === false, 'unexpected box B prediction for step 12 b (sub b is 打分中)');
  assert(set.has('打分中…'), 'box B should show 打分中…');
  const bare = [];
  for (let k = 1; k <= 12; k++) { const id = 'O' + String(k).padStart(2, '0'); if (set.has(id)) bare.push(id); }
  assert(bare.length === 0, 'bare output IDs drawn: ' + bare.join(','));
  // sanity: generated 11 ids drawn in output row
  for (let k = 1; k <= 11; k++) assert(set.has('O·' + String(k).padStart(2, '0')), 'output slot id O·' + String(k).padStart(2, '0') + ' missing');
  return 'focus list O·01/O·04/O·07/O·09/O·10/O·11 + box A O·11; bare ids=0';
});

await check('F05-04', 'Canvas output scene: sentence IDs + QA cards use O·01..O·12; includes card line strings', async () => {
  await navigate('?reduced=0&scene=output&t=13.5&paused=1');
  const fill = await fillLog();
  const set = new Set(fill);
  const missing = [];
  for (let k = 1; k <= 12; k++) { const id = 'O·' + String(k).padStart(2, '0'); if (!set.has(id)) missing.push(id); }
  assert(missing.length === 0, 'missing sentence IDs: ' + missing.join(','));
  const lineL = 'O·01 灯塔 · O·02 立 · O·03 在 · O·04 礁石 · O·05 上';
  const lineR = 'O·07 塔顶 · O·08 的 · O·09 光 · O·10 扫过 · O·11 夜海';
  assert(set.has(lineL), 'left QA card ID line not in O· form; got=' + fill.filter((t) => t.includes('灯塔 ·')).join('|'));
  assert(set.has(lineR), 'right QA card ID line not in O· form');
  const bare = [];
  for (let k = 1; k <= 12; k++) { const id = 'O' + String(k).padStart(2, '0'); if (set.has(id)) bare.push(id); }
  assert(bare.length === 0, 'bare output IDs drawn: ' + bare.join(','));
  return 'sentence 12 ids + both card lines in O· form; bare ids=0';
});

await check('F05-05', 'No bare output IDs drawn in any scene 01-05 (fillText audit) and 06/07 captions unaffected', async () => {
  const scenes = [['input', 9.6], ['tokenize', 12.5], ['vision', 14.5], ['fuse', 11.5], ['prefill', 17.0]];
  const bad = [];
  for (const [id, t] of scenes) {
    await navigate(`?reduced=0&scene=${id}&t=${t}&paused=1`);
    const fill = await fillLog();
    for (let k = 1; k <= 12; k++) { const bare = 'O' + String(k).padStart(2, '0'); if (fill.includes(bare)) bad.push(id + ':' + bare); }
  }
  assert(bad.length === 0, 'bare IDs drawn: ' + bad.join(','));
  return '5 scenes clean';
});

await check('F05-06', 'Display ID glyph width fits slots/labels (canvas measureText audit): O·01 <= 07 slot ID width & single-token spacing', async () => {
  await navigate('?reduced=0&scene=output&t=13.5&paused=1');
  const info = await evalJs(`(() => {
    const FONT = '"Cascadia Mono", "JetBrains Mono", "IBM Plex Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, "Noto Sans Mono CJK SC", "Microsoft YaHei", monospace';
    const c = document.createElement('canvas'); c.width = 100; c.height = 40; const ctx = c.getContext('2d');
    ctx.font = '500 18px ' + FONT; const w18 = ctx.measureText('O·01').width;
    ctx.font = '600 18px ' + FONT; const w18b = ctx.measureText('O·11').width;
    ctx.font = '700 46px ' + FONT; const singleTok = ctx.measureText('立').width;
    ctx.font = '600 18px ' + FONT; const focusId = ctx.measureText('O·11').width;
    return { w18: w18, w18b: w18b, singleTok: singleTok, pitch: singleTok + 12, slotW: 84, focusId: focusId };
  })()`);
  assert(info.w18 <= info.slotW - 2, `06 slot too narrow: ${info.w18} > ${info.slotW}`);
  assert(info.w18b <= 84, '06 slot ID width ' + info.w18b);
  assert(info.w18 < info.pitch, `07 single-token spacing too tight: id ${info.w18} vs center pitch ${info.pitch}`);
  // 07: IDs are centered under each token; adjacent single-char tokens sit singleTok+12 apart, so width must be < pitch
  return `18px O·01=${info.w18.toFixed(1)}px, O·11=${info.w18b.toFixed(1)}px; slot=84; 07 single-token pitch=${info.pitch.toFixed(1)}px > id width (gap ${(info.pitch - info.w18).toFixed(1)}px)`;
});

// =====================================================================
// D. F-04 viewport via suite (deep measurement in qa-extra-final)
// =====================================================================
await check('F04-01', '1600x1000 via CDP: full shell above the fold, 16:9 stage, all 12 controls clickable at scrollY=0 (real mouse)', async () => {
  await setViewport(1600, 1000, 1);
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const m = await evalJs(`(() => {
    const q = function (s) { const r = document.querySelector(s).getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) }; };
    const btns = Array.from(document.querySelectorAll('button')).map(function (b) { const r = b.getBoundingClientRect(); return { id: b.id || (b.dataset && b.dataset.scene), left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
    return { innerW: innerWidth, innerH: innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, scrollY: window.scrollY, app: q('#app'), stage: q('.stage-frame'), caption: q('.caption-bar'), tabs: q('.scene-tabs'), controls: q('.controls'), btns: btns };
  })()`);
  assert(m.innerW === 1600 && m.innerH === 1000, 'viewport ' + m.innerW + 'x' + m.innerH);
  assert(m.scrollH <= m.innerH, `scrollHeight ${m.scrollH} > innerHeight ${m.innerH}`);
  assert(m.scrollW <= m.innerW, `scrollWidth ${m.scrollW} > innerWidth ${m.innerW}`);
  assert(m.scrollY === 0, 'scrollY ' + m.scrollY);
  assert(m.stage.top >= 0 && m.stage.bottom <= m.innerH, `stage ${m.stage.top}-${m.stage.bottom} not in viewport`);
  assert(Math.abs(m.stage.width / m.stage.height - 16 / 9) < 0.02, `stage aspect ${m.stage.width}x${m.stage.height}`);
  assert(m.caption.bottom <= m.innerH && m.caption.top >= m.stage.bottom - 1, `caption ${m.caption.top}-${m.caption.bottom} not visible`);
  assert(m.tabs.bottom <= m.innerH && m.controls.bottom <= m.innerH, `tabs/controls below fold: ${m.tabs.bottom}/${m.controls.bottom}`);
  const out = m.btns.filter((b) => b.left < 0 || b.top < 0 || b.right > m.innerW || b.bottom > m.innerH);
  assert(out.length === 0, 'buttons outside viewport: ' + JSON.stringify(out));
  assert(m.btns.length === 12, 'button count ' + m.btns.length);
  const rNext = await realClick('#btn-next');
  await sleep(120);
  let s = await state();
  assert(s.sceneId === 'output' && s.t === 0 && s.playing === false && rNext.scrollY === 0 && rNext.hit === 'self', 'real next click at scrollY=0: ' + JSON.stringify({ sceneId: s.sceneId, scrollY: rNext.scrollY, hit: rNext.hit }));
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const rTab = await realClick('.scene-tab[data-scene="prefill"]');
  await sleep(120);
  s = await state();
  assert(s.sceneId === 'prefill' && s.t === 0 && rTab.scrollY === 0 && rTab.hit === 'self', 'real tab click at scrollY=0: ' + JSON.stringify({ sceneId: s.sceneId, hit: rTab.hit }));
  return `stage ${m.stage.width}x${m.stage.height} @${m.stage.left},${m.stage.top}; caption ${m.caption.top}-${m.caption.bottom}; tabs ${m.tabs.top}-${m.tabs.bottom}; controls ${m.controls.top}-${m.controls.bottom}; scrollH=${m.scrollH}; real clicks at scrollY=0 ok`;
});

await check('F04-02', '1024x768 via CDP: full shell above the fold, no scroll, 16:9 stage, real clicks at scrollY=0', async () => {
  await setViewport(1024, 768, 1);
  await navigate('?reduced=0&scene=decode&t=11.25&paused=1');
  const m = await evalJs(`(() => {
    const q = function (s) { const r = document.querySelector(s).getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) }; };
    const btns = Array.from(document.querySelectorAll('button')).map(function (b) { const r = b.getBoundingClientRect(); return { id: b.id || (b.dataset && b.dataset.scene), left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
    const cap = document.getElementById('caption-text');
    return { innerW: innerWidth, innerH: innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, scrollY: window.scrollY, app: q('#app'), stage: q('.stage-frame'), caption: q('.caption-bar'), capTop: cap.getBoundingClientRect().top, capBottom: cap.getBoundingClientRect().bottom, capScroll: cap.scrollHeight, capClient: cap.clientHeight, tabs: q('.scene-tabs'), controls: q('.controls'), btns: btns };
  })()`);
  assert(m.innerW === 1024 && m.innerH === 768, 'viewport ' + m.innerW + 'x' + m.innerH);
  assert(m.scrollH <= m.innerH, `scrollHeight ${m.scrollH} > innerHeight ${m.innerH}`);
  assert(m.scrollW <= m.innerW, `scrollWidth ${m.scrollW} > innerWidth ${m.innerW}`);
  assert(m.scrollY === 0, 'scrollY ' + m.scrollY);
  assert(m.stage.top >= 0 && m.stage.bottom <= m.innerH, `stage ${m.stage.top}-${m.stage.bottom}`);
  assert(Math.abs(m.stage.width / m.stage.height - 16 / 9) < 0.02, `aspect ${m.stage.width}x${m.stage.height}`);
  assert(m.caption.top >= m.stage.bottom - 1 && m.caption.bottom <= m.innerH, `caption ${m.caption.top}-${m.caption.bottom}`);
  assert(m.capBottom <= m.caption.bottom + 0.5 && m.capScroll <= m.capClient + 1, `caption clipped: scroll=${m.capScroll} client=${m.capClient}`);
  assert(m.tabs.bottom <= m.innerH && m.controls.bottom <= m.innerH, `tabs/controls below fold: ${m.tabs.bottom}/${m.controls.bottom}`);
  const out = m.btns.filter((b) => b.left < 0 || b.top < 0 || b.right > m.innerW || b.bottom > m.innerH);
  assert(out.length === 0, 'buttons outside viewport: ' + JSON.stringify(out));
  const rNext = await realClick('#btn-next');
  await sleep(120);
  let s = await state();
  assert(s.sceneId === 'output' && rNext.scrollY === 0 && rNext.hit === 'self', 'real next click at 1024: ' + JSON.stringify({ sceneId: s.sceneId, scrollY: rNext.scrollY, hit: rNext.hit }));
  await navigate('?reduced=0&scene=decode&t=11.25&paused=1');
  const rTab = await realClick('.scene-tab[data-scene="prefill"]');
  await sleep(120);
  s = await state();
  assert(s.sceneId === 'prefill' && rTab.scrollY === 0 && rTab.hit === 'self', 'real tab click at 1024: ' + JSON.stringify({ sceneId: s.sceneId, hit: rTab.hit }));
  return `stage ${m.stage.width}x${m.stage.height} @${m.stage.left},${m.stage.top}; caption ${m.caption.top}-${m.caption.bottom}; tabs ${m.tabs.top}-${m.tabs.bottom}; controls ${m.controls.top}-${m.controls.bottom}; scrollH=${m.scrollH}; real clicks scrollY=0 ok`;
});

await check('F04-03', '1600x1320 keeps full-width stage; 1600x1000 / 1024x768 stage widths approx README table', async () => {
  await setViewport(1600, 1320, 1);
  await navigate('?reduced=0&scene=input&t=9.6&paused=1');
  let m = await evalJs(`(() => { const r = document.querySelector('.stage-frame').getBoundingClientRect(); const a = document.getElementById('app').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), appW: Math.round(a.width), scrollH: document.documentElement.scrollHeight, innerH: innerHeight }; })()`);
  assert(m.w >= 1500 && Math.abs(m.w / m.h - 16 / 9) < 0.02, `1600x1320 stage ${m.w}x${m.h}`);
  assert(m.scrollH <= m.innerH, '1600x1320 scrollH ' + m.scrollH);
  await setViewport(1600, 1000, 1);
  await navigate('?reduced=0&scene=input&t=9.6&paused=1');
  m = await evalJs(`(() => { const r = document.querySelector('.stage-frame').getBoundingClientRect(); const a = document.getElementById('app').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), appW: Math.round(a.width) }; })()`);
  assert(m.w >= 1280 && m.w <= 1360, '1600x1000 stage width ' + m.w + ' (README ~1328)');
  assert(m.appW >= 1320 && m.appW <= 1410, '1600x1000 app width ' + m.appW + ' (README ~1376)');
  await setViewport(1024, 768, 1);
  await navigate('?reduced=0&scene=input&t=9.6&paused=1');
  m = await evalJs(`(() => { const r = document.querySelector('.stage-frame').getBoundingClientRect(); const a = document.getElementById('app').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), appW: Math.round(a.width) }; })()`);
  assert(m.w >= 940 && m.w <= 1010, '1024x768 stage width ' + m.w + ' (README ~987)');
  assert(m.appW >= 980 && m.appW <= 1024, '1024x768 app width ' + m.appW + ' (README ~1019)');
  await setViewport(1600, 1000, 1);
  return '1600x1320 full width; 1600x1000 & 1024x768 widths match README table';
});

// =====================================================================
// F. Regression: URL / handle / ARIA / keyboard / determinism / browser APIs
// =====================================================================
await check('REG-01', 'URL landing exact + caption/aria/DOM sync: ?reduced=0&scene=decode&t=7.35&paused=1', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const s = await state();
  assert(s.sceneId === 'decode' && s.sceneNumber === 6 && Math.abs(s.t - 7.35) < 1e-9 && s.playing === false && s.reduced === false, 'state');
  assert(s.dom.t === '7.35' && s.title === '06 · 自回归解码' && s.counter === '06 / 07', 'dom/title');
  assert(s.caption === specData.scenes[5].captions[4].text, 'step4 caption');
  assert(s.activeTab === 'decode' && s.canvasAria === '第 6 幕 自回归解码 示意画面', 'aria-current/canvas aria');
  assert(s.summary === specData.scenes[5].summary, 'summary');
  assert(s.btnLabel === '播放' && s.btnAria === '开始播放（空格）', 'button');
  domSync(s);
  return `t=${s.t}, title=${s.title}, caption ok`;
});

await check('REG-02', 'URL fallbacks/clamps/case-insensitivity: nope/-5 -> input 0; t=999 -> 24.00; scene=7; uppercase; t=abc; only t=5; invalid scene -> input', async () => {
  await navigate('?reduced=0&scene=nope&t=-5&paused=1');
  let s = await state();
  assert(s.sceneId === 'input' && s.t === 0 && s.playing === false, 'fallback');
  await navigate('?reduced=0&scene=decode&t=999&paused=1');
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 24 && s.dom.t === '24.00' && s.btnLabel === '播放', 'clamp high: ' + JSON.stringify({ t: s.t, label: s.btnLabel }));
  await navigate('?reduced=0&scene=7&t=2&paused=1');
  s = await state();
  assert(s.sceneId === 'output' && s.t === 2, 'scene=7');
  await navigate('?REDUCED=0&SCENE=DECODE&T=7.35&PAUSED=1');
  s = await state();
  assert(s.sceneId === 'decode' && Math.abs(s.t - 7.35) < 1e-9 && s.playing === false && s.reduced === false, 'case-insensitive');
  await navigate('?reduced=0&scene=decode&t=abc&paused=1');
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 0, 'bad t');
  await navigate('?reduced=0&t=5');
  s = await state();
  assert(s.sceneId === 'input' && s.t === 5 && s.playing === false && s.dom.pauseHint === 'false', 'only t=5');
  await navigate('?reduced=0&scene=prefill');
  s = await state();
  assert(s.sceneId === 'prefill' && s.t === 0 && s.playing === false && s.dom.pauseHint === 'true', 'scene no t -> paused at 0 with hint');
  return 'all URL cases ok';
});

await check('REG-03', 'All 39 spec captions + per-scene title/counter/summary/canvas aria/tab + pause-hint flags (spec-driven)', async () => {
  await navigate('?reduced=0&scene=input&t=0&paused=1');
  let count = 0;
  for (const sc of specData.scenes) {
    await evalJs(`window.__LLM_ANIM__.goTo(${JSON.stringify(sc.id)}, 0); true`);
    let s = await state();
    assert(s.sceneId === sc.id && s.title === `0${sc.number} · ${sc.title}` && s.counter === `0${sc.number} / 07`, 'title/counter ' + sc.id);
    assert(s.summary === sc.summary && s.canvasAria === `第 ${sc.number} 幕 ${sc.title} 示意画面` && s.activeTab === sc.id, 'summary/aria ' + sc.id);
    assert(s.caption === sc.captions[0].text && s.timeReadout === '00.0 / ' + sc.duration.toFixed(1) + ' s', `t=0 caption/readout ${sc.id}: ${s.caption} / ${s.timeReadout}`);
    assert(s.dom.pauseHint === 'true', 'goTo 0 hint ' + sc.id);
    for (const c of sc.captions) {
      const mid = (c.from + c.to) / 2;
      await evalJs(`window.__LLM_ANIM__.goTo(${JSON.stringify(sc.id)}, ${mid}); true`);
      s = await state();
      assert(s.caption === c.text, `caption ${sc.id}@${mid}: got "${s.caption}"`);
      assert(s.timeReadout === expectedTimeReadout(mid, sc.duration), `readout ${sc.id}@${mid}: ${s.timeReadout}`);
      assert(s.dom.pauseHint === 'false', 'hint at t>0 ' + sc.id + '@' + mid);
      count++;
    }
    await evalJs(`window.__LLM_ANIM__.goTo(${JSON.stringify(sc.id)}, ${sc.duration}); true`);
    s = await state();
    assert(s.caption === sc.captions[sc.captions.length - 1].text && s.dom.pauseHint === 'false', `duration ${sc.id}`);
  }
  return `scenes=7 captions=${count}`;
});

await check('REG-04', 'Handle API contract: frozen/keys/version/no leaks; goTo/RangeError/getState/play/pause/setSpeed', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  let r = await evalJs(`(() => { const h = window.__LLM_ANIM__; const leaks = ['DATA','RAW_DATA','SCENE_RENDERERS','controller','drawLighthouse','createController','assertInvariants','makeArtCanvas','getDecodeFrame','optIn','fitShellToViewport','drawPauseHint','outId','outDisplay'].filter(function (k) { return k in window; }); return { frozen: Object.isFrozen(h), keys: Object.keys(h).sort(), version: h.version, leaks: leaks }; })()`);
  assert(r.frozen && r.version === '1.0.0', 'handle frozen/version');
  eq(r.keys, ['getState', 'goTo', 'pause', 'play', 'setSpeed', 'version'], 'handle keys');
  eq(r.leaks, [], 'global leaks: ' + r.leaks.join(','));
  const out = await evalJs(`(() => {
    const h = window.__LLM_ANIM__; const before = JSON.stringify(h.getState());
    const cases = [['goTo-nope', function () { h.goTo('nope'); }], ['goTo-0', function () { h.goTo(0); }], ['goTo-8', function () { h.goTo(8); }], ['goTo-1.5', function () { h.goTo(1.5); }], ['goTo-NaN', function () { h.goTo(NaN); }], ['goTo-t-NaN', function () { h.goTo('decode', NaN); }], ['goTo-t-Inf', function () { h.goTo('decode', Infinity); }], ['goTo-t-str', function () { h.goTo('decode', '5'); }], ['setSpeed-3', function () { h.setSpeed(3); }], ['setSpeed-str', function () { h.setSpeed('1'); }], ['setSpeed-NaN', function () { h.setSpeed(NaN); }], ['setSpeed-0.75', function () { h.setSpeed(0.75); }]];
    const res = cases.map(function (c) { try { c[1](); return { name: c[0], threw: false }; } catch (e) { return { name: c[0], threw: true, range: e instanceof RangeError }; } });
    return { res: res, unchanged: before === JSON.stringify(h.getState()) };
  })()`);
  out.res.forEach((x) => { assert(x.threw === true && x.range === true, x.name + ' should throw RangeError: ' + JSON.stringify(x)); });
  assert(out.unchanged === true, 'state changed after invalid calls');
  const s2 = await evalJs(`(() => { const h = window.__LLM_ANIM__; window.__LLM_ANIM__.goTo('decode', 7.35); const a = h.getState(); let assign = 'none'; try { a.t = 123; assign = 'assigned'; } catch (e) { assign = 'threw'; } const b = h.getState(); return { keys: Object.keys(b).sort(), frozen: Object.isFrozen(a), sameRef: a === b, t: b.t, assign: assign, hasVersion: 'version' in b, values: { sceneId: b.sceneId, sceneIndex: b.sceneIndex, sceneNumber: b.sceneNumber, sceneTitle: b.sceneTitle, duration: b.duration, speed: b.speed, reduced: b.reduced, sceneCount: b.sceneCount, totalDuration: b.totalDuration } }; })()`);
  eq(s2.keys, ['duration', 'playing', 'reduced', 'sceneCount', 'sceneId', 'sceneIndex', 'sceneNumber', 'sceneTitle', 'speed', 't', 'totalDuration'], 'snapshot keys');
  assert(s2.frozen && s2.sameRef === false && s2.t === 7.35 && s2.hasVersion === false, 'snapshot frozen/copy');
  eq(s2.values, { sceneId: 'decode', sceneIndex: 5, sceneNumber: 6, sceneTitle: '自回归解码', duration: 24, speed: 1, reduced: false, sceneCount: 7, totalDuration: 108 }, 'snapshot values');
  let g = await evalJs(`window.__LLM_ANIM__.goTo(7, 13.5)`);
  assert(g.sceneId === 'output' && Math.abs(g.t - 13.5) < 1e-9 && g.playing === false, 'goTo number');
  return 'frozen, 5 methods + version, no leaks, 12 RangeErrors, snapshot 11 fields';
});

await check('REG-05', 'Keyboard regression: Space body, Space focused button single click, arrows, R, modifiers, repeat, input ignore, boundaries', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await blur();
  await dispatchKey(' ', 'Space', 32); await sleep(400);
  let s = await state();
  assert(s.playing === true && s.t > 7.45, 'Space plays');
  await dispatchKey(' ', 'Space', 32); await sleep(120);
  s = await state();
  assert(s.playing === false, 'Space pauses');
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await evalJs(`window.__clicks = 0; document.getElementById('btn-play').addEventListener('click', function () { window.__clicks++; }); document.getElementById('btn-play').focus(); true`);
  await pressSpace(true); await sleep(300);
  s = await state();
  let c = await evalJs('window.__clicks');
  assert(s.playing === true && c === 1, 'Space on focused button: clicks=' + c + ' playing=' + s.playing);
  await pressSpace(true); await sleep(150);
  s = await state();
  c = await evalJs('window.__clicks');
  assert(s.playing === false && c === 2, 'Space on focused button (pause): clicks=' + c);
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await blur();
  await dispatchKey('ArrowRight', 'ArrowRight', 39); await sleep(100);
  s = await state();
  assert(s.sceneId === 'output' && s.t === 0, 'ArrowRight');
  await dispatchKey('ArrowLeft', 'ArrowLeft', 37); await sleep(100);
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 0, 'ArrowLeft');
  await dispatchKey('r', 'KeyR', 82, { text: 'r' }); await sleep(120);
  s = await state();
  assert(s.sceneId === 'input' && s.playing === true && s.t < 0.6, 'R replay');
  await click('#btn-play');
  await navigate('?reduced=0&scene=decode&t=5&paused=1');
  await blur();
  await dispatchKey('ArrowRight', 'ArrowRight', 39, { modifiers: 2 });
  await dispatchKey('ArrowRight', 'ArrowRight', 39, { modifiers: 1 });
  await sleep(80);
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 5 && s.playing === false, 'modifiers ignored');
  await dispatchKey(' ', 'Space', 32, { autoRepeat: true }); await sleep(100);
  s = await state();
  assert(s.playing === false && s.t === 5, 'repeat Space ignored');
  await dispatchKey('ArrowRight', 'ArrowRight', 39, { autoRepeat: true }); await sleep(80);
  s = await state();
  assert(s.sceneId === 'output', 'repeat arrow switches');
  await navigate('?reduced=0&scene=decode&t=5&paused=1');
  await evalJs(`(() => { const inp = document.createElement('input'); inp.id = '__qa_input__'; inp.style.cssText = 'position:fixed;left:0;top:0;z-index:99'; document.body.appendChild(inp); inp.focus(); return true; })()`);
  await dispatchKey('r', 'KeyR', 82, { text: 'r' }); await sleep(80);
  await dispatchKey(' ', 'Space', 32, { type: 'keyDown', text: ' ' }); await sleep(80);
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 5 && s.playing === false, 'typing target ignored');
  await evalJs(`document.getElementById('__qa_input__').remove(); true`);
  await navigate('?reduced=0&scene=input&t=1&paused=1');
  await blur();
  await dispatchKey('ArrowLeft', 'ArrowLeft', 37); await sleep(80);
  s = await state();
  assert(s.sceneId === 'input' && s.t === 1, 'left boundary');
  await navigate('?reduced=0&scene=output&t=1&paused=1');
  await blur();
  await dispatchKey('ArrowRight', 'ArrowRight', 39); await sleep(80);
  s = await state();
  assert(s.sceneId === 'output' && s.t === 1, 'right boundary');
  return 'Space/arrows/R/modifiers/repeat/input/boundaries ok';
});

await check('REG-06', 'Tab order + focus-visible (12 focusables) unchanged', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const expected = ['input', 'tokenize', 'vision', 'fuse', 'prefill', 'decode', 'output', 'btn-play', 'btn-prev', 'btn-next', 'btn-replay', 'btn-speed'];
  const got = [];
  for (let i = 0; i < expected.length; i++) {
    await dispatchKey('Tab', 'Tab', 9); await sleep(40);
    const info = await evalJs(`(() => { const el = document.activeElement; const cs = getComputedStyle(el); return { key: el.id || (el.dataset && el.dataset.scene) || el.tagName, fv: el.matches(':focus-visible'), outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor + ' / ' + cs.outlineOffset }; })()`);
    got.push(info.key + '|' + info.fv + '|' + info.outline);
  }
  expected.forEach((k, i) => {
    assert(got[i] === k + '|true|solid 2px rgb(245, 164, 60) / 2px', `focus #${i}: ${got[i]}`);
  });
  return '12 focusables in order; solid 2px rgb(245,164,60) / 2px';
});

await check('REG-07', 'A11Y semantics: lang/h1/canvas role/describedby/summary sr-only/caption live/aria-current/12 native buttons/aria labels', async () => {
  await navigate('?reduced=0&scene=fuse&t=2&paused=1');
  const info = await evalJs(`(() => {
    const all = Array.from(document.querySelectorAll('button'));
    const tabs = Array.from(document.querySelectorAll('.scene-tab'));
    const c = document.getElementById('stage');
    const sum = document.getElementById('scene-summary');
    const cap = document.getElementById('caption-text');
    const cs = getComputedStyle(sum);
    return {
      lang: document.documentElement.lang, charset: document.characterSet, h1s: document.querySelectorAll('h1').length, h1: document.querySelector('h1').textContent,
      canvasRole: c.getAttribute('role'), canvasLabel: c.getAttribute('aria-label'), describedby: c.getAttribute('aria-describedby'), fallback: c.textContent.trim(),
      summaryClass: sum.className, summaryDisplay: cs.display, summaryPos: cs.position, live: cap.getAttribute('aria-live'), atomic: cap.getAttribute('aria-atomic'),
      count: all.length, allType: all.every(function (b) { return b.getAttribute('type') === 'button'; }), allAria: all.every(function (b) { return !!b.getAttribute('aria-label'); }),
      tabAria: tabs.map(function (b) { return b.getAttribute('aria-label'); }), current: tabs.filter(function (b) { return b.getAttribute('aria-current') === 'step'; }).map(function (b) { return b.getAttribute('data-scene'); }),
      othersCurrent: tabs.filter(function (b) { return b.getAttribute('data-scene') !== 'fuse' && b.hasAttribute('aria-current'); }).length
    };
  })()`);
  assert(info.lang === 'zh-CN' && info.charset.toUpperCase() === 'UTF-8', 'lang/charset');
  assert(info.h1s === 1 && info.h1 === '04 · 嵌入合流', 'h1 ' + info.h1s + '/' + info.h1);
  assert(info.canvasRole === 'img' && info.describedby === 'scene-summary caption-text' && info.fallback.length > 0, 'canvas aria');
  assert(info.summaryDisplay !== 'none' && info.summaryPos === 'absolute' && info.summaryClass === 'sr-only', 'summary sr-only');
  assert(info.live === 'polite' && info.atomic === 'true', 'caption aria-live');
  assert(info.count === 12 && info.allType && info.allAria, 'buttons');
  eq(info.tabAria, specData.scenes.map((s) => `跳到第 ${s.number} 幕：${s.title}`), 'tab aria');
  eq(info.current, ['fuse'], 'aria-current');
  assert(info.othersCurrent === 0, 'aria-current leak');
  return 'semantics ok; 12 native buttons; aria-current=fuse';
});

await check('REG-08', 'Contrast tokens unchanged & >= 4.5; CSS vars match spec', async () => {
  await navigate('?reduced=0&scene=input&t=0&paused=1');
  const vars = await evalJs(`(() => { const cs = getComputedStyle(document.documentElement); const out = {}; ['--c-void','--c-bg','--c-panel','--c-text','--c-text-dim','--c-text-token','--c-image-token','--c-attention','--c-output','--c-focus','--c-risk'].forEach(function (k) { out[k] = cs.getPropertyValue(k).trim(); }); return out; })()`);
  const exp = { '--c-void': '#060910', '--c-bg': '#0a0f1c', '--c-panel': '#0e1526', '--c-text': '#d7e3f4', '--c-text-dim': '#8598b8', '--c-text-token': '#a98bfa', '--c-image-token': '#7ce38b', '--c-attention': '#f5a43c', '--c-output': '#46d6e4', '--c-focus': '#f5a43c', '--c-risk': '#ff5c57' };
  for (const [k, v] of Object.entries(exp)) assert(vars[k] === v, `${k}=${vars[k]}`);
  function lum(hex) { const h = hex.replace('#', ''); const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]; }
  function cr(a, b) { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
  const ratios = { text: cr(vars['--c-text'], vars['--c-void']), dim: cr(vars['--c-text-dim'], vars['--c-void']), textToken: cr(vars['--c-text-token'], vars['--c-void']), imageToken: cr(vars['--c-image-token'], vars['--c-void']), attention: cr(vars['--c-attention'], vars['--c-void']), output: cr(vars['--c-output'], vars['--c-void']) };
  for (const [k, v] of Object.entries(ratios)) assert(v >= 4.5, k + ' ' + v);
  return Object.entries(ratios).map(([k, v]) => k + '=' + v.toFixed(2)).join(' ');
});

await check('REG-09', 'live region discipline: caption updates once per beat, not per frame; title/summary untouched while playing', async () => {
  await navigate('?reduced=0&scene=decode&t=7.85&paused=1');
  await evalJs(`(() => { window.__mut = { caption: 0, summary: 0, title: 0, appT: 0 }; const obs = function (el, key, opts) { const mo = new MutationObserver(function (m) { window.__mut[key] += m.length; }); mo.observe(el, opts); return mo; }; window.__obs = [obs(document.getElementById('caption-text'), 'caption', { childList: true, characterData: true, subtree: true }), obs(document.getElementById('scene-summary'), 'summary', { childList: true, characterData: true, subtree: true }), obs(document.getElementById('scene-title'), 'title', { childList: true, characterData: true, subtree: true }), obs(document.getElementById('app'), 'appT', { attributes: true, attributeFilter: ['data-t'] })]; return true; })()`);
  await click('#btn-play');
  await sleep(250);
  const a = await evalJs('JSON.parse(JSON.stringify(window.__mut))');
  await sleep(800);
  const b = await evalJs('JSON.parse(JSON.stringify(window.__mut))');
  await click('#btn-play');
  await evalJs(`window.__obs.forEach(function (o) { o.disconnect(); }); true`);
  assert(a.caption === 0 && a.summary === 0 && a.title === 0, 'within-beat mutations: ' + JSON.stringify(a));
  assert(b.caption === 1, 'cross-beat caption mutations expected 1, got ' + b.caption);
  assert(b.summary === 0 && b.title === 0, 'summary/title rewritten: ' + JSON.stringify(b));
  assert(a.appT > 5 && b.appT > a.appT, 'data-t should update per frame: ' + a.appT + ' -> ' + b.appT);
  return `caption within-beat=0 cross-beat=1; title/summary=0; data-t ${a.appT}->${b.appT}`;
});

await check('REG-10', 'Determinism: paused frame dataURL identical over time and after scene switch away/back', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const d1 = await evalJs(`document.getElementById('stage').toDataURL()`);
  await sleep(350);
  const d2 = await evalJs(`document.getElementById('stage').toDataURL()`);
  await evalJs(`window.__LLM_ANIM__.goTo('prefill', 5.5); true`); await sleep(100);
  await evalJs(`window.__LLM_ANIM__.goTo('decode', 7.35); true`); await sleep(100);
  const d3 = await evalJs(`document.getElementById('stage').toDataURL()`);
  assert(d1 === d2 && d1 === d3, 'frame not deterministic');
  return 'dataURL identical x3; length=' + d1.length;
});

await check('REG-11', 'DPR=2 at 1600x1000: canvas = frame x2, fits, aspect preserved; no console errors so far', async () => {
  await setViewport(1600, 1000, 2);
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const s = await state();
  assert(s.canvasW === Math.round(s.frameW * 2) && s.canvasH === Math.round(s.frameH * 2), `canvas ${s.canvasW}x${s.canvasH} vs frame ${s.frameW}x${s.frameH} x2`);
  assert(s.scrollH <= s.innerH && s.scrollW <= s.innerW, `overflow at DPR2: ${s.scrollW}x${s.scrollH}`);
  assert(Math.abs(s.frameW / s.frameH - 16 / 9) < 0.02, 'aspect');
  await setViewport(1600, 1000, 1);
  assert(consoleErrors.length === 0 && exceptions.length === 0, 'console errors: ' + JSON.stringify(consoleErrors.slice(0, 3)) + ' / exceptions: ' + JSON.stringify(exceptions.slice(0, 3)));
  return `canvas=${s.canvasW}x${s.canvasH}, frame=${s.frameW}x${s.frameH}, scrollH=${s.scrollH}`;
});

await check('REG-12', 'Resize roundtrip while paused (1600x1000 -> 1024x768 -> 1600x1000): state/scene/t preserved, stage refits', async () => {
  await setViewport(1600, 1000, 1);
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const a = await state();
  await setViewport(1024, 768, 1); await sleep(250);
  const b = await state();
  assert(b.sceneId === 'decode' && Math.abs(b.t - 7.35) < 1e-9 && b.playing === false, 'state after shrink: ' + JSON.stringify({ sceneId: b.sceneId, t: b.t, playing: b.playing }));
  assert(b.frameW < a.frameW && b.scrollH <= b.innerH && b.scrollW <= b.innerW, `shrink fit: frame ${a.frameW}->${b.frameW}, scroll ${b.scrollW}x${b.scrollH}`);
  assert(b.canvasW === Math.round(b.frameW), `canvas sync ${b.canvasW} vs ${b.frameW}`);
  await setViewport(1600, 1000, 1); await sleep(250);
  const c = await state();
  assert(c.sceneId === 'decode' && Math.abs(c.t - 7.35) < 1e-9 && c.playing === false, 'state after grow');
  assert(Math.abs(c.frameW - a.frameW) <= 2 && c.scrollH <= c.innerH, `grow fit: frame ${c.frameW} vs ${a.frameW}; scrollH ${c.scrollH}`);
  domSync(c);
  return `frame ${a.frameW} -> ${b.frameW} -> ${c.frameW}; state t=7.35 preserved`;
});

await check('REG-13', 'Speed cycle & keyboard Space/arrow/R unaffected by t4 changes (button cycle + data-speed)', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const steps = [];
  for (const expected of [1.5, 2, 0.5, 1]) {
    await click('#btn-speed'); await sleep(30);
    const s = await state();
    assert(s.speed === expected && s.dom.speed === String(expected) && s.speedLabel === '速度 ×' + expected, 'speed ' + expected + ': ' + s.speedLabel);
    steps.push(s.speedLabel);
  }
  return steps.join(',');
});

await check('REG-14', 'Reduced speed button still works (affects opt-in playback speed only; no static change)', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  await click('#btn-speed'); await sleep(50);
  let s = await state();
  assert(s.speed === 1.5 && s.reduced === true && s.t === 5 && s.playing === false, 'speed in reduced: ' + JSON.stringify({ speed: s.speed, reduced: s.reduced, t: s.t }));
  await click('#btn-speed'); await click('#btn-speed'); await click('#btn-speed'); await sleep(50);
  s = await state();
  assert(s.speed === 1 && s.t === 5 && s.reduced === true, 'speed cycle back to 1');
  return 'reduced speed clickable; static unaffected';
});

await check('REG-15', 'No console errors / exceptions across entire suite; no remote requests (all file:)', async () => {
  assert(consoleErrors.length === 0, 'console errors: ' + JSON.stringify(consoleErrors.slice(0, 5)));
  assert(exceptions.length === 0, 'exceptions: ' + JSON.stringify(exceptions.slice(0, 5)));
  assert(remoteRequests.length === 0, 'remote requests: ' + JSON.stringify(remoteRequests.slice(0, 5)));
  const protos = new Set(allRequests.map((u) => (u.split(':')[0] || '').toLowerCase()));
  assert([...protos].every((p) => p === 'file' || p === 'about'), 'protocols: ' + [...protos].join(','));
  return `consoleErrors=0 exceptions=0 requests=${allRequests.length} protocols=${[...protos].join(',')}`;
});

const out = { generatedAt: new Date().toISOString(), edgeUserDataDir: UDD, totals: { passed: results.filter((r) => r.status === 'passed').length, failed: results.filter((r) => r.status === 'failed').length, total: results.length }, consoleErrors, exceptions, remoteRequests, requestCount: allRequests.length, results };
fs.writeFileSync(path.join(QA_DIR, 'qa-suite-results.json'), JSON.stringify(out, null, 2));
console.log(`\nTOTAL ${out.totals.passed}/${out.totals.total} passed, ${out.totals.failed} failed`);
ws.close(); child.kill();
process.exit(0);
