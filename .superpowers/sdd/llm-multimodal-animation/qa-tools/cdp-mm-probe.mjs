// Probe: prefers-reduced-motion + autoplay on a clean Edge headless launch
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const fileUrl = pathToFileURL(path.join(process.cwd(), 'standalone', 'llm-process-animation.html')).href;
const port = 9361;
const udd = path.join(os.tmpdir(), 'edge-qa-mm-' + Date.now());
fs.mkdirSync(udd, { recursive: true });
const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + port, '--user-data-dir=' + udd, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function target() { for (let i = 0; i < 60; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p; } catch {} await sleep(200); } throw new Error('no target'); }
const t = await target();
const ws = new WebSocket(t.webSocketDebuggerUrl);
let seq = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } });
await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pend.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
await send('Page.enable'); await send('Runtime.enable');
for (const [label, url] of [['about:blank', 'about:blank'], ['no-params', fileUrl], ['reduced=0', fileUrl + '?reduced=0'], ['reduced=1', fileUrl + '?reduced=1']]) {
  await send('Page.navigate', { url });
  await sleep(900);
  const info = await ev(`JSON.stringify({ mm: matchMedia('(prefers-reduced-motion: reduce)').matches, mmNoPref: matchMedia('(prefers-reduced-motion: no-preference)').matches, app: (document.getElementById('app') ? {...document.getElementById('app').dataset} : null) })`);
  console.log(label, info);
  if (label === 'no-params') {
    await sleep(1200);
    const info2 = await ev(`JSON.stringify({ app: {...document.getElementById('app').dataset}, state: window.__LLM_ANIM__.getState() })`);
    console.log('no-params +1.2s', info2);
  }
}
ws.close(); child.kill();
