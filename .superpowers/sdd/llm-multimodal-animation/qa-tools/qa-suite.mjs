// Comprehensive functional/accessibility/robustness QA via Edge headless + CDP.
// Evidence: .superpowers/sdd/llm-multimodal-animation/qa/qa-suite-results.json
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa');
fs.mkdirSync(QA_DIR, { recursive: true });
const htmlPath = path.join(ROOT, 'standalone', 'llm-process-animation.html');
const fileUrl = pathToFileURL(htmlPath).href;

// Spec is the independent source of truth for expectations.
const specText = fs.readFileSync(path.join(ROOT, 'docs', 'superpowers', 'specs', '2026-12-16-llm-multimodal-animation-design.md'), 'utf8');
const specData = JSON.parse(specText.match(/### 7\.7 规范 JSON[\s\S]*?```json\s*\n([\s\S]*?)```/)[1]);

const PORT = 9351;
const UDD = path.join(os.tmpdir(), 'edge-qa-suite-' + Date.now());
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const child = spawn(EDGE, [
  '--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1600,1000', 'about:blank'
], { stdio: 'ignore' });

async function getTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const p = list.find((t) => t.type === 'page');
      if (p) return p;
    } catch {}
    await sleep(200);
  }
  throw new Error('no CDP target');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
const listeners = new Map();
const consoleErrors = [];
const exceptions = [];
const allRequests = [];
const docs = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
  }
  if (!msg.method) return;
  if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'assert')) {
    consoleErrors.push({ type: msg.params.type, text: msg.params.args.map((a) => a.value || a.description || '').join(' ') });
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    exceptions.push({ text: msg.params.exceptionDetails.text, desc: msg.params.exceptionDetails.exception && msg.params.exceptionDetails.exception.description });
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    consoleErrors.push({ type: 'log', text: msg.params.entry.text + ' ' + (msg.params.entry.url || '') });
  }
  if (msg.method === 'Network.requestWillBeSent') {
    const u = msg.params.request.url;
    allRequests.push(u);
    if (/^(https?|wss?):/i.test(u)) remoteRequests.push(u);
  }
  if (msg.method === 'Network.responseReceived' && msg.params.response) {
    const u = msg.params.response.url;
    if (!/^(file|data|about|blob):/i.test(u) && !remoteRequests.includes(u)) remoteRequests.push(u);
  }
  const arr = listeners.get(msg.method);
  if (arr) arr.slice().forEach((fn) => fn(msg.params));
});
const remoteRequests = [];
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
function onEvent(method, fn) {
  if (!listeners.has(method)) listeners.set(method, []);
  listeners.get(method).push(fn);
}
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) {
    throw new Error('eval exception: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  }
  return r.result.value;
}
async function waitLoaded(url) {
  for (let i = 0; i < 120; i++) {
    try {
      const info = await evalJs(`({ href: location.href, rs: document.readyState })`);
      if (info.rs === 'complete' && info.href === url) return;
    } catch {}
    await sleep(50);
  }
  throw new Error('navigation timeout: ' + url);
}
async function navigate(query, waitMs = 140) {
  const url = query === '' ? fileUrl : fileUrl + (query.startsWith('?') ? query : '?' + query);
  const loadP = new Promise((resolve) => {
    const fn = () => { resolve(); const arr = listeners.get('Page.loadEventFired'); const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); };
    onEvent('Page.loadEventFired', fn);
  });
  await send('Page.navigate', { url });
  await Promise.race([loadP, sleep(8000)]);
  await waitLoaded(url);
  if (waitMs) await sleep(waitMs);
  return url;
}
async function setViewport(width, height, dsf = 1) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile: false });
  await sleep(180);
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
  return {
    sceneId: s.sceneId, sceneIndex: s.sceneIndex, sceneNumber: s.sceneNumber, sceneTitle: s.sceneTitle,
    t: s.t, duration: s.duration, playing: s.playing, speed: s.speed, reduced: s.reduced,
    sceneCount: s.sceneCount, totalDuration: s.totalDuration,
    dom: { sceneId: app.getAttribute('data-scene-id'), sceneIndex: app.getAttribute('data-scene-index'), t: app.getAttribute('data-t'), playing: app.getAttribute('data-playing'), speed: app.getAttribute('data-speed'), reduced: app.getAttribute('data-reduced') },
    htmlReduced: document.documentElement.getAttribute('data-reduced'),
    title: document.getElementById('scene-title').textContent,
    counter: document.getElementById('scene-counter').textContent,
    caption: document.getElementById('caption-text').textContent,
    summary: document.getElementById('scene-summary').textContent,
    canvasAria: canvas.getAttribute('aria-label'),
    btnLabel: btn.textContent, btnMode: btn.getAttribute('data-mode'), btnAria: btn.getAttribute('aria-label'), btnDisabled: btn.disabled,
    prevDisabled: document.getElementById('btn-prev').disabled, nextDisabled: document.getElementById('btn-next').disabled,
    speedLabel: document.getElementById('btn-speed').textContent, speedAria: document.getElementById('btn-speed').getAttribute('aria-label'),
    hintHidden: hint.hidden, timeReadout: document.getElementById('time-readout').textContent,
    activeTab: activeTab ? activeTab.getAttribute('data-scene') : null,
    canvasW: canvas.width, canvasH: canvas.height,
    frameW: Math.round(fr.width * 100) / 100, frameH: Math.round(fr.height * 100) / 100,
    innerW: window.innerWidth, innerH: window.innerHeight,
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight
  };
})()`;
const state = () => evalJs(STATE);
const click = (sel) => evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('not found: ' + ${JSON.stringify(sel)}); el.click(); return true; })()`);

const results = [];
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function eq(actual, expected, msg) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
function near(actual, target, tol, msg) {
  if (Math.abs(actual - target) > tol) throw new Error(`${msg}: expected ${target} ± ${tol}, got ${actual}`);
}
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
function domSync(s) {
  assert(s.dom.sceneId === s.sceneId, `data-scene-id ${s.dom.sceneId} != ${s.sceneId}`);
  assert(s.dom.sceneIndex === String(s.sceneNumber), `data-scene-index ${s.dom.sceneIndex} != ${s.sceneNumber}`);
  assert(Math.abs(parseFloat(s.dom.t) - s.t) < 0.0051, `data-t ${s.dom.t} vs state ${s.t}`);
  assert(s.dom.playing === String(s.playing), `data-playing ${s.dom.playing} vs ${s.playing}`);
  assert(s.dom.speed === String(s.speed), `data-speed ${s.dom.speed} vs ${s.speed}`);
  assert(s.dom.reduced === String(s.reduced), `data-reduced ${s.dom.reduced} vs ${s.reduced}`);
  assert(s.htmlReduced === String(s.reduced), `html data-reduced ${s.htmlReduced} vs ${s.reduced}`);
}
function sceneById(id) { return specData.scenes.find((s) => s.id === id); }
function expectedCaption(scene, t) {
  if (t >= scene.duration) return scene.captions[scene.captions.length - 1].text;
  const c = scene.captions.find((c) => t >= c.from && t < c.to);
  return c ? c.text : scene.captions[scene.captions.length - 1].text;
}
function expectedTimeReadout(t, duration) {
  const parts = Math.max(0, t).toFixed(1).split('.');
  const s = (parts[0].length < 2 ? '0' + parts[0] : parts[0]) + '.' + parts[1];
  const dp = duration.toFixed(1).split('.');
  const d = (dp[0].length < 2 ? '0' + dp[0] : dp[0]) + '.' + dp[1];
  return s + ' / ' + d + ' s';
}
async function dispatchKey(key, code, vk, opts = {}) {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: opts.modifiers || 0 };
  if (opts.autoRepeat) base.autoRepeat = true;
  if (opts.text) base.text = opts.text;
  await send('Input.dispatchKeyEvent', { type: opts.type || 'rawKeyDown', ...base });
  if (!opts.noKeyUp) await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base, text: undefined });
}
async function blur() { await evalJs(`(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return document.activeElement ? document.activeElement.tagName : null; })()`); }

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });

