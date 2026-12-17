/**
 * T6 审阅探针（真实浏览器）：按钮的 Enter/Space 激活是否被全局键盘拦截。
 * 只启动/关闭自己拉起的 preview 与 Edge（端口 4190/9342）。
 *   node .superpowers/sdd/agent-internals-v2/verify/t6-keyboard-cdp.mjs
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT = '.superpowers/sdd/agent-internals-v2/logs';
const PREVIEW_PORT = 4185;
const EDGE_PORT = 9342;
mkdirSync(OUT, { recursive: true });
const profileDir = `${OUT}/.edge-t6-kb-${Date.now()}`;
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
  async key(key, code, vk, text) { await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(text ? { text } : {}) }); await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await delay(120); }
}

let preview; let edge;
const results = [];
const ck = (id, ok, detail = '') => { results.push({ id, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}\t${id}\t${detail}`); };
try {
  if (process.env.T6_SKIP_PREVIEW !== '1') {
    preview = track(spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
    let previewLog = '';
    preview.stdout?.on('data', (chunk) => { previewLog += String(chunk); });
    preview.stderr?.on('data', (chunk) => { previewLog += String(chunk); });
    try {
      await waitHttp(`http://127.0.0.1:${PREVIEW_PORT}/`);
    } catch (error) {
      throw new Error(`${error.message} :: previewLog=${previewLog}`);
    }
  } else {
    await delay(500);
  }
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
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

  // 跳过开场并进入第 1 关
  await page.send('Page.navigate', { url: `http://127.0.0.1:${PREVIEW_PORT}/` });
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro');
  await page.eval(`localStorage.setItem('llm-agent-sim/intro-seen','1')`);
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 8000, 'title');
  await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('进入运行时'))?.click()`);
  await page.waitFor(`document.querySelector('[data-testid=claim-preview]') !== null`, 8000, 'game');
  // 概念卡可能强制打开：有「开始」就点掉
  await page.eval(`[...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === '开始')?.click()`);
  await delay(250);

  // 事件监听先注册（避免后续异常丢失）
  const exceptions = [];
  const consoleErrors = [];
  page.on((message) => {
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text ?? 'exception');
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') consoleErrors.push(message.params.entry.text);
  });

  const readDraft = () => page.eval(`document.querySelector('#composer-input')?.value ?? null`);
  const clearDraft = async () => {
    await page.eval(`(() => { const ta = document.querySelector('#composer-input'); if (!ta) return false; const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; setter.call(ta, ''); ta.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await delay(220);
  };

  // 1) 鼠标点击「采纳」为对照（点击后等 React 渲染）
  await page.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '采纳')`, 5000, 'suggestions ready');
  await page.eval(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '采纳'); if (btn) btn.click(); return Boolean(btn); })()`);
  await delay(300);
  const mouseDraft = await readDraft();
  ck('kb.controlMouseAccept', typeof mouseDraft === 'string' && mouseDraft.length > 0, JSON.stringify({ mouseDraft }));
  await clearDraft();

  // 2) 真实键盘：聚焦「采纳」→ Enter
  await page.eval(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '采纳'); if (!btn) return false; btn.focus(); return document.activeElement === btn; })()`);
  await page.key('Enter', 'Enter', 13, '\r');
  await delay(300);
  const enterDraft = await readDraft();
  ck('kb.enterActivatesAcceptButton', typeof enterDraft === 'string' && enterDraft.length > 0, JSON.stringify({ enterDraft }));
  await clearDraft();

  // 3) 工具页签：先鼠标点「工具 JSON」，聚焦 ask_user 页签 → Enter
  await page.eval(`(() => { const btn = document.querySelector('[data-testid=tab-tool]'); if (btn) btn.click(); return Boolean(btn); })()`);
  await delay(300);
  const before = await page.eval(`document.querySelector('[data-testid=tool-tab-ask_user]')?.getAttribute('aria-selected') ?? null`);
  await page.eval(`(() => { const el = document.querySelector('[data-testid=tool-tab-ask_user]'); if (el) el.focus(); return Boolean(el); })()`);
  await page.key('Enter', 'Enter', 13, '\r');
  await delay(300);
  const after = await page.eval(`document.querySelector('[data-testid=tool-tab-ask_user]')?.getAttribute('aria-selected') ?? null`);
  ck('kb.enterActivatesToolTab', before === 'false' && after === 'true', JSON.stringify({ before, after }));

  // 4) 页签按钮 Space 激活
  const spaceBefore = await page.eval(`document.querySelector('[data-testid=tool-tab-read_file]')?.getAttribute('aria-selected') ?? null`);
  await page.eval(`(() => { const el = document.querySelector('[data-testid=tool-tab-read_file]'); if (el) el.focus(); return Boolean(el); })()`);
  await page.key(' ', 'Space', 32, ' ');
  await delay(300);
  const spaceAfter = await page.eval(`document.querySelector('[data-testid=tool-tab-read_file]')?.getAttribute('aria-selected') ?? null`);
  ck('kb.spaceActivatesToolTab', spaceAfter === 'true' && spaceBefore !== 'true', JSON.stringify({ spaceBefore, spaceAfter }));

  // 4b) <summary>（schema 卡）原生 Enter/Space 展开是否也被保护
  await page.eval(`(() => { const btn = document.querySelector('[data-testid=tool-tab-ask_user]'); if (btn) btn.click(); return Boolean(btn); })()`);
  await delay(300);
  const summaryBefore = await page.eval(`document.querySelector('.tool-editor__schema')?.open ?? null`);
  await page.eval(`(() => { const el = document.querySelector('.tool-editor__schema summary'); if (el) el.focus(); return Boolean(el); })()`);
  await page.key('Enter', 'Enter', 13, '\r');
  await delay(250);
  const summaryAfter = await page.eval(`document.querySelector('.tool-editor__schema')?.open ?? null`);
  ck('kb.enterTogglesDetailsSummary', summaryBefore === false && summaryAfter === true, JSON.stringify({ summaryBefore, summaryAfter }));

  // 5) 「提交」按钮 Enter 是否打开二次确认
  await page.eval(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('提交')); if (btn) btn.focus(); return Boolean(btn); })()`);
  await page.key('Enter', 'Enter', 13, '\r');
  await delay(300);
  const submitHint = await page.eval(`document.querySelector('[data-testid=submit-hint]') !== null`);
  ck('kb.enterActivatesSubmitButton', submitHint === true, JSON.stringify({ submitHint }));

  // 6) 文本域内 Enter 仍应发送（回归对照）
  await page.eval(`(() => { const btn = document.querySelector('[data-testid=tab-speak]'); if (btn) btn.click(); return Boolean(btn); })()`);
  await delay(300);
  await page.eval(`(() => {
    const ta = document.querySelector('#composer-input');
    if (!ta) return false;
    ta.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, '灰度比例是 5%。');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await delay(250);
  await page.key('Enter', 'Enter', 13, '\r');
  await delay(400);
  const sent = await page.eval(`(() => ({ draft: document.querySelector('#composer-input')?.value ?? null, chat: document.body.textContent.includes('灰度比例是 5%。') }))()`);
  ck('kb.enterSendsInTextarea', sent?.draft === '' && sent?.chat === true, JSON.stringify(sent));

  await delay(200);
  ck('kb.noExceptions', exceptions.length === 0, JSON.stringify(exceptions));
  writeFileSync(`${OUT}/review-t6-keyboard-report.json`, JSON.stringify({ results, exceptions, consoleErrors }, null, 2));
  ws.close();
  process.exitCode = results.every((item) => item.ok) ? 0 : 1;
} catch (error) {
  console.log('PROBE ERROR:', error.message);
  process.exitCode = 1;
} finally {
  await stopAll();
  await delay(300);
}
