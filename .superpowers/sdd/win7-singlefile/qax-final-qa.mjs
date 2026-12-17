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
let events = { console: [], exceptions: [], logs: [], requests: [], responses: [] };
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
    events.exceptions.push({ text: d.text, description: d.exception?.description, url: d.url, line: d.lineNumber });
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') events.logs.push({ text: m.params.entry.text, url: m.params.entry.url });
  if (m.method === 'Network.requestWillBeSent') events.requests.push(m.params.request.url);
  if (m.method === 'Network.responseReceived') events.responses.push({ url: m.params.response.url, status: m.params.response.status, mime: m.params.response.mimeType });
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
const resetEvents = () => { events = { console: [], exceptions: [], logs: [], requests: [], responses: [] }; };
const summary = { meta: { startedAt: new Date().toISOString(), host: HOST, browser: 'QiAnXin 1.1.45966.52 / Chrome 102.0.5005.200' }, phases: {} };

async function runPhase(name, url) {
  resetEvents();
  await send('Page.navigate', { url });
  await sleep(2200);
  const initial = await evaluate(`(() => ({
    url: location.href,
    title: document.title,
    rootChildren: document.getElementById('root')?.childElementCount,
    scripts: [...document.scripts].map((s) => ({ src: s.src, type: s.type, inlineLength: s.textContent.length })),
    links: [...document.querySelectorAll('link')].map((l) => ({ rel: l.rel, href: l.href })),
    intro: !!document.querySelector('[data-testid="intro-sequence"]'),
    titleScreen: !!document.querySelector('[data-testid="title-screen"]'),
    bodyText: (document.body?.innerText ?? '').slice(0, 180),
  }))()`);
  await snap(`${name}-intro.png`);
  const phase = { url, initial, steps: {} };

  await evaluate(`document.querySelector('[data-testid="intro-skip"]')?.click()`);
  await sleep(700);
  phase.steps.afterSkip = await evaluate(`({ title: !!document.querySelector('[data-testid="title-screen"]'), intro: !!document.querySelector('[data-testid="intro-sequence"]') })`);
  await snap(`${name}-title.png`);

  await evaluate(`([...document.querySelectorAll('button')].find((b) => b.textContent.includes('进入运行时')))?.click()`);
  await sleep(2300);
  phase.steps.afterStart = await evaluate(`({ workbench: !!document.querySelector('[data-testid="workbench"]'), title: !!document.querySelector('[data-testid="title-screen"]'), tests: [...document.querySelectorAll('[data-testid]')].slice(0, 8).map((e) => e.getAttribute('data-testid')), bodyText: (document.body?.innerText ?? '').slice(0, 160) })`);
  await snap(`${name}-workbench.png`);
  phase.events = {
    console: events.console,
    exceptions: events.exceptions,
    logErrors: events.logs,
    requests: events.requests,
    responses: events.responses,
  };
  summary.phases[name] = phase;
  console.log(`PHASE ${name}`, JSON.stringify({ initial: { title: initial.title, intro: initial.intro, titleScreen: initial.titleScreen, scripts: initial.scripts, links: initial.links }, afterSkip: phase.steps.afterSkip, afterStart: phase.steps.afterStart, errors: { console: events.console.length, exceptions: events.exceptions.length, logs: events.logs.length }, requests: events.requests, responses: events.responses }, null, 2));
}

await runPhase('file', 'file:///C:/dsh_win7_debug/site/index.html?final=1');
await runPhase('http', 'http://127.0.0.1:8080/?final=1');
fs.writeFileSync(path.join(outDir, 'qa-results.json'), JSON.stringify(summary, null, 2));
ws.close();
process.exit(0);
