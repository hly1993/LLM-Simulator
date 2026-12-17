/**
 * t17 视觉验收：开场 v2 全屏沉浸 / 18–24s / 收拢后无常驻 USER CAM。
 * headless Edge + preview（4191/9344），截图写入 visual/intro-v2-*.png。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT = '.superpowers/sdd/agent-internals-v2/visual';
mkdirSync(OUT, { recursive: true });
const PREVIEW_PORT = 4191;
const EDGE_PORT = 9344;
const profileDir = `${OUT}/.edge-intro-v2-${Date.now()}`;
mkdirSync(profileDir, { recursive: true });
const checks = [];
const ck = (id, ok, detail = '') => checks.push({ id, ok, detail });
const children = [];
function track(child) {
  children.push(child);
  return child;
}
async function stopAll() {
  for (const child of children.reverse()) {
    if (child.exitCode !== null) continue;
    try {
      child.kill('SIGTERM');
    } catch {
      /* ignore */
    }
    await Promise.race([new Promise((r) => child.once('exit', r)), delay(1800)]);
    try {
      child.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }
}
async function waitHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      /* retry */
    }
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
        return;
      }
      for (const listener of this.listeners) listener(message);
    };
  }
  on(fn) {
    this.listeners.push(fn);
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result?.value;
  }
  async waitFor(expression, timeoutMs = 10000, label = expression) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        if (await this.eval(expression)) return true;
      } catch {
        /* page switching */
      }
      await delay(100);
    }
    throw new Error(`waitFor timeout: ${label}`);
  }
  async click(selector) {
    const ok = await this.eval(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`,
    );
    if (!ok) throw new Error(`click miss: ${selector}`);
    await delay(140);
  }
  async clickText(text, tag = 'button') {
    const ok = await this.eval(
      `(() => { const el = [...document.querySelectorAll(${JSON.stringify(tag)})].find((node) => node.textContent.includes(${JSON.stringify(text)}) && !node.disabled); if (!el) return false; el.click(); return true; })()`,
    );
    if (!ok) throw new Error(`clickText miss: ${text}`);
    await delay(140);
  }
  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(250);
  }
  async screenshot(name) {
    const shot = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${OUT}/${name}.png`, Buffer.from(shot.data, 'base64'));
  }
}

