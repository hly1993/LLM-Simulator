// t6 final extra QA: viewport matrix, caption stability (39 captions at 1600x1000 & 1024x768),
// real-scrollbar browser check (no --hide-scrollbars), reduced shell fit at 1024x768.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa-final');
const htmlPath = path.join(ROOT, 'standalone', 'llm-process-animation.html');
const fileUrl = pathToFileURL(htmlPath).href;
const specText = fs.readFileSync(path.join(ROOT, 'docs', 'superpowers', 'specs', '2026-12-16-llm-multimodal-animation-design.md'), 'utf8');
const specData = JSON.parse(specText.match(/### 7\.7 规范 JSON[\s\S]*?```json\s*\n([\s\S]*?)```/)[1]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeClient(port, extraArgs) {
  const udd = path.join(os.tmpdir(), 'edge-qa-final-extra-' + port + '-' + Date.now());
  fs.mkdirSync(udd, { recursive: true });
  const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + udd, '--window-size=1600,1000', ...extraArgs, 'about:blank'], { stdio: 'ignore' });
  let ws = null; let seq = 0; const pending = new Map();
  async function connect() {
    let target = null;
    for (let i = 0; i < 80 && !target; i++) {
      try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = l.find((t) => t.type === 'page'); } catch {}
      if (!target) await sleep(200);
    }
    if (!target) throw new Error('no CDP target on ' + port);
    ws = new WebSocket(target.webSocketDebuggerUrl);
    ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } });
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  }
  function send(method, params = {}) { return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); }); }
  async function ev(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text)); return r.result.value; }
  async function setViewport(width, height, dsf = 1) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile: false }); await sleep(200); }
  async function navigate(query, wait = 230) {
    const url = query === '' ? fileUrl : fileUrl + (query.startsWith('?') ? query : '?' + query);
    await send('Page.navigate', { url }); await sleep(100);
    for (let i = 0; i < 100; i++) { try { if ((await ev('document.readyState')) === 'complete' && (await ev('location.href')) === url) break; } catch {} await sleep(50); }
    await sleep(wait);
  }
  async function realClick(sel) {
    const r = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const b = el.getBoundingClientRect(); const h = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return { x: b.x + b.width / 2, y: b.y + b.height / 2, scrollY: window.scrollY, hit: h === el || el.contains(h) ? 'self' : (h ? h.tagName + '#' + h.id : null) }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    await sleep(100);
    return r;
  }
  async function close() { try { ws.close(); } catch {} child.kill(); }
  return { connect, send, ev, setViewport, navigate, realClick, close };
}

const out = { generatedAt: new Date().toISOString(), checks: {} };

// ============ client 1: with --hide-scrollbars (matches t4 harness) ============
const c1 = makeClient(9403, ['--hide-scrollbars']);
await c1.connect();
const MEASURE = `(() => {
  const q = function (s) { const r = document.querySelector(s).getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) }; };
  const btns = Array.from(document.querySelectorAll('button')).map(function (b) { const r = b.getBoundingClientRect(); return { id: b.id || (b.dataset && b.dataset.scene), left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; });
  const cap = document.getElementById('caption-text'); const cr = cap.getBoundingClientRect();
  return {
    innerW: innerWidth, innerH: innerHeight, clientW: document.documentElement.clientWidth, clientH: document.documentElement.clientHeight,
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, bodyScrollH: document.body.scrollHeight, scrollY: window.scrollY,
    app: q('#app'), stage: q('.stage-frame'), caption: q('.caption-bar'), tabs: q('.scene-tabs'), controls: q('.controls'),
    capText: { top: cr.top, bottom: cr.bottom, scrollH: cap.scrollHeight, clientH: cap.clientHeight },
    btns: btns, outBtns: btns.filter(function (b) { return b.left < -0.5 || b.top < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5; }).map(function (b) { return b.id; })
  };
})()`;
const viewports = [[1600, 1000], [1024, 768], [1600, 1320], [1920, 1080], [1366, 768], [1024, 700], [1280, 720], [1440, 900], [1600, 900]];
const matrix = [];
for (const [w, h] of viewports) {
  await c1.setViewport(w, h, 1);
  await c1.navigate('?reduced=0&scene=decode&t=11.25&paused=1');
  const m = await c1.ev(MEASURE);
  const fits = m.scrollH <= m.innerH + 0.5 && m.scrollW <= m.innerW + 0.5 && m.outBtns.length === 0;
  matrix.push({ viewport: w + 'x' + h, fits: fits, scrollW: m.scrollW, scrollH: m.scrollH, innerW: m.innerW, innerH: m.innerH, stage: m.stage, appW: m.app.width, caption: { top: m.caption.top, bottom: m.caption.bottom, height: m.caption.height }, tabs: { top: m.tabs.top, bottom: m.tabs.bottom }, controls: { top: m.controls.top, bottom: m.controls.bottom }, outBtns: m.outBtns, capClipped: m.capText.scrollH > m.capText.clientH + 1 });
}
out.checks.viewportMatrix = matrix;

// real mouse click at 1920x1080 & 1366x768 (scrollY=0) quick check
const clickMatrix = [];
for (const [w, h] of [[1920, 1080], [1366, 768], [1600, 1320]]) {
  await c1.setViewport(w, h, 1);
  await c1.navigate('?reduced=0&scene=decode&t=11.25&paused=1');
  const r = await c1.realClick('#btn-next');
  await sleep(120);
  const s = await c1.ev(`({ sceneId: window.__LLM_ANIM__.getState().sceneId, t: window.__LLM_ANIM__.getState().t, scrollY: window.scrollY, hit: '${r.hit}' })`);
  clickMatrix.push({ viewport: w + 'x' + h, click: r, after: s });
}
out.checks.realClicksOtherViewports = clickMatrix;

