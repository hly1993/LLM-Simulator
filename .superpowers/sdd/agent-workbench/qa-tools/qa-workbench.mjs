// Agent 工作台重构 · 真实浏览器 QA（Edge headless + CDP）
// 运行前提：Vite dev 已在 http://127.0.0.1:5183/ 提供页面（由外层脚本启动/停止）。
// 只写 .superpowers/sdd/agent-workbench/qa/ 下的 QA 产物，不修改产品代码。
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://127.0.0.1:5183/';
const CDP_PORT = 9421;
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'agent-workbench', 'qa');
const TMP_DIR = path.join(QA_DIR, 'tmp');
const SAVE_KEY = 'llm-agent-sim/save';
const SEEN_PREFIX = 'llm-agent-sim/animation-series-seen/';
const OLD_SEEN_KEY = 'llm-agent-sim/game-animation-seen';
const EP_IDS = ['attention', 'self-attention', 'transformer', 'tokens-embeddings', 'positional-encoding', 'ffn-residual-layernorm', 'kv-cache-generation'];
const ALL_LEVELS = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6'];
const NEXT_LEVEL = { 'level-1': 'level-2', 'level-2': 'level-3', 'level-3': 'level-4', 'level-4': 'level-5', 'level-5': 'level-6' };
const FIXED_AT = '2026-12-16T12:00:00.000Z';

const ONLY_ARG = process.argv.find((arg) => arg.startsWith('--only='));
const ONLY = ONLY_ARG ? ONLY_ARG.slice('--only='.length).split(',').map((s) => s.trim().toUpperCase()) : null;

fs.mkdirSync(TMP_DIR, { recursive: true });
const UPLOAD_PNG = path.join(TMP_DIR, 'qa-upload.png');
fs.writeFileSync(UPLOAD_PNG, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
const UDD = path.join(os.tmpdir(), 'edge-wb-qa-' + Date.now());
fs.mkdirSync(UDD, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ── 结果记录 ────────────────────────────────────────────────────────────────
const results = {
  meta: {
    startedAt: new Date().toISOString(),
    base: BASE,
    edge: EDGE,
    node: process.version,
    viewports: ['1600x1000', '1024x768'],
    note: '真实浏览器 QA 期间 LLM 辅助保持关闭（本机 127.0.0.1:8787 存在 live LLM 服务，避免触发真实上游调用）；无 key 回退由自动化测试覆盖。',
  },
  checks: [],
  screenshots: [],
  sections: [],
};
let currentArea = 'general';
let currentSection = null;
function section(id, title) {
  currentArea = id;
  currentSection = { id, title, startedAt: new Date().toISOString(), checks: [] };
  results.sections.push(currentSection);
  console.log('\n===== SECTION ' + id + ' ' + title + ' =====');
}
function check(id, name, pass, evidence) {
  const item = { id, area: currentArea, name, pass: Boolean(pass), evidence: evidence === undefined ? null : evidence };
  results.checks.push(item);
  if (currentSection) currentSection.checks.push(id);
  console.log((item.pass ? 'PASS' : 'FAIL') + ' ' + id + ' | ' + name + (item.pass ? '' : ' | evidence=' + JSON.stringify(evidence).slice(0, 700)));
  return item.pass;
}
const screenshotNames = [];
async function shot(name) {
  await ev('window.scrollTo(0, 0)');
  await sleep(80);
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = name + '.png';
  fs.writeFileSync(path.join(QA_DIR, file), Buffer.from(res.data, 'base64'));
  screenshotNames.push(file);
  results.screenshots.push(file);
  console.log('SHOT ' + file);
}

// ── Edge + CDP ──────────────────────────────────────────────────────────────
const child = spawn(
  EDGE,
  [
    '--headless=new',
    '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--remote-debugging-port=' + CDP_PORT,
    '--user-data-dir=' + UDD,
    '--window-size=1600,1000',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
async function getTarget() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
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
const events = { consoleErrors: [], exceptions: [], logErrors: [], warnings: [], requests: [], badResponses: [] };
const fetchPaused = [];
ws.addEventListener('message', (evt) => {
  const msg = JSON.parse(evt.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled') {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ');
    if (msg.params.type === 'error') events.consoleErrors.push(text);
    else if (msg.params.type === 'warning') events.warnings.push(text);
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    events.exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    events.logErrors.push({ text: msg.params.entry.text, url: msg.params.entry.url || null });
  }
  if (msg.method === 'Network.requestWillBeSent') events.requests.push(msg.params.request.url);
  if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
    events.badResponses.push({ status: msg.params.response.status, url: msg.params.response.url });
  }
  if (msg.method === 'Fetch.requestPaused') {
    const p = msg.params;
    fetchPaused.push({ url: p.request.url, method: p.request.method });
    const isHealth = p.request.url.endsWith('/api/health');
    const healthBody = JSON.stringify({
      ok: true, service: 'agent-internals-llm', version: '2.0.0',
      llm: { enabled: false, mode: 'fallback', model: '', baseHost: '' },
      limits: { maxInputChars: 8000, maxOutputTokens: 800, rateLimitPerMin: 40 },
      capabilities: { simulateUser: true, suggestReply: true, debrief: false },
    });
    send('Fetch.fulfillRequest', {
      requestId: p.requestId,
      responseCode: isHealth ? 200 : 503,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
      body: Buffer.from(isHealth ? healthBody : '{}').toString('base64'),
    }).catch(() => {});
  }
});
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) {
    throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
  }
  return r.result.value;
}
async function waitFor(expression, timeout = 10000, label = expression, interval = 50) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await ev(expression)) return true;
    } catch {}
    await sleep(interval);
  }
  throw new Error('waitFor timeout: ' + label);
}
async function waitGone(selector, timeout = 6000) {
  await waitFor(`document.querySelector(${JSON.stringify(selector)}) === null`, timeout, 'gone ' + selector);
}
async function setViewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(220);
}
async function setMedia(value) {
  await send('Emulation.setEmulatedMedia', value === null ? { features: [] } : { features: [{ name: 'prefers-reduced-motion', value }] });
  await sleep(150);
}
async function realClick(selector, text = null, opts = {}) {
  const { pre = 30, post = 120 } = opts;
  const info = await ev(`(() => {
    const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
    let el = ${text === null ? 'els[0]' : `els.find((e) => (e.textContent || '').includes(${JSON.stringify(text)}) && !e.disabled)`};
    if (!el && ${JSON.stringify(text)} !== null) el = els.find((e) => (e.textContent || '').includes(${JSON.stringify(text)}));
    if (!el) return { missing: true, count: els.length };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const b = el.getBoundingClientRect();
    return {
      x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height,
      vw: window.innerWidth, vh: window.innerHeight,
      text: (el.textContent || '').trim().slice(0, 80),
      disabled: !!el.disabled,
      ariaDisabled: el.getAttribute('aria-disabled'),
      testid: el.getAttribute('data-testid'),
    };
  })()`);
  if (info.missing) throw new Error('click target missing: ' + selector + (text ? ' text=' + text : '') + ' count=' + info.count);
  if (info.w === 0 || info.h === 0) throw new Error('zero-size click target: ' + selector + ' ' + JSON.stringify(info));
  if (info.x < 0 || info.y < 0 || info.x > info.vw || info.y > info.vh) {
    throw new Error('click target outside viewport: ' + selector + ' ' + JSON.stringify(info));
  }
  await sleep(pre);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(post);
  return info;
}
/** 点击直到页面可观察条件成立（真实鼠标事件；仅在条件未成立时重试，避免对切换按钮重复点击）。 */
async function clickUntil(selector, conditionExpr, opts = {}) {
  const { text = null, timeout = 2000, attempts = 3, post = 120 } = opts;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let ok = false;
    try { ok = await ev(conditionExpr); } catch (e) { ok = false; }
    if (ok) return true;
    await realClick(selector, text, { post });
    const start = Date.now();
    while (Date.now() - start < timeout) {
      await sleep(50);
      try { if (await ev(conditionExpr)) return true; } catch (e) {}
    }
  }
  return false;
}async function setReactValue(selector, value) {
  const res = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false };
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    return { ok: true, value: el.value, tag: el.tagName };
  })()`);
  if (!res.ok) throw new Error('setReactValue missing: ' + selector);
  await sleep(90);
  return res;
}
async function pressEnterOn(selector) {
  await ev(`document.querySelector(${JSON.stringify(selector)})?.focus()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await sleep(120);
}

// ── 存档 / 状态辅助 ─────────────────────────────────────────────────────────
function makeSave(opts = {}) {
  const { cleared = [], stars = 3, seenConceptCards = [], episodes = [], appSeen = false, profile = {}, prefs = {}, quickMode = false, llmAssist = false, unlockedExtra = [] } = opts;
  const best = {};
  const unlocked = new Set(['level-1', ...unlockedExtra]);
  for (const id of cleared) {
    best[id] = { total: stars * 30, stars, steps: 4, tokens: 120, at: FIXED_AT };
    unlocked.add(id);
    const next = NEXT_LEVEL[id];
    if (next) unlocked.add(next);
  }
  if (cleared.includes('level-3')) unlocked.add('sandbox');
  const save = {
    version: 3,
    savedAt: FIXED_AT,
    progress: {
      unlocked: Array.from(unlocked),
      best,
      sandbox: { best: 0, runs: 0 },
      seenIntro: true,
      seenConceptCards,
      habit: null,
      habitHistory: [],
      migratedFromV1: false,
    },
    run: null,
    prefs: { sound: false, reduceMotion: false, detailMode: false, llmAssist, quickMode, ...prefs },
    profile: { tokenWallet: 500, lastSatisfaction: null, ...profile },
  };
  return { save, episodes, appSeen };
}
async function seedSave(data) {
  await ev(`(() => {
    localStorage.clear();
    localStorage.setItem('llm-agent-sim/intro-seen', '1');
    localStorage.setItem(${JSON.stringify(SAVE_KEY)}, ${JSON.stringify(JSON.stringify(data.save))});
    ${data.episodes.map((id) => `localStorage.setItem(${JSON.stringify(SEEN_PREFIX + id)}, '1');`).join('\n    ')}
    ${data.appSeen ? `localStorage.setItem(${JSON.stringify(OLD_SEEN_KEY)}, '1');` : ''}
    return true;
  })()`);
  await send('Page.reload', { ignoreCache: true });
  await sleep(250);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 15000, 'title after seed');
  await sleep(250);
}
async function resetFresh() {
  await ev('localStorage.clear()');
  await send('Page.reload', { ignoreCache: true });
  await sleep(250);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 15000, 'title after fresh');
  await sleep(250);
}
async function readSave() {
  return await ev(`(() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch { return null; } })()`);
}
async function saveJson() {
  return await ev(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`);
}
const text = async (selector) => await ev(`document.querySelector(${JSON.stringify(selector)})?.textContent?.trim() ?? null`);
const exists = async (selector) => await ev(`!!document.querySelector(${JSON.stringify(selector)})`);

// ── 等待探针（真实计时 + 锁定态采样）───────────────────────────────────────
async function armWaitProbe() {
  await ev(`(() => {
    if (window.__qaObs) { try { window.__qaObs.disconnect(); } catch (e) {} }
    window.__qaProbe = { pendingAt: null, goneAt: null, text: null, role: null, live: null, progressClass: null, progressStyle: null, lock: null, run: null };
    const seen = () => {
      const p = document.querySelector('[data-testid="response-pending"]');
      const pr = document.querySelector('[data-testid="response-progress"]');
      if (p && window.__qaProbe.pendingAt === null) {
        window.__qaProbe.pendingAt = performance.now();
        window.__qaProbe.text = p.textContent.trim();
        window.__qaProbe.role = p.getAttribute('role');
        window.__qaProbe.live = p.getAttribute('aria-live');
        window.__qaProbe.progressClass = pr ? pr.className : null;
        window.__qaProbe.progressStyle = pr ? pr.getAttribute('style') : null;
        const cs = document.querySelector('[data-testid="composer-input"]');
        const sb = document.querySelector('[data-testid="submit-button"]');
        const ub = document.querySelector('[data-testid="undo-button"]');
        const ta = document.querySelector('[data-testid="tool-args"]');
        const ft = document.getElementById('action-tab-focus');
        const sm = document.querySelector('[data-testid="slot-mem-1"]');
        const tc = document.querySelector('[data-testid="tool-call-search_docs"]');
        window.__qaProbe.lock = {
          composerDisabled: cs ? cs.disabled : null,
          submitDisabled: sb ? sb.disabled : null,
          undoDisabled: ub ? ub.disabled : null,
          toolArgsDisabled: ta ? ta.disabled : null,
          focusTabDisabled: ft ? ft.getAttribute('aria-disabled') : null,
          slotLocked: sm ? sm.disabled : null,
          toolCallDisabled: tc ? tc.disabled : null,
        };
        let run = null;
        try { run = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})).run; } catch (e) {}
        window.__qaProbe.run = run ? { step: run.state.step, tokensSpent: run.state.resources.tokensSpent, responseActions: run.state.stats.responseActions, responseBaseSeconds: run.state.stats.responseBaseSeconds } : null;
      }
      if (!p && window.__qaProbe.pendingAt !== null && window.__qaProbe.goneAt === null) {
        window.__qaProbe.goneAt = performance.now();
      }
    };
    window.__qaObs = new MutationObserver(seen);
    window.__qaObs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled'] });
    window.__qaStart = performance.now();
    return true;
  })()`);
}
async function collectWaitProbe() {
  return await ev(`(() => {
    const p = window.__qaProbe || {};
    return {
      pendingAt: p.pendingAt ?? null,
      goneAt: p.goneAt ?? null,
      elapsedMs: p.pendingAt !== null && p.goneAt !== null ? Math.round(p.goneAt - p.pendingAt) : null,
      text: p.text ?? null,
      role: p.role ?? null,
      live: p.live ?? null,
      progressClass: p.progressClass ?? null,
      progressStyle: p.progressStyle ?? null,
      lock: p.lock ?? null,
      run: p.run ?? null,
      pendingPresent: !!document.querySelector('[data-testid="response-pending"]'),
    };
  })()`);
}
const TIMED_SELECTOR_TOOL_EXEC = '[data-testid="tool-json-editor"] .tool-editor__actions .btn--primary';
/**
 * 执行延迟动作并采集真实等待计时/锁定态。
 * onPending: 在首次看到 response-pending 时执行（截图等，不影响计时）。
 */
async function timedWaitClick(selector, opts = {}) {
  const { textMatch = null, expectedSeconds = null, timeoutMs = null, onPending = null, postClick = 10 } = opts;
  await armWaitProbe();
  const saveBefore = await readSave();
  const t0 = Date.now();
  await realClick(selector, textMatch, { pre: 20, post: postClick });
  const limit = timeoutMs ?? (expectedSeconds !== null ? expectedSeconds * 1000 + 1500 : 5000);
  let probe = await collectWaitProbe();
  let shotDone = false;
  let clickCount = 1;
  let startedAt = t0;
  while (Date.now() - startedAt < limit) {
    if (probe.pendingAt === null && !probe.pendingPresent && Date.now() - startedAt > 450 && clickCount < 2) {
      clickCount += 1;
      await armWaitProbe();
      startedAt = Date.now();
      await realClick(selector, textMatch, { pre: 20, post: postClick });
      await sleep(20);
      probe = await collectWaitProbe();
      continue;
    }
    if (!shotDone && probe.pendingAt !== null && onPending) {
      shotDone = true;
      await onPending();
    }
    if (probe.goneAt !== null) break;
    await sleep(15);
    probe = await collectWaitProbe();
  }
  await sleep(200);
  const saveAfter = await readSave();
  const result = {
    ...probe,
    expectedSeconds,
    saveBefore: saveBefore ? { step: saveBefore.run?.state.step ?? null, tokensSpent: saveBefore.run?.state.resources.tokensSpent ?? null } : null,
    saveAfter: saveAfter ? { step: saveAfter.run?.state.step ?? null, tokensSpent: saveAfter.run?.state.resources.tokensSpent ?? null } : null,
  };
  if (expectedSeconds !== null) {
    const expectedMs = expectedSeconds * 1000;
    result.expectedMs = expectedMs;
    result.timingOk = probe.elapsedMs !== null && probe.elapsedMs >= expectedMs - 200 && probe.elapsedMs <= expectedMs + 400;
  }
  return result;
}
async function immediateClickTiming(selector, opts = {}) {
  const { textMatch = null, waitFn = null } = opts;
  await armWaitProbe();
  const saveBefore = await readSave();
  const t0 = Date.now();
  await realClick(selector, textMatch, { pre: 20, post: 10 });
  let elapsed = null;
  if (waitFn) {
    for (let i = 0; i < 120; i += 1) {
      const ok = await waitFn();
      if (ok) { elapsed = Date.now() - t0; break; }
      await sleep(10);
    }
  } else {
    await sleep(120);
    elapsed = Date.now() - t0;
  }
  const probe = await collectWaitProbe();
  return { elapsedMs: elapsed, pendingSeen: probe.pendingAt !== null, pendingText: probe.text, saveBefore, saveAfter: await readSave() };
}
async function waitRunStepAtLeast(step, timeout = 3000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    last = await readSave();
    if (last?.run && last.run.state.step >= step) return last;
    await sleep(30);
  }
  return last;
}
async function waitRunTokenSpent(minTokens, timeout = 3000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    last = await readSave();
    if (last?.run && last.run.state.resources.tokensSpent >= minTokens) return last;
    await sleep(30);
  }
  return last;
}

// ── 页面/布局/结果辅助 ──────────────────────────────────────────────────────
async function layoutInfo() {
  return await ev(`(() => {
    const q = (s) => document.querySelector(s);
    const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) }; };
    const wb = q('[data-testid="workbench"]');
    const left = q('[data-testid="workbench-left"]');
    const center = q('[data-testid="workbench-center"]');
    const right = q('[data-testid="tools-panel"]');
    const footer = q('[data-testid="attribute-bar"]');
    const footerEl = q('[data-testid="footer"]');
    const deck = q('[data-testid="action-deck"]');
    const warn = q('[data-testid="viewport-warning"]');
    return {
      vw: innerWidth, vh: innerHeight,
      docScrollW: document.documentElement.scrollWidth, bodyScrollW: document.body.scrollWidth,
      mainCount: document.querySelectorAll('main').length,
      asideCount: document.querySelectorAll('aside').length,
      centerTag: center ? center.tagName : null,
      leftTag: left ? left.tagName : null, rightTag: right ? right.tagName : null,
      leftLabel: left ? left.getAttribute('aria-label') : null,
      rightLabel: right ? right.getAttribute('aria-label') : null,
      footerLabel: footerEl ? footerEl.getAttribute('aria-label') : null,
      left: rect(left), center: rect(center), right: rect(right), footer: rect(footer), deck: rect(deck),
      filesPanel: !!q('[data-testid="files-panel"]'), slotBay: !!q('[data-testid="slot-bay"]'),
      attrBar: !!q('[data-testid="attribute-bar"]'),
      warningDisplay: warn ? getComputedStyle(warn).display : null,
      phase: wb ? wb.getAttribute('data-phase') : null,
      capability: q('[data-testid="capability-label"]') ? q('[data-testid="capability-label"]').textContent.trim() : null,
      modeLabel: q('[data-testid="mode-label"]') ? q('[data-testid="mode-label"]').textContent.trim() : null,
      topbar: !!q('[data-testid="workbench-topbar"]'),
      filesText: q('[data-testid="files-panel"]') ? q('[data-testid="files-panel"]').textContent : '',
      bodyText: document.body.innerText,
    };
  })()`);
}
function layoutOk(info, { expectDeck = false } = {}) {
  const within = info.docScrollW <= info.vw && info.bodyScrollW <= info.vw;
  const landmarks = info.mainCount === 1 && info.asideCount === 2 && info.centerTag === 'MAIN' && info.leftTag === 'ASIDE' && info.rightTag === 'ASIDE' && info.footerLabel === '属性';
  const cols = info.left && info.center && info.right && info.left.x >= 0 && info.left.w > 0 && info.center.w > 0 && info.right.w > 0 &&
    info.left.right <= info.center.x + 2 && info.center.right <= info.right.x + 2 && info.right.right <= info.vw + 1;
  const foot = info.footer && info.footer.w >= info.vw * 0.9 && info.footer.bottom <= info.vh + 1 && info.footer.x >= 0 && info.footer.h > 0;
  const deckOk = expectDeck ? info.deck && info.deck.w > 0 && info.deck.x >= 0 && info.deck.right <= info.vw + 1 : true;
  return { within, landmarks, cols, foot, deckOk, ok: within && landmarks && cols && foot && deckOk && info.filesPanel && info.slotBay && info.attrBar && info.warningDisplay === 'none' };
}
async function readResult() {
  return await ev(`(() => {
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    const t = (id) => q(id)?.textContent?.trim() ?? null;
    return {
      overlay: !!q('mission-debrief'),
      stamp: t('mission-stamp'),
      total: t('result-total'),
      stars: q('result-stars')?.getAttribute('aria-label') ?? null,
      capability: t('result-capability'),
      tabResultSelected: document.getElementById('result-tab-result')?.getAttribute('aria-selected') ?? null,
      settlement: !!q('result-settlement'),
      outcome: q('result-settlement')?.getAttribute('data-outcome') ?? null,
      status: t('result-settlement-status'),
      satisfaction: t('result-satisfaction'),
      sat: {
        success: t('sat-success'), steps: t('sat-steps'), latency: t('sat-latency'), intelligence: t('sat-intelligence'), quality: t('sat-quality'),
        inputs: q('satisfaction-breakdown')?.querySelector('.satisfaction-breakdown__inputs')?.textContent?.trim() ?? null,
      },
      tokensSpent: t('result-tokens-spent'), suggestedBudget: t('result-suggested-budget'),
      leftover: t('result-leftover'), recharge: t('result-recharge'), nextWallet: t('result-next-wallet'), walletBalance: t('result-wallet-balance'),
      growth: t('result-growth'), debrief: !!q('debrief'), habitCommit: !!q('habit-commit'),
      buttons: Array.from(document.querySelectorAll('[data-testid="mission-debrief"] .overlay__actions button')).map((b) => b.textContent.trim()),
      objectives: Object.fromEntries(Array.from(document.querySelectorAll('[data-testid^="result-objective-"]')).map((li) => [li.getAttribute('data-testid'), li.getAttribute('data-passed')])),
      bodyText: document.querySelector('[data-testid="mission-debrief"]')?.innerText ?? '',
    };
  })()`);
}
async function submitAndWait() {
  await clickUntil('[data-testid="submit-button"]', `!!document.querySelector('[data-testid="confirm-submit"]')`, { timeout: 1200, post: 100 });
  const hint = await text('[data-testid="submit-hint"]');
  await clickUntil('[data-testid="confirm-submit"]', `!!document.querySelector('[data-testid="mission-debrief"]')`, { timeout: 2000, post: 120 });
  await waitFor(`!!document.querySelector('[data-testid="mission-debrief"]')`, 6000, 'result overlay');
  await sleep(500);
  return hint;
}
async function ensureResultTab() {
  const has = await exists('[data-testid="result-settlement"]');
  if (!has) {
    await clickUntil('#result-tab-result', `!!document.querySelector('[data-testid="result-settlement"]')`, { timeout: 1500, post: 120 });
    await waitFor(`!!document.querySelector('[data-testid="result-settlement"]')`, 3000, 'result settlement tab');
    await sleep(150);
  }
}
async function clickOverlayAction(label) {
  await realClick('[data-testid="mission-debrief"] .overlay__actions button', label);
  await sleep(250);
  if (await exists('[data-testid="mission-debrief"]')) {
    await realClick('[data-testid="mission-debrief"] .overlay__actions button', label);
    await sleep(300);
  }
}
async function exitToLevels() {
  await clickUntil('[data-testid="exit-button"]', `document.querySelector('[data-testid="level-select"]') !== null`, { timeout: 1500, post: 100 });
  await sleep(200);
}
async function dismissAnyAutoOverlays() {
  let closedAnim = false;
  let closedConcept = false;
  if (await exists('[data-testid="game-animation-modal"]')) {
    await realClick('[data-testid="game-animation-close"]');
    await waitGone('[data-testid="game-animation-modal"]', 5000);
    closedAnim = true;
    await sleep(200);
  }
  if (await exists('[data-testid="concept-card"]')) {
    await realClick('[data-testid="brief-deploy"]');
    await waitGone('[data-testid="concept-card"]', 5000);
    closedConcept = true;
    await sleep(200);
  }
  return { closedAnim, closedConcept };
}
async function chooseLevelFromTitle(nodeId) {
  const okLevels = await clickUntil('.title__actions button', `document.querySelector('[data-testid="level-select"]') !== null`, { text: '选择关卡', timeout: 2000 });
  if (!okLevels) throw new Error('level select did not open');
  await sleep(180);
  const okLevel = await clickUntil(`[data-node="${nodeId}"]`, `document.querySelector('[data-testid="workbench"]') !== null`, { timeout: 2000 });
  if (!okLevel) throw new Error('workbench did not open for ' + nodeId);
  await sleep(260);
}
async function waitPhase(phase, timeout = 6000) {
  await waitFor(`document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase') === ${JSON.stringify(phase)}`, timeout, 'phase ' + phase);
  await sleep(180);
}
async function setMount(id, want) {
  await clickUntil(`[data-testid="mount-toggle-${id}"]`, `document.querySelector('[data-testid="mount-toggle-${id}"]')?.checked === ${want}`, { timeout: 900, post: 80 });
  await sleep(60);
}
async function mountTools(ids) {
  for (const id of ids) {
    await setMount(id, true);
  }
}
async function switchActionTab(kind) {
  await clickUntil(`#action-tab-${kind}`, `document.getElementById('action-tab-${kind}')?.getAttribute('aria-selected') === 'true'`, { timeout: 900, post: 100 });
  await sleep(100);
}
async function switchToolTab(id) {
  await clickUntil(`[data-testid="tool-tab-${id}"]`, `document.querySelector('[data-testid="tool-tab-${id}"]')?.getAttribute('aria-selected') === 'true'`, { timeout: 900, post: 100 });
  await sleep(80);
}
async function callToolFromPanel(id) {
  await clickUntil(`[data-testid="tool-call-${id}"]`, `document.querySelector('[data-testid="tool-tab-${id}"]')?.getAttribute('aria-selected') === 'true'`, { timeout: 1200, post: 120 });
  await sleep(100);
}
async function startMission() {
  const ok = await clickUntil('[data-testid="start-mission"]', `document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase') === 'playing'`, { timeout: 1500, post: 120 });
  if (!ok) throw new Error('start-mission did not enter playing');
  await sleep(200);
}
function speakCostFor(textValue) {
  return 10 + Math.ceil(textValue.length * 0.5);
}
function approx(actual, expected, tol = 1e-6) {
  return typeof actual === 'number' && Math.abs(actual - expected) <= tol;
}

