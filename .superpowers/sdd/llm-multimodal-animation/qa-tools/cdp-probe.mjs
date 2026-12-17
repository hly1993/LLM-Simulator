// QA probe: launch Edge headless + CDP, check initial autoplay behavior.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const htmlPath = path.join(ROOT, 'standalone', 'llm-process-animation.html');
const fileUrl = pathToFileURL(htmlPath).href;
const port = 9341;
const udd = path.join(os.tmpdir(), 'edge-qa-probe-' + Date.now());
fs.mkdirSync(udd, { recursive: true });

const child = spawn(EDGE, [
  '--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--remote-debugging-port=' + port, '--user-data-dir=' + udd, '--window-size=1600,1000',
  'about:blank'
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await sleep(200);
  }
  throw new Error('no CDP target');
}

const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
const events = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  } else if (msg.method) {
    events.push(msg.method);
  }
});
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
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval error: ' + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
async function waitReady() {
  for (let i = 0; i < 100; i++) {
    const rs = await evalJs('document.readyState');
    if (rs === 'complete') return;
    await sleep(50);
  }
}
async function navigate(url) {
  await send('Page.navigate', { url });
  await waitReady();
  await sleep(120);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });

// Case 1: ?reduced=0 (should auto-play per spec)
await navigate(fileUrl + '?reduced=0');
const t0 = await evalJs(`JSON.stringify({app: {...document.getElementById('app').dataset}, state: window.__LLM_ANIM__.getState(), btn: document.getElementById('btn-play').textContent, mode: document.getElementById('btn-play').dataset.mode})`);
await sleep(1500);
const t1 = await evalJs(`JSON.stringify({app: {...document.getElementById('app').dataset}, state: window.__LLM_ANIM__.getState(), btn: document.getElementById('btn-play').textContent, mode: document.getElementById('btn-play').dataset.mode})`);
console.log('CASE ?reduced=0');
console.log('  t0 =', t0);
console.log('  t+1.5s =', t1);

// Case 2: ?reduced=0&scene=prefill&paused=0 (should play)
await navigate(fileUrl + '?reduced=0&scene=prefill&paused=0');
const p0 = await evalJs(`JSON.stringify({t: document.getElementById('app').dataset.t, playing: document.getElementById('app').dataset.playing, label: document.getElementById('btn-play').textContent, mode: document.getElementById('btn-play').dataset.mode})`);
await sleep(1500);
const p1 = await evalJs(`JSON.stringify({t: document.getElementById('app').dataset.t, playing: document.getElementById('app').dataset.playing, label: document.getElementById('btn-play').textContent, mode: document.getElementById('btn-play').dataset.mode})`);
console.log('CASE ?reduced=0&scene=prefill&paused=0');
console.log('  t0 =', p0);
console.log('  t+1.5s =', p1);

// Case 3: click play after paused URL
await navigate(fileUrl + '?reduced=0&scene=decode&t=7.35&paused=1');
const c0 = await evalJs(`JSON.stringify({t: document.getElementById('app').dataset.t, playing: document.getElementById('app').dataset.playing, label: document.getElementById('btn-play').textContent})`);
await evalJs(`document.getElementById('btn-play').click(); true`);
await sleep(900);
const c1 = await evalJs(`JSON.stringify({t: document.getElementById('app').dataset.t, playing: document.getElementById('app').dataset.playing, label: document.getElementById('btn-play').textContent})`);
console.log('CASE paused + click play');
console.log('  before =', c0);
console.log('  after  =', c1);
await evalJs(`document.getElementById('btn-play').click(); true`);
await sleep(300);
const c2 = await evalJs(`JSON.stringify({t: document.getElementById('app').dataset.t, playing: document.getElementById('app').dataset.playing})`);
await sleep(500);
const c3 = await evalJs(`JSON.stringify({t: document.getElementById('app').dataset.t, playing: document.getElementById('app').dataset.playing})`);
console.log('  after pause =', c2, ' / +0.5s =', c3);

ws.close();
child.kill();
