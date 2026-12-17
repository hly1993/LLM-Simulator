// t6 final: full 108s autoplay from DEFAULT OPEN (no params) under emulated no-preference, time-warped 6x.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa-final');
fs.mkdirSync(QA_DIR, { recursive: true });
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const fileUrl = pathToFileURL(path.join(ROOT, 'standalone', 'llm-process-animation.html')).href;
const PORT = 9406;
const UDD = path.join(os.tmpdir(), 'edge-qa-final-play-' + Date.now());
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
async function getTarget() { for (let i = 0; i < 80; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p; } catch {} await sleep(200); } throw new Error('no target'); }
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0; const pend = new Map(); const consoleErrors = []; const exceptions = []; const remote = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; }
  if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'assert')) consoleErrors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
  if (m.method === 'Runtime.exceptionThrown') exceptions.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text);
  if (m.method === 'Network.requestWillBeSent' && /^(https?|wss?):/i.test(m.params.request.url)) remote.push(m.params.request.url);
});
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pend.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function ev(x) { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text)); return r.result.value; }
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
// time-warp: cumulative +100ms per rAF timestamp => dt capped at 0.1s per frame => ~6x real time at 60fps
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => {
    const orig = window.requestAnimationFrame.bind(window);
    window.__rafOffset = 0; window.__rafCount = 0;
    window.requestAnimationFrame = function (cb) { return orig(function (ts) { window.__rafCount++; window.__rafOffset += 100; return cb(ts + window.__rafOffset); }); };
  })();`
});
const STATE = `(() => { const s = window.__LLM_ANIM__.getState(); const app = document.getElementById('app'); const btn = document.getElementById('btn-play'); return { sceneId: s.sceneId, sceneIndex: s.sceneIndex, t: +s.t.toFixed(2), playing: s.playing, reduced: s.reduced, domT: app.getAttribute('data-t'), domPlaying: app.getAttribute('data-playing'), btnLabel: btn.textContent, btnMode: btn.getAttribute('data-mode'), pauseHint: app.getAttribute('data-pause-hint') }; })()`;
const state = () => ev(STATE);
const t0 = Date.now();
await send('Page.navigate', { url: fileUrl }); // DEFAULT OPEN: no params at all
await sleep(200);
for (let i = 0; i < 60; i++) { try { if ((await ev('document.readyState')) === 'complete') break; } catch {} await sleep(50); }
const start = await state();
await sleep(20);
const timeline = []; let lastScene = ''; let endState = null; let midChecks = [];
const pollStart = Date.now();
while (Date.now() - pollStart < 40000) {
  await sleep(180);
  const s = await state();
  if (s.sceneId !== lastScene) { timeline.push({ wallMs: Date.now() - t0, sceneId: s.sceneId, t: s.t, playing: s.playing, btn: s.btnLabel }); lastScene = s.sceneId; }
  if (s.sceneId === 'decode' && s.t > 12 && midChecks.length === 0) midChecks.push({ wallMs: Date.now() - t0, ...s });
  if (!s.playing) { endState = s; break; }
}
let rafAfterEnd = null;
if (endState) {
  await ev('window.__rafCount = 0; true');
  await sleep(650);
  rafAfterEnd = await ev('window.__rafCount');
}
const evidence = {
  generatedAt: new Date().toISOString(),
  mode: 'default open (no params) with emulated prefers-reduced-motion: no-preference; rAF time-warp +100ms/frame',
  startState: start,
  timeline,
  midDecodeSample: midChecks[0] || null,
  endState,
  reachedEndNoInteraction: !!endState && endState.sceneId === 'output' && endState.t === 14 && endState.playing === false && endState.btnLabel === '重播',
  rafAfterEnd650ms: rafAfterEnd,
  wallMs: Date.now() - t0,
  consoleErrors, exceptions, remoteRequests: remote
};
fs.writeFileSync(path.join(QA_DIR, 'fullplay-results.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence, null, 2));
ws.close(); child.kill();
process.exit(0);
