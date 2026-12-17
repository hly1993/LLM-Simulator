// Self-check helper for t3: screenshot a poster HTML and report layout metrics via CDP.
// Usage: node shot.mjs <htmlPath> <width> <height> <outPng> [scale=1]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [, , htmlPath, widthArg, heightArg, outPng, scaleArg] = process.argv;
const width = Number(widthArg);
const height = Number(heightArg);
const scale = Number(scaleArg || 1);
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9461;
const profile = mkdtempSync(path.join(os.tmpdir(), 'edge-poster-t3-'));
const url = pathToFileURL(path.resolve(htmlPath)).href;

const child = spawn(edge, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--hide-scrollbars',
  '--allow-file-access-from-files',
  `--window-size=${width},${height}`,
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await sleep(150);
  }
  throw new Error('no CDP page target');
}

let ws;
let msgId = 0;
const pending = new Map();
const events = [];
function send(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function main() {
  const target = await getTarget();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) {
    if (events.some((e) => e.method === 'Page.loadEventFired')) break;
    await sleep(100);
  }
  await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>true)', awaitPromise: true });
  await sleep(500);

  const expr = `(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
    const content = document.querySelector('.content');
    const poster = document.querySelector('.poster');
    const imgs = [...document.querySelectorAll('img')].map(i => ({ src: i.getAttribute('src'), nw: i.naturalWidth, nh: i.naturalHeight, box: r(i) }));
    const children = content ? [...content.children].map(c => ({ cls: c.className, tag: c.tagName, box: r(c), scrollH: c.scrollHeight })) : [];
    return JSON.stringify({
      title: document.title,
      poster: r(poster),
      content: r(content),
      contentScroll: content ? content.scrollHeight : null,
      contentClient: content ? content.clientHeight : null,
      children,
      imgs,
      bodyScroll: { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight },
      overflowX: [...document.querySelectorAll('.content *')].filter(e => !e.closest('.wait-band') && e.tagName !== 'IMG').filter(e => { const b = e.getBoundingClientRect(); return b.right > content.getBoundingClientRect().right + 1 || b.left < content.getBoundingClientRect().left - 1; }).slice(0, 12).map(e => ({ cls: e.className, tag: e.tagName, box: r(e) })),
      textOverflow: [...document.querySelectorAll('.content *')].filter(e => e.children.length === 0 && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2 && !e.closest('.wait-band')).slice(0, 12).map(e => ({ cls: e.className, tag: e.tagName, text: (e.textContent || '').trim().slice(0, 30), sw: e.scrollWidth, cw: e.clientWidth })),
    }, null, 1);
  })()`;
  const evalRes = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log(evalRes.result.value);

  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  writeFileSync(path.resolve(outPng), Buffer.from(shot.data, 'base64'));
  console.log('saved', outPng, 'scale', scale);
}

main().catch((err) => { console.error('ERR', err); process.exitCode = 1; }).finally(async () => {
  try { ws && ws.close(); } catch {}
  await sleep(200);
  try { child.kill(); } catch {}
  await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
});