// ============================================================
// A. URL / initialization (normal mode: reduced=0 explicit)
// ============================================================
await check('URL-01', '?reduced=0&scene=decode&t=7.35&paused=1 lands exactly; DOM/ARIA/caption synced', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const s = await state();
  assert(s.sceneId === 'decode' && s.sceneNumber === 6, 'scene');
  near(s.t, 7.35, 1e-9, 't');
  assert(s.playing === false && s.reduced === false, 'playing/reduced');
  assert(s.dom.t === '7.35' && s.dom.playing === 'false' && s.dom.reduced === 'false', 'data attrs');
  assert(s.title === '06 · 自回归解码', 'title ' + s.title);
  assert(s.counter === '06 / 07', 'counter ' + s.counter);
  assert(s.caption === specData.scenes[5].captions[4].text, 'caption step4');
  assert(s.activeTab === 'decode', 'aria-current ' + s.activeTab);
  assert(s.btnLabel === '播放' && s.btnAria === '开始播放（空格）' && s.btnDisabled === false, 'play button');
  assert(s.prevDisabled === false && s.nextDisabled === false, 'prev/next');
  assert(s.canvasAria === '第 6 幕 自回归解码 示意画面', 'canvas aria ' + s.canvasAria);
  assert(s.summary === specData.scenes[5].summary, 'summary');
  assert(s.hintHidden === true, 'hint hidden');
  assert(s.timeReadout === '07.4 / 24.0 s' || s.timeReadout === '07.3 / 24.0 s', 'timeReadout ' + s.timeReadout);
  domSync(s);
  return `t=${s.t} title=${s.title} canvas=${s.canvasW}x${s.canvasH} frame=${s.frameW}x${s.frameH}`;
});

await check('URL-02', '?reduced=0&scene=prefill (no t, no paused) -> t=0 paused', async () => {
  await navigate('?reduced=0&scene=prefill');
  const s = await state();
  assert(s.sceneId === 'prefill' && s.t === 0 && s.playing === false && s.reduced === false, JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing, reduced: s.reduced }));
  domSync(s);
  return 'prefill t=0 paused';
});

await check('URL-03', '?reduced=0&scene=prefill&paused=0 -> auto-plays (t advances)', async () => {
  await navigate('?reduced=0&scene=prefill&paused=0');
  const s0 = await state();
  assert(s0.playing === true, 'playing should be true at init');
  await sleep(900);
  const s1 = await state();
  assert(s1.playing === true, 'still playing');
  assert(s1.t > s0.t + 0.5, `t should advance: ${s0.t} -> ${s1.t}`);
  await click('#btn-play');
  return `t ${s0.t} -> ${s1.t.toFixed(2)}`;
});

await check('URL-04', '?reduced=0 (only reduced param) -> auto-plays from scene 1 (t advances)', async () => {
  await navigate('?reduced=0');
  const s0 = await state();
  assert(s0.sceneId === 'input' && s0.reduced === false && s0.playing === true, JSON.stringify({ sceneId: s0.sceneId, reduced: s0.reduced, playing: s0.playing }));
  assert(s0.btnLabel === '暂停', 'button should show 暂停');
  await sleep(1400);
  const s1 = await state();
  assert(s1.playing === true, 'still playing');
  assert(s1.sceneId === 'input', 'still scene 1');
  assert(s1.t > s0.t + 0.8, `t should advance: ${s0.t} -> ${s1.t}`);
  return `t ${s0.t} -> ${s1.t.toFixed(2)}`;
});

await check('URL-05', '?reduced=0&scene=nope&t=-5&paused=1 -> input t=0 paused (fallback + clamp)', async () => {
  await navigate('?reduced=0&scene=nope&t=-5&paused=1');
  const s = await state();
  assert(s.sceneId === 'input' && s.t === 0 && s.playing === false && s.reduced === false, JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing, reduced: s.reduced }));
  domSync(s);
  return 'fallback input, t=0';
});

await check('URL-06', '?reduced=0&scene=decode&t=999&paused=1 -> t=24.00 terminal frame, button 播放', async () => {
  await navigate('?reduced=0&scene=decode&t=999&paused=1');
  const s = await state();
  assert(s.sceneId === 'decode' && s.t === 24 && s.playing === false, JSON.stringify({ t: s.t, playing: s.playing }));
  assert(s.dom.t === '24.00', 'data-t ' + s.dom.t);
  assert(s.btnLabel === '播放' && s.btnMode === 'paused', `mid-series scene end button: ${s.btnLabel}/${s.btnMode}`);
  assert(s.caption === specData.scenes[5].captions[13].text, 'last caption');
  domSync(s);
  return 't=24.00, button=' + s.btnLabel;
});

await check('URL-07', '?reduced=0&scene=7&t=2&paused=1 -> numeric scene id output t=2', async () => {
  await navigate('?reduced=0&scene=7&t=2&paused=1');
  const s = await state();
  assert(s.sceneId === 'output' && s.t === 2 && s.playing === false, JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  domSync(s);
  return 'output t=2';
});

await check('URL-08', 'Case-insensitive keys/values: ?REDUCED=0&SCENE=DECODE&T=7.35&PAUSED=1', async () => {
  await navigate('?REDUCED=0&SCENE=DECODE&T=7.35&PAUSED=1');
  const s = await state();
  assert(s.sceneId === 'decode' && Math.abs(s.t - 7.35) < 1e-9 && s.playing === false && s.reduced === false, JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing, reduced: s.reduced }));
  return 'decode t=7.35';
});

await check('URL-09', 'Invalid t: ?reduced=0&scene=decode&t=abc&paused=1 -> t=0', async () => {
  await navigate('?reduced=0&scene=decode&t=abc&paused=1');
  const s = await state();
  assert(s.sceneId === 'decode' && s.t === 0 && s.playing === false, JSON.stringify({ t: s.t, playing: s.playing }));
  return 't=0';
});

await check('URL-10', '?reduced=0&t=5 (no scene) -> input t=5 paused; ?reduced=0&paused=1 -> input t=0 paused', async () => {
  await navigate('?reduced=0&t=5');
  let s = await state();
  assert(s.sceneId === 'input' && s.t === 5 && s.playing === false, JSON.stringify({ t: s.t, playing: s.playing }));
  await navigate('?reduced=0&paused=1');
  s = await state();
  assert(s.sceneId === 'input' && s.t === 0 && s.playing === false, JSON.stringify({ t: s.t, playing: s.playing }));
  return 'ok';
});

await check('URL-11', 'No params on this machine: follows system prefers-reduced-motion', async () => {
  await navigate('');
  const mm = await evalJs(`window.matchMedia('(prefers-reduced-motion: reduce)').matches`);
  const s = await state();
  if (mm) {
    assert(s.reduced === true && s.sceneId === 'input' && s.t === 10 && s.playing === false && s.btnDisabled === true, JSON.stringify({ reduced: s.reduced, t: s.t, playing: s.playing, disabled: s.btnDisabled }));
    assert(s.hintHidden === false, 'reduced hint should show');
    return 'system reduce=true -> reduced mode, input t=10.00 paused (spec expected on this machine)';
  }
  assert(s.reduced === false && s.playing === true, JSON.stringify({ reduced: s.reduced, playing: s.playing }));
  await sleep(1300);
  const s2 = await state();
  assert(s2.sceneId === 'input' && s2.playing === true, 'should still be playing in scene 1');
  assert(s2.t > 0.8, `no-param default open must advance: t ${s.t} -> ${s2.t}`);
  return 'system reduce=false -> normal autoplay advances t=' + s2.t.toFixed(2);
});

