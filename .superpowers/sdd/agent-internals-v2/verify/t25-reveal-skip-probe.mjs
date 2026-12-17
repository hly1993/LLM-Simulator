/**
 * T25 探针：F-18-01 修复后「跳过」语义。
 * 1) 开场早期（~3s）点击任意处仍应跳过；
 * 2) reveal 阶段（20–23s）点击空白处不再结束（让位给主界面），但 SKIP 按钮仍可点；
 * 3) reveal 阶段 Esc 仍可跳过。
 * 只启动/关闭自己拉起的 preview 与 Edge（端口 4194 / 9346）。
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT = '.superpowers/sdd/agent-internals-v2/logs';
const PREVIEW_PORT = 4194;
const EDGE_PORT = 9346;
mkdirSync(OUT, { recursive: true });
const profileDir = `${OUT}/.edge-t25-skip-${Date.now()}`;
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
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && this.pending.has(m.id)) { const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id); if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result); } }; }
  send(method, params = {}) { return new Promise((resolve, reject) => { const mid = ++this.id; this.pending.set(mid, { resolve, reject }); this.ws.send(JSON.stringify({ id: mid, method, params })); }); }
  async eval(expr) { const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result?.value; }
  async waitFor(expr, timeoutMs, label) { const start = Date.now(); while (Date.now() - start < timeoutMs) { try { if (await this.eval(expr)) return; } catch { /* ignore */ } await delay(100); } throw new Error(`waitFor timeout: ${label}`); }
  async click(x, y) { await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); await delay(350); }
  async key(key, code, vk) { await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await delay(250); }
}
const results = [];
const ck = (id, ok, detail = '') => { results.push({ id, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}\t${id}\t${detail}`); };
let preview; let edge;
try {
  preview = track(spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
  await waitHttp(`http://127.0.0.1:${PREVIEW_PORT}/`);
  edge = track(spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', `--remote-debugging-port=${EDGE_PORT}`, `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1280,900', 'about:blank'], { windowsHide: true, stdio: 'ignore' }));
  let version = null;
  for (let i = 0; i < 80; i += 1) { try { version = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/version`)).json(); break; } catch { await delay(200); } }
  const targets = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/list`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const page = new Cdp(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const base = `http://127.0.0.1:${PREVIEW_PORT}`;
  const freshIntro = async () => {
    await page.send('Page.navigate', { url: `${base}/` });
    await delay(600);
    await page.eval('localStorage.clear()');
    await page.send('Page.reload', {});
    await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro fresh');
  };

  // 1) 早期点击任意处跳过
  await freshIntro();
  await delay(2500);
  await page.click(1100, 700);
  const early = await page.eval(`({ intro: document.querySelector('[data-testid=intro-sequence]') !== null, title: document.querySelector('.screen--title') !== null, seen: localStorage.getItem('llm-agent-sim/intro-seen') })`);
  ck('t25.clickAnywhereSkipsEarly', early.intro === false && early.title === true && early.seen === '1', JSON.stringify(early));

  // 2) reveal 阶段：空白点击不结束，SKIP 可点
  await freshIntro();
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'reveal'`, 23000, 'reveal');
  await page.click(1100, 700);
  const afterBlank = await page.eval(`({ intro: document.querySelector('[data-testid=intro-sequence]') !== null, phase: document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') })`);
  ck('t25.revealBlankClickDoesNotSkip', afterBlank.intro === true && afterBlank.phase === 'reveal', JSON.stringify(afterBlank));
  const skip = await page.eval(`(() => { const el = document.querySelector('[data-testid=intro-skip]'); const r = el.getBoundingClientRect(); const top = document.elementFromPoint(Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)); return { x: r.x + r.width / 2, y: r.y + r.height / 2, pointerEvents: getComputedStyle(el).pointerEvents, hitSkip: top === el || el.contains(top) }; })()`);
  ck('t25.revealSkipClickable', skip.pointerEvents === 'auto' && skip.hitSkip === true, JSON.stringify(skip));
  await page.click(Math.round(skip.x), Math.round(skip.y));
  const afterSkip = await page.eval(`({ intro: document.querySelector('[data-testid=intro-sequence]') !== null, title: document.querySelector('.screen--title') !== null, seen: localStorage.getItem('llm-agent-sim/intro-seen') })`);
  ck('t25.revealSkipWorks', afterSkip.intro === false && afterSkip.title === true && afterSkip.seen === '1', JSON.stringify(afterSkip));

  // 3) reveal 阶段 Esc 仍跳过
  await freshIntro();
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'reveal'`, 23000, 'reveal2');
  await page.key('Escape', 'Escape', 27);
  await delay(400);
  const afterEsc = await page.eval(`({ intro: document.querySelector('[data-testid=intro-sequence]') !== null, title: document.querySelector('.screen--title') !== null, seen: localStorage.getItem('llm-agent-sim/intro-seen') })`);
  ck('t25.revealEscSkips', afterEsc.intro === false && afterEsc.title === true && afterEsc.seen === '1', JSON.stringify(afterEsc));

  console.log(JSON.stringify({ total: results.length, failed: results.filter((r) => !r.ok).length }, null, 2));
  ws.close();
  process.exitCode = results.every((r) => r.ok) ? 0 : 1;
} catch (error) {
  console.log('T25 SKIP PROBE ERROR:', error.message);
  process.exitCode = 1;
} finally {
  await stopAll();
  await delay(300);
}
