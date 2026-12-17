// 动态场景浏览器验收：自定义 7 token / 橘猫预设在 decode / 1-token 边界。
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://127.0.0.1:5180/';
const PORT = 9414;
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-animation-game-integration', 'qa');
const UDD = path.join(os.tmpdir(), 'edge-llm-anim-dyn-' + Date.now());
const screenshotNames = [];
fs.mkdirSync(QA_DIR, { recursive: true });
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });

async function getTarget() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await sleep(200);
  }
  throw new Error('Edge CDP target not found');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
const events = { consoleErrors: [], exceptions: [], logErrors: [], requests: [] };
ws.addEventListener('message', (evt) => {
  const msg = JSON.parse(evt.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') events.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    events.exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') events.logErrors.push(msg.params.entry.text);
  if (msg.method === 'Network.requestWillBeSent') events.requests.push(msg.params.request.url);
});
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
  return r.result.value;
}
async function waitFor(expression, timeout = 8000, label = expression) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await ev(expression)) return true; } catch {}
    await sleep(60);
  }
  throw new Error('waitFor timeout: ' + label);
}
async function realClick(selector) {
  const info = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, disabled: !!el.disabled }; })()`);
  if (!info) throw new Error('click target missing: ' + selector);
  if (info.w === 0 || info.h === 0) throw new Error('zero-size click target: ' + selector);
  await sleep(50);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(130);
  return info;
}
async function setInputValue(selector, value) {
  const res = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  if (!res) throw new Error('input missing: ' + selector);
  await sleep(100);
}
async function shot(name, fullPage = false) {
  if (!fullPage) {
    await ev('window.scrollTo(0, 0)');
    await sleep(80);
  }
  const params = { format: 'png', fromSurface: true };
  if (fullPage) {
    const lm = await send('Page.getLayoutMetrics');
    const cs = lm.cssContentSize || lm.contentSize;
    params.captureBeyondViewport = true;
    params.clip = { x: 0, y: 0, width: Math.round(cs.width), height: Math.round(cs.height), scale: 1 };
  }
  const res = await send('Page.captureScreenshot', params);
  fs.writeFileSync(path.join(QA_DIR, name + '.png'), Buffer.from(res.data, 'base64'));
  screenshotNames.push(name + '.png');
  console.log('SHOT ' + name);
}
const rootState = () => ev(`(() => { const root = document.querySelector('[data-testid="llm-anim"]'); const summary = document.querySelector('[data-testid="llm-anim-summary"]'); const play = document.querySelector('.llm-anim__play'); const speed = document.querySelector('.llm-anim__controls button[aria-label^="播放速度"]'); return { sceneId: root && root.getAttribute('data-scene-id'), t: root && root.getAttribute('data-t'), playing: root && root.getAttribute('data-playing'), speed: root && root.getAttribute('data-speed'), playing2: play && play.textContent.trim(), summary: summary && summary.textContent.trim(), speedAria: speed && speed.getAttribute('aria-label') }; })()`);
async function ensurePaused() {
  const st = await rootState();
  if (st.playing === 'true') {
    await realClick('.llm-anim__play');
    await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing') === 'false'`, 3000, 'pause');
  }
}
async function setSpeed2() {
  for (let i = 0; i < 5; i += 1) {
    if ((await rootState()).speed === '2') return;
    await realClick('.llm-anim__controls button[aria-label^="播放速度"]');
  }
  throw new Error('speed 2 failed');
}
async function playFor(sceneId, waitMs, speed2 = true) {
  await ensurePaused();
  await realClick(`.llm-anim__scene-tab[data-scene="${sceneId}"]`);
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-scene-id') === ${JSON.stringify(sceneId)}`, 3000, 'scene ' + sceneId);
  if (speed2) await setSpeed2();
  await realClick('.llm-anim__play');
  await sleep(waitMs);
  await ensurePaused();
  const st = await rootState();
  console.log(`STATE ${sceneId} t=${st.t} speed=${st.speed}`);
  return st;
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('llm-agent-sim/intro-seen', '1'); } catch (e) {}" });
const results = { states: {}, consoleErrors: [], exceptions: [], logErrors: [], externalRequests: [] };
try {
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await send('Page.navigate', { url: BASE });
  await sleep(300);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 10000, 'title');
  await realClick('[data-testid="open-llm-animation"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]') !== null`, 5000, 'anim');
  await sleep(500);

  // 自定义文案（7 token 回答）
  await realClick('[data-testid="llm-anim-edit-toggle"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor');
  await setInputValue('[data-testid="llm-anim-prompt-input"]', '请描述图片的主要内容');
  await setInputValue('[data-testid="llm-anim-answer-input"]', '一只橘猫趴在窗台上。');
  await realClick('[data-testid="llm-anim-apply"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 3000, 'editor closed');
  await sleep(500);

  const tok = await playFor('tokenize', 5600, true);
  results.states.tokenize = tok;
  await shot('24-dynamic-tokenize-1600x1000');
  const vis = await playFor('vision', 6500, true);
  results.states.vision = vis;
  await shot('25-dynamic-vision-1600x1000');
  const fus = await playFor('fuse', 5000, true);
  results.states.fuse = fus;
  await shot('26-dynamic-fuse-1600x1000');
  const pre = await playFor('prefill', 3200, true);
  results.states.prefill = pre;
  await shot('27-dynamic-prefill-1600x1000');

  // 橘猫预设解码（N=28，M=12）
  await ensurePaused();
  await realClick('[data-testid="llm-anim-preset-cat"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]').textContent.includes('窗台上的橘猫')`, 4000, 'cat');
  await sleep(700);
  const catDec = await playFor('decode', 5600, true);
  results.states.catDecode = catDec;
  await shot('28-cat-decode-1600x1000');

  // 1-token 边界：图 / 猫
  await ensurePaused();
  await realClick('[data-testid="llm-anim-edit-toggle"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor2');
  await setInputValue('[data-testid="llm-anim-prompt-input"]', '图');
  await setInputValue('[data-testid="llm-anim-answer-input"]', '猫');
  await realClick('[data-testid="llm-anim-apply"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 3000, 'editor2 closed');
  await sleep(500);
  // 1-token：speed=1 等待到 decode 终态（duration 4.75s, terminalFrom 3.25s）
  await ensurePaused();
  await realClick('.llm-anim__scene-tab[data-scene="decode"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-scene-id') === 'decode'`, 3000, 'decode');
  await realClick('.llm-anim__play');
  await sleep(3400);
  await ensurePaused();
  const oneDec = await rootState();
  results.states.oneTokenDecode = oneDec;
  await shot('29-1token-decode-terminal-1600x1000');
  console.log(`STATE oneTokenDecode t=${oneDec.t} summary=${oneDec.summary}`);
  // 1-token 输出末态
  const oneOut = await playFor('output', 7200, true);
  results.states.oneTokenOutput = oneOut;
  await shot('30-1token-output-1600x1000');

  results.consoleErrors = events.consoleErrors;
  results.exceptions = events.exceptions;
  results.logErrors = events.logErrors;
  results.externalRequests = Array.from(new Set(events.requests.filter((u) => !u.startsWith('http://127.0.0.1:5180') && !u.startsWith('data:') && !u.startsWith('blob:'))));
  results.requestCount = events.requests.length;
  results.ok = events.consoleErrors.length === 0 && events.exceptions.length === 0 && results.externalRequests.length === 0;
  results.screenshots = screenshotNames;
  fs.writeFileSync(path.join(QA_DIR, 'dynamic-results.json'), JSON.stringify(results, null, 2), 'utf8');
  console.log('DYN QA DONE ok=' + results.ok + ' errors=' + events.consoleErrors.length + ' exceptions=' + events.exceptions.length + ' external=' + results.externalRequests.length);
} catch (err) {
  results.error = String(err && err.stack ? err.stack : err);
  results.consoleErrors = events.consoleErrors;
  results.exceptions = events.exceptions;
  results.logErrors = events.logErrors;
  results.externalRequests = Array.from(new Set(events.requests.filter((u) => !u.startsWith('http://127.0.0.1:5180') && !u.startsWith('data:') && !u.startsWith('blob:'))));
  results.screenshots = screenshotNames;
  fs.writeFileSync(path.join(QA_DIR, 'dynamic-results.json'), JSON.stringify(results, null, 2), 'utf8');
  await shot('98-dynamic-error').catch(() => {});
  console.error('DYN QA FAILED', results.error);
  process.exitCode = 1;
} finally {
  ws.close();
  child.kill();
}