await check('URL-12', 'No reduced param with scene/t/paused follows current system media query (spec §8.4)', async () => {
  await navigate('?scene=decode&t=7.35&paused=1');
  const mm = await evalJs(`window.matchMedia('(prefers-reduced-motion: reduce)').matches`);
  const s = await state();
  assert(s.sceneId === 'decode' && Math.abs(s.t - 7.35) < 1e-9 && s.playing === false, 'scene/t/paused: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.reduced === mm, `reduced should follow media query (${mm}), got ${s.reduced}`);
  assert(s.reduced === false, 'QA environment expectation: system media query is no-preference; if this changes, re-evaluate README note');
  return 'system reduce=' + mm + ' -> reduced=' + s.reduced + ', decode t=7.35 paused';
});

// ============================================================
// B. Reduced-motion mode
// ============================================================
await check('RED-01', '?reduced=1 -> input t=10.00 static, play disabled, hint visible, CSS transitions off', async () => {
  await navigate('?reduced=1');
  const s = await state();
  assert(s.reduced === true && s.sceneId === 'input' && s.t === 10 && s.playing === false, JSON.stringify({ reduced: s.reduced, t: s.t, playing: s.playing }));
  assert(s.btnDisabled === true && s.btnLabel === '播放' && s.btnAria === '减弱动态模式下仅手动分幕', `btn ${s.btnLabel}/${s.btnAria}/${s.btnDisabled}`);
  assert(s.hintHidden === false, 'hint should be visible');
  assert(s.htmlReduced === 'true', 'html data-reduced');
  const css = await evalJs(`(() => { const tab = document.querySelector('.scene-tab'); const btn = document.getElementById('btn-speed'); const cs1 = getComputedStyle(tab); const cs2 = getComputedStyle(btn); return { tabTransition: cs1.transitionDuration, btnTransition: cs2.transitionDuration, tabOutline: cs1.outlineStyle }; })()`);
  assert(/^0s/.test(css.tabTransition) && /^0s/.test(css.btnTransition), 'CSS transitions: ' + JSON.stringify(css));
  await sleep(600);
  const s2 = await state();
  assert(s2.t === 10 && s2.playing === false, 'static frame must not move');
  domSync(s2);
  return 't=10.00, transitions=' + css.tabTransition;
});

await check('RED-02', '?reduced=1&scene=output -> output t=14.00 terminal static', async () => {
  await navigate('?reduced=1&scene=output');
  const s = await state();
  assert(s.sceneId === 'output' && s.t === 14 && s.playing === false && s.reduced === true, JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.summary === specData.scenes[6].summary, 'summary output');
  return 'output t=14.00';
});

await check('RED-03', '?reduced=1&scene=decode&t=5 and t=21.6 -> exact static frame times', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  let s = await state();
  assert(s.sceneId === 'decode' && s.t === 5 && s.playing === false && s.reduced === true, JSON.stringify({ t: s.t }));
  await navigate('?reduced=1&scene=decode&t=21.6');
  s = await state();
  assert(s.sceneId === 'decode' && Math.abs(s.t - 21.6) < 1e-9 && s.playing === false, JSON.stringify({ t: s.t }));
  assert(s.dom.t === '21.60', 'data-t ' + s.dom.t);
  return 't=5 / t=21.60 static';
});

await check('RED-04', 'Reduced manual tabs: each of 7 tabs jumps to terminal frame (t=duration), aria-current updates', async () => {
  await navigate('?reduced=1');
  const details = [];
  for (const sc of specData.scenes) {
    await click(`.scene-tab[data-scene="${sc.id}"]`);
    await sleep(60);
    const s = await state();
    assert(s.sceneId === sc.id, 'scene ' + sc.id + ' got ' + s.sceneId);
    assert(s.t === sc.duration, `${sc.id} t=${s.t} expected ${sc.duration}`);
    assert(s.playing === false && s.reduced === true, `${sc.id} playing=${s.playing}`);
    assert(s.activeTab === sc.id, `${sc.id} activeTab=${s.activeTab}`);
    assert(s.title === `0${sc.number} · ${sc.title}`, 'title ' + s.title);
    assert(s.caption === sc.captions[sc.captions.length - 1].text, 'terminal caption ' + sc.id);
    details.push(sc.id + '=' + s.t);
    domSync(s);
  }
  return details.join(' ');
});

await check('RED-05', 'Reduced prev/next/replay: target terminal t=duration, paused', async () => {
  await navigate('?reduced=1');
  await click('#btn-next');
  await sleep(60);
  let s = await state();
  assert(s.sceneId === 'tokenize' && s.t === 14 && s.playing === false, 'next ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  await click('#btn-prev');
  await sleep(60);
  s = await state();
  assert(s.sceneId === 'input' && s.t === 10 && s.playing === false, 'prev ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  await click('.scene-tab[data-scene="output"]');
  await sleep(60);
  s = await state();
  assert(s.sceneId === 'output' && s.nextDisabled === true, 'output next disabled');
  await click('#btn-prev');
  await sleep(60);
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 24, 'prev from output ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  await click('#btn-replay');
  await sleep(60);
  s = await state();
  assert(s.sceneId === 'input' && s.t === 10 && s.playing === false, 'replay ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  assert(s.prevDisabled === true, 'input prev disabled');
  return 'next/prev/replay ok';
});

await check('RED-06', 'Reduced explicit t + tab click -> target terminal; play()/Space no-op', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  await evalJs(`window.__LLM_ANIM__.play()`);
  await sleep(120);
  let s = await state();
  assert(s.t === 5 && s.playing === false, 'play() should be no-op: ' + JSON.stringify({ t: s.t, playing: s.playing }));
  await blur();
  await dispatchKey(' ', 'Space', 32);
  await sleep(120);
  s = await state();
  assert(s.t === 5 && s.playing === false, 'Space should be no-op: ' + JSON.stringify({ t: s.t, playing: s.playing }));
  await click('.scene-tab[data-scene="prefill"]');
  await sleep(60);
  s = await state();
  assert(s.sceneId === 'prefill' && s.t === 18 && s.playing === false, 'tab after explicit t -> terminal: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  return 'prefill t=18.00';
});

await check('RED-07', 'Reduced mode schedules no rAF loop', async () => {
  await navigate('?reduced=1&scene=decode&t=5');
  await evalJs(`(() => { window.__rafCount = 0; const orig = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = function(cb) { window.__rafCount++; return orig(cb); }; return true; })()`);
  await sleep(650);
  const n = await evalJs('window.__rafCount');
  assert(n === 0, 'rAF calls in reduced over 650ms: ' + n);
  return 'rAF calls=0';
});

// ============================================================
// C. Normal-mode interactions
// ============================================================
await check('INT-01', 'Play/Pause button: resume advances, pause freezes, labels/aria toggle', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await click('#btn-play');
  await sleep(500);
  let s = await state();
  assert(s.playing === true && s.t > 7.55, 'after play ' + JSON.stringify({ playing: s.playing, t: s.t }));
  assert(s.btnLabel === '暂停' && s.btnAria === '暂停播放（空格）' && s.btnMode === 'playing', 'playing btn ' + s.btnLabel + '/' + s.btnAria + '/' + s.btnMode);
  domSync(s);
  await click('#btn-play');
  await sleep(150);
  const tPaused = (await state()).t;
  await sleep(450);
  s = await state();
  assert(s.playing === false && Math.abs(s.t - tPaused) < 1e-9, `must freeze: ${tPaused} -> ${s.t}`);
  assert(s.btnLabel === '播放' && s.btnAria === '开始播放（空格）' && s.btnMode === 'paused', 'paused btn ' + s.btnLabel + '/' + s.btnAria + '/' + s.btnMode);
  domSync(s);
  return `7.35 -> ${tPaused.toFixed(2)} -> frozen`;
});

await check('INT-02', 'Next/Prev while paused: target t=0, playing preserved (false), boundary disabled', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await click('#btn-next');
  await sleep(60);
  let s = await state();
  assert(s.sceneId === 'output' && s.t === 0 && s.playing === false, 'next ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.nextDisabled === true, 'next should disable at last scene');
  assert(s.activeTab === 'output', 'aria-current output');
  await click('#btn-prev');
  await sleep(60);
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 0 && s.playing === false, 'prev ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  domSync(s);
  return 'ok';
});

await check('INT-03', 'Next/Prev while playing: stays playing and time advances in target scene', async () => {
  await navigate('?reduced=0&scene=input&paused=1');
  await click('#btn-play');
  await sleep(250);
  await click('#btn-next');
  await sleep(80);
  let s = await state();
  assert(s.sceneId === 'tokenize' && s.playing === true, 'next while playing ' + JSON.stringify({ sceneId: s.sceneId, playing: s.playing }));
  const tA = s.t;
  await sleep(450);
  s = await state();
  assert(s.sceneId === 'tokenize' && s.playing === true && s.t > tA + 0.2, 'time should advance after next: ' + tA + ' -> ' + s.t);
  await click('#btn-prev');
  await sleep(80);
  s = await state();
  assert(s.sceneId === 'input' && s.playing === true, 'prev while playing');
  const tB = s.t;
  await sleep(350);
  s = await state();
  assert(s.playing === true && s.t > tB + 0.15, 'time should advance after prev');
  await click('#btn-play');
  return 'tokenize/input advanced while playing';
});

await check('INT-04', 'Scene tab click while paused: t=0, playing=false, aria-current/buttons update', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await click('.scene-tab[data-scene="prefill"]');
  await sleep(60);
  const s = await state();
  assert(s.sceneId === 'prefill' && s.t === 0 && s.playing === false, JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.activeTab === 'prefill' && s.prevDisabled === false && s.nextDisabled === false, 'tab/buttons');
  assert(s.title === '05 · 预填充' && s.counter === '05 / 07', 'title/counter ' + s.title + ' ' + s.counter);
  domSync(s);
  return 'prefill t=0 paused';
});

await check('INT-05', 'Scene tab click while playing: t=0 keeps playing, time advances', async () => {
  await navigate('?reduced=0&scene=input&paused=1');
  await click('#btn-play');
  await sleep(250);
  await click('.scene-tab[data-scene="vision"]');
  await sleep(80);
  let s = await state();
  assert(s.sceneId === 'vision' && s.playing === true && s.t < 0.5, 'tab playing ' + JSON.stringify({ sceneId: s.sceneId, playing: s.playing, t: s.t }));
  const tA = s.t;
  await sleep(450);
  s = await state();
  assert(s.playing === true && s.t > tA + 0.2, 'advance after tab: ' + tA + ' -> ' + s.t);
  await click('#btn-play');
  return 'vision playing, t advanced';
});

await check('INT-06', 'Replay button: returns to scene 1 t≈0 and plays', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await click('#btn-replay');
  await sleep(80);
  let s = await state();
  assert(s.sceneId === 'input' && s.playing === true && s.t < 0.5, 'replay ' + JSON.stringify({ sceneId: s.sceneId, playing: s.playing, t: s.t }));
  await sleep(350);
  s = await state();
  assert(s.playing === true && s.t > 0.15, 'advance after replay');
  await click('#btn-play');
  return 'replay ok';
});

