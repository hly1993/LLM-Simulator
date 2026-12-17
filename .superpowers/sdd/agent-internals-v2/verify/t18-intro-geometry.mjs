/**
 * T18 终审探针：开场 v2 全屏 / 23s 分镜 / USER CAM 不占布局 的独立几何与时间轴验证。
 * 只启动/关闭自己拉起的 preview 与 Edge（端口 4192 / 9343），截图写入 visual/t18-*.png。
 *   node .superpowers/sdd/agent-internals-v2/verify/t18-intro-geometry.mjs
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT = '.superpowers/sdd/agent-internals-v2/visual';
const PREVIEW_PORT = 4192;
const EDGE_PORT = 9343;
mkdirSync(OUT, { recursive: true });
const profileDir = `${OUT}/.edge-t18-${Date.now()}`;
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
  async eval(expr) { const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(`eval: ${r.exceptionDetails.text}`); return r.result?.value; }
  async waitFor(expr, timeoutMs, label) { const start = Date.now(); while (Date.now() - start < timeoutMs) { try { if (await this.eval(expr)) return; } catch { /* ignore */ } await delay(80); } throw new Error(`waitFor timeout: ${label}`); }
  async screenshot(name) { const shot = await this.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(shot.data, 'base64')); }
  async setViewport(width, height) { await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await delay(250); }
  async media(value) { await this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] }); await delay(120); }
  async key(key, code, vk) { await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await delay(120); }
}

