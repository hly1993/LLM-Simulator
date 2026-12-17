// Probe 2: keyboard / focus / autoplay-related behaviors via CDP real key events.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const fileUrl = pathToFileURL(path.join(process.cwd(), 'standalone', 'llm-process-animation.html')).href;
const port = 9342;
const udd = path.join(os.tmpdir(), 'edge-qa-kbd-' + Date.now());
fs.mkdirSync(udd, { recursive: true });
const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + udd, '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getTarget() {
  for (let i = 0; i < 60; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const p = list.find((t) => t.type === 'page'); if (p) return p; } catch {}
    await sleep(200);
  }
  throw new Error('no target');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0; const pending = new Map(); const events = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } else if (m.method) events.push(m); });
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
const evalJs = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails)); return r.result.value; };
const waitReady = async () => { for (let i = 0; i < 100; i++) { if ((await evalJs('document.readyState')) === 'complete') return; await sleep(50); } };
async function nav(url) { await send('Page.navigate', { url }); await waitReady(); await sleep(150); }
async function key(type, key, code, vk, modifiers = 0, extra = {}) {
  await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers, ...extra });
  if (type === 'rawKeyDown' || type === 'keyDown') await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
const state = () => evalJs(`(() => { const a = document.getElementById('app'); const s = window.__LLM_ANIM__.getState(); return { scene: s.sceneId, t: +s.t.toFixed(2), playing: s.playing, label: document.getElementById('btn-play').textContent, active: document.activeElement && (document.activeElement.id || document.activeElement.dataset.scene || document.activeElement.tagName), fv: document.activeElement ? document.activeElement.matches(':focus-visible') : null }; })()`);

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1320, deviceScaleFactor: 1, mobile: false });

// --- Space on body (paused state) ---
await nav(fileUrl + '?reduced=0&scene=decode&t=7.35&paused=1');
console.log('Space on body, before:', await state());
await key('rawKeyDown', ' ', 'Space', 32);
await sleep(500);
console.log('Space on body, after rawKeyDown+keyUp:', await state());
await key('rawKeyDown', ' ', 'Space', 32);
await sleep(200);
console.log('Space on body, second:', await state());

// --- Space on focused #btn-play: count click events ---
await nav(fileUrl + '?reduced=0&scene=decode&t=7.35&paused=1');
await evalJs(`window.__clicks = 0; document.getElementById('btn-play').addEventListener('click', () => window.__clicks++); document.getElementById('btn-play').focus(); true`);
console.log('Space on focused button, before:', await state());
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, text: ' ' });
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
await sleep(500);
console.log('Space on focused button, after keyDown(text)+keyUp:', await state(), 'clicks=', await evalJs('window.__clicks'));

// --- rawKeyDown only on focused button ---
await nav(fileUrl + '?reduced=0&scene=decode&t=7.35&paused=1');
await evalJs(`window.__clicks = 0; document.getElementById('btn-play').addEventListener('click', () => window.__clicks++); document.getElementById('btn-play').focus(); true`);
await key('rawKeyDown', ' ', 'Space', 32);
await sleep(300);
console.log('Space on focused button, after rawKeyDown+keyUp:', await state(), 'clicks=', await evalJs('window.__clicks'));

// --- ArrowRight / ArrowLeft / R with body focus ---
await evalJs('document.activeElement && document.activeElement.blur(); true');
await key('rawKeyDown', 'ArrowRight', 'ArrowRight', 39);
await sleep(100);
console.log('ArrowRight:', await state());
await key('rawKeyDown', 'ArrowLeft', 'ArrowLeft', 37);
await sleep(100);
console.log('ArrowLeft:', await state());
await evalJs('window.__LLM_ANIM__.goTo("decode", 5); document.activeElement && document.activeElement.blur(); true');
await sleep(100);
await key('rawKeyDown', 'r', 'KeyR', 82, 0, { text: 'r' });
await sleep(400);
console.log('R (replay):', await state());
// Ctrl+ArrowRight
await evalJs('window.__LLM_ANIM__.goTo("decode", 5); window.__LLM_ANIM__.pause(); document.activeElement && document.activeElement.blur(); true');
await key('rawKeyDown', 'ArrowRight', 'ArrowRight', 39, 2);
await sleep(100);
console.log('Ctrl+ArrowRight:', await state());

// --- Tab order + focus-visible ---
await nav(fileUrl + '?reduced=0&scene=decode&t=7.35&paused=1');
const order = [];
for (let i = 0; i < 14; i++) {
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  await sleep(40);
  order.push(await evalJs(`(() => { const el = document.activeElement; return { id: el.id || null, scene: (el.dataset && el.dataset.scene) || null, text: (el.textContent || '').trim().slice(0, 12), fv: el.matches(':focus-visible'), outline: getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).outlineWidth + ' ' + getComputedStyle(el).outlineColor }; })()`));
}
console.log('Tab order:', JSON.stringify(order, null, 1));

// --- reduced tab click terminal ---
await nav(fileUrl + '?reduced=1&scene=decode&t=5');
console.log('reduced decode t=5:', await state(), 'hint hidden?', await evalJs(`document.getElementById('reduced-hint').hidden`), 'btn disabled?', await evalJs(`document.getElementById('btn-play').disabled`));
await evalJs(`document.querySelector('.scene-tab[data-scene="output"]').click(); true`);
await sleep(150);
console.log('reduced after tab output click:', await state());

ws.close(); child.kill();
