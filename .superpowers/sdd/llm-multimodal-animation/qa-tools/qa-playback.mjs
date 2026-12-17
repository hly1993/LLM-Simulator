// QA evidence for initial autoplay defect + full 108s playback through all 7 scenes.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa');
fs.mkdirSync(QA_DIR, { recursive: true });
const fileUrl = pathToFileURL(path.join(ROOT, 'standalone', 'llm-process-animation.html')).href;
const PORT = 9391;
const UDD = path.join(os.tmpdir(), 'edge-qa-playback-' + Date.now());
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1600,1320', 'about:blank'], { stdio: 'ignore' });
async function getTarget() {
  for (let i = 0; i < 80; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p; } catch {}
    await sleep(200);
  }
  throw new Error('no target');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0; const pending = new Map(); const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
  if (m.method === 'Runtime.exceptionThrown') consoleErrors.push('EXC ' + (m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text));
});
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
}
async function waitReady() { for (let i = 0; i < 100; i++) { try { if ((await evalJs('document.readyState')) === 'complete') return; } catch {} await sleep(50); } }
async function navigate(query, wait = 220) {
  const url = query === '' ? fileUrl : fileUrl + (query.startsWith('?') ? query : '?' + query);
  await send('Page.navigate', { url });
  await sleep(120);
  await waitReady();
  for (let i = 0; i < 60; i++) { try { if ((await evalJs('location.href')) === url) break; } catch {} await sleep(50); }
  await sleep(wait);
}
const STATE = `(() => { const s = window.__LLM_ANIM__.getState(); const app = document.getElementById('app'); const btn = document.getElementById('btn-play'); return { sceneId: s.sceneId, t: +s.t.toFixed(2), playing: s.playing, reduced: s.reduced, speed: s.speed, domT: app.getAttribute('data-t'), domPlaying: app.getAttribute('data-playing'), btnLabel: btn.textContent, btnMode: btn.getAttribute('data-mode') }; })()`;
const state = () => evalJs(STATE);
async function shot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(QA_DIR, name + '.png'), Buffer.from(res.data, 'base64'));
}
await send('Page.enable'); await send('Runtime.enable');

const evidence = { generatedAt: new Date().toISOString(), cases: {} };

// A. no-params default open + system media query
await navigate('');
const mm = await evalJs(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
const noParam0 = await state();
await sleep(1500);
const noParam1 = await state();
await shot('default-open-frozen-1600x1320');
evidence.cases.A_noParams = { prefersReducedMotion: mm, at0: noParam0, after1500ms: noParam1 };

// B. explicit paused=0 URL
await navigate('?reduced=0&scene=prefill&paused=0');
const b0 = await state();
await sleep(1500);
const b1 = await state();
await shot('paused0-frozen-prefill-1600x1320');
evidence.cases.B_paused0 = { at0: b0, after1500ms: b1 };

// C. click sequence from frozen auto state
await navigate('?reduced=0');
const c0 = await state();
await evalJs(`document.getElementById('btn-play').click(); true`);
await sleep(200);
const c1 = await state();
await sleep(600);
const c2 = await state();
await evalJs(`document.getElementById('btn-play').click(); true`);
await sleep(650);
const c3 = await state();
evidence.cases.C_clickSequence = { initial: c0, afterClick1: c1, afterClick1Plus600ms: c2, afterClick2Plus650ms: c3 };

// D. handle play() on frozen init
await navigate('?reduced=0');
await evalJs(`window.__LLM_ANIM__.play(); true`);
await sleep(600);
evidence.cases.D_handlePlay = await state();

// E. full 108s playback via time-warp (rAF timestamp +100ms per frame, dt capped 0.1s)
await navigate('?reduced=0&scene=input&t=0&paused=1');
await evalJs(`(() => {
  const orig = window.requestAnimationFrame.bind(window);
  window.__rafCount = 0;
  window.__rafOffset = 0;
  window.requestAnimationFrame = function (cb) { return orig(function (ts) { window.__rafCount++; window.__rafOffset += 100; return cb(ts + window.__rafOffset); }); };
  return true;
})()`);
await evalJs(`document.getElementById('btn-play').click(); true`);
const timeline = [];
let lastScene = '';
let endState = null;
const tStart = Date.now();
while (Date.now() - tStart < 30000) {
  await sleep(220);
  const s = await state();
  if (s.sceneId !== lastScene) { timeline.push({ wallMs: Date.now() - tStart, sceneId: s.sceneId, t: s.t, playing: s.playing }); lastScene = s.sceneId; }
  if (!s.playing) { endState = s; break; }
}
evidence.cases.E_fullPlayback = { timeline, endState, wallMs: Date.now() - tStart, reachedEnd: !!endState && endState.sceneId === 'output' && endState.t === 14 && endState.playing === false, btnLabelAtEnd: endState ? endState.btnLabel : null };
// rAF after end
await evalJs(`window.__rafCount = 0; true`);
await sleep(500);
evidence.cases.E_fullPlayback.rafAfterEnd500ms = await evalJs('window.__rafCount');
await shot('fullplay-ended-1600x1320');

evidence.consoleErrors = consoleErrors;
fs.writeFileSync(path.join(QA_DIR, 'playback-evidence.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence, null, 2));
ws.close(); child.kill();
process.exit(0);