const results = [];
const ck = (id, ok, detail = '') => { results.push({ id, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}\t${id}\t${detail}`); };
const exceptions = [];
const consoleErrors = [];
const resourceErrors = [];

let preview; let edge;
try {
  preview = track(spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
  await waitHttp(`http://127.0.0.1:${PREVIEW_PORT}/`);
  edge = track(spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',  `--remote-debugging-port=${EDGE_PORT}`, `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-extensions', '--window-size=1280,900', 'about:blank'], { windowsHide: true, stdio: 'ignore' }));
  let version = null;
  for (let i = 0; i < 80; i += 1) { try { version = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/version`)).json(); break; } catch { await delay(200); } }
  const targets = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/list`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const page = new Cdp(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Log.enable');
  page.on((message) => {
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text ?? 'exception');
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      const text = message.params.entry.text ?? '';
      if (text.includes('Failed to load resource')) resourceErrors.push(message.params.entry.url ?? text);
      else consoleErrors.push(text);
    }
  });
  await page.media('no-preference');
  await page.setViewport(1280, 900);
  const base = `http://127.0.0.1:${PREVIEW_PORT}`;

  // ---------- 1280：全屏 + 时间轴 ----------
  await page.send('Page.navigate', { url: `${base}/` });
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro');
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro fresh');
  const t0 = Date.now();
  const samples = [];
  let firstSceneRect = null;
  let typingShotDone = false;
  let dockShotDone = false;
  let bootShotDone = false;
  let seatShotDone = false;
  let typingDetails = null;
  let sceneStyle = null;
  let dockRect = null;
  let dockPhaseAt = null;
  let typing2ShotDone = false;
  let typing2Details = null;
  let typingPauseDetails = null;
  let typingPauseDone = false;
  while (Date.now() - t0 < 26000) {
    const snap = await page.eval(`(() => {
      const intro = document.querySelector('[data-testid=intro-sequence]');
      const scene = document.querySelector('[data-testid=intro-scene]');
      const r = scene ? scene.getBoundingClientRect() : null;
      return {
        phase: intro ? intro.getAttribute('data-phase') : 'GONE',
        scene: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null,
        hasViewport: document.querySelector('.intro__viewport') !== null,
        hasFrame: document.querySelector('.intro__frame') !== null,
        typed: document.querySelectorAll('.intro__typed-line').length,
      };
    })()`);
    const t = Date.now() - t0;
    samples.push({ t, ...snap });
    if (snap.scene && !firstSceneRect) firstSceneRect = { t, ...snap.scene };
    if (!bootShotDone && t > 300) { bootShotDone = true; await page.screenshot('t18-intro-boot-1280'); }
    if (!seatShotDone && snap.phase === 'seat' && t > 2600) { seatShotDone = true; await page.screenshot('t18-intro-seat-1280'); }
    if (!typingPauseDone && snap.phase === 'typing' && t > 6350) {
      typingPauseDone = true;
      typingPauseDetails = await page.eval(`(() => [...document.querySelectorAll('.intro__typed-line')].map((el) => { const s = getComputedStyle(el); return { line: el.getAttribute('data-line'), clip: s.clipPath }; }))()`);
    }
    if (!typing2ShotDone && snap.phase === 'typing' && t > 9600) {
      typing2ShotDone = true;
      await page.screenshot('t18-intro-typing2-1280');
      typing2Details = await page.eval(`(() => [...document.querySelectorAll('.intro__typed-line')].map((el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return { line: el.getAttribute('data-line'), text: el.textContent, w: r.width, h: r.height, clip: s.clipPath, opacity: s.opacity }; }))()`);
    }
    if (!typingShotDone && snap.phase === 'typing' && t > 5000) {
      typingShotDone = true;
      await page.screenshot('t18-intro-typing-1280');
      sceneStyle = await page.eval(`(() => { const el = document.querySelector('[data-testid=intro-scene]'); if (!el) return null; const s = getComputedStyle(el); return { position: s.position, width: s.width, height: s.height, inset: s.inset }; })()`);
      typingDetails = await page.eval(`(() => ({
        lines: [...document.querySelectorAll('.intro__typed-line')].map((el) => el.textContent),
        scene: document.querySelector('[data-testid=user-scene]') !== null,
        sceneRect: (() => { const el = document.querySelector('[data-testid=user-scene]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })(),
        keys: document.querySelectorAll('[class*="user-scene__key"]').length,
        hands: document.querySelectorAll('[class*="user-scene__hand"]').length,
        hud: ['.intro__hud--tl', '.intro__hud--tr', '.intro__hud--bl', '.intro__hud--br'].map((sel) => {
          const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
        }),
      }))()`);
    }
    if (snap.phase === 'dock' && dockPhaseAt === null) dockPhaseAt = t;
    if (snap.phase === 'dock' && dockRect === null && dockPhaseAt !== null && t - dockPhaseAt > 900) {
      dockRect = await page.eval(`(() => { const el = document.querySelector('[data-testid=intro-scene]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: window.innerWidth }; })()`);
      await page.screenshot('t18-intro-dock-1280');
    }
    if (!dockShotDone && snap.phase === 'dock' && t > 18600) { dockShotDone = true; await page.screenshot('t18-intro-dock-1280'); }
    if (snap.phase === 'GONE') break;
    await delay(120);
  }
  const seen = (phase) => samples.find((s) => s.phase === phase);
  const firstTime = (phase) => seen(phase)?.t ?? null;
  const goneAt = samples.find((s) => s.phase === 'GONE')?.t ?? Date.now() - t0;
  const order = ['boot', 'seat', 'typing', 'look', 'core', 'pan', 'dock', 'reveal'];
  const times = Object.fromEntries(order.map((phase) => [phase, firstTime(phase)]));
  writeFileSync(`${OUT}/t18-intro-timeline.json`, JSON.stringify({ samples: samples.filter((s, i) => i % 2 === 0), times, goneAt }, null, 2));
  ck('t18.timelineAllPhases', order.every((phase) => times[phase] !== null), JSON.stringify(times));
  ck('t18.phaseOrder', order.every((phase, i) => i === 0 || (times[phase] ?? 0) > (times[order[i - 1]] ?? 0)), JSON.stringify(times));
  ck('t18.duration18to24s', goneAt >= 18000 && goneAt <= 24500, `goneAt=${goneAt}`);
  ck('t18.seatAt2to4s', times.seat >= 1500 && times.seat <= 4200, `seat=${times.seat}`);
  ck('t18.typingAt4to11s', times.typing >= 3500 && times.typing <= 11200, `typing=${times.typing}`);
  ck('t18.lookAt11to13s', times.look >= 10500 && times.look <= 13200, `look=${times.look}`);
  ck('t18.dockAt18to20s', times.dock >= 17500 && times.dock <= 20200, `dock=${times.dock}`);
  ck('t18.revealAt20to23s', times.reveal >= 19500 && times.reveal <= 22500, `reveal=${times.reveal}`);
  ck('t18.dockTransitionWithin2s', times.reveal !== null && times.dock !== null && times.reveal - times.dock <= 2200, `dockToReveal=${(times.reveal ?? 0) - (times.dock ?? 0)}`);
  ck('t18.noCenteredViewportDom', samples.every((s) => !s.hasViewport && !s.hasFrame), 'no .intro__viewport/.intro__frame');

  const typingSnap = samples.find((s) => s.phase === 'typing' && s.scene);
  ck('t18.typingSceneFullscreen', Boolean(typingSnap) && Math.abs(typingSnap.scene.x) <= 2 && Math.abs(typingSnap.scene.y) <= 2 && typingSnap.scene.w >= 1278 && typingSnap.scene.h >= 898, JSON.stringify(typingSnap?.scene));
  ck('t18.sceneCssFullscreen', Boolean(sceneStyle) && sceneStyle.position === 'absolute' && sceneStyle.width === '1280px' && sceneStyle.height === '900px', JSON.stringify(sceneStyle));
  const clipFull = (clip) => clip === 'inset(0px)' || /inset\(0px 0% 0px 0px\)/.test(clip);
  ck('t18.segmentsPauseBetween', Boolean(typingPauseDetails) && typingPauseDetails.length === 2 && clipFull(typingPauseDetails[0].clip) && /100%/.test(typingPauseDetails[1].clip), JSON.stringify(typingPauseDetails));
  ck('t18.secondTypedSegmentVisible', Boolean(typing2Details) && typing2Details.length === 2 && clipFull(typing2Details[0].clip) && clipFull(typing2Details[1].clip) && typing2Details[1].w > 20, JSON.stringify(typing2Details));
  ck('t18.twoTypedSegments', typingDetails.lines.length === 2 && typingDetails.lines[0].includes('帮我看看这份发布说明') && typingDetails.lines[1].includes('改一下'), JSON.stringify(typingDetails.lines));
  ck('t18.userSceneCoversViewport', typingDetails.scene && typingDetails.sceneRect.w >= 1278 && typingDetails.sceneRect.h >= 898, JSON.stringify(typingDetails.sceneRect));
  ck('t18.userSceneBodyParts', typingDetails.keys > 3 && typingDetails.hands > 0, JSON.stringify({ keys: typingDetails.keys, hands: typingDetails.hands }));
  ck('t18.hudCorners', typingDetails.hud.every(Boolean) && typingDetails.hud[0].x < 120 && typingDetails.hud[0].y < 120 && typingDetails.hud[1].right > 1160 && typingDetails.hud[1].y < 120 && typingDetails.hud[2].x < 120 && typingDetails.hud[2].bottom > 780 && typingDetails.hud[3].right > 1160 && typingDetails.hud[3].bottom > 780, JSON.stringify(typingDetails.hud));

  ck('t18.dockThumbnail', Boolean(dockRect) && dockRect.w <= 1280 * 0.3 && dockRect.h <= 900 * 0.35 && dockRect.x < 260 && dockRect.y < 260, JSON.stringify(dockRect));

  // ---------- 收拢后：无 CAM、不占布局、可聚焦 ----------
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') === null`, 6000, 'intro gone');
  await page.screenshot('t18-title-1280');
  const title = await page.eval(`(() => ({
    cam: document.querySelector('[data-testid=user-cam]') !== null,
    indicator: document.querySelectorAll('[data-testid=user-link-indicator]').length,
    padTop: getComputedStyle(document.querySelector('.screen--title')).paddingTop,
    statusY: Math.round(document.querySelector('.title__status').getBoundingClientRect().y),
    firstButtonY: Math.round([...document.querySelectorAll('.title__actions button')][0].getBoundingClientRect().y),
    fixedOverlays: [...document.querySelectorAll('body *')].filter((el) => {
      const s = getComputedStyle(el);
      if (s.position !== 'fixed' || s.display === 'none' || s.pointerEvents === 'none') return false;
      const r = el.getBoundingClientRect();
      return r.width > 60 && r.height > 60;
    }).map((el) => el.className),
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }))()`);
  ck('t18.noPersistentCamTitle', title.cam === false && title.indicator >= 1, JSON.stringify({ cam: title.cam, indicator: title.indicator }));
  ck('t18.titleLayoutReclaimed', title.padTop === '24px' && title.statusY >= 0 && title.statusY < 340 && title.firstButtonY > title.statusY, JSON.stringify({ padTop: title.padTop, statusY: title.statusY, firstButtonY: title.firstButtonY }));
  ck('t18.noFixedOverlayTitle', title.fixedOverlays.length === 0, JSON.stringify(title.fixedOverlays));
  ck('t18.overflow1280Title', title.scrollW <= title.clientW + 1, JSON.stringify({ scrollW: title.scrollW, clientW: title.clientW }));
  await page.key('Tab', 'Tab', 9);
  const focus = await page.eval(`(() => { const el = document.activeElement; return { tag: el?.tagName ?? null, inTitle: el?.closest?.('.screen--title') !== null, text: (el?.textContent ?? '').trim().slice(0, 16) }; })()`);
  ck('t18.tabReachesTitleControls', focus.tag === 'BUTTON' && focus.inTitle === true, JSON.stringify(focus));

  await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('选择关卡'))?.click()`);
  await page.waitFor(`document.querySelector('[data-testid=ops-map]') !== null`, 5000, 'levels');
  await page.screenshot('t18-levels-1280');
  const levels = await page.eval(`(() => ({ cam: document.querySelector('[data-testid=user-cam]') !== null, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth }))()`);
  ck('t18.levelsNoCam', levels.cam === false, JSON.stringify(levels));
  ck('t18.overflow1280Levels', levels.scrollW <= levels.clientW + 1, JSON.stringify(levels));
  await page.eval(`document.querySelector('[data-node="level-1"]')?.click()`);
  await delay(400);
  if ((await page.eval(`document.querySelector('[data-testid=brief-deploy]') !== null`)) === true) {
    await page.eval(`document.querySelector('[data-testid=brief-deploy]').click()`);
  }
  await page.waitFor(`document.querySelector('[data-testid=agent-os-status]') !== null`, 5000, 'game');
  await delay(400);
  await page.screenshot('t18-game-1280');
  const game = await page.eval(`(() => ({
    cam: document.querySelector('[data-testid=user-cam]') !== null,
    indicator: document.querySelectorAll('.topbar [data-testid=user-link-indicator]').length,
    padTop: getComputedStyle(document.querySelector('.game-layout')).paddingTop,
    topY: Math.round(document.querySelector('[data-testid=agent-os-status]').getBoundingClientRect().y),
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }))()`);
  ck('t18.gameLayoutReclaimed', game.cam === false && game.padTop === '12px' && game.topY >= 8 && game.topY <= 20, JSON.stringify({ cam: game.cam, padTop: game.padTop, topY: game.topY }));
  ck('t18.gameIndicatorNonBlocking', game.indicator === 1, JSON.stringify({ indicator: game.indicator }));
  ck('t18.overflow1280Game', game.scrollW <= game.clientW + 1, JSON.stringify({ scrollW: game.scrollW, clientW: game.clientW }));

  // ---------- 1024：全屏 + 主界面 ----------
  await page.setViewport(1024, 800);
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro 1024');
  await delay(5600);
  await page.screenshot('t18-intro-typing-1024');
  const s1024 = await page.eval(`(() => { const el = document.querySelector('[data-testid=intro-scene]'); const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight }; })()`);
  ck('t18.fullscreen1024', Math.abs(s1024.x) <= 2 && Math.abs(s1024.y) <= 2 && s1024.w >= s1024.vw - 2 && s1024.h >= s1024.vh - 2, JSON.stringify(s1024));
  await page.eval(`document.querySelector('[data-testid=intro-skip]').click()`);
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 5000, 'title 1024');
  await page.screenshot('t18-title-1024');
  const title1024 = await page.eval(`(() => ({ cam: document.querySelector('[data-testid=user-cam]') !== null, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth }))()`);
  ck('t18.title1024NoCam', title1024.cam === false, JSON.stringify(title1024));
  ck('t18.overflow1024Title', title1024.scrollW <= title1024.clientW + 1, JSON.stringify(title1024));
  await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('进入运行时'))?.click()`);
  await delay(400);
  if ((await page.eval(`document.querySelector('[data-testid=brief-deploy]') !== null`)) === true) {
    await page.eval(`document.querySelector('[data-testid=brief-deploy]').click()`);
  }
  await page.waitFor(`document.querySelector('[data-testid=agent-os-status]') !== null`, 5000, 'game 1024');
  await delay(400);
  await page.screenshot('t18-game-1024');
  const game1024 = await page.eval(`(() => ({ cam: document.querySelector('[data-testid=user-cam]') !== null, topY: Math.round(document.querySelector('[data-testid=agent-os-status]').getBoundingClientRect().y), padTop: getComputedStyle(document.querySelector('.game-layout')).paddingTop, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth }))()`);
  ck('t18.game1024NoCam', game1024.cam === false && game1024.topY >= 8 && game1024.topY <= 20 && game1024.padTop === '12px', JSON.stringify(game1024));
  ck('t18.overflow1024Game', game1024.scrollW <= game1024.clientW + 1, JSON.stringify(game1024));

  // ---------- reduced：全屏静态 1.2s ----------
  await page.media('reduce');
  await page.setViewport(1280, 900);
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro reduced');
  await delay(300);
  await page.screenshot('t18-intro-reduced-1280');
  const reduced = await page.eval(`(() => {
    const intro = document.querySelector('[data-testid=intro-sequence]');
    const el = document.querySelector('[data-testid=intro-scene]');
    const r = el?.getBoundingClientRect();
    return { phase: intro?.getAttribute('data-phase'), reduced: intro?.getAttribute('data-reduced'), rect: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null, transform: el ? getComputedStyle(el).transform : null, hasViewport: document.querySelector('.intro__viewport') !== null };
  })()`);
  ck('t18.reducedStaticFullscreen', reduced.phase === 'static' && reduced.reduced === 'true' && reduced.rect && reduced.rect.w >= 1278 && reduced.rect.h >= 898 && reduced.transform === 'none', JSON.stringify(reduced));
  const reducedStart = Date.now();
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') === null`, 3000, 'reduced done');
  ck('t18.reducedFinishesFast', Date.now() - reducedStart < 1800, `${Date.now() - reducedStart}ms`);
  await page.media('no-preference');

  ck('t18.noExceptions', exceptions.length === 0, JSON.stringify(exceptions));
  ck('t18.noConsoleErrors', consoleErrors.length === 0, JSON.stringify(consoleErrors));
  const unexpectedResources = resourceErrors.filter((url) => !/favicon\.ico|\/api\/health|\/intro\/first-person\.mp4/.test(url));
  ck('t18.resourceErrorsOnlyExpected', unexpectedResources.length === 0, JSON.stringify({ all: resourceErrors, unexpected: unexpectedResources }));
  writeFileSync(`${OUT}/t18-intro-geometry.json`, JSON.stringify({ results, exceptions, consoleErrors, resourceErrors }, null, 2));
  ws.close();
  process.exitCode = results.every((item) => item.ok) ? 0 : 1;
} catch (error) {
  console.log('T18 PROBE ERROR:', error.message);
  process.exitCode = 1;
} finally {
  await stopAll();
  await delay(300);
}