await check('INT-07', 'Speed button cycles 1->1.5->2->0.5->1 with label/aria; speed 2 advances ~2x', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const steps = [];
  for (const expected of [1.5, 2, 0.5, 1]) {
    await click('#btn-speed');
    await sleep(40);
    const s = await state();
    assert(s.speed === expected, `speed expected ${expected} got ${s.speed}`);
    assert(s.dom.speed === String(expected), 'data-speed');
    assert(s.speedLabel === '速度 ×' + expected, 'label ' + s.speedLabel);
    const next = { 0.5: 1, 1: 1.5, 1.5: 2, 2: 0.5 }[expected];
    assert(s.speedAria === `播放速度 ${expected} 倍，点击切换为 ${next} 倍`, 'aria ' + s.speedAria);
    steps.push(s.speedLabel);
  }
  await evalJs(`window.__LLM_ANIM__.goTo('input', 0.2); window.__LLM_ANIM__.setSpeed(2); document.getElementById('btn-play').click(); true`);
  await sleep(600);
  let s = await state();
  const t2 = s.t;
  const delta = t2 - 0.2;
  await click('#btn-play');
  await evalJs(`window.__LLM_ANIM__.setSpeed(1); true`);
  assert(s.playing === true && delta > 0.7 && delta < 1.9, 'speed 2 delta over ~0.6s should be ~1.0-1.2, got ' + delta.toFixed(3));
  return 'cycle=' + steps.join(',') + ' speed2 delta=' + delta.toFixed(2) + ' (600ms)';
});

await check('INT-08', 'End state: output reaches t=14, stops, button becomes 重播; click restarts from input', async () => {
  await navigate('?reduced=0&scene=output&t=13.8&paused=1');
  await click('#btn-play');
  await sleep(900);
  let s = await state();
  assert(s.sceneId === 'output' && s.t === 14 && s.playing === false, 'end ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  assert(s.btnLabel === '重播' && s.btnAria === '重播（空格）' && s.btnMode === 'ended', 'ended btn ' + s.btnLabel + '/' + s.btnAria + '/' + s.btnMode);
  assert(s.nextDisabled === true, 'next disabled');
  domSync(s);
  await click('#btn-play');
  await sleep(80);
  s = await state();
  assert(s.sceneId === 'input' && s.playing === true && s.t < 0.5, 'restart ' + JSON.stringify({ sceneId: s.sceneId, playing: s.playing, t: s.t }));
  await sleep(300);
  s = await state();
  assert(s.playing === true && s.t > 0.1, 'advancing after restart');
  await click('#btn-play');
  return 'ended at 14.00, button 重播, restart ok';
});

await check('INT-09', 'Paused at non-last scene end + play -> enters next scene t=0 playing', async () => {
  await navigate('?reduced=0&scene=decode&t=24&paused=1');
  await click('#btn-play');
  await sleep(120);
  let s = await state();
  assert(s.sceneId === 'output' && s.playing === true && s.t < 0.6, 'next scene ' + JSON.stringify({ sceneId: s.sceneId, playing: s.playing, t: s.t }));
  await sleep(350);
  s = await state();
  assert(s.sceneId === 'output' && s.playing === true && s.t > 0.1, 'advance in output');
  await click('#btn-play');
  return 'decode end -> output playing';
});

await check('INT-10', 'Cross-scene playback (decode 23.5 -> output) continues without skipping', async () => {
  await navigate('?reduced=0&scene=decode&t=23.5&paused=1');
  await click('#btn-play');
  await sleep(1000);
  const s = await state();
  assert(s.sceneId === 'output' && s.playing === true && s.t > 0.1 && s.t < 1.5, 'cross scene ' + JSON.stringify({ sceneId: s.sceneId, playing: s.playing, t: s.t }));
  await click('#btn-play');
  return `output t=${s.t.toFixed(2)} playing`;
});

// ============================================================
// D. Keyboard
// ============================================================
await check('KBD-01', 'Space on body toggles play/pause', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await blur();
  await dispatchKey(' ', 'Space', 32);
  await sleep(400);
  let s = await state();
  assert(s.playing === true && s.t > 7.45, 'space play ' + JSON.stringify({ playing: s.playing, t: s.t }));
  await dispatchKey(' ', 'Space', 32);
  await sleep(150);
  const tp = (await state()).t;
  await sleep(350);
  s = await state();
  assert(s.playing === false && Math.abs(s.t - tp) < 1e-9, 'space pause ' + JSON.stringify({ playing: s.playing, t: s.t, tp }));
  return 'toggle ok';
});

await check('KBD-02', 'Space on focused #btn-play activates once (no double trigger)', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await evalJs(`window.__clicks = 0; document.getElementById('btn-play').addEventListener('click', function () { window.__clicks++; }); document.getElementById('btn-play').focus(); true`);
  await dispatchKey(' ', 'Space', 32, { type: 'keyDown', text: ' ' });
  await sleep(300);
  let s = await state();
  let clicks = await evalJs('window.__clicks');
  assert(s.playing === true, 'playing after space on btn');
  assert(clicks === 1, 'clicks should be 1, got ' + clicks);
  await dispatchKey(' ', 'Space', 32, { type: 'keyDown', text: ' ' });
  await sleep(150);
  s = await state();
  clicks = await evalJs('window.__clicks');
  assert(s.playing === false, 'paused after second space on btn');
  assert(clicks === 2, 'clicks should be 2, got ' + clicks);
  return 'clicks=1 per press, toggled once';
});

