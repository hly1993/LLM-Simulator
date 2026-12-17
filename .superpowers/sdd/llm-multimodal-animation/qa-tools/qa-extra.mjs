// Extra QA: 1024x768 caption height stability, real mouse clicks, reduced 1024 shell layout.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa');
const fileUrl = pathToFileURL(path.join(ROOT, 'standalone', 'llm-process-animation.html')).href;
const specText = fs.readFileSync(path.join(ROOT, 'docs', 'superpowers', 'specs', '2026-12-16-llm-multimodal-animation-design.md'), 'utf8');
const specData = JSON.parse(specText.match(/### 7\.7 规范 JSON[\s\S]*?```json\s*\n([\s\S]*?)```/)[1]);
const PORT = 9395;
const UDD = path.join(os.tmpdir(), 'edge-qa-extra-' + Date.now());
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1024,768', 'about:blank'], { stdio: 'ignore' });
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
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } });
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
}
async function waitReady() { for (let i = 0; i < 100; i++) { try { if ((await evalJs('document.readyState')) === 'complete') return; } catch {} await sleep(50); } }
async function navigate(query, wait = 200) {
  const url = query === '' ? fileUrl : fileUrl + (query.startsWith('?') ? query : '?' + query);
  await send('Page.navigate', { url });
  await sleep(100);
  await waitReady();
  for (let i = 0; i < 60; i++) { try { if ((await evalJs('location.href')) === url) break; } catch {} await sleep(50); }
  await sleep(wait);
}
async function setViewport(width, height) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await sleep(150); }
async function shot(name) { const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); fs.writeFileSync(path.join(QA_DIR, name + '.png'), Buffer.from(res.data, 'base64')); }
await send('Page.enable'); await send('Runtime.enable');
const out = { generatedAt: new Date().toISOString(), checks: {} };

// 1) 1024x768 caption-bar height stability across all 39 captions
await setViewport(1024, 768);
await navigate('?reduced=0&scene=input&t=0&paused=1');
const captionHeights = {};
for (const sc of specData.scenes) {
  const heights = [];
  for (const c of sc.captions) {
    const mid = (c.from + c.to) / 2;
    await evalJs(`window.__LLM_ANIM__.goTo(${JSON.stringify(sc.id)}, ${mid}); true`);
    await sleep(30);
    const info = await evalJs(`(() => { const bar = document.querySelector('.caption-bar').getBoundingClientRect(); const cap = document.getElementById('caption-text'); const r = cap.getBoundingClientRect(); return { h: Math.round(bar.height * 10) / 10, capBottom: r.bottom, barBottom: bar.bottom, lines: Math.round(r.height / parseFloat(getComputedStyle(cap).lineHeight)), scrollW: document.documentElement.scrollWidth, innerW: innerWidth }; })()`);
    heights.push(info);
  }
  captionHeights[sc.id] = heights;
}
const allH = Object.values(captionHeights).flat().map((x) => x.h);
out.checks.caption1024 = {
  minHeight: Math.min(...allH), maxHeight: Math.max(...allH),
  perScene: Object.fromEntries(Object.entries(captionHeights).map(([k, v]) => [k, [...new Set(v.map((x) => x.h))]])),
  clipped: Object.values(captionHeights).flat().filter((x) => x.capBottom > x.barBottom + 0.5).length,
  maxScrollWidth: Math.max(...Object.values(captionHeights).flat().map((x) => x.scrollW)),
  maxLines: Math.max(...Object.values(captionHeights).flat().map((x) => x.lines))
};

// 2) real mouse click on controls + tabs at 1024x768 (after scrolling to the fold)
await navigate('?reduced=0&scene=decode&t=7.35&paused=1');
await evalJs(`document.querySelector('.controls').scrollIntoView({ block: 'center' }); true`);
await sleep(200);
const rect = await evalJs(`(() => { const r = document.getElementById('btn-next').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.top, bottom: r.bottom, innerH: innerHeight }; })()`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
await sleep(150);
const afterClick = await evalJs(`(() => { const s = window.__LLM_ANIM__.getState(); return { sceneId: s.sceneId, t: s.t, playing: s.playing, scrollY: window.scrollY }; })()`);
await evalJs(`document.querySelector('.scene-tabs').scrollIntoView({ block: 'center' }); true`);
await sleep(150);
const tabRect = await evalJs(`(() => { const r = document.querySelector('.scene-tab[data-scene="prefill"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tabRect.x, y: tabRect.y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tabRect.x, y: tabRect.y, button: 'left', clickCount: 1 });
await sleep(150);
const afterTab = await evalJs(`(() => { const s = window.__LLM_ANIM__.getState(); return { sceneId: s.sceneId, t: s.t, playing: s.playing }; })()`);
out.checks.realClick1024 = { nextButton: rect, afterNextClick: afterClick, afterPrefillTabClick: afterTab };

// 3) 1024x1000 reduced shell: hint visible, no overflow/overlap in controls
await setViewport(1024, 1000);
await navigate('?reduced=1&scene=decode');
const reducedLayout = await evalJs(`(() => {
  const q = function (s) { const r = document.querySelector(s).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
  const kids = Array.from(document.querySelectorAll('.controls > *')).map(function (el) { const r = el.getBoundingClientRect(); return { id: el.id || el.className, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), hidden: el.hidden }; });
  const overlaps = [];
  for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
    const a = kids[i], b = kids[j];
    if (a.hidden || b.hidden) continue;
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) overlaps.push(a.id + ' x ' + b.id);
  }
  return { scrollW: document.documentElement.scrollWidth, innerW: innerWidth, scrollH: document.documentElement.scrollHeight, controls: q('.controls'), kids: kids, overlaps: overlaps, hintHidden: document.getElementById('reduced-hint').hidden, playDisabled: document.getElementById('btn-play').disabled, time: document.getElementById('time-readout').textContent };
})()`);
out.checks.reduced1024 = reducedLayout;
await shot('reduced-shell-1024x1000');

// 4) 1600x1000 fold metrics + 1024x768 fold metrics (first-open visibility)
await setViewport(1600, 1000);
await navigate('?reduced=0&scene=input&t=9.6&paused=1');
const fold1600 = await evalJs(`(() => { const q = function (s) { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; }; return { innerH: innerHeight, scrollH: document.documentElement.scrollHeight, stage: q('.stage-frame'), caption: q('.caption-bar'), tabs: q('.scene-tabs'), controls: q('.controls') }; })()`);
await setViewport(1024, 768);
await navigate('?reduced=0&scene=input&t=9.6&paused=1');
const fold1024 = await evalJs(`(() => { const q = function (s) { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; }; return { innerH: innerHeight, scrollH: document.documentElement.scrollHeight, stage: q('.stage-frame'), caption: q('.caption-bar'), tabs: q('.scene-tabs'), controls: q('.controls') }; })()`);
out.checks.fold = { at1600x1000: fold1600, at1024x768: fold1024 };

fs.writeFileSync(path.join(QA_DIR, 'extra-results.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
ws.close(); child.kill();
process.exit(0);
