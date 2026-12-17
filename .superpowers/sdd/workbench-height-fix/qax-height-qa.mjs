import fs from 'node:fs';
import path from 'node:path';

const HOST = '192.168.1.212';
const PORT = 9334;
const URL = 'file:///C:/dsh_win7_debug/site/index.html?height=1';
const outDir = path.resolve('.superpowers/sdd/workbench-height-fix');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = await (await fetch(`http://${HOST}:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (evt) => {
  const m = JSON.parse(evt.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});
await send('Page.enable');
await send('Runtime.enable');
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result?.value;
};
const snap = async (name) => {
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(shot.data, 'base64'));
};
const metrics = () => evaluate(`(() => {
  const q = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { sel, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), scrollH: e.scrollHeight, clientH: e.clientHeight, overflowY: getComputedStyle(e).overflowY, display: getComputedStyle(e).display };
  };
  const visible = [...document.querySelectorAll('[data-testid]')].filter((e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  });
  const clipped = visible.filter((e) => {
    const r = e.getBoundingClientRect();
    return r.bottom > window.innerHeight + 1 || r.top < -1 || r.right > window.innerWidth + 1 || r.left < -1;
  }).slice(0, 20).map((e) => ({ id: e.getAttribute('data-testid'), cls: e.className?.slice?.(0, 60) }));
  return {
    viewport: [window.innerWidth, window.innerHeight],
    screen: [window.screen.width, window.screen.height],
    doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    warningH: q('.viewport-warning')?.h ?? null,
    workbench: q('.workbench'),
    center: q('.wb-center'),
    stream: q('.wb-stream'),
    chat: q('.wb-stream .chat'),
    chatList: q('.wb-stream .chat__list'),
    dock: q('.wb-input-dock'),
    editor: q('.wb-editor'),
    footer: q('.wb-footer'),
    topbar: q('.wb-topbar'),
    left: q('.wb-left'),
    right: q('.wb-right'),
    bodyText: (document.body.innerText || '').slice(0, 140),
    clipped,
  };
})()`);
const summary = { meta: { startedAt: new Date().toISOString(), host: HOST, browser: 'QiAnXin 1.1.45966.52 / Chrome 102.0.5005.200' }, cases: {} };

async function runCase(name, width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL });
  await sleep(1000);
  await evaluate(`(() => { try { localStorage.setItem('llm-agent-sim/intro-seen','1'); localStorage.removeItem('llm-agent-sim/save'); } catch {} })()`);
  await send('Page.reload');
  await sleep(1000);
  await evaluate(`([...document.querySelectorAll('button')].find((b) => b.textContent.includes('进入运行时')))?.click()`);
  await sleep(1200);
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('关闭并继续')); if (b) b.click(); })()`);
  await sleep(500);
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('开始任务')); if (b && !b.disabled) b.click(); })()`);
  await sleep(700);
  await evaluate(`document.querySelector('[data-testid="brief-deploy"]')?.click()`);
  await sleep(800);
  const top = await metrics();
  await snap(`qax-${name}-playing-top.png`);
  await evaluate(`window.scrollTo(0, document.documentElement.scrollHeight)`);
  await sleep(400);
  const bottom = await evaluate(`({ scrollY: window.scrollY, maxScroll: document.documentElement.scrollHeight - window.innerHeight, docH: document.documentElement.scrollHeight })`);
  await snap(`qax-${name}-playing-bottom.png`);
  await evaluate(`window.scrollTo(0, 0)`);
  summary.cases[name] = { viewport: [width, height], top, bottom };
  console.log(`CASE ${name}`, JSON.stringify({ viewport: top.viewport, screen: top.screen, doc: top.doc, warningH: top.warningH, workbenchH: top.workbench?.h, centerH: top.center?.h, streamH: top.stream?.h, streamScroll: top.stream?.scrollH, streamClient: top.stream?.clientH, dockH: top.dock?.h, editorH: top.editor?.h, footerY: top.footer?.y, footerBottom: top.footer?.bottom, bottomScrollY: bottom.scrollY, maxScroll: bottom.maxScroll, clipped: top.clipped, body: top.bodyText.slice(0, 80) }, null, 2));
}

for (const [name, w, h] of [['1024x637', 1024, 637], ['1280x637', 1280, 637], ['1366x650', 1366, 650], ['1024x768', 1024, 768], ['1600x900', 1600, 900]]) {
  await runCase(name, w, h);
}
summary.errors = errors;
fs.writeFileSync(path.join(outDir, 'qax-height-results.json'), JSON.stringify(summary, null, 2));
ws.close();
process.exit(0);