await check('KBD-03', 'ArrowLeft/ArrowRight switch scenes (paused)', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await blur();
  await dispatchKey('ArrowRight', 'ArrowRight', 39);
  await sleep(100);
  let s = await state();
  assert(s.sceneId === 'output' && s.t === 0 && s.playing === false, 'right ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  await dispatchKey('ArrowLeft', 'ArrowLeft', 37);
  await sleep(100);
  s = await state();
  assert(s.sceneId === 'decode' && s.t === 0 && s.playing === false, 'left ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  return 'ok';
});

await check('KBD-04', 'R replays from any scene', async () => {
  await navigate('?reduced=0&scene=decode&t=5&paused=1');
  await blur();
  await dispatchKey('r', 'KeyR', 82, { text: 'r' });
  await sleep(120);
  let s = await state();
  assert(s.sceneId === 'input' && s.playing === true && s.t < 0.6, 'R ' + JSON.stringify({ sceneId: s.sceneId, playing: s.playing, t: s.t }));
  await sleep(300);
  s = await state();
  assert(s.playing === true && s.t > 0.1, 'advance after R');
  await click('#btn-play');
  return 'replay ok';
});

await check('KBD-05', 'Modifier keys not intercepted (Ctrl/Alt+ArrowRight, Ctrl+R)', async () => {
  await navigate('?reduced=0&scene=decode&t=5&paused=1');
  await blur();
  await dispatchKey('ArrowRight', 'ArrowRight', 39, { modifiers: 2 });
  await dispatchKey('ArrowRight', 'ArrowRight', 39, { modifiers: 1 });
  await sleep(80);
  const s = await state();
  assert(s.sceneId === 'decode' && s.t === 5 && s.playing === false, JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  return 'ignored';
});

await check('KBD-06', 'Held Space (repeat) ignored; Arrow repeat allowed', async () => {
  await navigate('?reduced=0&scene=decode&t=5&paused=1');
  await blur();
  await dispatchKey(' ', 'Space', 32, { autoRepeat: true });
  await sleep(150);
  let s = await state();
  assert(s.playing === false && s.t === 5, 'repeat space must not toggle: ' + JSON.stringify({ playing: s.playing, t: s.t }));
  await dispatchKey('ArrowRight', 'ArrowRight', 39, { autoRepeat: true });
  await sleep(80);
  s = await state();
  assert(s.sceneId === 'output', 'repeat arrow should switch');
  return 'repeat handled';
});

await check('KBD-07', 'R ignored while typing in an input; Space not globally toggled from input', async () => {
  await navigate('?reduced=0&scene=decode&t=5&paused=1');
  await evalJs(`(() => { const inp = document.createElement('input'); inp.id = '__qa_input__'; inp.style.position = 'fixed'; inp.style.left = '0'; inp.style.top = '0'; inp.style.zIndex = '99'; document.body.appendChild(inp); inp.focus(); return true; })()`);
  await dispatchKey('r', 'KeyR', 82, { text: 'r' });
  await sleep(100);
  let s = await state();
  assert(s.sceneId === 'decode' && s.t === 5 && s.playing === false, 'R in input: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  await dispatchKey(' ', 'Space', 32, { type: 'keyDown', text: ' ' });
  await sleep(100);
  s = await state();
  assert(s.playing === false && s.t === 5, 'Space in input must not toggle: ' + JSON.stringify({ playing: s.playing, t: s.t }));
  await evalJs(`document.getElementById('__qa_input__').remove(); true`);
  return 'ignored in input';
});

await check('KBD-08', 'Arrow boundaries: no wrap at first/last scene', async () => {
  await navigate('?reduced=0&scene=input&t=1&paused=1');
  await blur();
  await dispatchKey('ArrowLeft', 'ArrowLeft', 37);
  await sleep(80);
  let s = await state();
  assert(s.sceneId === 'input' && s.t === 1 && s.playing === false, 'left at input: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  await navigate('?reduced=0&scene=output&t=1&paused=1');
  await blur();
  await dispatchKey('ArrowRight', 'ArrowRight', 39);
  await sleep(80);
  s = await state();
  assert(s.sceneId === 'output' && s.t === 1 && s.playing === false, 'right at output: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t }));
  return 'clamped at boundaries';
});

await check('KBD-09', 'Tab order: 7 tabs -> play -> prev -> next -> replay -> speed; focus-visible 2px amber on all', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const expected = ['input', 'tokenize', 'vision', 'fuse', 'prefill', 'decode', 'output', 'btn-play', 'btn-prev', 'btn-next', 'btn-replay', 'btn-speed'];
  const got = [];
  const outlines = [];
  for (let i = 0; i < expected.length; i++) {
    await dispatchKey('Tab', 'Tab', 9);
    await sleep(40);
    const info = await evalJs(`(() => { const el = document.activeElement; const cs = getComputedStyle(el); return { key: el.id || (el.dataset && el.dataset.scene) || el.tagName, fv: el.matches(':focus-visible'), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineColor: cs.outlineColor, outlineOffset: cs.outlineOffset }; })()`);
    got.push(info.key);
    outlines.push(info.outlineStyle + ' ' + info.outlineWidth + ' ' + info.outlineColor + ' / ' + info.outlineOffset + ' / fv=' + info.fv);
  }
  eq(got, expected, 'tab order');
  outlines.forEach((o, i) => {
    assert(o === 'solid 2px rgb(245, 164, 60) / 2px / fv=true', `focus-visible #${i} (${expected[i]}): ${o}`);
  });
  return '12 focusables in order; outline solid 2px rgb(245,164,60) offset 2px';
});

await check('KBD-10', 'Space on focused scene tab triggers native activation (scene switch) once, no play toggle', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await evalJs(`document.querySelector('.scene-tab[data-scene="prefill"]').focus(); true`);
  await dispatchKey(' ', 'Space', 32, { type: 'keyDown', text: ' ' });
  await sleep(120);
  const s = await state();
  assert(s.sceneId === 'prefill' && s.t === 0 && s.playing === false, 'space on tab: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  return 'tab activated, no play toggle';
});

// ============================================================
// E. window.__LLM_ANIM__ + snapshots + DOM sync
// ============================================================
await check('API-01', 'Handle frozen; exact keys incl version 1.0.0; only expected global exposed', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const info = await evalJs(`(() => {
    const h = window.__LLM_ANIM__;
    const leaks = ['DATA','RAW_DATA','SCENE_RENDERERS','controller','drawLighthouse','createController','assertInvariants','makeArtCanvas','getDecodeFrame','S06','S05','C','FONT','W','H','SPEEDS','env','render'].filter(function (k) { return k in window; });
    return { frozen: Object.isFrozen(h), keys: Object.keys(h).sort(), version: h.version, leaks: leaks, types: { goTo: typeof h.goTo, play: typeof h.play, pause: typeof h.pause, setSpeed: typeof h.setSpeed, getState: typeof h.getState } };
  })()`);
  assert(info.frozen === true, 'handle must be frozen');
  eq(info.keys, ['getState', 'goTo', 'pause', 'play', 'setSpeed', 'version'], 'handle keys');
  assert(info.version === '1.0.0', 'version ' + info.version);
  eq(info.leaks, [], 'global leaks');
  eq(info.types, { goTo: 'function', play: 'function', pause: 'function', setSpeed: 'function', getState: 'function' }, 'types');
  return 'frozen, 5 methods + version, no leaks';
});

await check('API-02', 'goTo accepts id/number, pauses, clamps, defaults t=0, returns snapshot + DOM synced', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await click('#btn-play');
  await sleep(200);
  let r = await evalJs(`window.__LLM_ANIM__.goTo('decode', 7.35)`);
  assert(r.sceneId === 'decode' && r.sceneIndex === 5 && r.sceneNumber === 6 && r.playing === false, 'goTo id: ' + JSON.stringify({ sceneId: r.sceneId, sceneIndex: r.sceneIndex, playing: r.playing, t: r.t }));
  near(r.t, 7.35, 1e-9, 'goTo t');
  let s = await state();
  assert(s.playing === false && Math.abs(s.t - 7.35) < 1e-9 && s.dom.t === '7.35', 'DOM after goTo');
  domSync(s);
  r = await evalJs(`window.__LLM_ANIM__.goTo(4)`);
  assert(r.sceneId === 'fuse' && r.t === 0 && r.playing === false, 'goTo number 4: ' + JSON.stringify({ sceneId: r.sceneId, t: r.t }));
  r = await evalJs(`window.__LLM_ANIM__.goTo('decode', 999)`);
  assert(r.sceneId === 'decode' && r.t === 24, 'clamp high');
  r = await evalJs(`window.__LLM_ANIM__.goTo('decode', -5)`);
  assert(r.sceneId === 'decode' && r.t === 0, 'clamp low');
  r = await evalJs(`window.__LLM_ANIM__.goTo(7, 13.5)`);
  assert(r.sceneId === 'output' && Math.abs(r.t - 13.5) < 1e-9 && r.playing === false, 'goTo(7,13.5)');
  s = await state();
  domSync(s);
  return 'decode/fuse/clamps/output ok, paused & synced';
});

await check('API-03', 'goTo/goTo-t/setSpeed invalid values throw RangeError and leave state unchanged', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const out = await evalJs(`(() => {
    const h = window.__LLM_ANIM__;
    const before = JSON.stringify(h.getState());
    const cases = [
      ['goTo-nope', function () { h.goTo('nope'); }],
      ['goTo-0', function () { h.goTo(0); }],
      ['goTo-8', function () { h.goTo(8); }],
      ['goTo-1.5', function () { h.goTo(1.5); }],
      ['goTo-NaN', function () { h.goTo(NaN); }],
      ['goTo-t-NaN', function () { h.goTo('decode', NaN); }],
      ['goTo-t-Infinity', function () { h.goTo('decode', Infinity); }],
      ['goTo-t-string', function () { h.goTo('decode', '5'); }],
      ['setSpeed-3', function () { h.setSpeed(3); }],
      ['setSpeed-str', function () { h.setSpeed('1'); }],
      ['setSpeed-NaN', function () { h.setSpeed(NaN); }],
      ['setSpeed-0.75', function () { h.setSpeed(0.75); }]
    ];
    const res = cases.map(function (c) {
      try { c[1](); return { name: c[0], threw: false }; }
      catch (e) { return { name: c[0], threw: true, range: e instanceof RangeError, msg: String(e.message).slice(0, 80) }; }
    });
    const after = JSON.stringify(h.getState());
    return { res: res, unchanged: before === after, state: h.getState() };
  })()`);
  for (const r of out.res) {
    assert(r.threw === true, r.name + ' did not throw');
    assert(r.range === true, r.name + ' not RangeError: ' + r.msg);
  }
  assert(out.unchanged === true, 'state changed after invalid calls');
  assert(out.state.sceneId === 'decode' && Math.abs(out.state.t - 7.35) < 1e-9 && out.state.speed === 1 && out.state.playing === false, 'state after invalid calls');
  return '12 RangeError cases, state unchanged';
});

await check('API-04', 'getState: 11 fixed fields, frozen, new object per call, assignment does not affect animation', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const info = await evalJs(`(() => {
    const h = window.__LLM_ANIM__;
    const s1 = h.getState();
    let assign = 'none';
    try { s1.t = 123; assign = 'assigned-no-throw'; } catch (e) { assign = 'threw'; }
    const s2 = h.getState();
    return { keys: Object.keys(s1).sort(), frozen: Object.isFrozen(s1), sameRef: s1 === s2, afterT: s2.t, assign: assign, tAfterMutate: s1.t, hasVersion: 'version' in s1, values: { sceneId: s2.sceneId, sceneIndex: s2.sceneIndex, sceneNumber: s2.sceneNumber, sceneTitle: s2.sceneTitle, duration: s2.duration, speed: s2.speed, reduced: s2.reduced, sceneCount: s2.sceneCount, totalDuration: s2.totalDuration } };
  })()`);
  eq(info.keys, ['duration', 'playing', 'reduced', 'sceneCount', 'sceneId', 'sceneIndex', 'sceneNumber', 'sceneTitle', 'speed', 't', 'totalDuration'], 'snapshot keys');
  assert(info.frozen === true && info.sameRef === false, 'frozen/new object');
  assert(info.afterT === 7.35 && info.tAfterMutate === 7.35, 'mutation leaked: ' + info.afterT + '/' + info.tAfterMutate);
  assert(info.hasVersion === false, 'version must not be in snapshot');
  eq(info.values, { sceneId: 'decode', sceneIndex: 5, sceneNumber: 6, sceneTitle: '自回归解码', duration: 24, speed: 1, reduced: false, sceneCount: 7, totalDuration: 108 }, 'snapshot values');
  return '11 keys, frozen, deep-copy semantics';
});