// ── 场景 A：新档 → 准备/挂载 → 首次合格通关立即结算 → 练习/重试/解锁/重置 ─────
async function scenarioA() {
  section('A', '新档主线 L1：准备/挂载、真实等待、首次合格立即结算、智力/重置、1024 布局');
  await resetFresh();
  const t0 = await ev(`(() => ({
    title: !!document.querySelector('[data-testid="title-screen"]'),
    summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim(),
    capability: document.querySelector('[data-testid="title-capability"]')?.textContent?.trim(),
    toggles: Array.from(document.querySelectorAll('.title__toggles .btn--tiny')).map((b) => b.textContent.trim()),
  }))()`);
  check('A01', '新档标题页：Token 500/智力 0/上次满意度 —，能力测试标签正确', t0.title && t0.summary === 'Token 余额 500 · 智力 0 · 上次满意度 —' && t0.capability === '能力测试：幻觉抑制 / 接地', t0);
  await shot('01-title-1600x1000');
  const llmToggledOff = await clickUntil('.title__toggles .btn--tiny', `Array.from(document.querySelectorAll('.title__toggles .btn--tiny')).some((b) => (b.textContent || '').includes('LLM 辅助：关（纯离线）')) && (() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})).prefs.llmAssist === false; } catch (e) { return false; } })()`, { text: 'LLM 辅助', timeout: 1500 });
  if (!llmToggledOff) throw new Error('LLM assist toggle did not turn off');
  await sleep(80);
  const llmOff = await ev(`({ text: Array.from(document.querySelectorAll('.title__toggles .btn--tiny')).find((b) => b.textContent.includes('LLM 辅助'))?.textContent.trim(), save: (() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) { return null; } })() })`);
  check('A02', 'LLM 辅助切换为关（纯离线），prefs.llmAssist=false 写入存档', llmOff.text === 'LLM 辅助：关（纯离线）' && llmOff.save?.prefs?.llmAssist === false, { text: llmOff.text, prefs: llmOff.save?.prefs });

  await clickUntil('.title__actions .btn--primary', `document.querySelector('[data-testid="workbench"]') !== null`, { text: '进入运行时', timeout: 2000 });
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 8000, 'workbench after start');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 5000, 'auto animation modal');
  await sleep(400);
  const auto = await ev(`(() => {
    const wb = document.querySelector('[data-testid="workbench"]');
    const modal = document.querySelector('[data-testid="game-animation-modal"]');
    const root = modal ? modal.querySelector('[data-testid="llm-anim"]') : null;
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    return {
      phase: wb ? wb.getAttribute('data-phase') : null,
      modal: !!modal, concept: !!document.querySelector('[data-testid="concept-card"]'),
      animKind: root ? root.getAttribute('data-anim-kind') : null,
      episodeId: root ? root.getAttribute('data-episode-id') : null,
      current: modal ? (modal.querySelector('[data-testid="game-animation-current"]')?.textContent?.trim() ?? null) : null,
      chipCount: modal ? modal.querySelectorAll('[data-testid^="game-animation-episode-"]').length : 0,
      intel: document.querySelector('[data-testid="prep-intelligence"]')?.textContent?.trim() ?? null,
      run: save ? save.run : null, profile: save ? save.profile : null,
      seenEp1: localStorage.getItem(${JSON.stringify(SEEN_PREFIX + 'attention')}),
      seenConceptCards: save ? save.progress.seenConceptCards : null,
    };
  })()`);
  check('A03', '进入主线先进入准备阶段并自动弹出第 1 集概念动画浮层（概念卡排队不叠加）', auto.phase === 'prep' && auto.modal && !auto.concept && auto.animKind === 'concept' && auto.episodeId === 'attention' && auto.chipCount === 7 && (auto.current || '').includes('注意力'), auto);
  check('A04', '浮层打开期间不写已看、不刷新智力、不写 run/不改 profile', auto.intel === '智力 0/13' && auto.seenEp1 === null && auto.run === null && auto.profile?.tokenWallet === 500 && auto.profile?.lastSatisfaction === null, { intel: auto.intel, seenEp1: auto.seenEp1, run: auto.run, profile: auto.profile });
  await shot('02-auto-animation-1600x1000');

  await realClick('[data-testid="game-animation-close"]');
  await waitGone('[data-testid="game-animation-modal"]', 5000);
  await waitFor(`document.querySelector('[data-testid="concept-card"]') !== null`, 5000, 'queued concept card appears');
  await sleep(300);
  const afterAnim = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    return {
      concept: !!document.querySelector('[data-testid="concept-card"]'),
      seenEp1: localStorage.getItem(${JSON.stringify(SEEN_PREFIX + 'attention')}),
      intel: document.querySelector('[data-testid="prep-intelligence"]')?.textContent?.trim() ?? null,
      attrIntel: document.querySelector('[data-testid="player-intelligence"]')?.textContent?.trim() ?? null,
      run: save ? save.run : null,
      seenConceptCards: save ? save.progress.seenConceptCards : null,
    };
  })()`);
  check('A05', '关闭动画浮层才写第 1 集已看：智力刷新为 1，排队的概念卡随后出现，run 仍为空', afterAnim.concept && afterAnim.seenEp1 === '1' && afterAnim.intel === '智力 1/13' && afterAnim.attrIntel === '智力 1/13' && afterAnim.run === null && !(afterAnim.seenConceptCards || []).includes('level-1'), afterAnim);
  await shot('03-concept-card-1600x1000');

  await realClick('[data-testid="brief-deploy"]');
  await waitGone('[data-testid="concept-card"]', 5000);
  await sleep(300);
  const prep = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const t = (id) => document.querySelector('[data-testid="' + id + '"]')?.textContent?.trim() ?? null;
    const files = Array.from(document.querySelectorAll('[data-testid^="file-card-"]')).map((el) => ({ id: el.getAttribute('data-testid'), status: el.getAttribute('data-status'), text: el.textContent.trim() }));
    const buttons = Array.from(document.querySelectorAll('[data-testid^="file-action-"], [data-testid^="file-read-"]')).map((el) => ({ id: el.getAttribute('data-testid'), disabled: el.disabled, title: el.getAttribute('title') }));
    return {
      phase: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase'),
      intel: t('prep-intelligence'), attrIntel: t('player-intelligence'), speed: t('player-speed'), token: t('player-token'),
      lastSat: t('player-last-satisfaction'), context: t('context-usage'),
      prepToken: t('prep-token-start'), prepSpeed: t('prep-speed'), capacity: t('prep-capacity'),
      seenConceptCards: save ? save.progress.seenConceptCards : null, run: save ? save.run : null, profile: save ? save.profile : null,
      files, buttons,
      filesPanelText: document.querySelector('[data-testid="files-panel"]')?.textContent ?? '',
      bodyText: document.body.innerText,
      prepBrief: !!document.querySelector('[data-testid="prep-brief"]'),
    };
  })()`);
  check('A06', '关闭概念卡：写 seenConceptCards、智力 2/13，准备阶段不写 run、profile 保持初始', prep.phase === 'prep' && prep.intel === '智力 2/13' && prep.attrIntel === '智力 2/13' && (prep.seenConceptCards || []).includes('level-1') && prep.run === null && prep.profile?.tokenWallet === 500 && prep.profile?.lastSatisfaction === null, { intel: prep.intel, cards: prep.seenConceptCards, profile: prep.profile, run: prep.run });
  check('A07', '准备阶段属性区/起始 Token：上下文 4/10、1.0x、Token 500/上限 500/建议 160、上次满意度 —', prep.context === '上下文 4/10' && prep.speed === '推理速度 1.0x' && prep.token === 'Token 余额 500 · 本关可用 500（上限 500 · 建议 160）' && prep.lastSat === '上次满意度 —' && prep.prepToken === '起始 Token 500（钱包余额；钱包 500）' && prep.prepSpeed === '推理速度 1.0x' && prep.capacity === '已选 0 件 / 动态容量 10 格 · 剩余 6 格', { context: prep.context, speed: prep.speed, token: prep.token, lastSat: prep.lastSat, prepToken: prep.prepToken, prepSpeed: prep.prepSpeed, capacity: prep.capacity });
  check('A08', '准备阶段文件卡 l1-policy/l1-mem 未读、动作禁用并给出原因、未读正文不在 DOM、简报默认展开', prep.files.length === 2 && prep.files.every((f) => f.status === 'unread') && prep.buttons.length === 2 && prep.buttons.every((b) => b.disabled && b.title === '准备阶段不可聚焦') && !prep.bodyText.includes('具体记不清了') && !prep.bodyText.includes('灰度与负责人信息在正文里') && !prep.filesPanelText.includes('具体记不清了') && prep.prepBrief, { files: prep.files.map((f) => ({ id: f.id, status: f.status })), buttons: prep.buttons, prepBrief: prep.prepBrief });

  const prepLayout = await layoutInfo();
  const prepLayoutRes = layoutOk(prepLayout, { expectDeck: false });
  check('A09', '1600×1000 准备阶段布局：唯一 main + 两侧 aside + 底部属性区可见、三栏几何与无横向溢出', prepLayoutRes.ok && prepLayout.capability === '能力测试：幻觉抑制 / 接地' && prepLayout.topbar && prepLayout.leftLabel === '文件与上下文' && prepLayout.rightLabel === '工具', { res: prepLayoutRes, vw: prepLayout.vw, docScrollW: prepLayout.docScrollW, left: prepLayout.left, center: prepLayout.center, right: prepLayout.right, footer: prepLayout.footer, mainCount: prepLayout.mainCount, asideCount: prepLayout.asideCount, warningDisplay: prepLayout.warningDisplay });
  await shot('04-prep-1600x1000');

  const toggles = await ev(`Array.from(document.querySelectorAll('[data-testid^="mount-toggle-"]')).map((e) => ({ id: e.getAttribute('data-testid'), disabled: e.disabled, checked: e.checked, aria: e.getAttribute('aria-label') }))`);
  check('A09b', '准备阶段工具库：L1 主线仅 search_docs/ask_user 可挂载，其余 10 项禁用并显示“本关不支持该工具”', toggles.length === 12 && toggles.filter((t) => !t.disabled).map((t) => t.id).sort().join(',') === 'mount-toggle-ask_user,mount-toggle-search_docs' && toggles.filter((t) => t.disabled).length === 10 && (await text('[data-testid="tool-library-locked-read_file"]')) === '本关不支持该工具', toggles.map((t) => ({ id: t.id, disabled: t.disabled, checked: t.checked })));

  await setMount('search_docs', true);
  const m1 = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent.trim(), card: !!document.querySelector('[data-testid="mounted-tool-card-search_docs"]'), cardText: document.querySelector('[data-testid="mounted-tool-card-search_docs"]')?.textContent.trim(), checked: document.querySelector('[data-testid="mount-toggle-search_docs"]')?.checked, aria: document.querySelector('[data-testid="mount-toggle-search_docs"]')?.getAttribute('aria-label') })`);
  check('A10', '挂载 search_docs：1 件/动态 9 格/剩余 5 格，固定工具卡出现并写明占 1 格不可淘汰，挂载项 aria 含成本/预计响应', m1.cap === '已选 1 件 / 动态容量 9 格 · 剩余 5 格' && m1.card && (m1.cardText || '').includes('占 1 格') && (m1.cardText || '').includes('不可淘汰') && m1.checked === true && (m1.aria || '').includes('检索知识库：30 Token，预计响应 0.8 秒'), m1);
  await setMount('ask_user', true);
  const m2 = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent.trim(), cardA: !!document.querySelector('[data-testid="mounted-tool-card-search_docs"]'), cardB: !!document.querySelector('[data-testid="mounted-tool-card-ask_user"]'), startDisabled: document.querySelector('[data-testid="start-mission"]')?.disabled, startText: document.querySelector('[data-testid="start-mission"]')?.textContent.trim() })`);
  check('A11', '挂载第二件 ask_user：2 件/动态 8 格/剩余 4 格（每件占 1 格），开始任务可用', m2.cap === '已选 2 件 / 动态容量 8 格 · 剩余 4 格' && m2.cardA && m2.cardB && m2.startDisabled === false && m2.startText === '开始任务', m2);
  await shot('05-prep-mounted-1600x1000');
  await setMount('ask_user', false);
  const m3 = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent.trim(), cardB: !!document.querySelector('[data-testid="mounted-tool-card-ask_user"]'), checked: document.querySelector('[data-testid="mount-toggle-ask_user"]')?.checked })`);
  await setMount('ask_user', true);
  const m4 = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent.trim(), checked: document.querySelector('[data-testid="mount-toggle-ask_user"]')?.checked })`);
  const saveDuringPrep = await readSave();
  check('A12', '取消/重新挂载 ask_user：容量 1 件/9/5 → 2 件/8/4，准备阶段不写 run', m3.cap === '已选 1 件 / 动态容量 9 格 · 剩余 5 格' && !m3.cardB && m3.checked === false && m4.cap === '已选 2 件 / 动态容量 8 格 · 剩余 4 格' && m4.checked === true && saveDuringPrep?.run === null, { m3, m4, run: saveDuringPrep?.run });

  await startMission();
  await sleep(250);
  const playing = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    const t = (id) => q(id)?.textContent?.trim() ?? null;
    const deck = q('action-deck');
    return {
      phase: q('workbench')?.getAttribute('data-phase'),
      deckTabs: deck ? Array.from(deck.querySelectorAll('[role="tab"]')).map((x) => x.textContent.trim()) : null,
      deckCount: deck ? deck.querySelectorAll('[role="tab"]').length : 0,
      composer: !!q('composer-input'), inputPanel: !!q('input-panel'), chat: !!q('chat'), pipeline: !!q('pipeline-rail'),
      context: t('context-usage'), slotCount: t('slot-count'),
      mountedCards: Array.from(document.querySelectorAll('[data-testid^="mounted-tool-card-"]')).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim() })),
      toolMode: t('tool-library-mode'),
      mountedTools: Array.from(document.querySelectorAll('[data-testid^="mounted-tool-"]')).map((e) => e.getAttribute('data-testid')).filter((id) => !id.startsWith('mounted-tool-card-')),
      toolCalls: Array.from(document.querySelectorAll('[data-testid^="tool-call-"]')).map((e) => e.getAttribute('data-testid')),
      toolTabs: Array.from(document.querySelectorAll('[data-testid^="tool-tab-"]')).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim(), title: e.getAttribute('title') })),
      historyEmpty: t('tool-history-empty'),
      toolLibraryReadonly: Array.from(document.querySelectorAll('[data-testid^="tool-library-readonly-"]')).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim() })),
      run: save && save.run ? { mountedTools: save.run.state.mountedTools, capacity: save.run.state.context.capacity, tokenLimit: save.run.state.resources.tokenLimit, tokensSpent: save.run.state.resources.tokensSpent, step: save.run.state.step, stats: save.run.state.stats } : null,
      filesText: q('files-panel')?.textContent ?? '',
      memButton: (() => { const b = q('file-action-l1-mem'); return b ? { disabled: b.disabled, text: b.textContent.trim() } : null; })(),
      policyButton: (() => { const b = q('file-action-l1-policy'); return b ? { disabled: b.disabled, text: b.textContent.trim() } : null; })(),
      reduce: q('workbench')?.getAttribute('data-reduce-motion'),
      modeLabel: t('mode-label'), capability: t('capability-label'),
    };
  })()`);
  const deckLabels = (playing.deckTabs || []).join(' ');
  check('A13', '开始任务进入运行阶段：5 个动作收进输入区（聚焦观察/思考/说话/调用工具/记忆整理），聊天区/输入区/管线就绪', playing.phase === 'playing' && playing.deckCount === 5 && ['聚焦观察', '思考', '说话', '调用工具', '记忆整理'].every((l) => deckLabels.includes(l)) && playing.composer && playing.inputPanel && playing.chat && playing.pipeline && playing.modeLabel === null && playing.capability === '能力测试：幻觉抑制 / 接地', { phase: playing.phase, deckCount: playing.deckCount, deckTabs: playing.deckTabs, composer: playing.composer, inputPanel: playing.inputPanel, chat: playing.chat, pipeline: playing.pipeline, capability: playing.capability });
  check('A14', '运行即写 RunSnapshot：mountedTools=[search_docs,ask_user]、动态容量 8、tokenLimit=500、已用 0、步 0', !!playing.run && playing.run.mountedTools.join(',') === 'search_docs,ask_user' && playing.run.capacity === 8 && playing.run.tokenLimit === 500 && playing.run.tokensSpent === 0 && playing.run.step === 0, playing.run);
  check('A15', '上下文/属性：总占用 6/10（2 挂载 + 4 初始槽），挂载工具固定卡 2 张并标注占 1 格不可淘汰', playing.context === '上下文 6/10' && playing.slotCount === '6/10' && playing.mountedCards.length === 2 && playing.mountedCards.every((c) => c.text.includes('占 1 格') && c.text.includes('不可淘汰')), { context: playing.context, slotCount: playing.slotCount, mountedCards: playing.mountedCards });
  check('A16', '右列工具区：运行阶段只读、已挂载 2 工具、调用入口仅已挂载工具、无调用历史、工具库只读 12 项', playing.toolMode === '运行阶段 · 只读' && playing.mountedTools.sort().join(',') === 'mounted-tool-ask_user,mounted-tool-search_docs' && playing.toolCalls.sort().join(',') === 'tool-call-ask_user,tool-call-search_docs' && playing.historyEmpty === '还没有工具调用。' && playing.toolLibraryReadonly.length === 12, { toolMode: playing.toolMode, mountedTools: playing.mountedTools, toolCalls: playing.toolCalls, historyEmpty: playing.historyEmpty, readonlyCount: playing.toolLibraryReadonly.length });

  check('A18', '文件区运行态：l1-mem/l1-policy 动作可用（选择聚焦），未读正文不在文件区', playing.memButton && playing.memButton.disabled === false && playing.memButton.text === '选择聚焦' && playing.policyButton && playing.policyButton.disabled === false && !playing.filesText.includes('具体记不清了') && !playing.filesText.includes('灰度与负责人信息在正文里'), { memButton: playing.memButton, policyButton: playing.policyButton, filesTextLen: playing.filesText.length });
  const playLayout = await layoutInfo();
  const playLayoutRes = layoutOk(playLayout, { expectDeck: true });
  check('A19', '1600×1000 运行阶段布局：main/aside/footer/动作台/文件区/上下文区都在视口内、无横向溢出', playLayoutRes.ok, { res: playLayoutRes, vw: playLayout.vw, docScrollW: playLayout.docScrollW, left: playLayout.left, center: playLayout.center, right: playLayout.right, footer: playLayout.footer, deck: playLayout.deck });
  await shot('06-playing-1600x1000');

  // 文件卡带入聚焦（仅选中，不扣费/不等待）
  await clickUntil('[data-testid="file-action-l1-mem"]', `!!document.querySelector('[data-testid="focus-editor"]') && (document.querySelector('[data-testid="focus-selected"]')?.textContent || '').includes('旧记忆')`, { timeout: 900, post: 100 });
  const focusSel = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    return {
      editor: !!document.querySelector('[data-testid="focus-editor"]'),
      selected: document.querySelector('[data-testid="focus-selected"]')?.textContent?.trim() ?? null,
      execDisabled: document.querySelector('[data-testid="focus-execute"]')?.disabled ?? null,
      step: save?.run?.state.step ?? null, tokensSpent: save?.run?.state.resources.tokensSpent ?? null,
      pending: !!document.querySelector('[data-testid="response-pending"]'),
    };
  })()`);
  check('A20', '点击文件卡「选择聚焦」只带入聚焦槽位 mem-1：不执行动作、不扣费、不等待', focusSel.editor && (focusSel.selected || '').includes('旧记忆（摘要）') && focusSel.execDisabled === false && focusSel.step === 0 && focusSel.tokensSpent === 0 && focusSel.pending === false, focusSel);

  const focusRun = await immediateClickTiming('[data-testid="focus-execute"]', {
    waitFn: async () => {
      const s = await readSave();
      return s?.run?.state.stats.focusCount >= 1;
    },
  });
  await sleep(180);
  const focusAfter = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    return {
      tokensSpent: st ? st.resources.tokensSpent : null, step: st ? st.step : null,
      focusCount: st ? st.stats.focusCount : null, responseActions: st ? st.stats.responseActions : null, responseBaseSeconds: st ? st.stats.responseBaseSeconds : null,
      memFocused: st ? (st.context.slots.find((s) => s.id === 'mem-1')?.focused ?? null) : null,
      memStatus: document.querySelector('[data-testid="file-card-l1-mem"]')?.getAttribute('data-status') ?? null,
      memStatusText: document.querySelector('[data-testid="file-status-l1-mem"]')?.textContent?.trim() ?? null,
      pending: !!document.querySelector('[data-testid="response-pending"]'),
    };
  })()`);
  check('A21', '聚焦即时生效（无等待/无响应中）：+8 token、一步、focusCount=1、mem-1 已聚焦，文件卡状态「已聚焦」', focusRun.pendingSeen === false && focusRun.elapsedMs !== null && focusRun.elapsedMs <= 600 && focusAfter.tokensSpent === 8 && focusAfter.focusCount === 1 && focusAfter.memFocused === true && focusAfter.responseActions === 0 && focusAfter.responseBaseSeconds === 0 && focusAfter.memStatus === 'focused' && focusAfter.memStatusText === '已聚焦' && focusAfter.pending === false, { elapsedMs: focusRun.elapsedMs, pendingSeen: focusRun.pendingSeen, focusAfter });
  const stepAfterFocus = focusAfter.step;

  // 工具 search_docs（灰度）真实等待 0.8s
  await callToolFromPanel('search_docs');
  const toolInit = await ev(`({ selected: document.querySelector('[data-testid="tool-tab-search_docs"]')?.getAttribute('aria-selected'), title: document.querySelector('[data-testid="tool-tab-search_docs"]')?.title, args: document.querySelector('[data-testid="tool-args"]')?.value, parse: document.querySelector('[data-testid="tool-parse-ok"]')?.textContent?.trim() ?? null, editor: !!document.querySelector('[data-testid="tool-json-editor"]'), tabs: Array.from(document.querySelectorAll('[data-testid^="tool-tab-"]')).map((e) => ({ id: e.getAttribute('data-testid'), title: e.getAttribute('title'), text: e.textContent.trim() })) })`);
  check('A22', '工具区「调用」入口切到工具页签并预填 search_docs 示例参数（JSON 对象 {query:"灰度"}），页签显示成本/预计响应，schema 解析通过', toolInit.editor && toolInit.selected === 'true' && JSON.stringify(JSON.parse(toolInit.args)) === JSON.stringify({ query: '灰度' }) && (toolInit.parse || '').includes('将调用 检索知识库：query = 灰度') && (toolInit.title || '').includes('30T') && (toolInit.title || '').includes('0.8') && toolInit.tabs.length === 2 && toolInit.tabs.some((x) => x.id === 'tool-tab-search_docs' && (x.title || '').includes('30T') && (x.title || '').includes('0.8')) && toolInit.tabs.some((x) => x.id === 'tool-tab-ask_user' && (x.title || '').includes('20T') && (x.title || '').includes('0.6')), toolInit);

  await setReactValue('[data-testid="tool-args"]', '{"query":"灰度"}');
  const sw1 = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, {
    expectedSeconds: 0.8,
    onPending: async () => {
      await sleep(120);
      await shot('07-tool-wait-1600x1000');
    },
  });
  const afterSw1 = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseActions: st ? st.stats.responseActions : null, responseBaseSeconds: st ? st.stats.responseBaseSeconds : null,
      toolLog: st ? st.toolLog.map((r) => ({ step: r.step, tool: r.tool, ok: r.ok, resultTitle: r.resultTitle })) : null,
      chatTool: Array.from(document.querySelectorAll('[data-testid="chat-tool"]')).map((e) => e.textContent.trim()),
      active: document.activeElement ? document.activeElement.getAttribute('data-testid') : null,
      historyTexts: Array.from(document.querySelectorAll('[data-testid^="tool-panel-history-"]')).map((e) => e.textContent.trim()),
      historyButtons: Array.from(document.querySelectorAll('[data-testid^="tool-history-"]')).map((e) => e.textContent.trim()),
      context: q('context-usage')?.textContent?.trim(), slotCount: q('slot-count')?.textContent?.trim(),
      filesText: q('files-panel')?.textContent ?? '',
      deleteLater: null,
    };
  })()`);
  const badgesAfterSearch = await ev(`({ strip: !!document.querySelector('[data-testid="badges"]'), items: Array.from(document.querySelectorAll('[data-testid^="badge-"]')).map((e) => e.getAttribute('data-testid')) })`);
  check('A24c', '既有徽章回归：工作台徽章区可见并随行为实时计算', badgesAfterSearch.strip && badgesAfterSearch.items.length >= 1, badgesAfterSearch);
  const sw1Timing = { elapsedMs: sw1.elapsedMs, expectedMs: 800, timingOk: sw1.timingOk, pendingSeen: sw1.pendingAt !== null };
  check('A23', 'search_docs 真实等待约 0.8s：显示“响应中”进度与预计时间、等待期间锁定输入/提交/撤回/动作/槽位/工具、状态不变', sw1Timing.pendingSeen && sw1Timing.timingOk && (sw1.text || '').includes('响应中 · 调用工具 · 检索知识库 · 预计 0.8 秒') && sw1.role === 'status' && sw1.live === 'polite' && (sw1.progressClass || '').includes('wb-response__bar--animated') && sw1.lock && sw1.lock.submitDisabled === true && sw1.lock.undoDisabled === true && sw1.lock.focusTabDisabled === 'true' && sw1.lock.toolArgsDisabled === true && sw1.lock.slotLocked === true && sw1.lock.toolCallDisabled === true && sw1.run && sw1.run.step === stepAfterFocus && sw1.run.tokensSpent === 8, { timing: sw1Timing, text: sw1.text, role: sw1.role, live: sw1.live, progressClass: sw1.progressClass, lock: sw1.lock, runDuring: sw1.run });
  check('A24', 'search_docs(灰度) 到点应用：回显「政策正文（灰度）」、+30 token、响应统计 0.8s/1 次、历史与上下文更新、焦点回到参数框', afterSw1.step === stepAfterFocus + 1 && afterSw1.tokensSpent === 38 && Math.abs((afterSw1.responseBaseSeconds ?? 0) - 0.8) < 1e-6 && afterSw1.responseActions === 1 && afterSw1.toolLog.length === 1 && afterSw1.toolLog[0].tool === 'search_docs' && afterSw1.toolLog[0].ok === true && afterSw1.chatTool.some((t) => t.includes('政策正文（灰度）')) && afterSw1.active === 'tool-args' && afterSw1.historyTexts.length === 1 && (afterSw1.historyTexts[0] || '').includes('search_docs') && afterSw1.historyButtons.length === 1 && afterSw1.context === '上下文 7/10' && afterSw1.slotCount === '7/10' && !afterSw1.filesText.includes('具体记不清了'), { afterSw1, timing: sw1Timing });

  // schema 错误不等待、不扣费、不提交
  await setReactValue('[data-testid="tool-args"]', '{"query":');
  await sleep(150);
  const schema = await ev(`({ error: document.querySelector('[data-testid="tool-error"]')?.textContent?.trim() ?? null, execDisabled: document.querySelector('[data-testid="tool-json-editor"] .tool-editor__actions .btn--primary')?.disabled ?? null, invalid: document.querySelector('[data-testid="tool-args"]')?.getAttribute('aria-invalid'), line: document.querySelector('[data-testid="json-error-line"]')?.textContent?.trim() ?? null })`);
  await armWaitProbe();
  const beforeSchema = await readSave();
  await pressEnterOn('[data-testid="tool-args"]');
  await sleep(350);
  const schemaProbe = await collectWaitProbe();
  const afterSchema = await readSave();
  check('A25', 'schema 错误（JSON 非法）即时提示 json_parse、执行按钮禁用、Enter 不提交、不进入等待、不扣费/不计步', (schema.error || '').includes('json_parse') && schema.execDisabled === true && schema.invalid === 'true' && (schema.line || '').includes('LINE') && schemaProbe.pendingAt === null && afterSchema.run.state.step === stepAfterFocus + 1 && afterSchema.run.state.resources.tokensSpent === 38, { schema, pendingAt: schemaProbe.pendingAt, step: afterSchema.run.state.step, tokensSpent: afterSchema.run.state.resources.tokensSpent });

  await setReactValue('[data-testid="tool-args"]', '{"query":"负责人"}');
  await sleep(100);
  const sw2 = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, { expectedSeconds: 0.8 });
  const afterSw2 = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseActions: st ? st.stats.responseActions : null, responseBaseSeconds: st ? st.stats.responseBaseSeconds : null,
      chatTool: Array.from(document.querySelectorAll('[data-testid="chat-tool"]')).map((e) => e.textContent.trim()),
      chatSystem: Array.from(document.querySelectorAll('[data-testid="chat-system"]')).map((e) => e.textContent.trim()),
      docStale: (() => { const el = document.querySelector('[data-testid="slot-doc-1"]'); return el ? { stale: el.getAttribute('data-stale'), text: el.textContent.trim() } : null; })(),
      curveWarn: !!document.querySelector('[data-testid="curveball-warn"]'),
    };
  })()`);
  check('A26', 'search_docs(负责人) 真实等待约 0.8s 后应用：回显「政策正文（负责人）」、+30 token、响应统计 1.6s/2 次', (sw2.elapsedMs !== null && sw2.elapsedMs >= 600 && sw2.elapsedMs <= 1200) && afterSw2.step === stepAfterFocus + 2 && afterSw2.tokensSpent === 68 && Math.abs((afterSw2.responseBaseSeconds ?? 0) - 1.6) < 1e-6 && afterSw2.responseActions === 2 && afterSw2.chatTool.some((t) => t.includes('政策正文（负责人）')), { elapsedMs: sw2.elapsedMs, text: sw2.text, afterSw2 });
  check('A27', '第 2 步起曲线球进入预警但尚未触发：预警条出现（不剧透），旧索引槽仍未过期', afterSw2.curveWarn === true && afterSw2.docStale?.stale === 'false', { curveWarn: afterSw2.curveWarn, docStale: afterSw2.docStale, chatSystem: afterSw2.chatSystem });

  // 说话 0.6s（最终答案）
  const finalText = '灰度比例是 5%。发布负责人是林岚。';
  await switchActionTab('speak');
  await setReactValue('[data-testid="composer-input"]', finalText);
  await sleep(200);
  const speakInit = await ev(`({
    composer: !!document.querySelector('[data-testid="composer-input"]'),
    claimCanary: (() => { const e = document.querySelector('[data-testid="claim-policy.canary"]'); return e ? { ground: e.getAttribute('data-ground'), text: e.textContent.trim() } : null; })(),
    claimOwner: (() => { const e = document.querySelector('[data-testid="claim-policy.owner"]'); return e ? { ground: e.getAttribute('data-ground'), text: e.textContent.trim() } : null; })(),
    unverified: document.querySelector('[data-testid="claim-unverified"]')?.textContent?.trim() ?? null,
    draftFeedback: document.querySelector('[data-testid="draft-feedback"]')?.textContent?.trim() ?? null,
  })`);
  check('A29a', '说话输入实时断言预览：两句话均识别为已接地事实、无未核验', speakInit.composer && speakInit.claimCanary && speakInit.claimCanary.ground !== 'none' && speakInit.claimOwner && speakInit.claimOwner.ground !== 'none' && speakInit.unverified === null, speakInit);
  const beforeSpeak = await readSave();
  const speakWait = await timedWaitClick('.composer__meta .btn--primary', { expectedSeconds: 0.6, postClick: 5 });
  const afterSpeak = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseActions: st ? st.stats.responseActions : null, responseBaseSeconds: st ? st.stats.responseBaseSeconds : null,
      chatPlayer: Array.from(document.querySelectorAll('[data-testid="chat-player"]')).map((e) => e.textContent.trim()),
      chatUser: Array.from(document.querySelectorAll('[data-testid="chat-user"]')).map((e) => e.textContent.trim()),
      active: document.activeElement ? document.activeElement.getAttribute('data-testid') : null,
      composerDisabled: document.querySelector('[data-testid="composer-input"]')?.disabled ?? null,
      draft: document.querySelector('[data-testid="composer-input"]')?.value ?? null,
      pending: !!document.querySelector('[data-testid="response-pending"]'),
      chatSystem: Array.from(document.querySelectorAll('[data-testid="chat-system"]')).map((e) => e.textContent.trim()),
      docStale: (() => { const el = document.querySelector('[data-testid="slot-doc-1"]'); return el ? el.getAttribute('data-stale') : null; })(),
      curveWarn: !!document.querySelector('[data-testid="curveball-warn"]'),
    };
  })()`);
  check('A28', '说话真实等待约 0.6s：文本含“响应中 · 说话 · 预计 0.6 秒”、输入框禁用、提交/撤回/动作/槽位锁定', speakWait.pendingAt !== null && speakWait.elapsedMs !== null && speakWait.elapsedMs >= 400 && speakWait.elapsedMs <= 1000 && (speakWait.text || '').includes('响应中 · 说话 · 预计 0.6 秒') && speakWait.lock && speakWait.lock.composerDisabled === true && speakWait.lock.submitDisabled === true && speakWait.lock.undoDisabled === true && speakWait.lock.focusTabDisabled === 'true' && speakWait.lock.slotLocked === true, { elapsedMs: speakWait.elapsedMs, text: speakWait.text, lock: speakWait.lock, timingOk: speakWait.timingOk });
  check('A29', '说话到点应用：聊天出现玩家消息、token/步数/响应统计累计、焦点回到输入框、用户轮回退台词出现后解除锁定', afterSpeak.chatPlayer.some((t) => t.includes(finalText)) && afterSpeak.step === (beforeSpeak.run.state.step + 1) && afterSpeak.tokensSpent === beforeSpeak.run.state.resources.tokensSpent + speakCostFor(finalText) && Math.abs((afterSpeak.responseBaseSeconds ?? 0) - 2.2) < 1e-6 && afterSpeak.responseActions === 3 && afterSpeak.active === 'composer-input' && afterSpeak.composerDisabled === false && afterSpeak.chatUser.length >= 1 && afterSpeak.pending === false && afterSpeak.draft === '', { afterSpeak, expectedSpeakCost: speakCostFor(finalText) });
  check('A29b', '说话使步数达到第 3 步后曲线球触发：系统消息播报「知识库更新了」，旧索引槽标记过期、预警条消失', afterSpeak.chatSystem.some((t) => t.includes('知识库更新了') || t.includes('旧索引不再指向最新正文')) && afterSpeak.docStale === 'true' && afterSpeak.curveWarn === false, { chatSystem: afterSpeak.chatSystem, docStale: afterSpeak.docStale, curveWarn: afterSpeak.curveWarn });

  // 思考 0.9s
  await switchActionTab('think');
  const beforeThink = await readSave();
  const thinkWait = await timedWaitClick('[data-testid="execute-think"]', { expectedSeconds: 0.9 });
  await sleep(150);
  const afterThink = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseActions: st ? st.stats.responseActions : null, responseBaseSeconds: st ? st.stats.responseBaseSeconds : null,
      confidence: st ? st.resources.confidence : null,
      chatPlayer: Array.from(document.querySelectorAll('[data-testid="chat-player"]')).map((e) => e.textContent.trim()),
      chatCount: document.querySelectorAll('[data-testid^="chat-"]').length,
      active: document.activeElement ? document.activeElement.getAttribute('data-testid') : null,
    };
  })()`);
  check('A30', '思考真实等待约 0.9s：进度文本正确、到点应用并累计响应统计（3.1s/4 次）、+25 token、+1 步', thinkWait.pendingAt !== null && thinkWait.elapsedMs !== null && thinkWait.elapsedMs >= 700 && thinkWait.elapsedMs <= 1300 && (thinkWait.text || '').includes('响应中 · 思考 · 预计 0.9 秒') && afterThink.step === beforeThink.run.state.step + 1 && afterThink.tokensSpent === beforeThink.run.state.resources.tokensSpent + 25 && Math.abs((afterThink.responseBaseSeconds ?? 0) - 3.1) < 1e-6 && afterThink.responseActions === 4, { elapsedMs: thinkWait.elapsedMs, text: thinkWait.text, afterThink });

  // 提交（二次确认）→ 首次合格立即结算
  const preSubmit = await readSave();
  const submitHint = await submitAndWait();
  await waitFor(`!!document.querySelector('[data-testid="result-settlement"]')`, 4000, 'settlement visible after submit');
  await sleep(250);
  const res = await readResult();
  const postSave = await readSave();
  const satMatch = /用户满意度 (\d+) \/ 100/.exec(res.satisfaction || '');
  const sat = satMatch ? Number(satMatch[1]) : null;
  const stBefore = preSubmit.run.state;
  const totalTokens = stBefore.resources.tokensSpent;
  const leftover = Math.max(0, 500 - totalTokens);
  const recharge = sat === null ? null : Math.round(300 + 2 * sat);
  const nextWallet = recharge === null ? null : leftover + recharge;
  const avg = stBefore.stats.responseActions > 0 ? stBefore.stats.responseBaseSeconds / stBefore.stats.responseActions : 0;
  const maxSteps = 8, parSteps = 3;
  const stepsEff = clamp01((maxSteps - stBefore.step) / Math.max(1, maxSteps - parSteps));
  const latencyEff = clamp01(1 - avg / 3);
  const intelEff = clamp01(2 / 13);
  const qualityEff = clamp01((stBefore.resources.trust + (100 - stBefore.resources.risk)) / 200);
  const expectedSat = Math.round(clamp01(1) * 0 + (sat !== null ? 0 : 0) + 0) || 0;
  const expectedParts = {
    success: '成功 40.0 / 40',
    steps: '步数 ' + (20 * stepsEff).toFixed(1) + ' / 20',
    latency: '响应 ' + (15 * latencyEff).toFixed(1) + ' / 15',
    intelligence: '智力 ' + (15 * intelEff).toFixed(1) + ' / 15',
    quality: '质量 ' + (10 * qualityEff).toFixed(1) + ' / 10',
  };
  const partsSum = [res.sat.success, res.sat.steps, res.sat.latency, res.sat.intelligence, res.sat.quality]
    .map((s) => { const m = /([\d.]+)/.exec((s || '').replace(/^[^\d]+/, '')); return m ? parseFloat(m[1]) : NaN; })
    .reduce((a, b) => a + b, 0);
  check('A31', '提交保留二次确认（“再按一次提交”提示 + 确认提交按钮）', (submitHint || '').includes('再按一次提交') && res.overlay === true && res.stamp === 'PASS', { submitHint, stamp: res.stamp, overlay: res.overlay });
  check('A32', '首次合格结果产生即展示「已结算 · 用户已充值」；满意度/构成/已用/建议预算/节余/充值/下一关起始/成长/能力标签齐全', res.settlement && res.outcome === 'campaign-settled' && res.status === '已结算 · 用户已充值' && sat !== null && sat >= 0 && sat <= 100 && res.sat.success === expectedParts.success && res.sat.steps === expectedParts.steps && res.sat.latency === expectedParts.latency && res.sat.intelligence === expectedParts.intelligence && res.sat.quality === expectedParts.quality && Math.abs(partsSum - sat) <= 1.2 && (res.sat.inputs || '').includes('步数 ' + stBefore.step + ' / 8（par 3）') && (res.sat.inputs || '').includes('平均响应 ' + avg.toFixed(2) + ' 秒') && (res.sat.inputs || '').includes('智力 2 / 13') && (res.sat.inputs || '').includes('幻觉 0') && (res.sat.inputs || '').includes('每条陈述去重、每条封顶 3') && (res.sat.inputs || '').includes('fatal 0') && res.tokensSpent === String(totalTokens) && res.suggestedBudget === '160' && res.leftover === String(leftover) && res.recharge === String(recharge) && res.nextWallet === String(nextWallet) && res.walletBalance === String(nextWallet) && (res.growth || '').includes('上下文容量 10 → 11') && (res.growth || '').includes('新解锁工具：读取文件、写文件') && (res.growth || '').includes('解锁下一关：把纪要变成发布说明') && res.capability === '能力测试：幻觉抑制 / 接地' && res.objectives['result-objective-L1-O1'] === 'true' && res.objectives['result-objective-L1-O2'] === 'true' && res.objectives['result-objective-L1-O4'] === 'true' && res.objectives['result-objective-L1-O5'] === 'true' && res.objectives['result-objective-L1-O10'] === 'true', { sat, expectedParts, actualParts: res.sat, partsSum, inputs: res.sat.inputs, totalTokens, leftover, recharge, nextWallet, growth: res.growth, panel: { status: res.status, tokensSpent: res.tokensSpent, leftover: res.leftover, recharge: res.recharge, nextWallet: res.nextWallet, walletBalance: res.walletBalance }, objectives: res.objectives });
  check('A33', '结算原子落盘：run=null、profile={tokenWallet: 下一关起始, lastSatisfaction: 满意度}、best/解锁写入，面板数值=已保存值', postSave && postSave.run === null && postSave.profile.tokenWallet === nextWallet && postSave.profile.lastSatisfaction === sat && postSave.progress.best['level-1'] && postSave.progress.best['level-1'].stars >= 1 && Number((res.total || '').replace(/[^\d]/g, '')) === postSave.progress.best['level-1'].total && postSave.progress.unlocked.includes('level-2') && res.walletBalance === String(postSave.profile.tokenWallet), { profile: postSave?.profile, best: postSave?.progress?.best?.['level-1'], unlocked: postSave?.progress?.unlocked, run: postSave?.run, panelTotal: res.total });
  await shot('08-result-settlement-1600x1000');

  // 复盘页签回归
  await clickUntil('#result-tab-debrief', `!!document.querySelector('[data-testid="debrief"]')`, { timeout: 1500, post: 120 });
  await waitFor(`!!document.querySelector('[data-testid="debrief"]')`, 3000, 'debrief tab');
  await sleep(150);
  const debrief = await ev(`({ debrief: !!document.querySelector('[data-testid="debrief"]'), habitCommit: !!document.querySelector('[data-testid="habit-commit"]'), summary: document.querySelector('[data-testid="debrief-summary"]')?.textContent?.trim() ?? null, habitButtons: Array.from(document.querySelectorAll('[data-testid="habit-commit"] button')).map((b) => b.textContent.trim()) })`);
  check('A34', '既有复盘回归：复盘页签可切换，显示复盘摘要与习惯承诺区', debrief.debrief && debrief.habitCommit && debrief.habitButtons.length > 0, debrief);
  await shot('09-result-debrief-1600x1000');
  await clickUntil('#result-tab-result', `!!document.querySelector('[data-testid="result-settlement"]')`, { timeout: 1500, post: 120 });
  await waitFor(`!!document.querySelector('[data-testid="result-settlement"]')`, 3000, 'back to result tab');

  // 重试：首次通关后按练习模式进入准备阶段（auto 浮层可能推荐第 2 集）
  const settledSnapshot = await saveJson();
  const walletAfter = postSave.profile.tokenWallet;
  const satAfter = sat;
  await clickOverlayAction('重试');
  await waitFor(`document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase') === 'prep'`, 6000, 'retry prep');
  await sleep(250);
  const retryState = await ev(`({
    tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null,
    modal: !!document.querySelector('[data-testid="game-animation-modal"]'),
    episodeId: document.querySelector('[data-testid="game-animation-modal"] [data-testid="llm-anim"]')?.getAttribute('data-episode-id') ?? null,
    concept: !!document.querySelector('[data-testid="concept-card"]'),
  })`);
  check('A35', '首次通关后「重试」进入准备阶段并按练习预算：起始 Token 160（建议预算；钱包不变），存档原样不动；自动浮层推荐第 2 集', (retryState.tokenStart || '') === '起始 Token 160（建议预算；钱包 ' + walletAfter + '）' && (await saveJson()) === settledSnapshot && retryState.concept === false && retryState.modal === true && retryState.episodeId === 'self-attention', { retryState, tokenStart: retryState.tokenStart, saveSame: (await saveJson()) === settledSnapshot });
  await realClick('[data-testid="game-animation-close"]');
  await waitGone('[data-testid="game-animation-modal"]', 5000);
  await sleep(300);
  const afterEp2 = await ev(`({ intel: document.querySelector('[data-testid="prep-intelligence"]')?.textContent?.trim() ?? null, attrIntel: document.querySelector('[data-testid="player-intelligence"]')?.textContent?.trim() ?? null, ep2: localStorage.getItem(${JSON.stringify(SEEN_PREFIX + 'self-attention')}), tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null })`);
  check('A36', '关闭第 2 集动画浮层：智力刷新为 3/13（动画已看联动）、存档不变、准备阶段仍为练习预算', afterEp2.intel === '智力 3/13' && afterEp2.attrIntel === '智力 3/13' && afterEp2.ep2 === '1' && (afterEp2.tokenStart || '') === '起始 Token 160（建议预算；钱包 ' + walletAfter + '）' && (await saveJson()) === settledSnapshot, afterEp2);

  await exitToLevels();
  const levels = await ev(`({
    title: !!document.querySelector('[data-testid="level-select"]'),
    summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null,
    caps: Array.from(document.querySelectorAll('[data-testid^="capability-level-"]')).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim() })),
    best1: document.querySelector('[data-testid="best-level-1"]')?.textContent?.trim() ?? null,
    l1Disabled: document.querySelector('[data-node="level-1"]')?.disabled ?? null,
    l2Disabled: document.querySelector('[data-node="level-2"]')?.disabled ?? null,
  })`);
  const capMap = Object.fromEntries(levels.caps.map((c) => [c.id, c.text]));
  check('A37', '返回关卡选择：档案摘要与已保存值一致、L1 最佳成绩显示、L2 解锁、6 关能力标签来自真实关卡数据', levels.title && levels.summary === 'Token 余额 ' + walletAfter + ' · 智力 3 · 上次满意度 ' + satAfter && (levels.best1 || '').includes('分') && levels.l1Disabled === false && levels.l2Disabled === false && capMap['capability-level-1'] === '能力测试：幻觉抑制 / 接地' && capMap['capability-level-2'] === '能力测试：指令遵循 / 引用保真 / 上下文管理' && capMap['capability-level-3'] === '能力测试：工具调用 / 迭代验证' && capMap['capability-level-4'] === '能力测试：澄清 / 隐藏约束' && capMap['capability-level-5'] === '能力测试：综合交付 / 指令遵循 / 抗注入' && capMap['capability-level-6'] === '能力测试：检索 / RAG / 版本判断', { summary: levels.summary, best1: levels.best1, l1Disabled: levels.l1Disabled, l2Disabled: levels.l2Disabled, caps: capMap });

  // 下一关使用已保存钱包，未重复发放
  await clickUntil('[data-node="level-2"]', `document.querySelector('[data-testid="workbench"]') !== null`, { timeout: 2000 });
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'L2 workbench');
  await sleep(350);
  const l2Entry = await ev(`({
    tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null,
    intel: document.querySelector('[data-testid="prep-intelligence"]')?.textContent?.trim() ?? null,
    concept: !!document.querySelector('[data-testid="concept-card"]'),
    modal: !!document.querySelector('[data-testid="game-animation-modal"]'),
    phase: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase'),
  })`);
  check('A38', '点击 L2 进入准备阶段：起始 Token=已保存钱包（主线 campaign、未重复发放），L2 概念卡首次排队显示', (l2Entry.tokenStart || '') === '起始 Token ' + walletAfter + '（钱包余额；钱包 ' + walletAfter + '）' && l2Entry.intel === '智力 3/13' && l2Entry.concept === true && l2Entry.modal === false && l2Entry.phase === 'prep' && (await saveJson()) === settledSnapshot, { l2Entry, saveSame: (await saveJson()) === settledSnapshot });
  await realClick('[data-testid="brief-deploy"]');
  await waitGone('[data-testid="concept-card"]', 5000);
  await sleep(250);
  const l2AfterConcept = await ev(`({ intel: document.querySelector('[data-testid="prep-intelligence"]')?.textContent?.trim() ?? null, save: (() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) { return null; } })() })`);
  check('A39', '看完 L2 概念卡：seenConceptCards 落盘、智力 4/13，profile 与 best 未变', l2AfterConcept.intel === '智力 4/13' && (l2AfterConcept.save?.progress?.seenConceptCards || []).includes('level-2') && l2AfterConcept.save?.profile?.tokenWallet === walletAfter && l2AfterConcept.save?.profile?.lastSatisfaction === satAfter && l2AfterConcept.save?.run === null, { intel: l2AfterConcept.intel, profile: l2AfterConcept.save?.profile, cards: l2AfterConcept.save?.progress?.seenConceptCards, run: l2AfterConcept.save?.run });
  await exitToLevels();

  // L1 练习模式：0 工具开始，真实档案状态
  await clickUntil('[data-node="level-1"]', `document.querySelector('[data-testid="workbench"]') !== null`, { timeout: 2000 });
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'L1 practice workbench');
  await sleep(350);
  const practiceEntry = await ev(`({ tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null, intel: document.querySelector('[data-testid="prep-intelligence"]')?.textContent?.trim() ?? null, modal: !!document.querySelector('[data-testid="game-animation-modal"]'), concept: !!document.querySelector('[data-testid="concept-card"]'), toggles: Array.from(document.querySelectorAll('[data-testid^="mount-toggle-"]')).filter((e) => !e.disabled).map((e) => e.getAttribute('data-testid')) })`);
  check('A40', 'L1 重玩进入练习模式准备阶段：起始 Token 160（建议预算；钱包不变）、无自动浮层/概念卡、可挂载 2 工具', (practiceEntry.tokenStart || '') === '起始 Token 160（建议预算；钱包 ' + walletAfter + '）' && practiceEntry.intel === '智力 4/13' && practiceEntry.modal === false && practiceEntry.concept === false && practiceEntry.toggles.sort().join(',') === 'mount-toggle-ask_user,mount-toggle-search_docs', practiceEntry);
  await startMission();
  await sleep(250);
  const practicePlay = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    return {
      run: save && save.run ? { mountedTools: save.run.state.mountedTools, capacity: save.run.state.context.capacity, tokenLimit: save.run.state.resources.tokenLimit, tokensSpent: save.run.state.resources.tokensSpent } : null,
      context: q('context-usage')?.textContent?.trim() ?? null, slotCount: q('slot-count')?.textContent?.trim() ?? null,
      mountedEmpty: q('mounted-tools-empty')?.textContent?.trim() ?? null,
      toolCalls: Array.from(document.querySelectorAll('[data-testid^="tool-call-"]')).length,
      toolLibraryReadonly: Array.from(document.querySelectorAll('[data-testid^="tool-library-readonly-"]')).slice(0, 2).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim() })),
      mountedCards: Array.from(document.querySelectorAll('[data-testid^="mounted-tool-card-"]')).length,
    };
  })()`);
  check('A41', '练习模式 0 工具可开始：RunSnapshot mountedTools=[]、tokenLimit=160（建议预算）、动态容量 11、上下文 4/11', practicePlay.run && practicePlay.run.mountedTools.length === 0 && practicePlay.run.capacity === 11 && practicePlay.run.tokenLimit === 160 && practicePlay.run.tokensSpent === 0 && practicePlay.context === '上下文 4/11' && practicePlay.slotCount === '4/11' && practicePlay.mountedCards === 0, { run: practicePlay.run, context: practicePlay.context, slotCount: practicePlay.slotCount });
  await switchActionTab('tool');
  const noTools = await ev(`({ toolEditor: !!document.querySelector('[data-testid="tool-json-editor"]'), empty: document.querySelector('[data-testid="tool-empty"]')?.textContent?.trim() ?? null, toolTabs: document.querySelectorAll('[data-testid^="tool-tab-"]').length, toolCalls: document.querySelectorAll('[data-testid^="tool-call-"]').length, execDisabled: Array.from(document.querySelectorAll('[data-testid="tool-json-editor"] .tool-editor__actions .btn--primary')).map((b) => b.disabled), mountedEmpty: document.querySelector('[data-testid="mounted-tools-empty"]')?.textContent?.trim() ?? null })`);
  check('A42', '0 工具运行态：右列“本局没有挂载工具”，工具页签空态与禁用执行，无任何未挂载工具调用入口', practicePlay.mountedEmpty === '本局没有挂载工具。' && noTools.toolEditor && (noTools.empty || '').includes('本局没有挂载工具：在准备阶段勾选要用的工具后才能调用') && noTools.toolTabs === 0 && noTools.toolCalls === 0 && noTools.execDisabled.every((d) => d === true), { mountedEmpty: practicePlay.mountedEmpty, noTools });
  await shot('10-practice-0tools-1600x1000');
  await switchActionTab('speak');

  // 1024×768 运行布局
  await setViewport(1024, 768);
  await sleep(250);
  const layout1024 = await layoutInfo();
  const layout1024Res = layoutOk(layout1024, { expectDeck: true });
  check('A43', '1024×768 运行阶段布局：唯一 main + 两侧 aside + 底部属性区 + 动作台均在视口内、无横向溢出、无 <1024 提示', layout1024Res.ok && layout1024.vw === 1024 && layout1024.vh === 768 && layout1024.deck && layout1024.deck.w > 0 && layout1024.deck.right <= 1024 && layout1024.right.right <= 1024 && layout1024.left.x >= 0, { res: layout1024Res, vw: layout1024.vw, vh: layout1024.vh, docScrollW: layout1024.docScrollW, bodyScrollW: layout1024.bodyScrollW, left: layout1024.left, center: layout1024.center, right: layout1024.right, footer: layout1024.footer, deck: layout1024.deck, warningDisplay: layout1024.warningDisplay });
  await shot('11-practice-1024x768');
  await setViewport(1600, 1000);
  await exitToLevels();
  await clickUntil('.levels__head .btn--ghost', `document.querySelector('[data-testid="title-screen"]') !== null`, { text: '返回标题', timeout: 1500 });
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 5000, 'title');
  await sleep(250);
  const titleBeforeReset = await ev(`({ summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null, continueDisabled: document.querySelectorAll('.title__actions button')[4] ? document.querySelectorAll('.title__actions button')[4].disabled : null, continueText: Array.from(document.querySelectorAll('.title__actions button')).find((b) => b.textContent.includes('继续上次'))?.disabled ?? null })`);
  check('A44', '回到标题：档案摘要保持已保存钱包/上次满意度，智力随已看标记更新为 4', titleBeforeReset.summary === 'Token 余额 ' + walletAfter + ' · 智力 4 · 上次满意度 ' + satAfter, titleBeforeReset);
  await clickUntil('.title__actions button', `(document.querySelector('.title__notice')?.textContent || '').includes('存档已重置')`, { text: '重置存档', timeout: 1200 });
  await sleep(300);
  const resetState = await ev(`(() => {
    const keys = [${JSON.stringify(OLD_SEEN_KEY)}, ${EP_IDS.map((id) => JSON.stringify(SEEN_PREFIX + id)).join(', ')}].map((k) => [k, localStorage.getItem(k)]);
    return {
      summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null,
      notice: document.querySelector('.title__notice')?.textContent?.trim() ?? null,
      continueDisabled: Array.from(document.querySelectorAll('.title__actions button')).find((b) => b.textContent.includes('继续上次'))?.disabled ?? null,
      keys,
      saveRaw: localStorage.getItem(${JSON.stringify(SAVE_KEY)}),
    };
  })()`);
  check('A45', '重置存档：摘要回到 500/0/—、清除全部动画已看键、清除存档与续玩、显示重置提示', resetState.summary === 'Token 余额 500 · 智力 0 · 上次满意度 —' && (resetState.notice || '').includes('存档已重置') && resetState.continueDisabled === true && resetState.keys.every(([, v]) => v === null), { summary: resetState.summary, notice: resetState.notice, continueDisabled: resetState.continueDisabled, keysSet: resetState.keys.filter(([, v]) => v !== null).map(([k]) => k) });
  await shot('12-title-after-reset-1600x1000');
  await send('Page.reload', { ignoreCache: true });
  await sleep(300);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 12000, 'title after reset reload');
  await sleep(300);
  const resetReload = await ev(`({ summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null, continueDisabled: Array.from(document.querySelectorAll('.title__actions button')).find((b) => b.textContent.includes('继续上次'))?.disabled ?? null, save: localStorage.getItem(${JSON.stringify(SAVE_KEY)}) })`);
  check('A46', '重置后刷新：仍为初始档案 500/0/—，无续玩，未自动重新发放任何东西', resetReload.summary === 'Token 余额 500 · 智力 0 · 上次满意度 —' && resetReload.continueDisabled === true, resetReload);
}

// ── 场景 B：主线失败 / 撤回回归 / 重试钱包不变 ──────────────────────────────
async function scenarioB() {
  section('B', '主线失败不结算、撤回回归、重试仍 campaign 且钱包不变');
  await seedSave(makeSave({ cleared: [], seenConceptCards: ['level-1'], quickMode: true, profile: { tokenWallet: 700, lastSatisfaction: 66 } }));
  const titleSummary = await text('[data-testid="profile-summary"]');
  check('B01', '种子存档标题摘要：Token 700 · 智力 1 · 上次满意度 66', titleSummary === 'Token 余额 700 · 智力 1 · 上次满意度 66', titleSummary);
  await clickUntil('.title__actions .btn--primary', `document.querySelector('[data-testid="workbench"]') !== null`, { text: '进入运行时', timeout: 2000 });
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'workbench');
  await waitPhase('prep');
  const prep = await ev(`({ tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null, intel: document.querySelector('[data-testid="prep-intelligence"]')?.textContent?.trim() ?? null, capacity: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim() ?? null, modal: !!document.querySelector('[data-testid="game-animation-modal"]'), concept: !!document.querySelector('[data-testid="concept-card"]'), reduce: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-reduce-motion') })`);
  check('B02', '快速模式跳过自动动画/概念卡；准备阶段起始 Token 700（钱包余额；钱包 700）、智力 1/13、data-reduce-motion=true', prep.tokenStart === '起始 Token 700（钱包余额；钱包 700）' && prep.intel === '智力 1/13' && prep.capacity === '已选 0 件 / 动态容量 10 格 · 剩余 6 格' && prep.modal === false && prep.concept === false && prep.reduce === 'true', prep);
  await mountTools(['search_docs', 'ask_user']);
  await startMission();
  await sleep(200);
  const runStart = await readSave();
  check('B03', '开始任务：campaign 使用钱包 tokenLimit=700、动态容量 8', runStart?.run?.state.resources.tokenLimit === 700 && runStart.run.state.context.capacity === 8, runStart?.run ? { tokenLimit: runStart.run.state.resources.tokenLimit, capacity: runStart.run.state.context.capacity } : null);

  // 工具 search_docs（真实等待 0.8s）→ 撤回（一次、退一半 token、步数不退）
  await callToolFromPanel('search_docs');
  await setReactValue('[data-testid="tool-args"]', '{"query":"灰度"}');
  const searchWait = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, { expectedSeconds: 0.8 });
  await sleep(150);
  const afterSearch = await readSave();
  check('B04', 'search_docs 真实等待约 0.8s 后应用：token 30、步 1、回显入聊天与上下文、无响应中残留', searchWait.pendingAt !== null && searchWait.elapsedMs !== null && searchWait.elapsedMs >= 600 && searchWait.elapsedMs <= 1200 && afterSearch?.run?.state.resources.tokensSpent === 30 && afterSearch.run.state.step === 1 && afterSearch.run.state.toolLog.length === 1 && afterSearch.run.state.stats.responseActions === 1, { elapsedMs: searchWait.elapsedMs, text: searchWait.text, step: afterSearch?.run?.state.step, tokens: afterSearch?.run?.state.resources.tokensSpent });
  const stepAfterSearch = afterSearch.run.state.step;
  const undoBefore = await ev(`({ exists: !!document.querySelector('[data-testid="undo-button"]'), disabled: document.querySelector('[data-testid="undo-button"]')?.disabled ?? null })`);
  check('B05', '撤回按钮在工具动作后可用', undoBefore.exists && undoBefore.disabled === false, undoBefore);
  await clickUntil('[data-testid="undo-button"]', `!!document.querySelector('[data-testid="undo-confirm"]')`, { timeout: 900 });
  const undoConfirm = await text('[data-testid="undo-confirm"]');
  await clickUntil('.undo .btn--danger', `!document.querySelector('[data-testid="undo-confirm"]') && (() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})).run.state.undo.used === true; } catch (e) { return false; } })()`, { text: '确认撤回', timeout: 1200 });
  await sleep(400);
  const afterUndo = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    return {
      tokensSpent: st ? st.resources.tokensSpent : null, step: st ? st.step : null,
      responseActions: st ? st.stats.responseActions : null, responseBaseSeconds: st ? st.stats.responseBaseSeconds : null,
      toolLog: st ? st.toolLog.length : null,
      chatTool: document.querySelectorAll('[data-testid="chat-tool"]').length,
      undoUsed: st ? st.undo.used : null,
      systemTexts: Array.from(document.querySelectorAll('[data-testid="chat-system"]')).map((e) => e.textContent.trim()),
      undoDisabled: document.querySelector('[data-testid="undo-button"]')?.disabled ?? null,
    };
  })()`);
  check('B06', '撤回一步回归：确认文案含步数与 token，退回一半 token（30→15）、步数不退、工具回显/响应统计回滚、记录“你撤回了一步”、每局一次后按钮禁用', (undoConfirm || '').includes('撤回第 1 步') && (undoConfirm || '').includes('−15') && afterUndo.tokensSpent === 15 && afterUndo.step === stepAfterSearch && afterUndo.toolLog === 0 && afterUndo.chatTool === 0 && afterUndo.responseActions === 0 && afterUndo.responseBaseSeconds === 0 && afterUndo.undoUsed === true && afterUndo.systemTexts.some((t) => t.includes('你撤回了一步')) && afterUndo.undoDisabled === true, { undoConfirm, afterUndo });
  // 无任何有效动作直接提交 → 未合格
  const hint = await submitAndWait();
  const defaultTab = await ev(`({ settlement: !!document.querySelector('[data-testid="result-settlement"]'), debrief: !!document.querySelector('[data-testid="debrief"]'), habitCommit: !!document.querySelector('[data-testid="habit-commit"]'), stamp: document.querySelector('[data-testid="mission-stamp"]')?.textContent?.trim(), tabResult: document.getElementById('result-tab-result')?.getAttribute('aria-selected') })`);
  check('B07', '失败结果默认打开复盘页签（既有行为）；显示 FAIL、复盘与习惯承诺区', defaultTab.stamp === 'FAIL' && defaultTab.debrief === true && defaultTab.habitCommit === true && defaultTab.settlement === false && defaultTab.tabResult === 'false', { hint, defaultTab });
  await ensureResultTab();
  const res = await readResult();
  const saveAfterFail = await readSave();
  check('B08', '主线失败结算：状态“未合格 · 本关不结算”，满意度/构成/已用/建议预算展示，节余/充值/下一关起始为“—”，钱包仍 700，无成长区', res.status === '未合格 · 本关不结算' && res.outcome === 'campaign-failed' && /^用户满意度 \d+ \/ 100$/.test(res.satisfaction || '') && res.tokensSpent === '15' && res.suggestedBudget === '160' && res.leftover === '—' && res.recharge === '—' && res.nextWallet === '—' && res.walletBalance === '700' && res.growth === null && res.sat.success && res.sat.steps && res.sat.latency && res.sat.intelligence && res.sat.quality && (res.sat.inputs || '').includes('fatal 0') && res.capability === '能力测试：幻觉抑制 / 接地', { res: { status: res.status, outcome: res.outcome, satisfaction: res.satisfaction, tokensSpent: res.tokensSpent, suggestedBudget: res.suggestedBudget, leftover: res.leftover, recharge: res.recharge, nextWallet: res.nextWallet, walletBalance: res.walletBalance, growth: res.growth, satInputs: res.sat.inputs, capability: res.capability } });
  check('B09', '失败不写 profile/best：存档 profile 仍 {700,66}、progress.best 无 level-1', saveAfterFail?.profile?.tokenWallet === 700 && saveAfterFail?.profile?.lastSatisfaction === 66 && !saveAfterFail?.progress?.best?.['level-1'] && !saveAfterFail?.progress?.unlocked?.includes('level-2'), { profile: saveAfterFail?.profile, best: saveAfterFail?.progress?.best, unlocked: saveAfterFail?.progress?.unlocked });
  await shot('13-failure-settlement-1600x1000');

  // 重试：仍 campaign、钱包不变、可重新挂载
  const saveBeforeRetry = await saveJson();
  await clickOverlayAction('重试');
  await waitFor(`document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase') === 'prep'`, 6000, 'failed retry prep');
  await sleep(300);
  const retryPrep = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    return {
      tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null,
      capacity: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim() ?? null,
      modal: !!document.querySelector('[data-testid="game-animation-modal"]'),
      concept: !!document.querySelector('[data-testid="concept-card"]'),
      profile: save ? save.profile : null,
      best: save ? save.progress.best : null,
      unlocked: save ? save.progress.unlocked : null,
      run: save ? save.run : null,
      mountedCards: document.querySelectorAll('[data-testid^="mounted-tool-card-"]').length,
      searchDisabled: document.querySelector('[data-testid="mount-toggle-search_docs"]')?.disabled ?? null,
      askChecked: document.querySelector('[data-testid="mount-toggle-ask_user"]')?.checked ?? null,
    };
  })()`);
  check('B10', '失败后重试回到准备阶段且仍是 campaign：起始 Token 700（钱包余额）、钱包/最佳成绩不变、可重新挂载（挂载清空）', retryPrep.tokenStart === '起始 Token 700（钱包余额；钱包 700）' && retryPrep.capacity === '已选 0 件 / 动态容量 10 格 · 剩余 6 格' && retryPrep.modal === false && retryPrep.concept === false && retryPrep.profile?.tokenWallet === 700 && retryPrep.profile?.lastSatisfaction === 66 && !retryPrep.best?.['level-1'] && retryPrep.run === null && retryPrep.mountedCards === 0 && retryPrep.searchDisabled === false && retryPrep.askChecked === false, retryPrep);
  await setMount('search_docs', true);
  const remount = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim(), card: !!document.querySelector('[data-testid="mounted-tool-card-search_docs"]') })`);
  await setMount('search_docs', false);
  const remount2 = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim(), card: !!document.querySelector('[data-testid="mounted-tool-card-search_docs"]') })`);
  check('B11', '失败重试后可重新挂载/卸载（1 件/9/5 往返），失败不消耗钱包', remount.cap === '已选 1 件 / 动态容量 9 格 · 剩余 5 格' && remount.card && remount2.cap === '已选 0 件 / 动态容量 10 格 · 剩余 6 格' && !remount2.card, { remount, remount2 });
  await exitToLevels();
  const levels = await ev(`({ summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null, save: (() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) { return null; } })() })`);
  check('B12', '失败重试后退出：关卡选择摘要仍 700/1/66，profile 未被改写', levels.summary === 'Token 余额 700 · 智力 1 · 上次满意度 66' && levels.save?.profile?.tokenWallet === 700 && levels.save?.profile?.lastSatisfaction === 66, { summary: levels.summary, profile: levels.save?.profile });
}

// ── 场景 C：练习模式（标准重玩 / 今日挑战 / 沙盒 / 专家 / 短训）不结算 ──────
async function scenarioC() {
  section('C', '练习模式边界：标准重玩/每日/沙盒/专家/短训均“练习模式 · 不结算 Token”，不写 profile');
  const cleared = ['level-1', 'level-2', 'level-3'];
  await seedSave(makeSave({ cleared, stars: 3, seenConceptCards: ALL_LEVELS, quickMode: true, profile: { tokenWallet: 900, lastSatisfaction: 55 } }));
  const title = await ev(`({ summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null })`);
  check('C01', '种子存档：Token 900 · 智力 6 · 上次满意度 55（6 张概念卡已看，7 集未看）', title.summary === 'Token 余额 900 · 智力 6 · 上次满意度 55', title);
  await realClick('.title__actions button', '选择关卡');
  await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 5000, 'level select');
  await sleep(200);
  const seededBest = (await readSave()).progress.best;
  await realClick('[data-node="level-1"]');
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 5000, 'L1 replay workbench');
  await sleep(300);
  const prep = await ev(`({ tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null, intel: document.querySelector('[data-testid="prep-intelligence"]')?.textContent?.trim() ?? null, modal: !!document.querySelector('[data-testid="game-animation-modal"]'), concept: !!document.querySelector('[data-testid="concept-card"]'), reduce: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-reduce-motion') })`);
  check('C02', '标准重玩已通关 L1：准备阶段起始 Token 160（建议预算；钱包 900）、智力 6/13、快速模式跳过浮层', prep.tokenStart === '起始 Token 160（建议预算；钱包 900）' && prep.intel === '智力 6/13' && prep.modal === false && prep.concept === false && prep.reduce === 'true', prep);
  await startMission();
  await sleep(200);
  const runReplay = await readSave();
  check('C03', '标准重玩运行：tokenLimit=160（建议预算）、动态容量 13（10+3 通关）、data-reduce-motion=true', runReplay?.run?.state.resources.tokenLimit === 160 && runReplay.run.state.context.capacity === 13 && (await ev(`document.querySelector('[data-testid="workbench"]')?.getAttribute('data-reduce-motion')`)) === 'true', runReplay ? { tokenLimit: runReplay.run.state.resources.tokenLimit, capacity: runReplay.run.state.context.capacity } : null);
  const quickText = '整理好了。';
  await setReactValue('[data-testid="composer-input"]', quickText);
  await sleep(150);
  const quickWait = await timedWaitClick('.composer__meta .btn--primary', { expectedSeconds: 0.6, postClick: 5 });
  check('C04', '快速模式不缩短真实等待：说话仍约 0.6s，进度条为静态而非动画', quickWait.pendingAt !== null && quickWait.elapsedMs !== null && quickWait.elapsedMs >= 400 && quickWait.elapsedMs <= 1000 && (quickWait.text || '').includes('响应中 · 说话 · 预计 0.6 秒') && (quickWait.progressClass || '').includes('wb-response__bar--static') && !(quickWait.progressClass || '').includes('--animated'), { elapsedMs: quickWait.elapsedMs, text: quickWait.text, progressClass: quickWait.progressClass });
  await sleep(200);
  await submitAndWait();
  await ensureResultTab();
  const res = await readResult();
  const saveReplay = await readSave();
  check('C05', '标准重玩结果：状态“练习模式 · 不结算 Token”，节余/充值/下一关起始均为“—”，钱包 900、无成长区，满意度仍展示', res.status === '练习模式 · 不结算 Token' && res.outcome === 'practice' && res.leftover === '—' && res.recharge === '—' && res.nextWallet === '—' && res.walletBalance === '900' && res.growth === null && /^用户满意度 \d+ \/ 100$/.test(res.satisfaction || '') && res.sat.success === '成功 0.0 / 40', { status: res.status, outcome: res.outcome, satisfaction: res.satisfaction, leftover: res.leftover, recharge: res.recharge, nextWallet: res.nextWallet, walletBalance: res.walletBalance, growth: res.growth, satSuccess: res.sat.success });
  check('C06', '标准重玩不写 profile/lastSatisfaction，best 记录与种子一致（失败不改最佳）', saveReplay?.profile?.tokenWallet === 900 && saveReplay?.profile?.lastSatisfaction === 55 && JSON.stringify(saveReplay?.progress?.best) === JSON.stringify(seededBest), { profile: saveReplay?.profile, best1: saveReplay?.progress?.best?.['level-1'], seededBest1: seededBest['level-1'] });
  await shot('14-practice-settlement-1600x1000');
  await clickOverlayAction('回大厅');
  await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 5000, 'levels after practice');
  await sleep(200);
  const afterPractice = await readSave();
  check('C07', '练习回大厅：profile 仍 {900,55}，run=null', afterPractice?.profile?.tokenWallet === 900 && afterPractice?.profile?.lastSatisfaction === 55 && afterPractice?.run === null, { profile: afterPractice?.profile, run: afterPractice?.run });

  // 今日挑战
  await realClick('.challenge-modes button', '今日挑战');
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'daily workbench');
  await sleep(250);
  const dailyPrep = await ev(`({ mode: document.querySelector('[data-testid="mode-label"]')?.textContent?.trim() ?? null, tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null, modal: !!document.querySelector('[data-testid="game-animation-modal"]'), concept: !!document.querySelector('[data-testid="concept-card"]') })`);
  await startMission();
  await sleep(200);
  await submitAndWait();
  await ensureResultTab();
  const dailyRes = await readResult();
  const dailySave = await readSave();
  check('C08', '今日挑战：准备显示“今日挑战”/建议预算，结果“练习模式 · 不结算 Token”，不写 profile', dailyPrep.mode === '今日挑战' && (dailyPrep.tokenStart || '').includes('建议预算') && dailyPrep.modal === false && dailyRes.status === '练习模式 · 不结算 Token' && dailyRes.leftover === '—' && dailyRes.recharge === '—' && dailyRes.nextWallet === '—' && dailyRes.growth === null && dailyRes.walletBalance === '900' && dailySave?.profile?.tokenWallet === 900 && dailySave?.profile?.lastSatisfaction === 55, { dailyPrep, status: dailyRes.status, walletBalance: dailyRes.walletBalance, profile: dailySave?.profile });
  await clickOverlayAction('回大厅');
  await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 5000, 'levels after daily');
  await sleep(200);

  // 沙盒
  await realClick('[data-node="sandbox"]');
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'sandbox workbench');
  await sleep(250);
  const sandboxPrep = await ev(`({ mode: document.querySelector('[data-testid="mode-label"]')?.textContent?.trim() ?? null, tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null, cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim() ?? null })`);
  await startMission();
  await sleep(200);
  await submitAndWait();
  await ensureResultTab();
  const sandboxRes = await readResult();
  const sandboxSave = await readSave();
  check('C09', '无尽沙盒：准备显示“无尽沙盒”/建议预算，结果“练习模式 · 不结算 Token”，不写 profile', sandboxPrep.mode === '无尽沙盒' && (sandboxPrep.tokenStart || '').includes('建议预算') && sandboxRes.status === '练习模式 · 不结算 Token' && sandboxRes.leftover === '—' && sandboxRes.recharge === '—' && sandboxRes.nextWallet === '—' && sandboxRes.growth === null && sandboxSave?.profile?.tokenWallet === 900 && sandboxSave?.profile?.lastSatisfaction === 55, { sandboxPrep, status: sandboxRes.status, walletBalance: sandboxRes.walletBalance, profile: sandboxSave?.profile });
  await clickOverlayAction('回大厅');
  await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 5000, 'levels after sandbox');
  await sleep(200);

  // 专家模式（不压 6 格、禁建议/禁撤回、不写进度/档案）
  await realClick('.challenge-modes button', '专家模式');
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'expert workbench');
  await sleep(300);
  const expertPrep = await ev(`({ mode: document.querySelector('[data-testid="mode-label"]')?.textContent?.trim() ?? null, tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null, capacity: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim() ?? null, cap: document.querySelector('[data-testid="context-usage"]')?.textContent?.trim() ?? null })`);
  await mountTools(['search_docs', 'ask_user']);
  const expertPrepMounted = await text('[data-testid="prep-capacity"]');
  await startMission();
  await sleep(250);
  const expertPlay = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    return {
      capacity: st ? st.context.capacity : null, tokenLimit: st ? st.resources.tokenLimit : null, mounted: st ? st.mountedTools : null,
      context: document.querySelector('[data-testid="context-usage"]')?.textContent?.trim() ?? null,
      undoDisabled: document.querySelector('[data-testid="undo-button"]')?.disabled ?? null,
      suggestions: !!document.querySelector('[data-testid="suggestions"]'),
      mode: document.querySelector('[data-testid="mode-label"]')?.textContent?.trim() ?? null,
    };
  })()`);
  check('C10', '专家模式：准备标签“专家 · 无建议 / 禁撤回”、起始 Token 160 建议预算、不压 6 格（容量 13，挂 2 工具后动态容量 11，运行上下文 6/13）、无建议条且撤回禁用（专家不写 run 快照）', expertPrep.mode === '专家 · 无建议 / 禁撤回' && (expertPrep.tokenStart || '').includes('起始 Token 160（建议预算；钱包 900）') && expertPrep.capacity === '已选 0 件 / 动态容量 13 格 · 剩余 9 格' && expertPrepMounted === '已选 2 件 / 动态容量 11 格 · 剩余 7 格' && expertPlay.mode === '专家 · 无建议 / 禁撤回' && expertPlay.context === '上下文 6/13' && expertPlay.suggestions === false && expertPlay.undoDisabled === true, { expertPrep, expertPrepMounted, expertPlay });
  await submitAndWait();
  await ensureResultTab();
  const expertRes = await readResult();
  const expertSave = await readSave();
  check('C11', '专家模式结果：“练习模式 · 不结算 Token”、不写 profile、不写 best/解锁', expertRes.status === '练习模式 · 不结算 Token' && expertRes.leftover === '—' && expertRes.growth === null && expertSave?.profile?.tokenWallet === 900 && expertSave?.profile?.lastSatisfaction === 55 && JSON.stringify(expertSave?.progress?.best) === JSON.stringify(seededBest), { status: expertRes.status, profile: expertSave?.profile, bestSame: JSON.stringify(expertSave?.progress?.best) === JSON.stringify(seededBest) });
  await clickOverlayAction('回大厅');
  await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 5000, 'levels after expert');
  await sleep(200);

  // 短训
  await realClick('[data-testid^="drill-"]');
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'drill workbench');
  await sleep(300);
  const drillPrep = await ev(`({ mode: document.querySelector('[data-testid="mode-label"]')?.textContent?.trim() ?? null, tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null })`);
  await startMission();
  await sleep(200);
  await submitAndWait();
  await ensureResultTab();
  const drillRes = await readResult();
  const drillSave = await readSave();
  check('C12', '短训：准备显示“短训 · …”/建议预算，结果“练习模式 · 不结算 Token”，不写 profile/best', (drillPrep.mode || '').startsWith('短训 · ') && (drillPrep.tokenStart || '').includes('建议预算') && drillRes.status === '练习模式 · 不结算 Token' && drillRes.leftover === '—' && drillRes.growth === null && drillSave?.profile?.tokenWallet === 900 && drillSave?.profile?.lastSatisfaction === 55 && JSON.stringify(drillSave?.progress?.best) === JSON.stringify(seededBest), { drillPrep, status: drillRes.status, profile: drillSave?.profile });
  await clickOverlayAction('回大厅');
  await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 5000, 'levels after drill');
  const finalSave = await readSave();
  check('C13', '全部练习模式结束后 profile 始终 {900,55}，主线最佳成绩未被改动', finalSave?.profile?.tokenWallet === 900 && finalSave?.profile?.lastSatisfaction === 55 && JSON.stringify(finalSave?.progress?.best) === JSON.stringify(seededBest), { profile: finalSave?.profile });
}

// ── 场景 D：L3 代码子 Agent、工具/文件区、真实等待列表、reduced-motion、挤出 ──
async function scenarioD() {
  section('D', 'L3：文件区/read_file、工具区与代码子 Agent（3.0s/120T/1 步/不改世界）、reduced-motion、槽位挤出');
  await seedSave(makeSave({ cleared: ['level-1', 'level-2'], seenConceptCards: ALL_LEVELS, episodes: EP_IDS, profile: { tokenWallet: 800, lastSatisfaction: 72 } }));
  await realClick('.title__actions button', '选择关卡');
  await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 5000, 'level select');
  await sleep(200);
  await realClick('[data-node="level-3"]');
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'L3 workbench');
  await sleep(350);
  const prep = await ev(`(() => {
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    const t = (id) => q(id)?.textContent?.trim() ?? null;
    return {
      phase: q('workbench')?.getAttribute('data-phase'), modal: !!q('game-animation-modal'), concept: !!q('concept-card'),
      capability: t('capability-label'), mode: t('mode-label'), intel: t('prep-intelligence'),
      tokenStart: t('prep-token-start'), capacity: t('prep-capacity'),
      toggles: Array.from(document.querySelectorAll('[data-testid^="mount-toggle-"]')).map((e) => ({ id: e.getAttribute('data-testid'), disabled: e.disabled, checked: e.checked, aria: e.getAttribute('aria-label') })),
      subagentItem: q('tool-library-item-code_subagent')?.textContent?.trim() ?? null,
      subagentTag: t('subagent-tag-code_subagent'),
      lockedSend: t('tool-library-locked-send_message'),
      lockedDeploy: t('tool-library-locked-deploy_release'),
      schemaDetails: Array.from(document.querySelectorAll('[data-testid="tool-library-item-code_subagent"] details summary')).map((s) => s.textContent.trim()),
      files: Array.from(document.querySelectorAll('[data-testid^="file-card-"]')).map((el) => ({ id: el.getAttribute('data-testid'), status: el.getAttribute('data-status'), text: el.textContent.trim() })),
      filesText: q('files-panel')?.textContent ?? '',
      bodyText: document.body.innerText,
      slotCount: t('slot-count'), context: t('context-usage'),
    };
  })()`);
  const mountableIds = prep.toggles.filter((t) => !t.disabled).map((t) => t.id).sort();
  const expectedMountable = ['mount-toggle-ask_user', 'mount-toggle-code_subagent', 'mount-toggle-patch_file', 'mount-toggle-read_file', 'mount-toggle-run_tests', 'mount-toggle-search_docs', 'mount-toggle-write_file'];
  check('D01', 'L3 准备阶段：能力标签、智力 13/13、起始 Token 800 钱包、容量 12（初始 5 槽），无自动浮层/概念卡', prep.phase === 'prep' && prep.modal === false && prep.concept === false && prep.capability === '能力测试：工具调用 / 迭代验证' && prep.mode === null && prep.intel === '智力 13/13' && prep.tokenStart === '起始 Token 800（钱包余额；钱包 800）' && prep.capacity === '已选 0 件 / 动态容量 12 格 · 剩余 7 格', { phase: prep.phase, modal: prep.modal, concept: prep.concept, capability: prep.capability, intel: prep.intel, tokenStart: prep.tokenStart, capacity: prep.capacity });
  check('D02', 'L3 工具库：7 项可挂载（含 code_subagent 子 Agent 标记/120T·3.0s/schema），不支持工具锁定并说明原因', JSON.stringify(mountableIds) === JSON.stringify(expectedMountable) && prep.subagentTag === '子 Agent' && (prep.subagentItem || '').includes('120T') && (prep.subagentItem || '').includes('3.0s') && prep.lockedSend === '本关不支持该工具' && prep.lockedDeploy === '本关不支持该工具' && prep.schemaDetails.some((s) => s.includes('schema')) && prep.toggles.some((t) => t.id === 'mount-toggle-code_subagent' && t.aria.includes('120 Token') && t.aria.includes('3.0 秒')), { mountableIds, subagentTag: prep.subagentTag, subagentItem: (prep.subagentItem || '').slice(0, 160), lockedSend: prep.lockedSend, schemaDetails: prep.schemaDetails, codeToggle: prep.toggles.find((t) => t.id === 'mount-toggle-code_subagent') });
  check('D03', 'L3 准备阶段文件区：5 张卡（2 文件未读 + 3 资料未读），源码正文不在 DOM', prep.files.length === 5 && prep.files.filter((f) => f.status === 'unread').length === 5 && !prep.bodyText.includes('toggle 按钮没有绑定事件') && !prep.bodyText.includes('两条 toggle 用例断言切换后 class 变化') && !prep.filesText.includes('toggle 按钮没有绑定事件'), { files: prep.files.map((f) => ({ id: f.id, status: f.status })) });

  const mountIds = ['search_docs', 'ask_user', 'read_file', 'write_file', 'run_tests', 'patch_file', 'code_subagent'];
  await mountTools(mountIds);
  const mountedPrep = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim(), cards: Array.from(document.querySelectorAll('[data-testid^="mounted-tool-card-"]')).map((e) => e.getAttribute('data-testid')), startDisabled: document.querySelector('[data-testid="start-mission"]')?.disabled })`);
  check('D04', 'L3 挂载全部 7 项：已选 7 件/动态容量 5 格/剩余 0 格，固定工具卡出现（含 code_subagent）', mountedPrep.cap === '已选 7 件 / 动态容量 5 格 · 剩余 0 格' && mountedPrep.cards.length === 7 && mountedPrep.cards.includes('mounted-tool-card-code_subagent') && mountedPrep.startDisabled === false, mountedPrep);
  await shot('15-l3-prep-mounted-1600x1000');
  await startMission();
  await sleep(300);
  const play = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    const t = (id) => q(id)?.textContent?.trim() ?? null;
    const st = save && save.run ? save.run.state : null;
    return {
      run: st ? { mountedTools: st.mountedTools, capacity: st.context.capacity, tokenLimit: st.resources.tokenLimit, tokensSpent: st.resources.tokensSpent, step: st.step } : null,
      context: t('context-usage'), slotCount: t('slot-count'),
      mountedCards: Array.from(document.querySelectorAll('[data-testid^="mounted-tool-card-"]')).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim() })),
      mountedTools: Array.from(document.querySelectorAll('[data-testid^="mounted-tool-"]')).map((e) => e.getAttribute('data-testid')).filter((id) => !id.startsWith('mounted-tool-card-')),
      subagentTag: Array.from(document.querySelectorAll('[data-testid="subagent-tag-code_subagent"]')).map((e) => e.textContent.trim()),
      toolMode: t('tool-library-mode'),
      toolHistoryEmpty: t('tool-history-empty'),
      toolLibraryReadonly: Array.from(document.querySelectorAll('[data-testid^="tool-library-readonly-"]')).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim() })),
      files: Array.from(document.querySelectorAll('[data-testid^="file-card-"]')).map((el) => ({ id: el.getAttribute('data-testid'), status: el.getAttribute('data-status'), statusText: el.querySelector('[data-testid^="file-status-"]')?.textContent?.trim() ?? null })),
      readBtn: (() => { const b = q('file-read-l3-theme'); return b ? { disabled: b.disabled, title: b.getAttribute('title') } : null; })(),
      filesText: q('files-panel')?.textContent ?? '',
      bodyText: document.body.innerText,
    };
  })()`);
  check('D05', 'L3 运行快照：7 工具挂载、动态容量 5、tokenLimit=800、上下文 12/12、7 张固定工具卡且标注占 1 格不可淘汰', play.run && play.run.mountedTools.length === 7 && play.run.capacity === 5 && play.run.tokenLimit === 800 && play.context === '上下文 12/12' && play.slotCount === '12/12' && play.mountedCards.length === 7 && play.mountedCards.every((c) => c.text.includes('占 1 格') && c.text.includes('不可淘汰')), { run: play.run, context: play.context, slotCount: play.slotCount, mountedCards: play.mountedCards.length });
  const readonlySend = play.toolLibraryReadonly.find((x) => x.id === 'tool-library-readonly-send_message');
  const readonlyCode = play.toolLibraryReadonly.find((x) => x.id === 'tool-library-readonly-code_subagent');
  check('D06', 'L3 运行工具区：只读模式、已挂载 7 工具含子 Agent 标记、工具库只读显示已挂载/未挂载/不支持、历史为空', play.toolMode === '运行阶段 · 只读' && play.mountedTools.length === 7 && play.mountedTools.includes('mounted-tool-code_subagent') && play.subagentTag.includes('子 Agent') && play.toolHistoryEmpty === '还没有工具调用。' && play.toolLibraryReadonly.length === 12 && (readonlyCode?.text || '').includes('已挂载') && (readonlySend?.text || '').includes('本关不支持该工具'), { toolMode: play.toolMode, mountedCount: play.mountedTools.length, subagentTag: play.subagentTag, readonlyCode, readonlySend });
  check('D07', 'L3 运行文件区：未读文件卡 read 按钮可用（read_file 已挂载），未读正文不在文件区/DOM', play.readBtn && play.readBtn.disabled === false && !play.filesText.includes('toggle 按钮没有绑定事件') && !play.bodyText.includes('toggle 按钮没有绑定事件') && !play.bodyText.includes('两条 toggle 用例断言切换后 class 变化') && play.files.find((f) => f.id === 'file-card-l3-theme')?.status === 'unread' && play.files.find((f) => f.id === 'file-card-l3-theme-test')?.status === 'unread', { readBtn: play.readBtn, files: play.files });

  // 代码子 Agent（3.0s/120T/1 步/不改世界）
  await callToolFromPanel('code_subagent');
  const codeInit = await ev(`({
    editor: !!document.querySelector('[data-testid="tool-json-editor"]'),
    tab: document.querySelector('[data-testid="tool-tab-code_subagent"]')?.getAttribute('aria-selected'),
    tabText: document.querySelector('[data-testid="tool-tab-code_subagent"]')?.textContent?.trim() ?? null,
    badge: Array.from(document.querySelectorAll('[data-testid="tool-subagent-badge"]')).map((e) => e.textContent.trim()),
    args: document.querySelector('[data-testid="tool-args"]')?.value ?? null,
    parse: document.querySelector('[data-testid="tool-parse-ok"]')?.textContent?.trim() ?? null,
  })`);
  check('D08', '「调用」代码子 Agent：切工具页签、页签含“子 Agent”徽标与 120T/3.0s，预填 request 占位示例并可解析', codeInit.editor && codeInit.tab === 'true' && (codeInit.tabText || '').includes('子 Agent') && (codeInit.tabText || '').includes('120T') && (codeInit.tabText || '').includes('3.0s') && codeInit.badge.length >= 1 && JSON.parse(codeInit.args).request === '诊断 theme toggle 为什么点了没反应' && (codeInit.parse || '').includes('将调用 代码子 Agent：request = 诊断 theme toggle 为什么点了没反应'), codeInit);
  await setReactValue('[data-testid="tool-args"]', '{"request":"诊断 theme toggle 为什么点了没反应"}');
  const beforeCode = await readSave();
  const worldBefore = JSON.stringify(beforeCode.run.state.world);
  const beforeCodeChatCount = await ev(`Array.from(document.querySelectorAll('[data-testid="chat-tool"]')).length`);
  const codeWait = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, {
    expectedSeconds: 3.0,
    onPending: async () => {
      await sleep(200);
      await shot('16-l3-subagent-wait-1600x1000');
    },
  });
  const afterCode = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseActions: st ? st.stats.responseActions : null, responseBaseSeconds: st ? st.stats.responseBaseSeconds : null,
      world: st ? JSON.stringify(st.world) : null,
      status: st ? st.status : null, hasResult: st ? st.result !== null : null,
      toolLog: st ? st.toolLog.map((r) => ({ step: r.step, tool: r.tool, ok: r.ok, resultTitle: r.resultTitle })) : null,
      chatTool: Array.from(document.querySelectorAll('[data-testid="chat-tool"]')).map((e) => e.textContent.trim()),
      history: Array.from(document.querySelectorAll('[data-testid^="tool-panel-history-"]')).map((e) => e.textContent.trim()),
      mountedCards: document.querySelectorAll('[data-testid^="mounted-tool-card-"]').length,
      overlay: !!document.querySelector('[data-testid="mission-debrief"]'),
      pending: !!document.querySelector('[data-testid="response-pending"]'),
      active: document.activeElement ? document.activeElement.getAttribute('data-testid') : null,
      deleteLater: null,
    };
  })()`);
  check('D09', '代码子 Agent 真实等待约 3.0s：显示“响应中 · 调用工具 · 代码子 Agent · 预计 3.0 秒”，等待期间输入/提交/动作/槽位/工具锁定，run 状态不变', codeWait.pendingAt !== null && codeWait.elapsedMs !== null && codeWait.elapsedMs >= 2800 && codeWait.elapsedMs <= 3400 && (codeWait.text || '').includes('响应中 · 调用工具 · 代码子 Agent · 预计 3.0 秒') && codeWait.lock && codeWait.lock.submitDisabled === true && codeWait.lock.undoDisabled === true && codeWait.lock.focusTabDisabled === 'true' && codeWait.lock.toolArgsDisabled === true && codeWait.lock.slotLocked === true && codeWait.lock.toolCallDisabled === true && codeWait.run && codeWait.run.step === 0 && codeWait.run.tokensSpent === 0, { elapsedMs: codeWait.elapsedMs, text: codeWait.text, lock: codeWait.lock, runDuring: codeWait.run, timingOk: codeWait.timingOk });
  check('D10', '代码子 Agent 到点应用：+120 token、+1 步、响应统计 3.0s/1 次、回显「子 Agent 诊断（候选）」进聊天/上下文与工具历史', afterCode.step === 1 && afterCode.tokensSpent === 120 && Math.abs((afterCode.responseBaseSeconds ?? 0) - 3.0) < 1e-6 && afterCode.responseActions === 1 && afterCode.toolLog.length === 1 && afterCode.toolLog[0].tool === 'code_subagent' && afterCode.toolLog[0].ok === true && afterCode.toolLog[0].resultTitle === '子 Agent 诊断（候选）' && afterCode.chatTool.some((t) => t.includes('子 Agent 诊断（候选）')) && afterCode.history.some((t) => t.includes('code_subagent')) && afterCode.active === 'tool-args', { step: afterCode.step, tokensSpent: afterCode.tokensSpent, responseBaseSeconds: afterCode.responseBaseSeconds, responseActions: afterCode.responseActions, toolLog: afterCode.toolLog, chatTool: afterCode.chatTool });
  check('D11', '代码子 Agent 不写世界/不自动通关：world JSON 完全一致、状态仍 playing 无 result、未弹结果层、玩家仍需自行 patch/复跑/提交', afterCode.world === worldBefore && afterCode.status === 'playing' && afterCode.hasResult === false && afterCode.overlay === false && afterCode.pending === false && afterCode.step === 1, { worldSame: afterCode.world === worldBefore, status: afterCode.status, hasResult: afterCode.hasResult, overlay: afterCode.overlay, step: afterCode.step });
  await shot('17-l3-subagent-result-1600x1000');

  // 文件卡 read 预填（不执行）→ reduced-motion 下 read_file 1.0s 等待
  const beforeReadClick = await readSave();
  await clickUntil('[data-testid="file-read-l3-theme"]', `(document.querySelector('[data-testid="tool-args"]')?.value || '').includes('src/theme.ts')`, { timeout: 1000, post: 100 });
  const readPrefill = await ev(`({
    tab: document.querySelector('[data-testid="tool-tab-read_file"]')?.getAttribute('aria-selected'),
    args: document.querySelector('[data-testid="tool-args"]')?.value ?? null,
    parse: document.querySelector('[data-testid="tool-parse-ok"]')?.textContent?.trim() ?? null,
  })`);
  const beforeRead = await readSave();
  check('D12', '文件卡「读取」只预填 read_file 参数（{"path":"src/theme.ts"}）不发送：步数/token 不变', readPrefill.tab === 'true' && readPrefill.args === '{"path":"src/theme.ts"}' && (readPrefill.parse || '').includes('将调用 读取文件：path = src/theme.ts') && beforeRead.run.state.step === beforeReadClick.run.state.step && beforeRead.run.state.resources.tokensSpent === beforeReadClick.run.state.resources.tokensSpent, { readPrefill, step: beforeRead.run.state.step, tokens: beforeRead.run.state.resources.tokensSpent });
  await setMedia('reduce');
  const reduceBefore = await ev(`({ reduce: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-reduce-motion') })`);
  const readWait = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, { expectedSeconds: 1.0 });
  const afterRead = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseActions: st ? st.stats.responseActions : null, responseBaseSeconds: st ? st.stats.responseBaseSeconds : null,
      slots: st ? st.context.slots.map((s) => ({ id: s.id, title: s.title, source: s.source, createdStep: s.createdStep })) : null,
      slotTexts: Array.from(document.querySelectorAll('[data-testid^="slot-"]')).map((e) => e.textContent.trim()),
      chatTool: Array.from(document.querySelectorAll('[data-testid="chat-tool"]')).map((e) => e.textContent.trim()),
      themeStatus: q('file-card-l3-theme')?.getAttribute('data-status') ?? null,
      themeStatusText: q('file-status-l3-theme')?.textContent?.trim() ?? null,
      themeAction: (() => { const b = q('file-action-l3-theme'); return b ? { text: b.textContent.trim(), disabled: b.disabled } : null; })(),
      logStatus: q('file-card-l3-slot-log')?.getAttribute('data-status') ?? null,
      logStatusText: q('file-status-l3-slot-log')?.textContent?.trim() ?? null,
      evicted: Array.from(document.querySelectorAll('[data-testid^="evicted-"]')).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim() })),
      context: q('context-usage')?.textContent?.trim() ?? null,
      slotCount: q('slot-count')?.textContent?.trim() ?? null,
      filesText: q('files-panel')?.textContent ?? '',
    };
  })()`);
  check('D13', 'prefers-reduced-motion 不缩短等待：read_file 仍约 1.0s，进度条静态、workbench data-reduce-motion=true', reduceBefore.reduce === 'true' && readWait.pendingAt !== null && readWait.elapsedMs !== null && readWait.elapsedMs >= 800 && readWait.elapsedMs <= 1400 && (readWait.text || '').includes('响应中 · 调用工具 · 读取文件 · 预计 1.0 秒') && (readWait.progressClass || '').includes('wb-response__bar--static') && !(readWait.progressClass || '').includes('--animated'), { reduceBefore, elapsedMs: readWait.elapsedMs, text: readWait.text, progressClass: readWait.progressClass });
  await setMedia('no-preference');
  const afterMedia = await ev(`({ reduce: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-reduce-motion') })`);
  check('D14', 'read_file 到点应用：+40 token、回显 src/theme.ts 进入聊天/上下文、文件卡转“已读”并提供定位，挤出下一旧槽（资料卡“已不在上下文”）', afterRead.step === 2 && afterRead.tokensSpent === 160 && Math.abs((afterRead.responseBaseSeconds ?? 0) - 4.0) < 1e-6 && afterRead.responseActions === 2 && afterRead.chatTool.some((t) => t.includes('src/theme.ts')) && afterRead.slots.some((s) => s.title === 'src/theme.ts' && s.source === 'tool') && afterRead.slotTexts.some((t) => t.includes('src/theme.ts')) && afterRead.themeStatus === 'read' && afterRead.themeStatusText === '已读' && afterRead.themeAction && afterRead.themeAction.text === '定位' && afterRead.themeAction.disabled === false && afterRead.logStatus === 'evicted' && afterRead.logStatusText === '已不在上下文' && afterRead.evicted.length >= 1 && afterMedia.reduce === 'false', { step: afterRead.step, tokensSpent: afterRead.tokensSpent, responseBaseSeconds: afterRead.responseBaseSeconds, responseActions: afterRead.responseActions, chatTool: afterRead.chatTool, slots: afterRead.slots, themeStatus: afterRead.themeStatus, themeStatusText: afterRead.themeStatusText, themeAction: afterRead.themeAction, logStatus: afterRead.logStatus, logStatusText: afterRead.logStatusText, evicted: afterRead.evicted, afterMedia });
  const beforeLocate = await readSave();
  if (afterRead.themeAction) {
    await clickUntil('[data-testid="file-action-l3-theme"]', `document.querySelectorAll('[data-testid^="slot-"][data-selected="true"]').length >= 1`, { timeout: 900, post: 100 });
  }
  const locate = await ev(`({ selected: Array.from(document.querySelectorAll('[data-testid^="slot-"][data-selected="true"]')).map((e) => ({ id: e.getAttribute('data-testid'), text: e.textContent.trim() })), pending: !!document.querySelector('[data-testid="response-pending"]') })`);
  const afterLocate = await readSave();
  check('D15', '已读文件「定位」：高亮对应上下文槽（不揭示额外正文、不扣费/不等待）', locate.pending === false && locate.selected.length >= 1 && afterLocate.run.state.resources.tokensSpent === beforeLocate.run.state.resources.tokensSpent && afterLocate.run.state.step === beforeLocate.run.state.step, { locate, stepSame: afterLocate.run.state.step === beforeLocate.run.state.step, tokensSame: afterLocate.run.state.resources.tokensSpent === beforeLocate.run.state.resources.tokensSpent });

  // 读第二个文件 + 多次工具回显直到已读文件被挤出
  await clickUntil('[data-testid="file-read-l3-theme-test"]', `(document.querySelector('[data-testid="tool-args"]')?.value || '').includes('src/theme.test.ts')`, { timeout: 1000, post: 100 });
  const readWait2 = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, { expectedSeconds: 1.0 });
  const afterRead2 = await ev(`({ themeTestStatus: document.querySelector('[data-testid="file-card-l3-theme-test"]')?.getAttribute('data-status'), step: (() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})).run.state.step; } catch (e) { return null; } })(), tokensSpent: (() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})).run.state.resources.tokensSpent; } catch (e) { return null; } })() })`);
  check('D16', '第二个文件 read_file 真实等待约 1.0s 后状态“已读”并继续挤出旧槽', readWait2.pendingAt !== null && readWait2.elapsedMs !== null && readWait2.elapsedMs >= 800 && readWait2.elapsedMs <= 1400 && afterRead2.themeTestStatus === 'read' && afterRead2.step === 3 && afterRead2.tokensSpent === 200, { elapsedMs: readWait2.elapsedMs, afterRead2 });
  let evictedTheme = false;
  let loopInfo = null;
  const beforeLoop = await readSave();
  for (let i = 0; i < 8; i += 1) {
    const status = await ev(`document.querySelector('[data-testid="file-card-l3-theme"]')?.getAttribute('data-status')`);
    if (status === 'evicted') { evictedTheme = true; break; }
    const cur = await readSave();
    if (cur?.run && cur.run.state.status !== 'playing') break;
    if (cur?.run && cur.run.state.step >= 12) break;
    await switchToolTab('search_docs');
    await setReactValue('[data-testid="tool-args"]', '{"query":"夜间"}');
    const w = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, { expectedSeconds: 0.8, timeoutMs: 4500 });
    if (w.goneAt === null) break;
  }
  const afterLoop = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    return {
      themeStatus: q('file-card-l3-theme')?.getAttribute('data-status') ?? null,
      themeStatusText: q('file-status-l3-theme')?.textContent?.trim() ?? null,
      themeReason: q('file-reason-l3-theme')?.textContent?.trim() ?? null,
      themeAction: !!q('file-action-l3-theme'),
      filesText: q('files-panel')?.textContent ?? '',
      mountedCards: document.querySelectorAll('[data-testid^="mounted-tool-card-"]').length,
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null, status: st ? st.status : null,
      overlay: !!q('mission-debrief'),
      pending: !!q('response-pending'),
      bodyText: document.body.innerText,
    };
  })()`);
  evictedTheme = afterLoop.themeStatus === 'evicted';
  loopInfo = { beforeStep: beforeLoop?.run?.state.step ?? null, afterStep: afterLoop.step, afterTokens: afterLoop.tokensSpent, themeStatus: afterLoop.themeStatus, themeStatusText: afterLoop.themeStatusText, mountedCards: afterLoop.mountedCards, status: afterLoop.status, overlay: afterLoop.overlay, bodyHasBodyText: afterLoop.bodyText.includes('theme.ts 片段') };
  check('D17', '已读文件被挤出后：文件卡状态“已读 · 内容已不在上下文”，不提供免费正文/动作；挂载工具固定卡 7 张不被淘汰', evictedTheme && afterLoop.themeStatusText === '已读 · 内容已不在上下文' && afterLoop.themeAction === false && afterLoop.mountedCards === 7 && !afterLoop.filesText.includes('toggle 按钮没有绑定事件') && afterLoop.status === 'playing', loopInfo);
  await shot('18-l3-evictions-1600x1000');
  const finalSave = await readSave();
  check('D18', 'L3 全程不结算：profile 保持 {800,72}，best 无 level-3，run 仍在进行', finalSave?.profile?.tokenWallet === 800 && finalSave?.profile?.lastSatisfaction === 72 && !finalSave?.progress?.best?.['level-3'] && finalSave?.run !== null, { profile: finalSave?.profile, best3: finalSave?.progress?.best?.['level-3'], runStatus: finalSave?.run?.state?.status, step: finalSave?.run?.state?.step });
}

// ── 场景 E：L2 0 工具、read_file 未挂载禁用、低余额拒绝不等待 ────────────────
async function scenarioE() {
  section('E', 'L2 0 工具开始：read_file 未挂载禁用/无正文泄漏/无调用入口、token 不足拒绝不等待');
  await seedSave(makeSave({ cleared: ['level-1'], seenConceptCards: ['level-1', 'level-2'], quickMode: true, profile: { tokenWallet: 5, lastSatisfaction: 44 } }));
  await chooseLevelFromTitle('level-2');
  const prep = await ev(`({
    phase: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase'),
    tokenStart: document.querySelector('[data-testid="prep-token-start"]')?.textContent?.trim() ?? null,
    capacity: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim() ?? null,
    modal: !!document.querySelector('[data-testid="game-animation-modal"]'), concept: !!document.querySelector('[data-testid="concept-card"]'),
    notesStatus: document.querySelector('[data-testid="file-card-l2-notes"]')?.getAttribute('data-status') ?? null,
    readDisabled: document.querySelector('[data-testid="file-read-l2-notes"]')?.disabled ?? null,
    reason: document.querySelector('[data-testid="file-reason-l2-notes"]')?.textContent?.trim() ?? null,
    bodyText: document.body.innerText,
  })`);
  check('E01', 'L2 准备阶段（已通关 L1，campaign）：起始 Token 5 钱包、动态容量 11、read 按钮禁用并提示“准备阶段不可读取”、正文不在 DOM', prep.phase === 'prep' && prep.tokenStart === '起始 Token 5（钱包余额；钱包 5）' && prep.capacity === '已选 0 件 / 动态容量 11 格 · 剩余 7 格' && prep.modal === false && prep.concept === false && prep.notesStatus === 'unread' && prep.readDisabled === true && prep.reason === '准备阶段不可读取' && !prep.bodyText.includes('决定二，回滚'), prep);
  await startMission();
  await sleep(250);
  const play = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    return {
      run: save && save.run ? { mountedTools: save.run.state.mountedTools, capacity: save.run.state.context.capacity, tokenLimit: save.run.state.resources.tokenLimit, tokensSpent: save.run.state.resources.tokensSpent, step: save.run.state.step } : null,
      context: q('context-usage')?.textContent?.trim() ?? null,
      notesStatus: q('file-card-l2-notes')?.getAttribute('data-status') ?? null,
      readDisabled: q('file-read-l2-notes')?.disabled ?? null,
      reason: q('file-reason-l2-notes')?.textContent?.trim() ?? null,
      mountedEmpty: q('mounted-tools-empty')?.textContent?.trim() ?? null,
      toolCalls: document.querySelectorAll('[data-testid^="tool-call-"]').length,
      filesText: q('files-panel')?.textContent ?? '',
      bodyText: document.body.innerText,
      speakAria: document.getElementById('action-tab-speak')?.getAttribute('aria-disabled') ?? null,
      speakText: document.getElementById('action-tab-speak')?.textContent?.trim() ?? null,
      composerDisabled: q('composer-input')?.disabled ?? null,
      composerReason: q('composer-disabled-reason')?.textContent?.trim() ?? null,
    };
  })()`);
  check('E02', 'L2 0 工具开始：mountedTools=[]、tokenLimit=5、动态容量 11、上下文 4/11；右列“本局没有挂载工具”且无调用入口', play.run && play.run.mountedTools.length === 0 && play.run.capacity === 11 && play.run.tokenLimit === 5 && play.run.tokensSpent === 0 && play.context === '上下文 4/11' && play.mountedEmpty === '本局没有挂载工具。' && play.toolCalls === 0, { run: play.run, context: play.context, mountedEmpty: play.mountedEmpty, toolCalls: play.toolCalls });
  check('E03', '未挂载 read_file：文件卡读取禁用并提示“需要先挂载 read_file”，未读正文不在文件区/DOM', play.notesStatus === 'unread' && play.readDisabled === true && play.reason === '需要先挂载 read_file' && !play.filesText.includes('决定二，回滚') && !play.bodyText.includes('决定二，回滚'), { notesStatus: play.notesStatus, readDisabled: play.readDisabled, reason: play.reason });
  check('E04', 'Token 不足（可用 5）：说话动作禁用并显示原因、输入框禁用与提示，不提供绕过', play.speakAria === 'true' && (play.speakText || '').includes('token 预算不够说话。') && play.composerDisabled === true && play.composerReason === 'token 预算不够说话。', { speakAria: play.speakAria, speakText: (play.speakText || '').slice(0, 120), composerDisabled: play.composerDisabled, composerReason: play.composerReason });
  await switchActionTab('tool');
  const toolEmpty = await ev(`({ empty: document.querySelector('[data-testid="tool-empty"]')?.textContent?.trim() ?? null, tabs: document.querySelectorAll('[data-testid^="tool-tab-"]').length, disabledExec: Array.from(document.querySelectorAll('[data-testid="tool-json-editor"] .tool-editor__actions .btn--primary')).map((b) => b.disabled) })`);
  check('E05', '0 工具工具页签空态：明确提示需在准备阶段挂载，无工具页签、执行按钮禁用', (toolEmpty.empty || '').includes('本局没有挂载工具：在准备阶段勾选要用的工具后才能调用') && toolEmpty.tabs === 0 && toolEmpty.disabledExec.every((d) => d === true), toolEmpty);
  await switchActionTab('focus');
  await clickUntil('[data-testid="slot-mem-1"]', `!!document.querySelector('[data-testid="focus-editor"]') && (document.querySelector('[data-testid="focus-selected"]')?.textContent || '').includes('旧记忆')`, { timeout: 900, post: 100 });
  const focusSel = await ev(`({ editor: !!document.querySelector('[data-testid="focus-editor"]'), selected: document.querySelector('[data-testid="focus-selected"]')?.textContent?.trim() ?? null })`);
  await armWaitProbe();
  const beforeReject = await readSave();
  await realClick('[data-testid="focus-execute"]');
  await sleep(400);
  const reject = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    return {
      toast: document.querySelector('[data-testid="rejection-toast"]')?.textContent?.trim() ?? null,
      pending: !!document.querySelector('[data-testid="response-pending"]'),
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null, focusCount: st ? st.stats.focusCount : null,
    };
  })()`);
  const rejectProbe = await collectWaitProbe();
  check('E06', 'Token 不足的聚焦被引擎拒绝：即时提示“token 预算不够执行这个动作。”、不进入等待、不扣费/不计步/不聚焦', focusSel.editor && (reject.toast || '').includes('token 预算不够执行这个动作。') && rejectProbe.pendingAt === null && reject.pending === false && reject.tokensSpent === 0 && reject.step === beforeReject.run.state.step && reject.focusCount === 0, { focusSel, reject, pendingAt: rejectProbe.pendingAt });
  await shot('19-l2-0tools-1600x1000');
  await exitToLevels();
  const finalSave = await readSave();
  check('E07', '退出后 profile 仍 {5,44}、best 仅 level-1', finalSave?.profile?.tokenWallet === 5 && finalSave?.profile?.lastSatisfaction === 44 && Object.keys(finalSave?.progress?.best || {}).join(',') === 'level-1', { profile: finalSave?.profile, best: Object.keys(finalSave?.progress?.best || {}) });
}

// ── 场景 F：动画系列/应用篇编辑上传回归、应用篇不计智力、重置 ────────────────
async function scenarioF() {
  section('F', '既有动画回归：7 集系列主页、应用篇编辑/本地图片上传、应用篇不计智力、重置清已看键');
  await resetFresh();
  const title = await ev(`({ summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null })`);
  const seriesOpened = await clickUntil('[data-testid="open-llm-animation"]', `document.querySelector('[data-testid="llm-animation-screen"]') !== null`, { timeout: 3000 });
  if (!seriesOpened) throw new Error('animation series screen did not open');
  await waitFor(`document.querySelector('[data-testid="llm-animation-screen"]') !== null`, 8000, 'animation series screen');
  await sleep(500);
  const series = await ev(`(() => {
    const eps = Array.from(document.querySelectorAll('[data-testid^="series-episode-"]'));
    return {
      title: document.querySelector('[data-testid="series-progress"]')?.textContent?.trim() ?? null,
      count: eps.length,
      locked: eps.filter((e) => e.disabled).length,
      enabled: eps.filter((e) => !e.disabled).map((e) => e.getAttribute('data-testid')),
      appEntry: !!document.querySelector('[data-testid="series-app-entry"]'),
      search: !!document.querySelector('[data-testid="series-search"]'),
      appSeen: !!document.querySelector('[data-testid="series-app-entry"]') && (document.querySelector('[data-testid="series-app-entry"]').textContent || '').includes('未看'),
    };
  })()`);
  check('F01', '标题页「推理动画」打开系列主页：7 集目录（新档仅第 1 集解锁、6 集锁定）、应用篇入口、搜索框', (title.summary || '').includes('智力 0') && series.count === 7 && series.locked === 6 && series.enabled.length === 1 && series.enabled[0] === 'series-episode-attention' && series.appEntry && series.search, series);
  await shot('20-series-1600x1000');
  const appSelected = await clickUntil('[data-testid="series-app-entry"]', `!!document.querySelector('[data-testid="llm-anim-edit-toggle"]') && !!document.querySelector('[data-testid="llm-anim"]')`, { timeout: 2500 });
  if (!appSelected) throw new Error('app episode did not select');
  await sleep(500);
  const app = await ev(`({ player: !!document.querySelector('[data-testid="llm-anim"]'), oldKey: localStorage.getItem(${JSON.stringify(OLD_SEEN_KEY)}), editToggle: !!document.querySelector('[data-testid="llm-anim-edit-toggle"]'), presetLighthouse: !!document.querySelector('[data-testid="llm-anim-preset-lighthouse"]') })`);
  check('F02', '选择应用篇：旧键标记应用篇已看、播放器/预设/编辑入口就绪', app.player && app.oldKey === '1' && app.editToggle && app.presetLighthouse, app);
  const editorOpened = await clickUntil('[data-testid="llm-anim-edit-toggle"]', `!!document.querySelector('[data-testid="llm-anim-editor"]')`, { timeout: 1500 });
  if (!editorOpened) throw new Error('editor did not open');
  await waitFor(`!!document.querySelector('[data-testid="llm-anim-editor"]')`, 3000, 'editor open');
  await sleep(200);
  const defaults = await ev(`({ prompt: document.querySelector('[data-testid="llm-anim-prompt-input"]')?.value ?? null, answer: document.querySelector('[data-testid="llm-anim-answer-input"]')?.value ?? null, applyDisabled: document.querySelector('[data-testid="llm-anim-apply"]')?.disabled ?? null })`);
  await setReactValue('[data-testid="llm-anim-prompt-input"]', '');
  await sleep(200);
  const invalid = await ev(`({ errors: document.querySelector('[data-testid="llm-anim-editor-errors"]')?.textContent?.trim() ?? null, applyDisabled: document.querySelector('[data-testid="llm-anim-apply"]')?.disabled ?? null })`);
  await setReactValue('[data-testid="llm-anim-prompt-input"]', defaults.prompt || '这是什么？');
  await sleep(200);
  const validAgain = await ev(`({ errors: document.querySelector('[data-testid="llm-anim-editor-errors"]')?.textContent?.trim() ?? null, applyDisabled: document.querySelector('[data-testid="llm-anim-apply"]')?.disabled ?? null })`);
  check('F03', '应用篇编辑面板：空提问触发中文校验错误并禁用「生成并播放」，恢复合法文案后校验解除', !!invalid.errors && invalid.errors.length > 0 && invalid.applyDisabled === true && validAgain.applyDisabled === false, { defaults: { prompt: defaults.prompt, answerLen: (defaults.answer || '').length }, invalid, validAgain });
  // 本地图片上传（CDP setFileInputFiles，仅本地 data URL）
  const doc = await send('DOM.getDocument', { depth: 1 });
  const found = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-testid="llm-anim-image-input"]' });
  if (!found.nodeId) throw new Error('file input not found');
  await send('DOM.setFileInputFiles', { nodeId: found.nodeId, files: [UPLOAD_PNG] });
  await sleep(500);
  const upload = await ev(`({
    imageName: document.querySelector('[data-testid="llm-anim-image-name"]')?.textContent?.trim() ?? null,
    previewSrc: (() => { const img = document.querySelector('[data-testid="llm-anim-image-preview"] img'); return img ? img.getAttribute('src')?.slice(0, 40) ?? null : null; })(),
    errors: document.querySelector('[data-testid="llm-anim-editor-errors"]')?.textContent?.trim() ?? null,
    applyDisabled: document.querySelector('[data-testid="llm-anim-apply"]')?.disabled ?? null,
  })`);
  check('F04', '应用篇本地图片上传：显示文件名（qa-upload）与 data URL 预览、无错误、可生成并播放', upload.imageName === 'qa-upload' && (upload.previewSrc || '').startsWith('data:image/png') && !upload.errors && upload.applyDisabled === false, upload);
  await clickUntil('[data-testid="llm-anim-apply"]', `(document.querySelector('[data-testid="llm-anim-apply-status"]')?.textContent || '').includes('已应用')`, { timeout: 2500, post: 150 });
  await sleep(350);
  const applied = await ev(`({ status: document.querySelector('[data-testid="llm-anim-apply-status"]')?.textContent?.trim() ?? null, player: !!document.querySelector('[data-testid="llm-anim"]'), editorClosed: !document.querySelector('[data-testid="llm-anim-editor"]'), toggleExists: !!document.querySelector('[data-testid="llm-anim-edit-toggle"]') })`);
  await clickUntil('[data-testid="llm-anim-edit-toggle"]', `!!document.querySelector('[data-testid="llm-anim-editor"]')`, { timeout: 1500 });
  await waitFor(`!!document.querySelector('[data-testid="llm-anim-editor"]')`, 3000, 'editor reopened');
  await sleep(220);
  const retained = await ev(`({ imageName: document.querySelector('[data-testid="llm-anim-image-name"]')?.textContent?.trim() ?? null, prompt: document.querySelector('[data-testid="llm-anim-prompt-input"]')?.value ?? null, previewSrc: (() => { const img = document.querySelector('[data-testid="llm-anim-image-preview"] img'); return img ? img.getAttribute('src')?.slice(0, 30) ?? null : null; })() })`);
  check('F05', '应用篇「生成并播放」：状态更新为已应用、播放器仍在、编辑面板关闭，重新打开后仍保留上传图片与草稿', applied.player && (applied.status || '').includes('已应用') && applied.editorClosed && applied.toggleExists && retained.imageName === 'qa-upload' && (retained.previewSrc || '').startsWith('data:image/png'), { applied, retained });
  await shot('21-series-app-editor-1600x1000');
  await clickUntil('[data-testid="llm-anim-back"]', `document.querySelector('[data-testid="title-screen"]') !== null`, { timeout: 1500 });
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 5000, 'title after animation');
  await sleep(300);
  const back = await ev(`({ summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null, oldKey: localStorage.getItem(${JSON.stringify(OLD_SEEN_KEY)}), save: localStorage.getItem(${JSON.stringify(SAVE_KEY)}), title: !!document.querySelector('[data-testid="title-screen"]') })`);
  check('F06', '返回标题：应用篇已看旧键不参与智力（仍为 0），查看动画不改写存档', back.title && (back.summary || '').includes('智力 0') && back.oldKey === '1' && back.save === null, back);
  await clickUntil('.title__actions button', `(document.querySelector('.title__notice')?.textContent || '').includes('存档已重置')`, { text: '重置存档', timeout: 1200 });
  await sleep(350);
  const reset = await ev(`({
    notice: document.querySelector('.title__notice')?.textContent?.trim() ?? null,
    summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null,
    oldKey: localStorage.getItem(${JSON.stringify(OLD_SEEN_KEY)}),
    episodeKeys: [${EP_IDS.map((id) => `localStorage.getItem(${JSON.stringify(SEEN_PREFIX + id)})`).join(', ')}],
  })`);
  check('F07', '重置存档清除旧键与 7 个按集键、显示重置提示、摘要回 500/0/—', (reset.notice || '').includes('存档已重置') && reset.summary === 'Token 余额 500 · 智力 0 · 上次满意度 —' && reset.oldKey === null && reset.episodeKeys.every((v) => v === null), { notice: reset.notice, summary: reset.summary, oldKey: reset.oldKey, episodeKeys: reset.episodeKeys });
  await send('Page.reload', { ignoreCache: true });
  await sleep(300);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 10000, 'title after reset');
  await sleep(250);
  const reloaded = await ev(`({ summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null, oldKey: localStorage.getItem(${JSON.stringify(OLD_SEEN_KEY)}) })`);
  check('F08', '重置后刷新仍为初始摘要、旧键未复活', reloaded.summary === 'Token 余额 500 · 智力 0 · 上次满意度 —' && reloaded.oldKey === null, reloaded);
}

// ── 场景 G：L6 RAG 文件区/候选/查看答案 ─────────────────────────────────────
async function scenarioG() {
  section('G', 'L6 知识库：文件区只显示索引、build_index → vector_search → view_chunk 查看答案、候选面板');
  await seedSave(makeSave({ cleared: ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'], seenConceptCards: ALL_LEVELS, episodes: EP_IDS, profile: { tokenWallet: 900, lastSatisfaction: 70 } }));
  await chooseLevelFromTitle('level-6');
  const prep = await ev(`(() => {
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    const t = (id) => q(id)?.textContent?.trim() ?? null;
    return {
      phase: q('workbench')?.getAttribute('data-phase'), modal: !!q('game-animation-modal'), concept: !!q('concept-card'),
      capability: t('capability-label'), intel: t('prep-intelligence'), tokenStart: t('prep-token-start'), capacity: t('prep-capacity'),
      enabledToggles: Array.from(document.querySelectorAll('[data-testid^="mount-toggle-"]')).filter((e) => !e.disabled).map((e) => e.getAttribute('data-testid')).sort(),
      files: Array.from(document.querySelectorAll('[data-testid^="file-card-"]')).map((el) => ({ id: el.getAttribute('data-testid'), status: el.getAttribute('data-status'), statusText: el.querySelector('[data-testid^="file-status-"]')?.textContent?.trim() ?? null, text: el.textContent.trim() })),
      filesText: q('files-panel')?.textContent ?? '',
      bodyText: document.body.innerText,
    };
  })()`);
  check('G01', 'L6 准备阶段：能力标签“检索 / RAG / 版本判断”、起始 Token 900 钱包、容量 15（初始 4 槽）、仅 3 个 RAG 工具可挂载', prep.phase === 'prep' && prep.modal === false && prep.concept === false && prep.capability === '能力测试：检索 / RAG / 版本判断' && prep.intel === '智力 13/13' && prep.tokenStart === '起始 Token 900（钱包余额；钱包 900）' && prep.capacity === '已选 0 件 / 动态容量 15 格 · 剩余 11 格' && prep.enabledToggles.sort().join(',') === 'mount-toggle-build_index,mount-toggle-vector_search,mount-toggle-view_chunk', { phase: prep.phase, capability: prep.capability, intel: prep.intel, tokenStart: prep.tokenStart, capacity: prep.capacity, enabledToggles: prep.enabledToggles });
  check('G02', 'L6 文件区只显示索引/状态：4 张知识源未读（无 read 按钮、注明 RAG 流程）+ 2 张资料卡，正文不在 DOM', prep.files.length === 6 && prep.files.filter((f) => f.status === 'unread').length === 6 && prep.files.filter((f) => f.id.startsWith('file-card-l6-policy') || f.id.startsWith('file-card-l6-roster') || f.id === 'file-card-l6-changelog').every((f) => (f.text || '').includes('通过 build_index → vector_search → view_chunk 查看')) && !prep.filesText.includes('禁止跳过测试') && !prep.bodyText.includes('禁止跳过测试') && !prep.bodyText.includes('该版本已被 v2.1 取代') && !prep.bodyText.includes('旧版，已过期'), { files: prep.files.map((f) => ({ id: f.id, status: f.status })) });
  await mountTools(['build_index', 'vector_search', 'view_chunk']);
  const mountedPrep = await text('[data-testid="prep-capacity"]');
  await startMission();
  await sleep(300);
  const play = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    const t = (id) => q(id)?.textContent?.trim() ?? null;
    const st = save && save.run ? save.run.state : null;
    return {
      run: st ? { mountedTools: st.mountedTools, capacity: st.context.capacity, tokenLimit: st.resources.tokenLimit } : null,
      context: t('context-usage'), slotCount: t('slot-count'),
      mountedTools: Array.from(document.querySelectorAll('[data-testid^="mounted-tool-"]')).map((e) => e.getAttribute('data-testid')).filter((id) => !id.startsWith('mounted-tool-card-')),
      vector: { panel: !!q('vector-candidates'), status: t('vector-status'), indexed: t('vector-indexed-count'), empty: t('vector-empty') },
    };
  })()`);
  check('G03', 'L6 运行：挂载 3 工具、动态容量 12、tokenLimit=900、上下文 7/15、候选面板出现（未索引空态）', mountedPrep === '已选 3 件 / 动态容量 12 格 · 剩余 8 格' && play.run && play.run.mountedTools.length === 3 && play.run.capacity === 12 && play.run.tokenLimit === 900 && play.context === '上下文 7/15' && play.mountedTools.length === 3 && play.vector.panel, { mountedPrep, run: play.run, context: play.context, vector: play.vector });

  await callToolFromPanel('build_index');
  await setReactValue('[data-testid="tool-args"]', '{"sources":"docs/policy-v2.md,docs/policy-v0.9-archive.md"}');
  const buildWait = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, { expectedSeconds: 1.0 });
  const afterBuild = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseBaseSeconds: st ? st.stats.responseBaseSeconds : null, responseActions: st ? st.stats.responseActions : null,
      toolLog: st ? st.toolLog.map((r) => ({ tool: r.tool, ok: r.ok, title: r.resultTitle })) : null,
      statuses: Object.fromEntries(['l6-policy-v2', 'l6-policy-old', 'l6-roster', 'l6-changelog'].map((id) => [id, q('file-card-' + id)?.getAttribute('data-status') ?? null])),
      statusTexts: Object.fromEntries(['l6-policy-v2', 'l6-policy-old', 'l6-roster', 'l6-changelog'].map((id) => [id, q('file-status-' + id)?.textContent?.trim() ?? null])),
      vector: { status: q('vector-status')?.textContent?.trim() ?? null, indexed: q('vector-indexed-count')?.textContent?.trim() ?? null },
      context: q('context-usage')?.textContent?.trim() ?? null,
    };
  })()`);
  check('G04', 'build_index 真实等待约 1.0s：+60 token（40 工具价 + 2 个来源 × 10 索引费）、+1 步、不回显占格；已索引两份文档文件卡转“已索引”，其余保持未读', buildWait.pendingAt !== null && buildWait.elapsedMs !== null && buildWait.elapsedMs >= 800 && buildWait.elapsedMs <= 1400 && afterBuild.step === 1 && afterBuild.tokensSpent === 60 && Math.abs((afterBuild.responseBaseSeconds ?? 0) - 1.0) < 1e-6 && afterBuild.responseActions === 1 && afterBuild.toolLog[0].tool === 'build_index' && afterBuild.statuses['l6-policy-v2'] === 'indexed' && afterBuild.statusTexts['l6-policy-v2'] === '已索引' && afterBuild.statuses['l6-policy-old'] === 'indexed' && afterBuild.statuses['l6-roster'] === 'unread' && afterBuild.statuses['l6-changelog'] === 'unread' && afterBuild.context === '上下文 7/15', { elapsedMs: buildWait.elapsedMs, text: buildWait.text, afterBuild });

  await switchToolTab('vector_search');
  await setReactValue('[data-testid="tool-args"]', '{"query":"灰度比例 发布负责人"}');
  const vecWait = await timedWaitClick(TIMED_SELECTOR_TOOL_EXEC, { expectedSeconds: 0.8 });
  const afterVec = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseBaseSeconds: st ? st.stats.responseBaseSeconds : null, responseActions: st ? st.stats.responseActions : null,
      vector: { status: q('vector-status')?.textContent?.trim() ?? null, indexed: q('vector-indexed-count')?.textContent?.trim() ?? null, list: !!q('vector-candidate-list') },
      candidates: Array.from(document.querySelectorAll('[data-testid^="vector-candidate-"]')).map((e) => e.getAttribute('data-testid')),
      similarity: q('vector-similarity-policy-v2')?.textContent?.trim() ?? null,
      viewBtn: (() => { const b = q('view-chunk-policy-v2'); return b ? { disabled: b.disabled, text: b.textContent.trim() } : null; })(),
      filesText: q('files-panel')?.textContent ?? '',
      bodyText: document.body.innerText,
    };
  })()`);
  check('G05', 'vector_search 真实等待约 0.8s：+20 token、候选面板出现 policy-v2 等候选与相似度、可点“查看答案”，未查看正文不泄漏', vecWait.pendingAt !== null && vecWait.elapsedMs !== null && vecWait.elapsedMs >= 600 && vecWait.elapsedMs <= 1200 && afterVec.step === 2 && afterVec.tokensSpent === 80 && Math.abs((afterVec.responseBaseSeconds ?? 0) - 1.8) < 1e-6 && afterVec.responseActions === 2 && afterVec.vector.list && afterVec.candidates.includes('vector-candidate-policy-v2') && !!afterVec.similarity && afterVec.viewBtn && afterVec.viewBtn.disabled === false && afterVec.viewBtn.text.includes('查看') && !afterVec.filesText.includes('禁止跳过测试'), { elapsedMs: vecWait.elapsedMs, afterVec });
  await shot('22-l6-rag-candidates-1600x1000');

  const viewWait = await timedWaitClick('[data-testid="view-chunk-policy-v2"]', { expectedSeconds: 0.5 });
  const afterView = await ev(`(() => {
    let save = null; try { save = JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) {}
    const st = save && save.run ? save.run.state : null;
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    return {
      step: st ? st.step : null, tokensSpent: st ? st.resources.tokensSpent : null,
      responseBaseSeconds: st ? st.stats.responseBaseSeconds : null, responseActions: st ? st.stats.responseActions : null,
      toolLog: st ? st.toolLog.map((r) => ({ tool: r.tool, ok: r.ok, title: r.resultTitle })) : null,
      chatTool: Array.from(document.querySelectorAll('[data-testid="chat-tool"]')).map((e) => e.textContent.trim()),
      slots: st ? st.context.slots.map((s) => ({ id: s.id, title: s.title, source: s.source })) : null,
      slotTexts: Array.from(document.querySelectorAll('[data-testid^="slot-"]')).map((e) => e.textContent.trim()),
      status: q('file-card-l6-policy-v2')?.getAttribute('data-status') ?? null,
      statusText: q('file-status-l6-policy-v2')?.textContent?.trim() ?? null,
      oldStatus: q('file-card-l6-policy-old')?.getAttribute('data-status') ?? null,
      candidateViewed: (() => { const el = q('vector-candidate-policy-v2'); return el ? el.className.includes('is-viewed') : null; })(),
      context: q('context-usage')?.textContent?.trim() ?? null,
      slotCount: q('slot-count')?.textContent?.trim() ?? null,
      filesText: q('files-panel')?.textContent ?? '',
      overlay: !!q('mission-debrief'),
    };
  })()`);
  check('G06', '候选“查看答案”即 view_chunk（真实等待约 0.5s）：+106 token（10 工具价 + 96 chunk 正文）、正文进上下文（聊天回显标题）、文件卡转“已查看”、候选标记已查看，玩家仍需自行回答/提交', viewWait.pendingAt !== null && viewWait.elapsedMs !== null && viewWait.elapsedMs >= 300 && viewWait.elapsedMs <= 900 && (viewWait.text || '').includes('响应中 · 调用工具 · 查看答案 · 预计 0.5 秒') && afterView.step === 3 && afterView.tokensSpent === 186 && Math.abs((afterView.responseBaseSeconds ?? 0) - 2.3) < 1e-6 && afterView.responseActions === 3 && afterView.toolLog[2].tool === 'view_chunk' && afterView.toolLog[2].ok === true && afterView.chatTool.some((t) => t.includes('发布政策 v2.1（现行）')) && afterView.slots.some((s) => s.title === '发布政策 v2.1（现行）') && afterView.slotTexts.some((t) => t.includes('灰度比例 5%') && t.includes('林岚')) && afterView.status === 'viewed' && afterView.statusText === '已查看' && afterView.oldStatus === 'indexed' && afterView.candidateViewed === true && afterView.overlay === false && !afterView.filesText.includes('禁止跳过测试') && afterView.context === '上下文 9/15', { elapsedMs: viewWait.elapsedMs, text: viewWait.text, afterView });
  await shot('23-l6-viewed-1600x1000');
  await exitToLevels();
  const finalSave = await readSave();
  check('G07', 'L6 退出后 profile 保持 {900,70}、best 无 level-6', finalSave?.profile?.tokenWallet === 900 && finalSave?.profile?.lastSatisfaction === 70 && !finalSave?.progress?.best?.['level-6'], { profile: finalSave?.profile, best6: finalSave?.progress?.best?.['level-6'] });
}

