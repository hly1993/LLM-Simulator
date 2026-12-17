// t6 final screenshots via Edge headless + CDP. Output: qa-final/*.png + shots-manifest.json
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa-final');
fs.mkdirSync(QA_DIR, { recursive: true });
const fileUrl = pathToFileURL(path.join(ROOT, 'standalone', 'llm-process-animation.html')).href;
const PORT = 9407;
const UDD = path.join(os.tmpdir(), 'edge-qa-final-shots-' + Date.now());
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
async function getTarget() { for (let i = 0; i < 80; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p; } catch {} await sleep(200); } throw new Error('no target'); }
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0; const pending = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } });
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text)); return r.result.value; }
async function setViewport(width, height) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await sleep(160); }
async function setMedia(value) { await send('Emulation.setEmulatedMedia', value === null ? { features: [] } : { features: [{ name: 'prefers-reduced-motion', value }] }); await sleep(110); }
async function navigate(query, wait = 260) {
  const url = query === '' ? fileUrl : fileUrl + (query.startsWith('?') ? query : '?' + query);
  await send('Page.navigate', { url }); await sleep(120);
  for (let i = 0; i < 100; i++) { try { if ((await ev('document.readyState')) === 'complete' && (await ev('location.href')) === url) break; } catch {} await sleep(50); }
  await sleep(wait);
}
async function realClick(sel) {
  const r = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, scrollY: window.scrollY }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await sleep(80);
  return r;
}
async function pressTab(n = 1) {
  for (let i = 0; i < n; i++) {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await sleep(35);
  }
}
async function pressSpace() {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, text: ' ' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await sleep(80);
}
const state = () => ev(`(() => { const s = window.__LLM_ANIM__.getState(); const app = document.getElementById('app'); const btn = document.getElementById('btn-play'); return { sceneId: s.sceneId, t: +s.t.toFixed(2), playing: s.playing, reduced: s.reduced, domPlaying: app.getAttribute('data-playing'), domT: app.getAttribute('data-t'), label: btn.textContent, mode: btn.getAttribute('data-mode'), disabled: btn.disabled, hintHidden: document.getElementById('reduced-hint').hidden, pauseHint: app.getAttribute('data-pause-hint'), scrollY: window.scrollY, active: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : null }; })()`);
const shots = [];
async function shot(name, query, opts = {}) {
  const { width = 1600, height = 1000, media = 'no-preference', action, wait = 250, fullPage = false } = opts;
  await setMedia(media);
  await setViewport(width, height);
  await navigate(query);
  if (action) await action();
  await sleep(wait);
  const params = { format: 'png', fromSurface: true };
  if (fullPage) {
    const lm = await send('Page.getLayoutMetrics');
    const cs = lm.cssContentSize || lm.contentSize;
    params.captureBeyondViewport = true;
    params.clip = { x: 0, y: 0, width: Math.round(cs.width), height: Math.round(cs.height), scale: 1 };
  }
  const res = await send('Page.captureScreenshot', params);
  const file = path.join(QA_DIR, name + '.png');
  fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  const s = await state();
  shots.push({ name, query, width, height, media, fullPage: !!fullPage, state: s });
  console.log(`SHOT ${name}: ${width}x${height}${fullPage ? ' fullPage' : ''} scene=${s.sceneId} t=${s.t} playing=${s.playing} reduced=${s.reduced} label=${s.label} pauseHint=${s.pauseHint} active=${s.active}`);
}

await send('Page.enable'); await send('Runtime.enable');

