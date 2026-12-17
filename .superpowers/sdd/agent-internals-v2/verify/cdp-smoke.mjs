import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const dir = '.superpowers/sdd/agent-internals-v2/logs/edge-profile-smoke';
mkdirSync(dir, { recursive: true });
const edge = spawn(EDGE, [
  '--headless=new',
  '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',
  '--remote-debugging-port=9333',
  `--user-data-dir=${dir}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--window-size=1280,900',
  'about:blank',
], { windowsHide: true, stdio: 'ignore' });
let version = null;
for (let i = 0; i < 60; i += 1) {
  try {
    version = await (await fetch('http://127.0.0.1:9333/json/version')).json();
    break;
  } catch {
    await delay(200);
  }
}
console.log('VERSION', JSON.stringify(version && { Browser: version.Browser, webSocketDebuggerUrl: version.webSocketDebuggerUrl }));
const targets = await (await fetch('http://127.0.0.1:9333/json/list')).json();
console.log('TARGETS', targets.map((t) => ({ id: t.id, type: t.type, url: t.url, ws: t.webSocketDebuggerUrl })));
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const messageId = ++id;
  pending.set(messageId, { resolve, reject });
  ws.send(JSON.stringify({ id: messageId, method, params }));
});
await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url: 'data:text/html,<title>smoke</title><h1 id="x">hello</h1>' });
await delay(300);
const result = await send('Runtime.evaluate', { expression: 'document.getElementById("x").textContent', returnByValue: true });
console.log('EVAL', JSON.stringify(result));
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync('.superpowers/sdd/agent-internals-v2/logs/smoke.png', Buffer.from(shot.data, 'base64'));
ws.close();
edge.kill();
await delay(300);
console.log('DONE');
