/**
 * T18 探针：reveal 阶段（20–23s）透明开场层是否仍拦截主界面点击。
 *   node .superpowers/sdd/agent-internals-v2/verify/t18-reveal-hit-probe.mjs
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT = '.superpowers/sdd/agent-internals-v2/logs';
const PREVIEW_PORT = 4193;
const EDGE_PORT = 9344;
mkdirSync(OUT, { recursive: true });
const profileDir = `${OUT}/.edge-t18-reveal-${Date.now()}`;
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
}
let preview; let edge;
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
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.send('Page.navigate', { url: `http://127.0.0.1:${PREVIEW_PORT}/` });
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro');
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro fresh');
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'reveal'`, 23000, 'reveal');
  const reveal = await page.eval(`(() => {
    const intro = document.querySelector('[data-testid=intro-sequence]');
    const btn = [...document.querySelectorAll('.title__actions button')][0];
    const r = btn.getBoundingClientRect();
    const cx = Math.round(r.x + r.width / 2); const cy = Math.round(r.y + r.height / 2);
    const top = document.elementFromPoint(cx, cy);
    return {
      phase: intro?.getAttribute('data-phase'),
      introPointerEvents: intro ? getComputedStyle(intro).pointerEvents : null,
      hint: document.querySelector('[data-testid=intro-hint]')?.textContent ?? null,
      button: { x: r.x, y: r.y, w: r.width, h: r.height, text: btn.textContent.trim() },
      hitTag: top?.tagName, hitTestId: top?.getAttribute?.('data-testid'), hitInsideIntro: top?.closest?.('[data-testid=intro-sequence]') !== null,
    };
  })()`);
  console.log('REVEAL_HIT', JSON.stringify(reveal));
  // 点击按钮坐标（真实鼠标事件）→ 开场应被结束，但按钮是否被激活？
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(reveal.button.x + reveal.button.w / 2), y: Math.round(reveal.button.y + reveal.button.h / 2), button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(reveal.button.x + reveal.button.w / 2), y: Math.round(reveal.button.y + reveal.button.h / 2), button: 'left', clickCount: 1 });
  await delay(500);
  const afterClick = await page.eval(`(() => ({ intro: document.querySelector('[data-testid=intro-sequence]') !== null, title: document.querySelector('.screen--title') !== null, game: document.querySelector('[data-testid=agent-os-status]') !== null, concept: document.querySelector('[data-testid=concept-card]') !== null }))()`);
  console.log('AFTER_REVEAL_CLICK', JSON.stringify(afterClick));
  const revealOk =
    reveal.phase === 'reveal' &&
    reveal.introPointerEvents === 'none' &&
    reveal.hitInsideIntro === false &&
    typeof reveal.hint === 'string' &&
    !reveal.hint.includes('点击任意处') &&
    reveal.hint.includes('SKIP') &&
    (afterClick.game === true || afterClick.concept === true);
  console.log(`${revealOk ? 'PASS' : 'FAIL'}\treveal.clickThrough`, JSON.stringify({ reveal, afterClick }));
  if (!revealOk) process.exitCode = 1;
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') === null`, 5000, 'intro gone');
  await delay(200);
  const gone = await page.eval(
    `({ intro: document.querySelector('[data-testid=intro-sequence]') !== null, game: document.querySelector('[data-testid=agent-os-status]') !== null, concept: document.querySelector('[data-testid=concept-card]') !== null })`,
  );
  console.log('AFTER_GONE', JSON.stringify(gone));
  if (gone.intro || (gone.game !== true && gone.concept !== true)) process.exitCode = 1;
  ws.close();
} catch (error) {
  console.log('REVEAL PROBE ERROR:', error.message);
  process.exitCode = 1;
} finally {
  await stopAll();
  await delay(300);
}
