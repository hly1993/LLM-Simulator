/**
 * t13 视觉验收探针：headless Edge + CDP，1280/1024 截图。
 * 只启动/关闭自己拉起的 preview 与 Edge；截图写入 visual/。
 * 控制台：记录 JS 异常；/api 无 key 回退产生的资源 404 属预期，单独记录。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT = '.superpowers/sdd/agent-internals-v2/visual';
mkdirSync(OUT, { recursive: true });
const PREVIEW_PORT = 4183;
const EDGE_PORT = 9340;
const profileDir = `${OUT}/.edge-profile-${Date.now()}`;
mkdirSync(profileDir, { recursive: true });

const checks = [];
const ck = (id, ok, detail = '') => checks.push({ id, ok, detail });
const processes = [];

function track(label, child) {
  processes.push({ label, child });
  return child;
}

async function stopAll() {
  for (const { child } of processes.reverse()) {
    if (child.exitCode !== null) continue;
    try {
      child.kill('SIGTERM');
    } catch {
      /* ignore */
    }
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      delay(2000),
    ]);
    try {
      child.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }
  await delay(200);
}

async function waitHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      /* retry */
    }
    await delay(150);
  }
  throw new Error(`timeout ${url}`);
}

class CdpPage {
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
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
        return;
      }
      for (const listener of this.listeners) listener(message);
    };
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  onEvent(fn) {
    this.listeners.push(fn);
  }
  async eval(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        `eval exception: ${result.exceptionDetails.text} ${
          result.exceptionDetails.exception?.description ?? ''
        }`,
      );
    }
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
  async navigate(url) {
    const loaded = new Promise((resolve) => {
      const listener = (message) => {
        if (message.method === 'Page.loadEventFired') {
          this.listeners = this.listeners.filter((fn) => fn !== listener);
          resolve();
        }
      };
      this.onEvent(listener);
    });
    await this.send('Page.navigate', { url });
    await Promise.race([loaded, delay(8000)]);
  }
  async reload() {
    const loaded = new Promise((resolve) => {
      const listener = (message) => {
        if (message.method === 'Page.loadEventFired') {
          this.listeners = this.listeners.filter((fn) => fn !== listener);
          resolve();
        }
      };
      this.onEvent(listener);
    });
    await this.send('Page.reload', {});
    await Promise.race([loaded, delay(8000)]);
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
  async type(selector, text) {
    const ok = await this.eval(
      `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(text)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`,
    );
    if (!ok) throw new Error(`type miss: ${selector}`);
    await delay(100);
  }
  async text(selector) {
    return this.eval(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.textContent : null; })()`,
    );
  }
  async count(selector) {
    return this.eval(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  }
  async key(key) {
    const vk = key === 'Escape' ? 27 : key === 'Enter' ? 13 : key.toUpperCase().charCodeAt(0);
    await this.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key,
      code: key === 'Escape' ? 'Escape' : key === 'Enter' ? 'Enter' : `Key${key.toUpperCase()}`,
      windowsVirtualKeyCode: vk,
      nativeVirtualKeyCode: vk,
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code: key === 'Escape' ? 'Escape' : key === 'Enter' ? 'Enter' : `Key${key.toUpperCase()}`,
      windowsVirtualKeyCode: vk,
      nativeVirtualKeyCode: vk,
    });
    await delay(100);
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
  async screenshotElement(name, selector) {
    const rect = await this.eval(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height }; })()`,
    );
    if (!rect) throw new Error(`element miss: ${selector}`);
    const shot = await this.send('Page.captureScreenshot', {
      format: 'png',
      clip: { ...rect, scale: 1 },
      captureBeyondViewport: true,
    });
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
  track('edge', child);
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
  const target = targets.find((item) => item.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const page = new CdpPage(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Network.enable');
  await page.send('Log.enable');
  await page.setViewport(1280, 900);
  return page;
}

const consoleErrors = [];
const resourceErrors = [];
const exceptions = [];

async function main() {
  const preview = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  track('preview', preview);
  await waitHttp(`http://127.0.0.1:${PREVIEW_PORT}/`);
  const page = await launchEdge();
  // T6：固定 no-preference，避免宿主机 OS reduced-motion 让主流程直接走静态开场。
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  const base = `http://127.0.0.1:${PREVIEW_PORT}`;
  page.onEvent((message) => {
    if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails.text ?? 'exception');
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      const text = message.params.entry.text ?? '';
      if (text.includes('Failed to load resource')) {
        resourceErrors.push(message.params.entry.url ?? text);
      }
      else consoleErrors.push(text);
    }
  });

  await page.navigate(`${base}/`);
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro');
  await page.eval('localStorage.clear()');
  await page.reload();
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro fresh');

  await delay(250);
  await page.screenshot('intro-boot-1280');
  await delay(1800);
  await page.screenshot('intro-typing-1280');
  await page.waitFor(
    `['collapse','hold'].includes(document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase'))`,
    6000,
    'collapse phase',
  );
  // 等 900ms 的收拢过渡走完，再截「缩到左上角」的瞬间。
  await delay(1150);
  await page.screenshot('intro-collapse-1280');
  await page.eval(`document.querySelector('[data-testid=intro-skip]').click()`);
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 6000, 'title');

  const overflow = async (label) =>
    page.eval(
      `(() => ({ label: ${JSON.stringify(label)}, scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }))()`,
    );
  const assertNoOverflow = async (label) => {
    const result = await overflow(label);
    ck(`visual.noOverflow.${label}`, result.scrollWidth <= result.clientWidth + 1, JSON.stringify(result));
  };

  await page.screenshot('title-1280');
  await page.screenshotElement('user-cam-1280', '[data-testid=user-cam]');
  ck('visual.userCamPresent', (await page.count('[data-testid=user-cam]')) === 1, 'USER CAM');
  ck(
    'visual.titleStatus',
    (await page.text('.title__status'))?.includes('AGENT OS 2.0') === true,
    await page.text('.title__status'),
  );

  await page.clickText('选择关卡');
  await page.waitFor(`document.querySelector('[data-testid=ops-map]') !== null`, 5000, 'ops map');
  ck('visual.opsNodes', (await page.count('.ops-map__node')) === 6, `nodes=${await page.count('.ops-map__node')}`);
  await page.screenshot('levels-1280');
  await assertNoOverflow('1280-levels');

  await page.click('[data-node="level-1"]');
  await page.waitFor(`document.querySelector('[data-testid=concept-card]') !== null`, 5000, 'mission brief');
  await page.screenshot('mission-brief-1280');
  await page.click('[data-testid=brief-deploy]');
  await page.waitFor(`document.querySelector('[data-testid=agent-os-status]') !== null`, 5000, 'game');
  await page.screenshot('game-1280');
  const layoutDebug = await page.eval(`(() => {
    const g = document.querySelector('.game-layout');
    const h = document.querySelector('.hud-bar');
    const u = document.querySelector('.user-cam');
    const rect = (el) => el ? ({ x: Math.round(el.getBoundingClientRect().x), y: Math.round(el.getBoundingClientRect().y), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }) : null;
    return {
      scrollY: window.scrollY,
      game: rect(g),
      hud: rect(h),
      cam: rect(u),
      padTop: g ? getComputedStyle(g).paddingTop : null,
      rows: g ? getComputedStyle(g).gridTemplateRows : null,
      gap: g ? getComputedStyle(g).gap : null,
      children: g ? [...g.children].map((el) => ({ cls: String(el.className), r: rect(el) })) : [],
    };
  })()`);
  console.log('LAYOUT_DEBUG', JSON.stringify(layoutDebug));
  await assertNoOverflow('1280-game');
  ck(
    'visual.hudStatus',
    (await page.text('[data-testid=agent-os-status]'))?.includes('AGENT INTERNALS') === true,
    await page.text('[data-testid=agent-os-status]'),
  );
  ck('visual.slotBay', (await page.count('[data-testid=slot-bay]')) === 1, 'slot bay');
  ck('visual.actionKeys', (await page.count('[data-testid=action-deck] [role=tab]')) === 5, '5 keys');

  await page.click('[data-testid=tab-speak]');
  await page.type('#composer-input', '灰度比例是 5%。发布负责人是林岚。');
  await delay(300);
  await page.clickText('说出口');
  await page.waitFor(`document.querySelectorAll('[data-delta-id]').length > 0`, 6000, 'effect rows');
  await page.screenshot('effect-1280');
  ck('visual.effectHolo', (await page.count('[data-holo=true]')) === 1, 'holo effect');

  await page.clickText('提交 ▸');
  await page.clickText('确认提交');
  await page.waitFor(`document.querySelector('[data-testid=mission-debrief]') !== null`, 6000, 'debrief');
  await page.screenshot('result-1280');
  ck('visual.debriefRating', (await page.count('[data-testid=debrief-rating]')) === 1, 'rating');
  ck('visual.debriefStamp', (await page.count('[data-testid=mission-stamp]')) === 1, 'stamp');
  await page.clickText('复盘');
  await page.waitFor(`document.querySelector('[data-testid=debrief]') !== null`, 4000, 'debrief tab');
  await page.screenshot('debrief-1280');
  ck('visual.debriefWall', (await page.count('.badge-wall__item')) === 8, 'badge wall');

  await page.clickText('回大厅');
  await page.waitFor(`document.querySelector('.screen--levels') !== null`, 5000, 'levels back');
  await page.setViewport(1024, 800);
  await page.clickText('返回标题');
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 5000, 'title 1024');
  await page.screenshot('title-1024');
  await assertNoOverflow('1024-title');
  await page.clickText('选择关卡');
  await page.waitFor(`document.querySelector('[data-testid=ops-map]') !== null`, 5000, 'levels 1024');
  await page.screenshot('levels-1024');
  await assertNoOverflow('1024-levels');
  await page.click('[data-node="level-1"]');
  await delay(400);
  if ((await page.count('[data-testid=brief-deploy]')) > 0) {
    await page.click('[data-testid=brief-deploy]');
  }
  await page.waitFor(`document.querySelector('[data-testid=agent-os-status]') !== null`, 5000, 'game 1024');
  await page.screenshot('game-1024');
  await assertNoOverflow('1024-game');
  await page.screenshotElement('user-cam-1024', '[data-testid=user-cam]');

  // 回归：开场还在播时进入关卡，按 Esc 应同时关闭 MISSION BRIEF 与开场（不重开）。
  await page.setViewport(1280, 900);
  await page.eval('localStorage.clear()');
  await page.reload();
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'intro again');
  await page.clickText('进入运行时');
  await page.waitFor(`document.querySelector('[data-testid=concept-card]') !== null`, 5000, 'brief during intro');
  await page.key('Escape');
  await delay(700);
  const escapeDebug = await page.eval(`(() => ({
    concept: document.querySelector('[data-testid=concept-card]') !== null,
    intro: document.querySelector('[data-testid=intro-sequence]') !== null,
    introSeen: localStorage.getItem('llm-agent-sim/intro-seen'),
    active: document.activeElement?.textContent ?? '',
  }))()`);
  ck(
    'visual.escapeDuringIntroClosesBrief',
    escapeDebug.concept === false,
    JSON.stringify(escapeDebug),
  );
  ck(
    'visual.escapeDuringIntroClosesIntro',
    escapeDebug.intro === false && escapeDebug.introSeen === '1',
    JSON.stringify(escapeDebug),
  );

  // reduced-motion：真实浏览器 media feature 下静态开场 + 短淡入。
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await page.eval('localStorage.clear()');
  await page.reload();
  await page.waitFor(`document.querySelector('[data-testid=intro-sequence]') !== null`, 8000, 'reduced intro');
  await delay(120);
  await page.screenshot('intro-reduced-1280');
  const reduced = await page.eval(`(() => ({
    matches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    phase: document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-phase'),
    reduced: document.querySelector('[data-testid=intro-sequence]')?.getAttribute('data-reduced'),
  }))()`);
  ck(
    'visual.reducedMotionStaticIntro',
    reduced.matches === true && reduced.phase === 'static' && reduced.reduced === 'true',
    JSON.stringify(reduced),
  );
  await delay(900);
  const reducedAfter = await page.eval(
    `({ intro: document.querySelector('[data-testid=intro-sequence]') !== null, seen: localStorage.getItem('llm-agent-sim/intro-seen') })`,
  );
  ck(
    'visual.reducedMotionFinishesFast',
    reducedAfter.intro === false && reducedAfter.seen === '1',
    JSON.stringify(reducedAfter),
  );
  await page.send('Emulation.setEmulatedMedia', { features: [] });

  ck('visual.noExceptions', exceptions.length === 0, JSON.stringify(exceptions));
  ck('visual.noConsoleErrors', consoleErrors.length === 0, JSON.stringify(consoleErrors));
  ck('visual.resourceErrorsOnlyApi', resourceErrors.every((text) => text.includes('/api') || text.includes('favicon')), JSON.stringify(resourceErrors));

  const failed = checks.filter((check) => !check.ok);
  writeFileSync(
    `${OUT}/visual-report.json`,
    JSON.stringify(
      { checks, failed: failed.map((check) => check.id), exceptions, consoleErrors, resourceErrors },
      null,
      2,
    ),
  );
  for (const check of checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'}\t${check.id}\t${check.detail}`);
  }
  console.log('---');
  console.log(JSON.stringify({ total: checks.length, failed: failed.length, failedIds: failed.map((c) => c.id) }));
  process.exitCode = failed.length > 0 ? 1 : 0;
}

try {
  await main();
} catch (error) {
  console.error('VISUAL PROBE ERROR:', error);
  process.exitCode = 1;
} finally {
  await stopAll();
  try {
    rmSync(profileDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}
