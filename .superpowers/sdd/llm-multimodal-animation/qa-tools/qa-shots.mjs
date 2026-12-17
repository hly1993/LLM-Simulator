// QA screenshots via Edge headless + CDP. Output: .superpowers/sdd/llm-multimodal-animation/qa/*.png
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
const PORT = 9371;
const UDD = path.join(os.tmpdir(), 'edge-qa-shots-' + Date.now());
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
async function getTarget() {
  for (let i = 0; i < 80; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p; } catch {}
    await sleep(200);
  }
  throw new Error('no target');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0; const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
});
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
}
async function waitReady() { for (let i = 0; i < 100; i++) { try { if ((await evalJs('document.readyState')) === 'complete') return; } catch {} await sleep(50); } }
async function setViewport(width, height) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await sleep(150); }
async function navigate(query, wait = 220) {
  const url = query === '' ? fileUrl : fileUrl + (query.startsWith('?') ? query : '?' + query);
  await send('Page.navigate', { url });
  await sleep(120);
  await waitReady();
  // wait until href matches to avoid racing the previous document
  for (let i = 0; i < 60; i++) { try { if ((await evalJs('location.href')) === url) break; } catch {} await sleep(50); }
  await sleep(wait);
}
const state = () => evalJs(`(() => { const s = window.__LLM_ANIM__.getState(); const app = document.getElementById('app'); const btn = document.getElementById('btn-play'); return { sceneId: s.sceneId, t: +s.t.toFixed(2), playing: s.playing, reduced: s.reduced, speed: s.speed, domPlaying: app.getAttribute('data-playing'), domT: app.getAttribute('data-t'), label: btn.textContent, mode: btn.getAttribute('data-mode'), disabled: btn.disabled, active: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : null }; })()`);
async function click(sel) { await evalJs(`document.querySelector(${JSON.stringify(sel)}).click(); true`); }
async function keyTab(n = 1) {
  for (let i = 0; i < n; i++) {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await sleep(35);
  }
}
const shots = [];
async function shot(name, query, opts = {}) {
  const { width = 1600, height = 1000, action, wait = 250, fullPage = false } = opts;
  await setViewport(width, height);
  await navigate(query);
  if (action) await action();
  await sleep(wait);
  const params = { format: 'png', fromSurface: true };
  if (fullPage) {
    const metrics = await send('Page.getLayoutMetrics');
    const cs = metrics.cssContentSize || metrics.contentSize;
    params.captureBeyondViewport = true;
    params.clip = { x: 0, y: 0, width: Math.round(cs.width), height: Math.round(cs.height), scale: 1 };
  }
  const res = await send('Page.captureScreenshot', params);
  const file = path.join(QA_DIR, name + '.png');
  fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  const s = await state();
  shots.push({ name, file: path.relative(ROOT, file).replace(/\\/g, '/'), query, width, height, fullPage: !!fullPage, state: s });
  console.log(`SHOT ${name}: ${width}x${height}${fullPage ? ' fullPage' : ''} scene=${s.sceneId} t=${s.t} playing=${s.playing} reduced=${s.reduced} label=${s.label}`);
}

await send('Page.enable'); await send('Runtime.enable');

// ---------- 1600x1000: 7 scenes, mid/end (decode: multiple steps) ----------
await shot('s01-mid-t5.3', '?reduced=0&scene=input&t=5.3&paused=1');
await shot('s01-lighthouse-t6.5', '?reduced=0&scene=input&t=6.5&paused=1');
await shot('s01-end-t9.6', '?reduced=0&scene=input&t=9.6&paused=1');
await shot('s02-merge1-t2.9', '?reduced=0&scene=tokenize&t=2.9&paused=1');
await shot('s02-mid-t6.0', '?reduced=0&scene=tokenize&t=6.0&paused=1');
await shot('s02-end-t12.5', '?reduced=0&scene=tokenize&t=12.5&paused=1');
await shot('s03-mid-t4.6', '?reduced=0&scene=vision&t=4.6&paused=1');
await shot('s03-encode-t11.5', '?reduced=0&scene=vision&t=11.5&paused=1');
await shot('s03-end-t14.5', '?reduced=0&scene=vision&t=14.5&paused=1');
await shot('s04-mid-t5.2', '?reduced=0&scene=fuse&t=5.2&paused=1');
await shot('s04-end-t11.5', '?reduced=0&scene=fuse&t=11.5&paused=1');
await shot('s05-mid-t5.5', '?reduced=0&scene=prefill&t=5.5&paused=1');
await shot('s05-end-t17.0', '?reduced=0&scene=prefill&t=17.0&paused=1');
await shot('s06-step1-t2.10', '?reduced=0&scene=decode&t=2.10&paused=1');
await shot('s06-step4-t7.35', '?reduced=0&scene=decode&t=7.35&paused=1');
await shot('s06-step6-t11.25', '?reduced=0&scene=decode&t=11.25&paused=1');
await shot('s06-step9-t16.20', '?reduced=0&scene=decode&t=16.20&paused=1');
await shot('s06-step12-t21.60', '?reduced=0&scene=decode&t=21.60&paused=1');
await shot('s06-end-t23.0', '?reduced=0&scene=decode&t=23.0&paused=1');
await shot('s07-mid-t6.6', '?reduced=0&scene=output&t=6.6&paused=1');
await shot('s07-end-t13.5', '?reduced=0&scene=output&t=13.5&paused=1');