await check('API-05', 'play/pause/setSpeed return snapshots; reduced play() no-op; play() at end restarts', async () => {
  await navigate('?reduced=0&scene=output&t=14&paused=1');
  let r = await evalJs(`window.__LLM_ANIM__.play()`);
  assert(r.sceneId === 'input' && r.playing === true && r.t === 0, 'play at end restart: ' + JSON.stringify({ sceneId: r.sceneId, playing: r.playing, t: r.t }));
  r = await evalJs(`window.__LLM_ANIM__.pause()`);
  assert(r.playing === false, 'pause snapshot');
  r = await evalJs(`window.__LLM_ANIM__.setSpeed(1.5)`);
  assert(r.speed === 1.5, 'setSpeed snapshot');
  await evalJs(`window.__LLM_ANIM__.setSpeed(1)`);
  await navigate('?reduced=1&scene=decode&t=5');
  r = await evalJs(`window.__LLM_ANIM__.play()`);
  assert(r.playing === false && r.sceneId === 'decode' && r.t === 5 && r.reduced === true, 'reduced play no-op: ' + JSON.stringify({ playing: r.playing, t: r.t, reduced: r.reduced }));
  r = await evalJs(`window.__LLM_ANIM__.goTo('decode', 5.75)`);
  assert(r.reduced === true && Math.abs(r.t - 5.75) < 1e-9 && r.playing === false, 'reduced goTo: ' + JSON.stringify({ t: r.t, playing: r.playing }));
  return 'ok';
});

await check('API-06', 'All 39 spec captions + per-scene title/counter/summary/canvas aria via goTo (spec-driven)', async () => {
  await navigate('?reduced=0&scene=input&t=0&paused=1');
  let count = 0;
  for (const sc of specData.scenes) {
    // t=0 (also verifies title/counter/summary/canvas aria/tab/aria-current)
    await evalJs(`window.__LLM_ANIM__.goTo(${JSON.stringify(sc.id)}, 0); true`);
    let s = await state();
    assert(s.sceneId === sc.id, 'scene ' + sc.id);
    assert(s.title === `0${sc.number} · ${sc.title}`, 'title ' + s.title);
    assert(s.counter === `0${sc.number} / 07`, 'counter ' + s.counter);
    assert(s.summary === sc.summary, 'summary ' + sc.id);
    assert(s.canvasAria === `第 ${sc.number} 幕 ${sc.title} 示意画面`, 'canvas aria ' + s.canvasAria);
    assert(s.activeTab === sc.id, 'aria-current ' + s.activeTab);
    assert(s.caption === sc.captions[0].text, `caption t=0 ${sc.id}: ${s.caption}`);
    assert(s.timeReadout === '00.0 / ' + sc.duration.toFixed(1) + ' s', 'timeReadout t=0 ' + s.timeReadout);
    for (const c of sc.captions) {
      const mid = (c.from + c.to) / 2;
      await evalJs(`window.__LLM_ANIM__.goTo(${JSON.stringify(sc.id)}, ${mid}); true`);
      s = await state();
      assert(s.caption === c.text, `caption ${sc.id} @${mid}: got "${s.caption}" expected "${c.text}"`);
      assert(s.timeReadout === expectedTimeReadout(mid, sc.duration), `timeReadout ${sc.id} @${mid}: ${s.timeReadout}`);
      count++;
    }
    await evalJs(`window.__LLM_ANIM__.goTo(${JSON.stringify(sc.id)}, ${sc.duration}); true`);
    s = await state();
    assert(s.caption === sc.captions[sc.captions.length - 1].text, `caption at duration ${sc.id}`);
  }
  return `scenes=7 captions=${count}`;
});

// ============================================================
// F. A11y / contrast / CSS tokens
// ============================================================
await check('A11Y-01', 'Document semantics: lang zh-CN, meta, title, single h1 = scene title', async () => {
  await navigate('?reduced=0&scene=vision&t=3&paused=1');
  const info = await evalJs(`(() => ({
    lang: document.documentElement.lang,
    charset: document.characterSet,
    viewport: document.querySelector('meta[name="viewport"]') && document.querySelector('meta[name="viewport"]').content,
    title: document.title,
    h1Count: document.querySelectorAll('h1').length,
    h1Text: document.querySelector('h1') && document.querySelector('h1').textContent,
    bodyText: document.body.textContent.includes('示意演示 · 非真实模型数据')
  }))()`);
  assert(info.lang === 'zh-CN', 'lang ' + info.lang);
  assert(info.charset.toUpperCase() === 'UTF-8', 'charset ' + info.charset);
  assert(info.viewport && info.viewport.includes('width=device-width'), 'viewport ' + info.viewport);
  assert(info.title === '多模态大模型如何读懂一张图 · 7 幕示意动画', 'title ' + info.title);
  assert(info.h1Count === 1 && info.h1Text === '03 · 图像切块与视觉编码', 'h1 ' + info.h1Count + '/' + info.h1Text);
  assert(info.bodyText === true, 'badge text missing');
  return 'ok';
});

await check('A11Y-02', 'Canvas ARIA, summary sr-only (not display:none), describedby, caption live region', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const info = await evalJs(`(() => {
    const c = document.getElementById('stage');
    const sum = document.getElementById('scene-summary');
    const cap = document.getElementById('caption-text');
    const cs = getComputedStyle(sum);
    const csCap = getComputedStyle(cap);
    return {
      role: c.getAttribute('role'), label: c.getAttribute('aria-label'), describedby: c.getAttribute('aria-describedby'), fallback: c.textContent.trim(),
      summaryClass: sum.className, summaryDisplay: cs.display, summaryPosition: cs.position, summaryWidth: cs.width,
      live: cap.getAttribute('aria-live'), atomic: cap.getAttribute('aria-atomic'),
      summaryText: sum.textContent, captionText: cap.textContent,
      canvasCount: document.querySelectorAll('canvas').length
    };
  })()`);
  assert(info.role === 'img', 'role ' + info.role);
  assert(info.label === '第 6 幕 自回归解码 示意画面', 'label ' + info.label);
  assert(info.describedby === 'scene-summary caption-text', 'describedby ' + info.describedby);
  assert(info.fallback.length > 0, 'canvas fallback text missing');
  assert(info.summaryClass === 'sr-only', 'summary class ' + info.summaryClass);
  assert(info.summaryDisplay !== 'none' && info.summaryPosition === 'absolute', 'summary must be sr-only, not display none: ' + info.summaryDisplay + '/' + info.summaryPosition);
  assert(info.live === 'polite' && info.atomic === 'true', 'caption live ' + info.live + '/' + info.atomic);
  assert(info.summaryText === specData.scenes[5].summary, 'summary text');
  assert(info.captionText === specData.scenes[5].captions[4].text, 'caption text');
  assert(info.canvasCount === 1, 'one canvas');
  return 'role=img, describedby ok, sr-only visible to AT, live=polite/atomic';
});