// caption stability: 39 captions at 1600x1000 and 1024x768
async function captionStability(w, h) {
  await c1.setViewport(w, h, 1);
  await c1.navigate('?reduced=0&scene=input&t=0&paused=1');
  const heights = {}; const all = []; let clipped = 0; let maxLines = 0; let overflow = 0; const details = [];
  for (const sc of specData.scenes) {
    heights[sc.id] = [];
    for (const c of sc.captions) {
      const mid = (c.from + c.to) / 2;
      await c1.ev(`window.__LLM_ANIM__.goTo(${JSON.stringify(sc.id)}, ${mid}); true`);
      await sleep(35);
      const info = await c1.ev(`(() => { const bar = document.querySelector('.caption-bar').getBoundingClientRect(); const cap = document.getElementById('caption-text'); const r = cap.getBoundingClientRect(); return { h: Math.round(bar.height * 10) / 10, capBottom: r.bottom, barBottom: bar.bottom, scrollH: cap.scrollHeight, clientH: cap.clientHeight, lines: Math.round(r.height / parseFloat(getComputedStyle(cap).lineHeight)), scrollW: document.documentElement.scrollWidth, scrollHdoc: document.documentElement.scrollHeight, innerW: innerWidth, innerH: innerHeight, textTop: r.top, barTop: bar.top }; })()`);
      heights[sc.id].push(info.h); all.push(info.h);
      if (info.capBottom > info.barBottom + 0.5 || info.scrollH > info.clientH + 1) clipped++;
      if (info.textTop < info.barTop - 0.5) clipped++;
      maxLines = Math.max(maxLines, info.lines);
      if (info.scrollW > info.innerW + 0.5 || info.scrollHdoc > info.innerH + 0.5) overflow++;
      details.push({ scene: sc.id, h: info.h, lines: info.lines });
    }
  }
  return { viewport: w + 'x' + h, minHeight: Math.min(...all), maxHeight: Math.max(...all), heights: Object.fromEntries(Object.entries(heights).map(([k, v]) => [k, [...new Set(v)]])), clipped, maxLines, pageOverflow: overflow, allEqual: new Set(all).size === 1 };
}
out.checks.captionStability = [await captionStability(1600, 1000), await captionStability(1024, 768)];

// reduced shell fit at 1024x768 and 1600x1000 (hint visible, buttons in viewport)
const reducedFit = [];
for (const [w, h] of [[1024, 768], [1600, 1000], [1600, 1320]]) {
  await c1.setViewport(w, h, 1);
  await c1.navigate('?reduced=1&scene=decode');
  const m = await c1.ev(MEASURE);
  const hint = await c1.ev(`(() => { const el = document.getElementById('reduced-hint'); const r = el.getBoundingClientRect(); return { hidden: el.hidden, text: el.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()`);
  reducedFit.push({ viewport: w + 'x' + h, scrollW: m.scrollW, scrollH: m.scrollH, innerW: m.innerW, innerH: m.innerH, outBtns: m.outBtns, hint: hint, controls: m.controls });
}
out.checks.reducedFit = reducedFit;

// alignment: stage/caption/tabs/controls share left/right at 1600x1000 and 1024x768
const align = [];
for (const [w, h] of [[1600, 1000], [1024, 768]]) {
  await c1.setViewport(w, h, 1);
  await c1.navigate('?reduced=0&scene=input&t=9.6&paused=1');
  const m = await c1.ev(MEASURE);
  align.push({ viewport: w + 'x' + h, stage: [m.stage.left, m.stage.right], caption: [m.caption.left, m.caption.right], tabs: [m.tabs.left, m.tabs.right], controls: [m.controls.left, m.controls.right], app: [m.app.left, m.app.right] });
}
out.checks.alignment = align;
await c1.close();

// ============ client 2: real (non-hidden) scrollbars ============
const outReal = { viewports: [] };
try {
  const c2 = makeClient(9404, []);
  await c2.connect();
  for (const [w, h] of [[1600, 1000], [1024, 768], [1600, 1320], [1366, 768]]) {
    await c2.setViewport(w, h, 1);
    await c2.navigate('?reduced=0&scene=decode&t=11.25&paused=1');
    const m = await c2.ev(MEASURE);
    let click = null;
    try { click = await c2.realClick('#btn-next'); await sleep(120); var after = await c2.ev(`({ sceneId: window.__LLM_ANIM__.getState().sceneId, scrollY: window.scrollY })`); } catch (e) { after = { error: e.message }; }
    outReal.viewports.push({ viewport: w + 'x' + h, innerW: m.innerW, innerH: m.innerH, clientW: m.clientW, clientH: m.clientH, scrollW: m.scrollW, scrollH: m.scrollH, vScrollbar: m.innerW - m.clientW, hScrollbar: m.innerH - m.clientH, outBtns: m.outBtns, fits: m.scrollH <= m.innerH + 0.5 && m.scrollW <= m.innerW + 0.5 && m.outBtns.length === 0, stage: m.stage, caption: m.caption, controls: m.controls, click: click, afterNextClick: after });
  }
  await c2.close();
} catch (e) {
  outReal.error = e.message;
}
out.checks.realScrollbars = outReal;

fs.writeFileSync(path.join(QA_DIR, 'qa-extra-results.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(0);
