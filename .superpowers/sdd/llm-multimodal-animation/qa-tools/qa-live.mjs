// Extra QA: aria-live update discipline (per-beat, not per-frame) + media-query change listener.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa');
const fileUrl = pathToFileURL(path.join(ROOT, 'standalone', 'llm-process-animation.html')).href;
const PORT = 9397;
const UDD = path.join(os.tmpdir(), 'edge-qa-live-' + Date.now());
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
async function evalJs(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text)); return r.result.value; }
async function waitReady() { for (let i = 0; i < 100; i++) { try { if ((await evalJs('document.readyState')) === 'complete') return; } catch {} await sleep(50); } }
async function navigate(query, wait = 220) { const url = query === '' ? fileUrl : fileUrl + (query.startsWith('?') ? query : '?' + query); await send('Page.navigate', { url }); await sleep(100); await waitReady(); for (let i = 0; i < 60; i++) { try { if ((await evalJs('location.href')) === url) break; } catch {} await sleep(50); } await sleep(wait); }
async function setEmulatedMotion(value) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
  await sleep(250);
}
await send('Page.enable'); await send('Runtime.enable');
const out = { generatedAt: new Date().toISOString(), checks: {} };

// 1) aria-live / summary / title mutation discipline while playing within & across a caption beat
await navigate('?reduced=0&scene=decode&t=7.85&paused=1');
await evalJs(`(() => {
  window.__mut = { caption: 0, summary: 0, title: 0, appT: 0 };
  const mo1 = new MutationObserver(function (muts) { window.__mut.caption += muts.length; });
  mo1.observe(document.getElementById('caption-text'), { childList: true, characterData: true, subtree: true });
  const mo2 = new MutationObserver(function (muts) { window.__mut.summary += muts.length; });
  mo2.observe(document.getElementById('scene-summary'), { childList: true, characterData: true, subtree: true });
  const mo3 = new MutationObserver(function (muts) { window.__mut.title += muts.length; });
  mo3.observe(document.getElementById('scene-title'), { childList: true, characterData: true, subtree: true });
  const mo4 = new MutationObserver(function (muts) { window.__mut.appT += muts.length; });
  mo4.observe(document.getElementById('app'), { attributes: true, attributeFilter: ['data-t'] });
  window.__obs = [mo1, mo2, mo3, mo4];
  return true;
})()`);
await evalJs(`document.getElementById('btn-play').click(); true`);
await sleep(250);
const capA = await evalJs(`({ caption: document.getElementById('caption-text').textContent, mut: window.__mut, t: window.__LLM_ANIM__.getState().t })`);
await sleep(750);
const capB = await evalJs(`({ caption: document.getElementById('caption-text').textContent, mut: window.__mut, t: window.__LLM_ANIM__.getState().t })`);
await evalJs(`document.getElementById('btn-play').click(); window.__obs.forEach(function (o) { o.disconnect(); }); true`);
out.checks.mutation = {
  at250ms: { t: +capA.t.toFixed(2), caption: capA.caption.slice(0, 16), ...capA.mut },
  at1000ms: { t: +capB.t.toFixed(2), caption: capB.caption.slice(0, 16), ...capB.mut }
};

// 2) media-query change listener (URL does not specify reduced): no-preference -> reduce -> no-preference
await setEmulatedMotion('no-preference');
await navigate('?paused=1');
const m0 = await evalJs(`(() => { const s = window.__LLM_ANIM__.getState(); const b = document.getElementById('btn-play'); return { reduced: s.reduced, playing: s.playing, t: s.t, label: b.textContent, disabled: b.disabled, hintHidden: document.getElementById('reduced-hint').hidden, transition: getComputedStyle(document.querySelector('.scene-tab')).transitionDuration }; })()`);
await setEmulatedMotion('reduce');
const m1 = await evalJs(`(() => { const s = window.__LLM_ANIM__.getState(); const b = document.getElementById('btn-play'); return { reduced: s.reduced, playing: s.playing, t: s.t, label: b.textContent, disabled: b.disabled, hintHidden: document.getElementById('reduced-hint').hidden, html: document.documentElement.getAttribute('data-reduced'), transition: getComputedStyle(document.querySelector('.scene-tab')).transitionDuration }; })()`);
await evalJs(`window.__LLM_ANIM__.play(); true`);
await sleep(150);
const m2 = await evalJs(`(() => { const s = window.__LLM_ANIM__.getState(); return { reduced: s.reduced, playing: s.playing, t: s.t }; })()`);
await setEmulatedMotion('no-preference');
const m3 = await evalJs(`(() => { const s = window.__LLM_ANIM__.getState(); const b = document.getElementById('btn-play'); return { reduced: s.reduced, playing: s.playing, t: s.t, label: b.textContent, disabled: b.disabled, hintHidden: document.getElementById('reduced-hint').hidden, html: document.documentElement.getAttribute('data-reduced'), transition: getComputedStyle(document.querySelector('.scene-tab')).transitionDuration }; })()`);
out.checks.mediaQuery = { noPreference: m0, afterEmulateReduce: m1, playInReduced: m2, backToNoPreference: m3 };
await send('Emulation.setEmulatedMedia', { features: [] });

fs.writeFileSync(path.join(QA_DIR, 'live-results.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
ws.close(); child.kill();
process.exit(0);