await check('A11Y-03', 'All controls native <button type=button> with Chinese aria-labels; tabs aria-label/current', async () => {
  await navigate('?reduced=0&scene=fuse&t=2&paused=1');
  const info = await evalJs(`(() => {
    const all = Array.from(document.querySelectorAll('button'));
    const tabs = Array.from(document.querySelectorAll('.scene-tab'));
    return {
      nonButtons: Array.from(document.querySelectorAll('.controls *, .scene-tabs *')).filter(function (el) { return (el.tagName === 'BUTTON') !== (el.id && el.id.indexOf('btn-') === 0) && el.tagName !== 'SPAN' && el.tagName !== 'DIV'; }).map(function (el) { return el.tagName; }),
      count: all.length,
      allTypeButton: all.every(function (b) { return b.getAttribute('type') === 'button'; }),
      allAria: all.every(function (b) { return !!b.getAttribute('aria-label') && /[\\u4e00-\\u9fff]/.test(b.getAttribute('aria-label')); }),
      tabAria: tabs.map(function (b) { return b.getAttribute('aria-label'); }),
      current: tabs.filter(function (b) { return b.getAttribute('aria-current') === 'step'; }).map(function (b) { return b.getAttribute('data-scene'); }),
      othersHaveCurrent: tabs.filter(function (b) { return b.getAttribute('data-scene') !== 'fuse' && b.hasAttribute('aria-current'); }).length,
      labels: all.map(function (b) { return (b.id || (b.dataset && b.dataset.scene)) + '=' + b.getAttribute('aria-label'); })
    };
  })()`);
  assert(info.count === 12, 'button count ' + info.count);
  assert(info.allTypeButton === true, 'all type=button');
  assert(info.allAria === true, 'all Chinese aria-label');
  const expTabAria = specData.scenes.map((s) => `跳到第 ${s.number} 幕：${s.title}`);
  eq(info.tabAria, expTabAria, 'tab aria labels');
  eq(info.current, ['fuse'], 'aria-current');
  assert(info.othersHaveCurrent === 0, 'others must not have aria-current');
  return '12 native buttons; labels: ' + info.labels.join(' | ');
});

await check('A11Y-04', 'Contrast ratios per spec §9.3 computed from CSS tokens (>= 4.5)', async () => {
  await navigate('?reduced=0&scene=input&t=0&paused=1');
  const vars = await evalJs(`(() => { const cs = getComputedStyle(document.documentElement); const out = {}; ['--c-void','--c-bg','--c-panel','--c-text','--c-text-dim','--c-text-token','--c-image-token','--c-attention','--c-output','--c-focus','--c-risk','--font-mono'].forEach(function (k) { out[k] = cs.getPropertyValue(k).trim(); }); return out; })()`);
  function lum(hex) {
    const h = hex.replace('#', '');
    const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  function contrast(a, b) { const l1 = lum(a), l2 = lum(b); const hi = Math.max(l1, l2), lo = Math.min(l1, l2); return (hi + 0.05) / (lo + 0.05); }
  const expVars = { '--c-void': '#060910', '--c-bg': '#0a0f1c', '--c-panel': '#0e1526', '--c-text': '#d7e3f4', '--c-text-dim': '#8598b8', '--c-text-token': '#a98bfa', '--c-image-token': '#7ce38b', '--c-attention': '#f5a43c', '--c-output': '#46d6e4', '--c-focus': '#f5a43c', '--c-risk': '#ff5c57' };
  for (const [k, v] of Object.entries(expVars)) assert(vars[k] === v, `${k} = ${vars[k]} expected ${v}`);
  const ratios = {
    text_on_void: contrast(vars['--c-text'], vars['--c-void']),
    dim_on_void: contrast(vars['--c-text-dim'], vars['--c-void']),
    textToken_on_void: contrast(vars['--c-text-token'], vars['--c-void']),
    imageToken_on_void: contrast(vars['--c-image-token'], vars['--c-void']),
    attention_on_void: contrast(vars['--c-attention'], vars['--c-void']),
    output_on_void: contrast(vars['--c-output'], vars['--c-void']),
    text_on_panel: contrast(vars['--c-text'], vars['--c-panel']),
    dim_on_panel: contrast(vars['--c-text-dim'], vars['--c-panel'])
  };
  for (const [k, v] of Object.entries(ratios)) assert(v >= 4.5, `${k} ratio ${v.toFixed(2)} < 4.5`);
  return Object.entries(ratios).map(([k, v]) => k + '=' + v.toFixed(2)).join(' ') + ' | token vars match spec';
});

// ============================================================
// G. Determinism / rAF / resize / robustness
// ============================================================
await check('ROB-01', 'Paused frames are deterministic: same t twice + scene switch and back yields identical canvas', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const d1 = await evalJs(`document.getElementById('stage').toDataURL()`);
  await sleep(400);
  const d2 = await evalJs(`document.getElementById('stage').toDataURL()`);
  await evalJs(`window.__LLM_ANIM__.goTo('prefill', 5.5); true`);
  await sleep(120);
  await evalJs(`window.__LLM_ANIM__.goTo('decode', 7.35); true`);
  await sleep(120);
  const d3 = await evalJs(`document.getElementById('stage').toDataURL()`);
  const d4 = await evalJs(`document.getElementById('stage').toDataURL()`);
  assert(d1 === d2, 'paused frame changed over time');
  assert(d1 === d3, 'frame differs after scene switch away/back');
  assert(d1 === d4, 'frame differs on re-render');
  return 'dataURL length=' + d1.length + ', identical x4';
});

await check('ROB-02', 'Paused: no rAF scheduled; playing: rAF runs; pause stops rAF', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await evalJs(`(() => { window.__rafCount = 0; const orig = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = function (cb) { window.__rafCount++; return orig(cb); }; return true; })()`);
  await sleep(500);
  let pausedCount = await evalJs('window.__rafCount');
  assert(pausedCount === 0, 'paused rAF calls: ' + pausedCount);
  await click('#btn-play');
  await sleep(1000);
  const playingCount = await evalJs('window.__rafCount');
  await click('#btn-play');
  await sleep(150);
  await evalJs('window.__rafCount = 0; true');
  await sleep(450);
  const stoppedCount = await evalJs('window.__rafCount');
  assert(playingCount > 20, 'playing rAF count too low: ' + playingCount);
  assert(stoppedCount === 0, 'rAF after pause: ' + stoppedCount);
  return `paused=0, playing(1s)=${playingCount}, afterPause=0`;
});

await check('ROB-03', 'Resize 1600x1000 -> 1024x768 -> 1600x1000 while paused: state preserved, canvas resized, no horizontal overflow', async () => {
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  await setViewport(1600, 1000);
  const a = await state();
  assert(a.sceneId === 'decode' && Math.abs(a.t - 7.35) < 1e-9, 'initial state');
  assert(a.canvasW === Math.round(a.frameW), `canvas ${a.canvasW} vs frame ${a.frameW}`);
  assert(Math.abs(a.frameW / a.frameH - 16 / 9) < 0.02, `aspect ${a.frameW}x${a.frameH}`);
  await setViewport(1024, 768);
  const b = await state();
  assert(b.sceneId === 'decode' && Math.abs(b.t - 7.35) < 1e-9, 'state after shrink');
  assert(b.scrollW <= b.innerW, `horizontal overflow at 1024: scrollW=${b.scrollW} innerW=${b.innerW}`);
  assert(b.canvasW === Math.round(b.frameW) && b.canvasW !== a.canvasW, `canvas resize ${a.canvasW} -> ${b.canvasW}`);
  assert(Math.abs(b.canvasW / b.canvasH - 16 / 9) < 0.02, `aspect@1024 ${b.canvasW}x${b.canvasH}`);
  assert(b.frameW < a.frameW, 'frame should shrink');
  await setViewport(1600, 1000);
  const c = await state();
  assert(c.sceneId === 'decode' && Math.abs(c.t - 7.35) < 1e-9, 'state after grow');
  assert(c.canvasW === a.canvasW, `canvas restored ${c.canvasW} vs ${a.canvasW}`);
  return `canvas ${a.canvasW}x${a.canvasH} -> ${b.canvasW}x${b.canvasH} -> ${c.canvasW}x${c.canvasH}; scrollW@1024=${b.scrollW}`;
});