// ---------- 1600x1000: 7 scenes key frames (full shell fits in viewport) ----------
await shot('s01-mid-t5.3-1600x1000', '?reduced=0&scene=input&t=5.3&paused=1');
await shot('s01-lighthouse-t6.5-1600x1000', '?reduced=0&scene=input&t=6.5&paused=1');
await shot('s01-end-t9.6-1600x1000', '?reduced=0&scene=input&t=9.6&paused=1');
await shot('s02-merge1-t2.9-1600x1000', '?reduced=0&scene=tokenize&t=2.9&paused=1');
await shot('s02-mid-t6.0-1600x1000', '?reduced=0&scene=tokenize&t=6.0&paused=1');
await shot('s02-end-t12.5-1600x1000', '?reduced=0&scene=tokenize&t=12.5&paused=1');
await shot('s03-mid-t4.6-1600x1000', '?reduced=0&scene=vision&t=4.6&paused=1');
await shot('s03-encode-t11.5-1600x1000', '?reduced=0&scene=vision&t=11.5&paused=1');
await shot('s03-end-t14.5-1600x1000', '?reduced=0&scene=vision&t=14.5&paused=1');
await shot('s04-mid-t5.2-1600x1000', '?reduced=0&scene=fuse&t=5.2&paused=1');
await shot('s04-end-t11.5-1600x1000', '?reduced=0&scene=fuse&t=11.5&paused=1');
await shot('s05-mid-t5.5-1600x1000', '?reduced=0&scene=prefill&t=5.5&paused=1');
await shot('s05-end-t17.0-1600x1000', '?reduced=0&scene=prefill&t=17.0&paused=1');
await shot('s06-intro-t0.8-1600x1000', '?reduced=0&scene=decode&t=0.8&paused=1');
await shot('s06-step1-t2.10-1600x1000', '?reduced=0&scene=decode&t=2.10&paused=1');
await shot('s06-step4-t7.35-1600x1000', '?reduced=0&scene=decode&t=7.35&paused=1');
await shot('s06-step6-t11.25-1600x1000', '?reduced=0&scene=decode&t=11.25&paused=1');
await shot('s06-step9-t16.20-1600x1000', '?reduced=0&scene=decode&t=16.20&paused=1');
await shot('s06-step12-t21.60-1600x1000', '?reduced=0&scene=decode&t=21.60&paused=1');
await shot('s06-end-t23.0-1600x1000', '?reduced=0&scene=decode&t=23.0&paused=1');
await shot('s07-mid-t6.6-1600x1000', '?reduced=0&scene=output&t=6.6&paused=1');
await shot('s07-end-t13.5-1600x1000', '?reduced=0&scene=output&t=13.5&paused=1');
await shot('shell-normal-1600x1000', '?reduced=0&scene=input&t=9.6&paused=1');

// ---------- 1024x768 key frames (full shell fits) ----------
await shot('s01-end-1024x768', '?reduced=0&scene=input&t=9.6&paused=1', { width: 1024, height: 768 });
await shot('s02-end-1024x768', '?reduced=0&scene=tokenize&t=12.5&paused=1', { width: 1024, height: 768 });
await shot('s03-end-1024x768', '?reduced=0&scene=vision&t=14.5&paused=1', { width: 1024, height: 768 });
await shot('s04-end-1024x768', '?reduced=0&scene=fuse&t=11.5&paused=1', { width: 1024, height: 768 });
await shot('s05-end-1024x768', '?reduced=0&scene=prefill&t=17.0&paused=1', { width: 1024, height: 768 });
await shot('s06-step6-1024x768', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1024, height: 768 });
await shot('s06-step12-1024x768', '?reduced=0&scene=decode&t=21.60&paused=1', { width: 1024, height: 768 });
await shot('s06-end-1024x768', '?reduced=0&scene=decode&t=23.0&paused=1', { width: 1024, height: 768 });
await shot('s07-end-1024x768', '?reduced=0&scene=output&t=13.5&paused=1', { width: 1024, height: 768 });
await shot('shell-normal-1024x768', '?reduced=0&scene=input&t=9.6&paused=1', { width: 1024, height: 768 });

// ---------- other viewports ----------
await shot('shell-normal-1600x1320', '?reduced=0&scene=input&t=9.6&paused=1', { width: 1600, height: 1320 });
await shot('shell-1920x1080', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1920, height: 1080 });
await shot('shell-1366x768', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1366, height: 768 });
await shot('shell-1024x700-graceful', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1024, height: 700 });
await shot('shell-1024x700-fullpage', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1024, height: 700, fullPage: true });
await shot('shell-1280x720-graceful', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1280, height: 720 });
await shot('shell-1280x720-fullpage', '?reduced=0&scene=decode&t=11.25&paused=1', { width: 1280, height: 720, fullPage: true });

