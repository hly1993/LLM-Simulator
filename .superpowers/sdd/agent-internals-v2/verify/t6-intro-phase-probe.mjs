/**
 * T6 审阅探针：开场相位采样（诊断 visual.mjs 的 collapse 超时）。
 *   node .superpowers/sdd/agent-internals-v2/verify/t6-intro-phase-probe.mjs
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT = '.superpowers/sdd/agent-internals-v2/logs';
const PREVIEW_PORT = 4184;
const EDGE_PORT = 9341;
mkdirSync(OUT, { recursive: true });
const profileDir = `${OUT}/.edge-t6-${Date.now()}`;
mkdirSync(profileDir, { recursive: true });

const children = [];
function track(child) { children.push(child); return child; }
async function stopAll() {
  for (const child of children.reverse()) {
    if (child.exitCode !== null) continue;
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
    await Promise.race([new Promise((r) => child.once('exit', r)), delay(1500)]);
    try { child.kill('SIGKILL'); } catch { /* ignore */ }
  }
}
async function waitHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* retry */ }
    await delay(150);
  }
  throw new Error(`timeout ${url}`);
}

class Cdp {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = []; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && this.pending.has(m.id)) { const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id); if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result); } else { for (const fn of this.listeners) fn(m); } }; }
  on(fn) { this.listeners.push(fn); }
  send(method, params = {}) { return new Promise((resolve, reject) => { const mid = ++this.id; this.pending.set(mid, { resolve, reject }); this.ws.send(JSON.stringify({ id: mid, method, params })); }); }
  async eval(expr) { const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result?.value; }
  async waitFor(expr, timeoutMs, label) { const start = Date.now(); while (Date.now() - start < timeoutMs) { try { if (await this.eval(expr)) return; } catch { /* ignore */ } await delay(80); } throw new Error(`waitFor timeout: ${label}`); }
  async navigate(url) { const loaded = new Promise((res) => this.on((m) => { if (m.method === 'Page.loadEventFired') res(); })); await this.send('Page.navigate', { url }); await Promise.race([loaded, delay(8000)]); }
  async reload() { const loaded = new Promise((res) => this.on((m) => { if (m.method === 'Page.loadEventFired') res(); })); await this.send('Page.reload', {}); await Promise.race([loaded, delay(8000)]); }
}

let preview;
let edge;
try {
  preview = track(spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
  await waitHttp(`http://127.0.0.1:${PREVIEW_PORT}/`);
  edge = track(spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',  `--remote-debugging-port=${EDGE_PORT}`, `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1280,900', 'about:blank'], { windowsHide: true, stdio: 'ignore' }));
  let version = null;
  for (let i = 0; i < 80; i += 1) { try { version = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/version`)).json(); break; } catch { await delay(200); } }
  const targets = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/list`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const page = new Cdp(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.navigate(`http://127.0.0.1:${PREVIEW_PORT}/`);
  await page.eval('localStorage.clear()');
  await page.reload();
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro fresh');
  const t0 = Date.now();
  const samples = [];
  for (let i = 0; i < 28; i += 1) {
    const phase = await page.eval(`(() => { const el = document.querySelector('[data-testid=intro-sequence]'); return el ? el.getAttribute('data-phase') : 'GONE'; })()`);
    samples.push(`${String(Date.now() - t0).padStart(5)}ms ${phase}`);
    if (phase === 'GONE') break;
    await delay(350);
  }
  console.log(samples.join('\n'));
  ws.close();
} catch (error) {
  console.log('PROBE ERROR:', error.message);
} finally {
  await stopAll();
  await delay(300);
}