await check('ROB-04', 'Large dt (simulated 5s frame jump) is capped: no scene skip / no jump to end', async () => {
  await navigate('?reduced=0&scene=decode&t=20&paused=1');
  await evalJs(`(() => { window.__rafBoost = 0; const orig = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = function (cb) { return orig(function (ts) { return cb(ts + window.__rafBoost); }); }; return true; })()`);
  await click('#btn-play');
  await sleep(120);
  const t0 = (await state()).t;
  await evalJs('window.__rafBoost = 5000; true');
  await sleep(350);
  const s = await state();
  assert(s.sceneId === 'decode' && s.playing === true, 'should still be in decode playing: ' + JSON.stringify({ sceneId: s.sceneId, playing: s.playing, t: s.t }));
  assert(s.t < t0 + 1.1, `time jumped: ${t0} -> ${s.t}`);
  await evalJs('window.__rafBoost = 0; true');
  await click('#btn-play');
  return `t ${t0.toFixed(2)} -> ${s.t.toFixed(2)} after +5s rAF timestamp jump`;
});

await check('ROB-05', 'Rapid ArrowRight x12 / ArrowLeft x12: clamps to boundaries, no wrap, state consistent', async () => {
  await navigate('?reduced=0&scene=input&t=0&paused=1');
  await blur();
  for (let i = 0; i < 12; i++) await dispatchKey('ArrowRight', 'ArrowRight', 39);
  await sleep(120);
  let s = await state();
  assert(s.sceneId === 'output' && s.activeTab === 'output', 'after 12 right: ' + s.sceneId);
  for (let i = 0; i < 12; i++) await dispatchKey('ArrowLeft', 'ArrowLeft', 37);
  await sleep(120);
  s = await state();
  assert(s.sceneId === 'input' && s.playing === false, 'after 12 left: ' + JSON.stringify({ sceneId: s.sceneId, t: s.t, playing: s.playing }));
  domSync(s);
  return 'clamped at output/input';
});

await check('ROB-06', 'Viewport 1600x1000 and 1024x768: full shell below the fold? (measure scroll/layout)', async () => {
  await setViewport(1600, 1000);
  await navigate('?reduced=0&scene=input&t=9.6&paused=1');
  const a = await evalJs(`(() => { const q = function (s) { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; }; return { innerH: innerHeight, scrollH: document.documentElement.scrollHeight, stage: q('.stage-frame'), caption: q('.caption-bar'), tabs: q('.scene-tabs'), controls: q('.controls') }; })()`);
  await setViewport(1024, 768);
  await sleep(250);
  const b = await evalJs(`(() => { const q = function (s) { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; }; return { innerH: innerHeight, scrollH: document.documentElement.scrollHeight, stage: q('.stage-frame'), caption: q('.caption-bar'), tabs: q('.scene-tabs'), controls: q('.controls'), scrollW: document.documentElement.scrollWidth, innerW: innerWidth }; })()`);
  await setViewport(1600, 1000);
  const detail = `1600x1000: scrollH=${a.scrollH} stage=[${a.stage.top},${a.stage.bottom}] caption=[${a.caption.top},${a.caption.bottom}] tabs=[${a.tabs.top},${a.tabs.bottom}] controls=[${a.controls.top},${a.controls.bottom}] | 1024x768: scrollH=${b.scrollH} stage=[${b.stage.top},${b.stage.bottom}] caption=[${b.caption.top},${b.caption.bottom}] tabs=[${b.tabs.top},${b.tabs.bottom}] controls=[${b.controls.top},${b.controls.bottom}] scrollW=${b.scrollW}`;
  assert(a.innerH === 1000 && b.innerH === 768, 'viewport mismatch');
  return detail;
});

await check('ROB-07', 'Performance: rAF cadence while playing over 1s (informational)', async () => {
  await navigate('?reduced=0&scene=input&t=0&paused=1');
  await evalJs(`(() => { window.__rafCount = 0; const orig = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = function (cb) { window.__rafCount++; return orig(cb); }; return true; })()`);
  await click('#btn-play');
  await sleep(1000);
  const n = await evalJs('window.__rafCount');
  const s = await state();
  await click('#btn-play');
  assert(n > 20, 'rAF over 1s too low: ' + n);
  assert(s.t > 0.6 && s.t < 1.6, 't after ~1s at 1x should be ~1, got ' + s.t);
  return `rAF calls in 1s=${n}, t=${s.t.toFixed(2)}`;
});

await check('ROB-08', 'Copy to another directory with spaces loads and runs (file:// self-contained)', async () => {
  const tmpDir = path.join(os.tmpdir(), 'llm anim QA copy');
  fs.mkdirSync(tmpDir, { recursive: true });
  const copy = path.join(tmpDir, 'copy of anim.html');
  fs.copyFileSync(htmlPath, copy);
  const copyUrl = pathToFileURL(copy).href;
  await send('Page.navigate', { url: copyUrl + '?reduced=0&scene=prefill&t=5.5&paused=1' });
  await sleep(500);
  await waitLoaded(copyUrl + '?reduced=0&scene=prefill&t=5.5&paused=1');
  const s = await state();
  const proto = await evalJs('location.protocol');
  assert(proto === 'file:', 'protocol ' + proto);
  assert(s.sceneId === 'prefill' && Math.abs(s.t - 5.5) < 1e-9 && s.reduced === false && s.playing === false, JSON.stringify({ sceneId: s.sceneId, t: s.t, reduced: s.reduced }));
  assert(s.canvasW > 0, 'canvas width 0');
  return 'copy at ' + copy + ' loaded, prefill t=5.50';
});

await check('ROB-09', 'Window 1600x1000: stage/canvas DPR-2 crisp scaling (deviceScaleFactor=2)', async () => {
  await setViewport(1600, 1000, 2);
  await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
  const s = await state();
  assert(s.canvasW === Math.round(s.frameW * 2) && s.canvasH === Math.round(s.frameH * 2), `canvas ${s.canvasW}x${s.canvasH} vs frame ${s.frameW}x${s.frameH} x2`);
  await setViewport(1600, 1000, 1);
  return `canvas=${s.canvasW}x${s.canvasH} (DPR2), frame=${s.frameW}x${s.frameH}`;
});

// final: console / exceptions / network
await check('ROB-10', 'No console errors / uncaught exceptions during whole QA session', async () => {
  assert(consoleErrors.length === 0, 'console errors: ' + JSON.stringify(consoleErrors.slice(0, 5)));
  assert(exceptions.length === 0, 'exceptions: ' + JSON.stringify(exceptions.slice(0, 5)));
  return 'consoleErrors=0 exceptions=0';
});

await check('ROB-11', 'No remote network requests (http/https/ws) during whole QA session', async () => {
  assert(remoteRequests.length === 0, 'remote requests: ' + JSON.stringify(remoteRequests.slice(0, 10)));
  const protocols = new Set(allRequests.map((u) => (u.split(':')[0] || '').toLowerCase()));
  assert(!protocols.has('http') && !protocols.has('https') && !protocols.has('ws') && !protocols.has('wss'), 'protocols: ' + [...protocols].join(','));
  return `requests=${allRequests.length} protocols=${[...protocols].join(',')}`;
});

const out = {
  generatedAt: new Date().toISOString(),
  edgeUserDataDir: UDD,
  totals: { passed: results.filter((r) => r.status === 'passed').length, failed: results.filter((r) => r.status === 'failed').length, total: results.length },
  consoleErrors, exceptions, remoteRequests, requestCount: allRequests.length,
  results
};
fs.writeFileSync(path.join(QA_DIR, 'qa-suite-results.json'), JSON.stringify(out, null, 2));
console.log(`\nTOTAL ${out.totals.passed}/${out.totals.total} passed, ${out.totals.failed} failed`);
ws.close();
child.kill();
process.exit(0);
