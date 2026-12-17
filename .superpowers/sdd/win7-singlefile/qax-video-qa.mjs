import fs from 'node:fs';
import path from 'node:path';

const HOST = '192.168.1.212';
const PORT = 9334;
const outDir = path.resolve('.superpowers/sdd/win7-singlefile');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = await (await fetch(`http://${HOST}:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
let events = { console: [], exceptions: [], logs: [], requests: [] };
ws.addEventListener('message', (evt) => {
  const m = JSON.parse(evt.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    return;
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') events.console.push(m.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    events.exceptions.push({ text: d.text, description: d.exception?.description, url: d.url });
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') events.logs.push({ text: m.params.entry.text, url: m.params.entry.url });
  if (m.method === 'Network.requestWillBeSent') events.requests.push(m.params.request.url);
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
await send('Log.enable');
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result?.value;
};
const snap = async (name) => {
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(shot.data, 'base64'));
};
const videoState = () => evaluate(`(() => {
  const root = document.querySelector('[data-testid="intro-sequence"]');
  const v = document.querySelector('[data-testid="intro-video"]');
  return {
    intro: !!root,
    media: root?.getAttribute('data-media') ?? null,
    videoPresent: !!v,
    videoSrc: v?.currentSrc || v?.src || null,
    readyState: v?.readyState ?? null,
    networkState: v?.networkState ?? null,
    paused: v?.paused ?? null,
    currentTime: v?.currentTime ?? null,
    duration: Number.isFinite(v?.duration) ? v.duration : null,
    videoWidth: v?.videoWidth ?? null,
    videoHeight: v?.videoHeight ?? null,
    error: v?.error ? { code: v.error.code, message: v.error.message } : null,
    fallbackVisible: !!document.querySelector('[data-testid="intro-fallback-scene"]'),
  };
})()`);
const resetEvents = () => { events = { console: [], exceptions: [], logs: [], requests: [] }; };
const summary = { meta: { startedAt: new Date().toISOString(), host: HOST }, phases: {} };

async function runPhase(name, url) {
  resetEvents();
  await send('Page.navigate', { url });
  await sleep(1800);
  const t1 = await videoState();
  await snap(`${name}-video.png`);
  await sleep(1800);
  const t2 = await videoState();
  const phase = { url, videoAt1800: t1, videoAt3600: t2, events: { console: events.console, exceptions: events.exceptions, logs: events.logs, requests: events.requests } };
  summary.phases[name] = phase;
  console.log(`PHASE ${name}`, JSON.stringify({ t1, t2, errors: { console: events.console.length, exceptions: events.exceptions.length, logs: events.logs.length }, requests: events.requests }, null, 2));
}

await runPhase('file', 'file:///C:/dsh_win7_debug/site/index.html?video=1');
await runPhase('http', 'http://127.0.0.1:8080/?video=1');
fs.writeFileSync(path.join(outDir, 'video-qa-results.json'), JSON.stringify(summary, null, 2));
ws.close();
process.exit(0);