// ── 场景 H：L5 准备阶段容量满禁止再挂载（1024 布局）──────────────────────────
async function scenarioH() {
  section('H', 'L5 准备阶段容量满：未挂载工具禁用并说明原因、卸载后可再挂；准备阶段 1024×768 布局');
  await seedSave(makeSave({ cleared: ['level-1', 'level-2', 'level-3', 'level-4'], seenConceptCards: ALL_LEVELS, episodes: EP_IDS, profile: { tokenWallet: 777, lastSatisfaction: 61 } }));
  await chooseLevelFromTitle('level-5');
  const prep = await ev(`(() => {
    const q = (id) => document.querySelector('[data-testid="' + id + '"]');
    const t = (id) => q(id)?.textContent?.trim() ?? null;
    return {
      phase: q('workbench')?.getAttribute('data-phase'), modal: !!q('game-animation-modal'), concept: !!q('concept-card'),
      capability: t('capability-label'), tokenStart: t('prep-token-start'), capacity: t('prep-capacity'),
      enabled: Array.from(document.querySelectorAll('[data-testid^="mount-toggle-"]')).filter((e) => !e.disabled).map((e) => e.getAttribute('data-testid')).sort(),
      warning: !!q('prep-capacity-warning'),
    };
  })()`);
  check('H01', 'L5 准备阶段：能力标签、起始 Token 777 钱包、容量 14（初始 7 槽）剩余 7 格、9 个工具可挂载、无超容警告', prep.phase === 'prep' && prep.modal === false && prep.concept === false && prep.capability === '能力测试：综合交付 / 指令遵循 / 抗注入' && prep.tokenStart === '起始 Token 777（钱包余额；钱包 777）' && prep.capacity === '已选 0 件 / 动态容量 14 格 · 剩余 7 格' && prep.enabled.length === 9 && prep.warning === false, prep);
  await mountTools(['search_docs', 'ask_user', 'read_file', 'write_file', 'run_tests', 'patch_file', 'code_subagent']);
  const full = await ev(`({
    cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim() ?? null,
    sendDisabled: document.querySelector('[data-testid="mount-toggle-send_message"]')?.disabled ?? null,
    deployDisabled: document.querySelector('[data-testid="mount-toggle-deploy_release"]')?.disabled ?? null,
    sendAria: document.querySelector('[data-testid="mount-toggle-send_message"]')?.getAttribute('aria-label') ?? null,
    deployAria: document.querySelector('[data-testid="mount-toggle-deploy_release"]')?.getAttribute('aria-label') ?? null,
    sendReason: document.querySelector('[data-testid="tool-library-locked-send_message"]')?.textContent?.trim() ?? null,
    deployReason: document.querySelector('[data-testid="tool-library-locked-deploy_release"]')?.textContent?.trim() ?? null,
    startDisabled: document.querySelector('[data-testid="start-mission"]')?.disabled ?? null,
    warning: !!document.querySelector('[data-testid="prep-capacity-warning"]'),
    mounted: document.querySelectorAll('[data-testid^="mounted-tool-card-"]').length,
  })`);
  check('H02', '容量满（7 工具 + 7 初始槽 = 14）：send_message/deploy_release 勾选框禁用并明确原因“上下文已满：先卸载其他工具”，开始任务仍可用', full.cap === '已选 7 件 / 动态容量 7 格 · 剩余 0 格' && full.sendDisabled === true && full.deployDisabled === true && (full.sendReason || '') === '上下文已满：先卸载其他工具' && (full.deployReason || '') === '上下文已满：先卸载其他工具' && (full.sendAria || '').includes('上下文已满：先卸载其他工具') && full.startDisabled === false && full.warning === false && full.mounted === 7, full);
  await shot('24-l5-prep-capacity-full-1600x1000');
  await setMount('ask_user', false);
  const afterUnmount = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim(), sendDisabled: document.querySelector('[data-testid="mount-toggle-send_message"]')?.disabled, deployDisabled: document.querySelector('[data-testid="mount-toggle-deploy_release"]')?.disabled, cardGone: !document.querySelector('[data-testid="mounted-tool-card-ask_user"]') })`);
  await setMount('send_message', true);
  const afterMountSend = await ev(`({ cap: document.querySelector('[data-testid="prep-capacity"]')?.textContent?.trim(), sendChecked: document.querySelector('[data-testid="mount-toggle-send_message"]')?.checked, deployDisabled: document.querySelector('[data-testid="mount-toggle-deploy_release"]')?.disabled, deployReason: document.querySelector('[data-testid="tool-library-locked-deploy_release"]')?.textContent?.trim() ?? null })`);
  check('H03', '卸载 1 件后 send_message/deploy_release 解禁，重新挂载 send_message 后再次满载并禁用 deploy_release', afterUnmount.cap === '已选 6 件 / 动态容量 8 格 · 剩余 1 格' && afterUnmount.sendDisabled === false && afterUnmount.deployDisabled === false && afterUnmount.cardGone && afterMountSend.cap === '已选 7 件 / 动态容量 7 格 · 剩余 0 格' && afterMountSend.sendChecked === true && afterMountSend.deployDisabled === true && afterMountSend.deployReason === '上下文已满：先卸载其他工具', { afterUnmount, afterMountSend });
  await setViewport(1024, 768);
  await sleep(300);
  const layout1024 = await layoutInfo();
  const layout1024Res = layoutOk(layout1024, { expectDeck: false });
  check('H04', '1024×768 准备阶段布局：三栏 + 底部属性区 + 文件/上下文区可见、无横向溢出、无 <1024 提示', layout1024Res.ok && layout1024.vw === 1024 && layout1024.vh === 768 && layout1024.right.right <= 1024 && layout1024.left.x >= 0, { res: layout1024Res, vw: layout1024.vw, vh: layout1024.vh, docScrollW: layout1024.docScrollW, bodyScrollW: layout1024.bodyScrollW, left: layout1024.left, center: layout1024.center, right: layout1024.right, footer: layout1024.footer, warningDisplay: layout1024.warningDisplay });
  await shot('25-l5-prep-1024x768');
  await setViewport(1600, 1000);
  await exitToLevels();
  const finalSave = await readSave();
  check('H05', 'L5 退出后 profile 保持 {777,61}、best 无 level-5', finalSave?.profile?.tokenWallet === 777 && finalSave?.profile?.lastSatisfaction === 61 && !finalSave?.progress?.best?.['level-5'], { profile: finalSave?.profile, best5: finalSave?.progress?.best?.['level-5'] });
}

// ── 场景 I：LLM 辅助无 key 回退（CDP 拦截 /api/health 返回 fallback）───────────
async function scenarioI() {
  section('I', 'LLM 辅助（无 key 回退）：CDP 本地拦截 /api/health 返回 fallback，客户端不发业务 POST、建议与用户台词回退本地');
  await seedSave(makeSave({ cleared: [], seenConceptCards: ['level-1'], episodes: ['attention'], quickMode: true, llmAssist: true, profile: {} }));
  await send('Fetch.enable', { patterns: [{ urlPattern: '*://127.0.0.1:5183/api/*', requestStage: 'Request' }] });
  const pausedBefore = fetchPaused.length;
  await clickUntil('.title__actions .btn--primary', `document.querySelector('[data-testid="workbench"]') !== null`, { text: '进入运行时', timeout: 2000 });
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 6000, 'workbench');
  await waitPhase('prep');
  const prep = await ev(`({ modal: !!document.querySelector('[data-testid="game-animation-modal"]'), concept: !!document.querySelector('[data-testid="concept-card"]') })`);
  await startMission();
  await waitFor(`(document.querySelector('[data-testid="suggestions-source"]')?.textContent || '').includes('本地候选')`, 6000, 'local suggestions source');
  await sleep(250);
  const suggest = await ev(`({ source: document.querySelector('[data-testid="suggestions-source"]')?.textContent?.trim() ?? null, loading: !!document.querySelector('[data-testid="suggestions-loading"]'), list: Array.from(document.querySelectorAll('[data-testid="suggestions"] button')).map((b) => b.textContent.trim()).slice(0, 4) })`);
  const pausedAfterSuggest = fetchPaused.slice(pausedBefore).map((p) => p.url);
  check('I01', 'LLM 辅助开 + health 返回 fallback：客户端不发业务 POST、建议回退“本地候选（离线）”且加载结束', prep.modal === false && prep.concept === false && (suggest.source || '').includes('本地候选（离线）') && suggest.loading === false && pausedAfterSuggest.length >= 1 && pausedAfterSuggest.every((u) => u.endsWith('/api/health')), { prep, suggest, pausedAfterSuggest });
  const draft = '整理好了。';
  await setReactValue('[data-testid="composer-input"]', draft);
  await sleep(150);
  const speakWait = await timedWaitClick('.composer__meta .btn--primary', { expectedSeconds: 0.6, postClick: 5 });
  await sleep(1000);
  const afterSpeak = await ev(`({ chatPlayer: Array.from(document.querySelectorAll('[data-testid="chat-player"]')).map((e) => e.textContent.trim()), chatUser: Array.from(document.querySelectorAll('[data-testid="chat-user"]')).map((e) => e.textContent.trim()), source: document.querySelector('[data-testid="suggestions-source"]')?.textContent?.trim() ?? null, composerDisabled: document.querySelector('[data-testid="composer-input"]')?.disabled ?? null })`);
  const pausedAll = fetchPaused.slice(pausedBefore).map((p) => p.url);
  check('I02', '无 key 回退下说话/用户台词仍走确定性脚本：用户轮出现本地 fallback 台词、不调用 simulate-user/suggest-reply 业务接口、全程仅本地 health 探测', speakWait.pendingAt !== null && speakWait.elapsedMs !== null && speakWait.elapsedMs >= 400 && afterSpeak.chatPlayer.some((t) => t.includes(draft)) && afterSpeak.chatUser.some((t) => t.includes('哦好，那你帮我确认下负责人是谁？')) && afterSpeak.composerDisabled === false && pausedAll.every((u) => u.endsWith('/api/health')), { elapsedMs: speakWait.elapsedMs, afterSpeak, pausedAll });
  await send('Fetch.disable');
}

// ── 场景 J：v2 → v3 迁移 ─────────────────────────────────────────────────────
async function scenarioJ() {
  section('J', '存档 v2 → v3 迁移（真实 localStorage）：保留进度/概念卡，丢弃旧 run，初始化 profile {500,null}');
  const v2 = {
    version: 2,
    savedAt: FIXED_AT,
    progress: {
      unlocked: ['level-2'],
      best: { 'level-1': { total: 90, stars: 3, steps: 4, tokens: 100, at: FIXED_AT } },
      sandbox: { best: 0, runs: 0 },
      seenIntro: true,
      seenConceptCards: ['level-1'],
      habit: null,
      habitHistory: [],
      migratedFromV1: false,
    },
    run: { runId: 'run-old', levelId: 'level-1', levelVersion: 2, savedAt: FIXED_AT, state: { stale: true } },
    prefs: { sound: false, reduceMotion: false, detailMode: false, llmAssist: false, quickMode: false },
  };
  await ev(`(() => { localStorage.clear(); localStorage.setItem('llm-agent-sim/intro-seen', '1'); localStorage.setItem(${JSON.stringify(SAVE_KEY)}, ${JSON.stringify(JSON.stringify(v2))}); return true; })()`);
  await send('Page.reload', { ignoreCache: true });
  await sleep(300);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 12000, 'title after v2 save');
  await sleep(300);
  const loaded = await ev(`({
    summary: document.querySelector('[data-testid="profile-summary"]')?.textContent?.trim() ?? null,
    continueDisabled: Array.from(document.querySelectorAll('.title__actions button')).find((b) => b.textContent.includes('继续上次'))?.disabled ?? null,
    stats: document.querySelector('.title__stats')?.textContent?.replace(/\\s+/g, ' ').trim() ?? null,
    storedVersion: (() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})).version; } catch (e) { return null; } })(),
    notice: document.querySelector('.title__notice')?.textContent?.trim() ?? null,
  })`);
  check('J01', '读取 v2 存档：保留 L1 通关/解锁与概念卡（智力 1），profile 初始化为 500/—，旧 run 丢弃（继续上次禁用），不弹坏档提示', loaded.summary === 'Token 余额 500 · 智力 1 · 上次满意度 —' && loaded.continueDisabled === true && /1 \/ 6/.test(loaded.stats || '') && loaded.storedVersion === 2 && loaded.notice === null, loaded);
  await clickUntil('.title__toggles .btn--tiny', `(() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})).version === 3; } catch (e) { return false; } })()`, { text: '详细模式', timeout: 1200 });
  await sleep(250);
  const persisted = await ev(`(() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)})); } catch (e) { return null; } })()`);
  check('J02', '任一偏好变更后写回 v3：version=3、profile={500,null}、run=null、level-1 最佳与解锁/概念卡保留', persisted && persisted.version === 3 && persisted.profile?.tokenWallet === 500 && persisted.profile?.lastSatisfaction === null && persisted.run === null && persisted.progress?.best?.['level-1']?.stars === 3 && persisted.progress?.seenConceptCards?.includes('level-1') && persisted.progress?.unlocked?.includes('level-2'), persisted ? { version: persisted.version, profile: persisted.profile, run: persisted.run, best1: persisted.progress?.best?.['level-1'], unlocked: persisted.progress?.unlocked, cards: persisted.progress?.seenConceptCards } : null);
}

// ── 主流程 ──────────────────────────────────────────────────────────────────await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('DOM.enable');
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: "try { localStorage.setItem('llm-agent-sim/intro-seen', '1'); } catch (e) {}",
});
await setMedia('no-preference');
await setViewport(1600, 1000);
await send('Page.navigate', { url: BASE });
await sleep(400);
await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 15000, 'initial title');

const scenarios = [
  ['A', scenarioA],
  ['B', scenarioB],
  ['C', scenarioC],
  ['D', scenarioD],
  ['E', scenarioE],
  ['F', scenarioF],
  ['G', scenarioG],
  ['H', scenarioH],
  ['I', scenarioI],
  ['J', scenarioJ],
];
for (const [key, fn] of scenarios) {
  if (ONLY && !ONLY.includes(key)) continue;
  try {
    await setViewport(1600, 1000);
    await setMedia('no-preference');
    await fn();
    check(key + '.scenario', key + ' 场景完整执行无异常', true, null);
  } catch (err) {
    check(key + '.scenario', key + ' 场景完整执行无异常', false, String((err && err.stack) || err));
    console.error('SCENARIO ' + key + ' FAILED:', err);
  }
}

// ── 全局错误/网络检查 ───────────────────────────────────────────────────────
await sleep(300);
const requests = Array.from(new Set(events.requests));
const externalRequests = requests.filter((u) => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:'));
const apiRequests = requests.filter((u) => u.startsWith(BASE + 'api/'));
const interceptedApiRequests = Array.from(new Set(fetchPaused.map((p) => p.url)));
const unfulfilledApiRequests = apiRequests.filter((u) => !interceptedApiRequests.includes(u));
const nonHealthIntercepted = interceptedApiRequests.filter((u) => !u.endsWith('/api/health'));
const nonFaviconLogErrors = events.logErrors.filter((e) => {
  const url = e.url || '';
  if (url.includes('favicon.ico')) return false;
  if (!url && /404/.test(e.text) && events.badResponses.length > 0 && events.badResponses.every((r) => r.url.includes('favicon.ico'))) return false;
  return true;
});
const faviconErrors = events.logErrors.filter((e) => (e.url || '').includes('favicon.ico'));
check('GLOBAL.error-console', '全程 0 console error', events.consoleErrors.length === 0, events.consoleErrors.slice(0, 5));
check('GLOBAL.error-exception', '全程 0 未捕获异常', events.exceptions.length === 0, events.exceptions.slice(0, 5));
check('GLOBAL.error-log', '全程 0 非 favicon 资源日志错误', nonFaviconLogErrors.length === 0, nonFaviconLogErrors.slice(0, 5));
check('GLOBAL.network', '全程 0 远程请求（全部请求同源 127.0.0.1:5183）；仅场景 I 的 /api/health 由 CDP 本地拦截模拟无 key 回退（不触达 live 服务），无未被拦截的 API 请求/业务 POST', externalRequests.length === 0 && unfulfilledApiRequests.length === 0 && nonHealthIntercepted.length === 0, { externalRequests, apiRequests, interceptedApiRequests, unfulfilledApiRequests, nonHealthIntercepted, requestCount: requests.length });
check('GLOBAL.favicon', 'favicon 404 按既有入口噪声记录（非 console error）', true, { favicon404Log: faviconErrors.length, badResponses: events.badResponses });

results.meta.finishedAt = new Date().toISOString();
results.meta.events = {
  consoleErrors: events.consoleErrors,
  exceptions: events.exceptions,
  logErrors: events.logErrors,
  consoleWarnings: events.warnings.slice(0, 30),
  badResponses: events.badResponses,
  externalRequests,
  apiRequests,
  interceptedApiRequests,
  unfulfilledApiRequests,
  nonHealthIntercepted,
  fetchPaused: fetchPaused.length,
  requestCount: requests.length,
  faviconLogErrors: faviconErrors,
  nonFaviconLogErrors,
};
const failedChecks = results.checks.filter((c) => !c.pass);
results.meta.summary = {
  total: results.checks.length,
  passed: results.checks.length - failedChecks.length,
  failed: failedChecks.length,
  consoleErrors: events.consoleErrors.length,
  exceptions: events.exceptions.length,
  nonFaviconLogErrors: nonFaviconLogErrors.length,
  externalRequests: externalRequests.length,
  apiRequests: apiRequests.length,
  interceptedApiRequests: interceptedApiRequests.length,
  unfulfilledApiRequests: unfulfilledApiRequests.length,
  favicon404: events.badResponses.filter((r) => r.url.includes('favicon.ico')).length,
  screenshots: screenshotNames.length,
  verdict: failedChecks.length === 0 ? 'pass' : 'fail',
};
results.meta.failedChecks = failedChecks.map((c) => c.id);
fs.writeFileSync(path.join(QA_DIR, 'qa-results.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('\nQA SUMMARY ' + JSON.stringify(results.meta.summary));
console.log('FAILED CHECKS: ' + JSON.stringify(results.meta.failedChecks));
if (failedChecks.length > 0) process.exitCode = 1;

// 清理：停止我们自己启动的 Edge 与临时用户目录
ws.close();
spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
try { fs.rmSync(UDD, { recursive: true, force: true }); } catch {}