// ---------- F-03 pause-at-start hint ----------
await shot('paused-start-input-1600x1000', '?reduced=0&scene=input&paused=1');
await shot('paused-start-prefill-1600x1000', '?reduced=0&scene=prefill&paused=1');
await shot('paused-start-prefill-1024x768', '?reduced=0&scene=prefill&paused=1', { width: 1024, height: 768 });
await shot('paused-start-decode-1024x768', '?reduced=0&scene=decode&paused=1', { width: 1024, height: 768 });
await shot('paused-at-t7.35-no-hint-1600x1000', '?reduced=0&scene=decode&t=7.35&paused=1');
await shot('paused-no-hint-via-tab-switch-1024x768', '?reduced=0&scene=decode&t=7.35&paused=1', { width: 1024, height: 768, action: async () => { await realClick('.scene-tab[data-scene="prefill"]'); await sleep(150); } });

// ---------- reduced initial ----------
await shot('reduced-initial-default-1600x1000', '', { media: 'reduce', wait: 350 });
await shot('reduced-initial-decode-1600x1000', '?reduced=1&scene=decode', { media: 'no-preference' });
await shot('reduced-initial-decode-1024x768', '?reduced=1&scene=decode', { width: 1024, height: 768 });
await shot('reduced-decode-t575-1600x1000', '?reduced=1&scene=decode&t=5.75');
await shot('reduced-output-end-1024x768', '?reduced=1&scene=output', { width: 1024, height: 768 });
await shot('reduced-t0-no-pause-hint-1600x1000', '?reduced=1&scene=decode&t=0');

// ---------- reduced opt-in interactions (real mouse / keyboard via CDP) ----------
await shot('optin-before-decode-1600x1000', '?reduced=1&scene=decode', { wait: 260 });
await shot('optin-after-decode-1600x1000', '?reduced=1&scene=decode', {
  action: async () => { await realClick('#btn-play'); await sleep(430); }
});
await shot('optin-t5-after-1600x1000', '?reduced=1&scene=decode&t=5', {
  action: async () => { await realClick('#btn-play'); await sleep(430); }
});
await shot('optin-output-replay-after-1600x1000', '?reduced=1&scene=output', {
  action: async () => { await realClick('#btn-play'); await sleep(430); }
});
await shot('optin-paused-after-1600x1000', '?reduced=1&scene=decode&t=5', {
  action: async () => { await realClick('#btn-play'); await sleep(350); await realClick('#btn-play'); await sleep(140); }
});
await shot('optin-default-before-1024x768', '', { media: 'reduce', width: 1024, height: 768, wait: 320 });
await shot('optin-default-after-1024x768', '', { media: 'reduce', width: 1024, height: 768, action: async () => { await realClick('#btn-play'); await sleep(500); } });
await shot('optin-focus-before-1600x1000', '?reduced=1&scene=decode', {
  action: async () => { await pressTab(8); await sleep(120); }
});
await shot('optin-focus-after-space-1600x1000', '?reduced=1&scene=decode', {
  action: async () => { await pressTab(8); await sleep(80); await pressSpace(); await sleep(430); }
});

// ---------- media query switch while playing ----------
await shot('media-reduce-while-playing-1600x1000', '?paused=0', {
  media: 'no-preference',
  action: async () => { await sleep(500); await setMedia('reduce'); await sleep(280); }
});

// ---------- F-01 autoplay evidence ----------
await shot('f01-default-autoplay-1600x1000', '', { media: 'no-preference', action: async () => { await sleep(1250); }, wait: 80 });
await shot('f01-first-click-paused-1600x1000', '', {
  media: 'no-preference',
  action: async () => { await sleep(1100); await realClick('#btn-play'); await sleep(160); }
});
await shot('f01-prefill-paused0-1600x1000', '?reduced=0&scene=prefill&paused=0', { action: async () => { await sleep(1000); }, wait: 60 });
await shot('f01-decode-to-output-1600x1000', '?reduced=0&scene=decode&t=23.8&paused=0', { action: async () => { await sleep(1000); }, wait: 60 });
await shot('f01-reduced0-autoplay-1600x1000', '?reduced=0', { action: async () => { await sleep(1300); }, wait: 60 });

fs.writeFileSync(path.join(QA_DIR, 'shots-manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), count: shots.length, shots }, null, 2));
console.log('\nTOTAL SHOTS ' + shots.length);
ws.close(); child.kill();
process.exit(0);