async function launchEdge() {
  const child = spawn(
    EDGE,
    [
      '--headless=new',
      '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',
      `--remote-debugging-port=${EDGE_PORT}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-extensions',
      '--window-size=1280,900',
      'about:blank',
    ],
    { windowsHide: true, stdio: 'ignore' },
  );
  track(child);
  const start = Date.now();
  while (Date.now() - start < 20000) {
    try {
      const response = await fetch(`http://127.0.0.1:${EDGE_PORT}/json/version`);
      if (response.ok) break;
    } catch {
      /* retry */
    }
    await delay(200);
  }
  const targets = await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/list`)).json();
  const ws = new WebSocket(targets.find((item) => item.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const page = new Cdp(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Log.enable');
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  await page.setViewport(1280, 900);
  return page;
}

const exceptions = [];
const consoleErrors = [];
const resourceErrors = [];

async function main() {
  const preview = track(
    spawn(
      process.execPath,
      ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'],
      { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    ),
  );
  await waitHttp(`http://127.0.0.1:${PREVIEW_PORT}/`);
  const page = await launchEdge();
  page.on((message) => {
    if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails.text ?? 'exception');
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      const text = message.params.entry.text ?? '';
      if (text.includes('Failed to load resource')) resourceErrors.push(message.params.entry.url ?? text);
      else consoleErrors.push(text);
    }
  });
  const base = `http://127.0.0.1:${PREVIEW_PORT}`;
  const viewport = async () =>
    page.eval('({ w: window.innerWidth, h: window.innerHeight, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth })');
  const sceneRect = async () => page.eval(
    `(() => { const el = document.querySelector('[data-testid=intro-scene]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
  const noOverflow = async (label) => {
    const v = await viewport();
    ck(`introV2.noOverflow.${label}`, v.scrollW <= v.clientW + 1, JSON.stringify(v));
  };

  await page.send('Page.navigate', { url: `${base}/` });
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro');
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro fresh');

  await delay(250);
  await page.screenshot('intro-v2-boot-1280');
  const boot = await page.eval(
    `({ phase: document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase'), scene: document.querySelector('[data-testid=intro-scene]') !== null })`,
  );
  ck('introV2.bootBlack', boot.phase === 'boot' && boot.scene === false, JSON.stringify(boot));

  await delay(2400);
  await page.screenshot('intro-v2-seat-1280');
  let rect = await sceneRect();
  const vp = await viewport();
  ck(
    'introV2.seatFullscreen',
    rect !== null && rect.w >= vp.w - 2 && rect.h >= vp.h - 2,
    JSON.stringify({ rect, vp }),
  );
  ck(
    'introV2.noCenteredFrame',
    (await page.eval(`document.querySelector('.intro__viewport') === null && document.querySelector('.intro__frame') === null`)) === true,
    '无居中小框',
  );

  await delay(2400);
  await page.screenshot('intro-v2-typing-1280');
  const typing = await page.eval(
    `(() => ({
      phase: document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase'),
      typed: document.querySelector('[data-testid=intro-typed]')?.textContent ?? '',
      media: document.querySelector('[data-testid=intro-fallback-scene]') !== null,
      hud: ['.intro__hud--tl','.intro__hud--tr','.intro__hud--bl','.intro__hud--br'].every((s) => document.querySelector(s) !== null),
      video: document.querySelector('[data-testid=intro-video]') !== null,
    }))()`,
  );
  ck(
    'introV2.typingTwoSegments',
    typing.phase === 'typing' && typing.typed.includes('帮我看看这份发布说明') && typing.typed.includes('改一下'),
    JSON.stringify(typing),
  );
  ck('introV2.cornerHud', typing.hud === true, JSON.stringify(typing));
  ck('introV2.svgFallbackWhenNoVideo', typing.video === false && typing.media === true, JSON.stringify(typing));
  rect = await sceneRect();
  ck('introV2.typingFullscreen', rect !== null && rect.w >= vp.w - 2 && rect.h >= vp.h - 2, JSON.stringify(rect));

  await page.waitFor(
    `document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'look'`,
    9000,
    'look',
  );
  await page.screenshot('intro-v2-look-1280');
  await page.waitFor(
    `document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'core'`,
    4000,
    'core',
  );
  await page.screenshot('intro-v2-core-1280');
  ck('introV2.coreBoot', (await page.eval(`document.querySelector('[data-testid=intro-core]') !== null`)) === true, 'core');

  await page.waitFor(
    `document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'pan'`,
    4000,
    'pan',
  );
  await delay(800);
  await page.screenshot('intro-v2-pan-1280');
  const panTransform = await page.eval(
    `getComputedStyle(document.querySelector('[data-testid=intro-scene]')).transform`,
  );
  ck('introV2.cameraMove', panTransform !== 'none', String(panTransform));

  await page.waitFor(
    `document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase') === 'dock'`,
    5000,
    'dock',
  );
  await delay(900);
  await page.screenshot('intro-v2-dock-1280');
  const dock = await page.eval(
    `(() => { const el = document.querySelector('[data-testid=intro-scene]'); const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: window.innerWidth }; })()`,
  );
  ck(
    'introV2.dockThumbnail',
    dock.w < dock.vw * 0.3 && dock.x < 200 && dock.y < 200,
    JSON.stringify(dock),
  );

  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') === null`, 6000, 'intro done');
  await page.screenshot('intro-v2-title-1280');
  const title = await page.eval(
    `(() => ({
      cam: document.querySelector('[data-testid=user-cam]') !== null,
      indicator: document.querySelectorAll('[data-testid=user-link-indicator]').length,
      titleY: Math.round(document.querySelector('.title__status')?.getBoundingClientRect().y ?? -1),
      buttonY: Math.round([...document.querySelectorAll('.title__actions button')][0]?.getBoundingClientRect().y ?? -1),
      padTop: getComputedStyle(document.querySelector('.screen--title')).paddingTop,
      fixedOverlays: [...document.querySelectorAll('body *')].filter((el) => {
        const s = getComputedStyle(el); if (s.position !== 'fixed' || s.display === 'none' || s.pointerEvents === 'none') return false;
        const r = el.getBoundingClientRect(); return r.width > 60 && r.height > 60;
      }).length,
    }))()`,
  );
  ck(
    'introV2.noPersistentCamTitle',
    title.cam === false && title.indicator >= 1 && title.fixedOverlays === 0,
    JSON.stringify(title),
  );
  ck(
    'introV2.titleNotPushed',
    title.titleY >= 0 && title.titleY < 320 && title.padTop !== '126px',
    JSON.stringify(title),
  );
  await noOverflow('1280-title');

  await page.clickText('选择关卡');
  await page.waitFor(`document.querySelector('[data-testid=ops-map]') !== null`, 5000, 'levels');
  await page.screenshot('intro-v2-levels-1280');
  ck(
    'introV2.noCamLevels',
    (await page.eval(`document.querySelector('[data-testid=user-cam]') === null`)) === true,
    'levels no cam',
  );
  await noOverflow('1280-levels');
  await page.click('[data-node="level-1"]');
  await delay(400);
  if ((await page.eval(`document.querySelector('[data-testid=brief-deploy]') !== null`)) === true) {
    await page.click('[data-testid=brief-deploy]');
  }
  await page.waitFor(`document.querySelector('[data-testid=agent-os-status]') !== null`, 5000, 'game');
  await page.screenshot('intro-v2-game-1280');
  const game = await page.eval(
    `(() => ({
      cam: document.querySelector('[data-testid=user-cam]') !== null,
      indicator: document.querySelectorAll('[data-testid=user-link-indicator]').length,
      topY: Math.round(document.querySelector('[data-testid=agent-os-status]')?.getBoundingClientRect().y ?? -1),
      padTop: getComputedStyle(document.querySelector('.game-layout')).paddingTop,
    }))()`,
  );
  ck(
    'introV2.noCamGameAndLayoutReclaimed',
    game.cam === false && game.indicator >= 1 && game.topY >= 0 && game.topY < 60 && game.padTop !== '116px',
    JSON.stringify(game),
  );
  await noOverflow('1280-game');

  // 1024：全屏构图 + 主界面不被 CAM 占位
  await page.setViewport(1024, 800);
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro 1024');
  await delay(5200);
  await page.screenshot('intro-v2-fullscreen-1024');
  rect = await sceneRect();
  const vp1024 = await viewport();
  ck(
    'introV2.fullscreen1024',
    rect !== null && rect.w >= vp1024.w - 2 && rect.h >= vp1024.h - 2,
    JSON.stringify({ rect, vp: vp1024 }),
  );
  await page.eval(`document.querySelector('[data-testid=intro-skip]').click()`);
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 5000, 'title 1024');
  await page.screenshot('intro-v2-title-1024');
  await noOverflow('1024-title');
  await page.clickText('进入运行时');
  await delay(400);
  if ((await page.eval(`document.querySelector('[data-testid=brief-deploy]') !== null`)) === true) {
    await page.click('[data-testid=brief-deploy]');
  }
  await page.waitFor(`document.querySelector('[data-testid=agent-os-status]') !== null`, 5000, 'game 1024');
  await page.screenshot('intro-v2-game-1024');
  const game1024 = await page.eval(
    `(() => ({
      cam: document.querySelector('[data-testid=user-cam]') !== null,
      topY: Math.round(document.querySelector('[data-testid=agent-os-status]')?.getBoundingClientRect().y ?? -1),
    }))()`,
  );
  ck('introV2.noCamGame1024', game1024.cam === false && game1024.topY < 60, JSON.stringify(game1024));
  await noOverflow('1024-game');

  // reduced-motion：全屏静态，短淡入
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await page.setViewport(1280, 900);
  await page.eval('localStorage.clear()');
  await page.send('Page.reload', {});
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'reduced intro');
  await delay(150);
  await page.screenshot('intro-v2-reduced-1280');
  const reduced = await page.eval(
    `(() => {
      const el = document.querySelector('[data-testid=intro-sequence]');
      const scene = document.querySelector('[data-testid=intro-scene]');
      const r = scene?.getBoundingClientRect();
      return { phase: el?.getAttribute('data-phase'), reduced: el?.getAttribute('data-reduced'), full: r ? r.width >= innerWidth - 2 && r.height >= innerHeight - 2 : false, transform: scene ? getComputedStyle(scene).transform : null };
    })()`,
  );
  ck(
    'introV2.reducedStaticFullscreen',
    reduced.phase === 'static' && reduced.reduced === 'true' && reduced.full === true && (reduced.transform === 'none' || reduced.transform === ''),
    JSON.stringify(reduced),
  );
  await delay(1300);
  ck(
    'introV2.reducedFinishes',
    (await page.eval(`document.querySelector('[data-testid=intro-sequence]') === null && localStorage.getItem('llm-agent-sim/intro-seen') === '1'`)) === true,
    'reduced done',
  );

  ck('introV2.noExceptions', exceptions.length === 0, JSON.stringify(exceptions));
  ck('introV2.noConsoleErrors', consoleErrors.length === 0, JSON.stringify(consoleErrors));
  ck(
    'introV2.resourceErrorsOnlyExpected',
    resourceErrors.every((url) => String(url).includes('/api') || String(url).includes('favicon') || String(url).includes('/intro/first-person.mp4')),
    JSON.stringify(resourceErrors),
  );

  const failed = checks.filter((check) => !check.ok);
  writeFileSync(
    `${OUT}/intro-v2-report.json`,
    JSON.stringify({ checks, exceptions, consoleErrors, resourceErrors }, null, 2),
  );
  for (const check of checks) console.log(`${check.ok ? 'PASS' : 'FAIL'}\t${check.id}\t${check.detail}`);
  console.log('---');
  console.log(JSON.stringify({ total: checks.length, failed: failed.length, failedIds: failed.map((c) => c.id) }));
  process.exitCode = failed.length > 0 ? 1 : 0;
}

try {
  await main();
} catch (error) {
  console.error('INTRO V2 PROBE ERROR:', error);
  process.exitCode = 1;
} finally {
  await stopAll();
  try {
    rmSync(profileDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}