// ---------- 1600x1000 fold / full shell ----------
await shot('viewport-1600x1000-fold', '?reduced=0&scene=input&t=9.6&paused=1', { width: 1600, height: 1000 });
await shot('shell-normal-1600x1320', '?reduced=0&scene=input&t=9.6&paused=1', { width: 1600, height: 1320 });
await shot('shell-normal-fullpage', '?reduced=0&scene=input&t=9.6&paused=1', { width: 1600, height: 1000, fullPage: true });

// ---------- 1024x768 key scenes ----------
await shot('s01-end-1024x768', '?reduced=0&scene=input&t=9.6&paused=1', { width: 1024, height: 768 });
await shot('s02-end-1024x768', '?reduced=0&scene=tokenize&t=12.5&paused=1', { width: 1024, height: 768 });
await shot('s03-end-1024x768', '?reduced=0&scene=vision&t=14.5&paused=1', { width: 1024, height: 768 });
await shot('s04-end-1024x768', '?reduced=0&scene=fuse&t=11.5&paused=1', { width: 1024, height: 768 });
await shot('s05-end-1024x768', '?reduced=0&scene=prefill&t=17.0&paused=1', { width: 1024, height: 768 });
await shot('s06-step6-1024x768', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1024, height: 768 });
await shot('s06-end-1024x768', '?reduced=0&scene=decode&t=23.0&paused=1', { width: 1024, height: 768 });
await shot('s07-end-1024x768', '?reduced=0&scene=output&t=13.5&paused=1', { width: 1024, height: 768 });
await shot('viewport-1024x768-fold', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1024, height: 768 });
await shot('shell-normal-1024x1000', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1024, height: 1000 });

// ---------- reduced-motion ----------
await shot('reduced-input-end-1600', '?reduced=1&scene=input', { width: 1600, height: 1000 });
await shot('reduced-decode-t575-1600', '?reduced=1&scene=decode&t=5.75', { width: 1600, height: 1000 });
await shot('reduced-decode-end-1600', '?reduced=1&scene=decode', { width: 1600, height: 1000 });
await shot('reduced-output-end-1600', '?reduced=1&scene=output', { width: 1600, height: 1000 });
await shot('reduced-shell-1600x1320', '?reduced=1', { width: 1600, height: 1320 });

// ---------- interaction states (normal mode) ----------
await shot('int-paused-decode-1600x1320', '?reduced=0&scene=decode&t=11.25&paused=1', {
  width: 1600, height: 1320,
  action: async () => { await click('#btn-play'); await sleep(450); await click('#btn-play'); await sleep(120); }
});
await shot('int-switched-prefill-1600x1320', '?reduced=0&scene=decode&t=7.35&paused=1', {
  width: 1600, height: 1320,
  action: async () => { await click('.scene-tab[data-scene="prefill"]'); await sleep(120); }
});
await shot('int-last-scene-ended-1600x1320', '?reduced=0&scene=output&t=13.5&paused=1', {
  width: 1600, height: 1320,
  action: async () => { await click('#btn-play'); await sleep(1300); }
});
await shot('int-speed2-playing-1600x1320', '?reduced=0&scene=decode&t=11.25&paused=1', {
  width: 1600, height: 1320,
  action: async () => { await click('#btn-speed'); await click('#btn-speed'); await click('#btn-play'); await sleep(450); }
});
await shot('int-focus-visible-1600x1320', '?reduced=0&scene=decode&t=11.25&paused=1', {
  width: 1600, height: 1320,
  action: async () => { await evalJs('document.activeElement && document.activeElement.blur && document.activeElement.blur(); true'); await keyTab(8); }
});
// focus on a scene tab (7 tabs from start -> tab 7 output) for another focus sample
await shot('int-focus-tab-1600x1320', '?reduced=0&scene=decode&t=11.25&paused=1', {
  width: 1600, height: 1320,
  action: async () => { await evalJs('document.activeElement && document.activeElement.blur && document.activeElement.blur(); true'); await keyTab(5); }
});
// reduced after manual tab click (interaction in reduced mode)
await shot('reduced-tab-output-1600x1320', '?reduced=1', {
  width: 1600, height: 1320,
  action: async () => { await click('.scene-tab[data-scene="output"]'); await sleep(150); }
});

fs.writeFileSync(path.join(QA_DIR, 'shots-manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), count: shots.length, shots }, null, 2));
console.log('\nTOTAL SHOTS ' + shots.length);
ws.close(); child.kill();
process.exit(0);
