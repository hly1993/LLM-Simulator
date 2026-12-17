/**
 * t28 独立探针：F-25-01 reveal 提示 / SKIP / Esc / 按钮点击穿透。
 * 真实 headless Edge + preview；只启动/关闭自己拉起的进程。
 *   node .superpowers/sdd/agent-internals-v2/verify/t28-reveal-hint.mjs
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT = '.superpowers/sdd/agent-internals-v2/logs';
const PREVIEW_PORT = 4197;
const EDGE_PORT = 9346;
mkdirSync(OUT, { recursive: true });
const profileDir = `${OUT}/.edge-t28-reveal-${Date.now()}`;
mkdirSync(profileDir, { recursive: true });
const children = [];
const track = (child) => { children.push(child); return child; };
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
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      } else {
        for (const listener of this.listeners) listener(message);
      }
    };
  }
  on(fn) { this.listeners.push(fn); }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result?.value;
  }
  async waitFor(expression, timeoutMs, label) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try { if (await this.eval(expression)) return; } catch { /* ignore */ }
      await delay(100);
    }
    throw new Error(`waitFor timeout: ${label}`);
  }
  async key(key, code, vk) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await delay(200);
  }
}
const results = [];
const ck = (id, ok, detail = '') => {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}\t${id}\t${detail}`);
};

let preview;
let edge;
try {
  preview = track(spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
  await waitHttp(`http://127.0.0.1:${PREVIEW_PORT}/`);
  edge = track(spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--remote-debugging-port=' + EDGE_PORT, `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1280,900', 'about:blank'], { windowsHide: true, stdio: 'ignore' }));
  let version = null;
  for (let i = 0; i < 80; i += 1) {
    try { version = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/version`)).json(); break; } catch { await delay(200); }
  }
  if (!version) throw new Error('edge did not start');
  const targets = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/list`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const page = new Cdp(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const url = `http://127.0.0.1:${PREVIEW_PORT}/`;
  await page.send('Page.navigate', { url });
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro');
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro fresh');
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'reveal'`, 23000, 'reveal');

  const reveal = await page.eval(`(() => {
    const intro = document.querySelector('[data-testid=intro-sequence]');
    const hint = document.querySelector('[data-testid=intro-hint]');
    const btn = [...document.querySelectorAll('.title__actions button')][0];
    const r = btn.getBoundingClientRect();
    const cx = Math.round(r.x + r.width / 2); const cy = Math.round(r.y + r.height / 2);
    const top = document.elementFromPoint(cx, cy);
    return {
      phase: intro?.getAttribute('data-phase'),
      hint: hint?.textContent?.trim() ?? null,
      introPointerEvents: intro ? getComputedStyle(intro).pointerEvents : null,
      button: { x: r.x, y: r.y, w: r.width, h: r.height, text: btn.textContent.trim() },
      hitTag: top?.tagName,
      hitInsideIntro: top?.closest?.('[data-testid=intro-sequence]') !== null,
    };
  })()`);
  console.log('REVEAL', JSON.stringify(reveal));
  ck('F-25-01.revealHintNoClickAnywhere', typeof reveal.hint === 'string' && !reveal.hint.includes('点击任意处') && reveal.hint.includes('SKIP') && reveal.hint.includes('ESC'), reveal.hint);
  ck('F-25-01.revealPointerEventsNone', reveal.introPointerEvents === 'none', String(reveal.introPointerEvents));
  ck('F-25-01.revealButtonClickThrough', reveal.hitTag === 'BUTTON' && reveal.hitInsideIntro === false, JSON.stringify(reveal));
  const shot = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/t28-reveal.png`, Buffer.from(shot.data, 'base64'));

  // 真实鼠标点击按钮：应穿透并进入游戏 + 概念卡
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(reveal.button.x + reveal.button.w / 2), y: Math.round(reveal.button.y + reveal.button.h / 2), button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(reveal.button.x + reveal.button.w / 2), y: Math.round(reveal.button.y + reveal.button.h / 2), button: 'left', clickCount: 1 });
  await delay(600);
  const afterClick = await page.eval(`(() => ({ intro: document.querySelector('[data-testid=intro-sequence]') !== null, game: document.querySelector('[data-testid=agent-os-status]') !== null, concept: document.querySelector('[data-testid=concept-card]') !== null }))()`);
  ck('F-25-01.revealClickEntersGame', afterClick.game === true && afterClick.concept === true, JSON.stringify(afterClick));

  // reveal 空白点击不应结束开场（与提示一致：只有 SKIP/Esc）
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'reveal'`, 23000, 'reveal blank');
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 80, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 80, button: 'left', clickCount: 1 });
  await delay(400);
  const afterBlank = await page.eval(`document.querySelector('[data-testid=intro-sequence]') !== null`);
  ck('F-25-01.revealBlankClickDoesNotSkip', afterBlank === true, `introStillPresent=${afterBlank}`);

  // SKIP 可关闭
  await page.eval(`document.querySelector('[data-testid=intro-skip]')?.click()`);
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') === null`, 5000, 'skip closes intro');
  ck('F-25-01.skipCloses', true, 'SKIP click removed intro');

  // Esc 可关闭（早段）
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro esc');
  await page.key('Escape', 'Escape', 27);
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') === null`, 5000, 'esc closes intro');
  ck('F-25-01.escCloses', true, 'Escape removed intro');

  // SKIP 在 reveal 阶段仍可点（F-25-01 要求 SKIP 有效）
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'reveal'`, 23000, 'reveal skip');
  const skipVisible = await page.eval(`(() => { const el = document.querySelector('[data-testid=intro-skip]'); if (!el) return null; const r = el.getBoundingClientRect(); return { pointerEvents: getComputedStyle(el).pointerEvents, hit: document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)?.getAttribute?.('data-testid') }; })()`);
  ck('F-25-01.skipClickableAtReveal', skipVisible?.pointerEvents === 'auto' && skipVisible?.hit === 'intro-skip', JSON.stringify(skipVisible));
  await page.eval(`document.querySelector('[data-testid=intro-skip]')?.click()`);
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') === null`, 5000, 'reveal skip closes');
  ck('F-25-01.skipAtRevealCloses', true, 'SKIP click at reveal removed intro');
} catch (error) {
  ck('F-25-01.probe', false, `抛错: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  try { await stopAll(); } catch { /* ignore */ }
}
const failed = results.filter((r) => !r.ok);
console.log('---');
console.log(JSON.stringify({ total: results.length, failed: failed.length, failedIds: failed.map((r) => r.id) }, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
