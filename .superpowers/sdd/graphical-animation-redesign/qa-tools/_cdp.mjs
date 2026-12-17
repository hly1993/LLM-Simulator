// 共用 Edge headless + CDP 驱动（t8 真实浏览器 QA）。
// 仅依赖 Node 内置模块与全局 fetch/WebSocket（Node >= 22）。
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

export const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createResults(meta = {}) {
  return {
    meta: {
      startedAt: new Date().toISOString(),
      ...meta,
      checks: [],
      states: {},
      screenshots: [],
    },
  };
}

export function note(results, key, value) {
  results.meta.states[key] = value;
}

export function check(results, name, cond, detail) {
  const pass = Boolean(cond);
  results.meta.checks.push(
    pass
      ? { name, pass: true }
      : { name, pass: false, detail: detail === undefined ? null : detail },
  );
  if (pass) {
    console.log('PASS ' + name);
  } else {
    let text = '';
    try {
      text = JSON.stringify(detail);
    } catch {
      text = String(detail);
    }
    console.log('FAIL ' + name + ' :: ' + String(text).slice(0, 1800));
  }
  return pass;
}

export async function launchCdp({
  port,
  width = 1600,
  height = 1000,
  uddPrefix = 'edge-gfx-qa-',
  qaDir,
}) {
  const UDD = path.join(os.tmpdir(), uddPrefix + Date.now());
  fs.mkdirSync(UDD, { recursive: true });
  fs.mkdirSync(qaDir, { recursive: true });
  const child = spawn(
    EDGE,
    [
      '--headless=new',
      '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--remote-debugging-port=' + port,
      '--user-data-dir=' + UDD,
      '--window-size=' + width + ',' + height,
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  async function getTarget() {
    for (let i = 0; i < 150; i += 1) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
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
  const events = {
    consoleErrors: [],
    consoleWarnings: [],
    exceptions: [],
    logErrors: [],
    badResponses: [],
    requests: [],
    webSockets: [],
  };
  ws.addEventListener('message', (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      events.consoleErrors.push(
        msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ').slice(0, 500),
      );
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'warning') {
      events.consoleWarnings.push(
        msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300),
      );
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      events.exceptions.push(
        String((d.exception && (d.exception.description || d.exception.value)) || d.text).slice(
          0,
          600,
        ),
      );
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      const entry = msg.params.entry;
      events.logErrors.push({ text: entry.text, url: entry.url || null, source: entry.source || null });
    }
    if (msg.method === 'Network.responseReceived' && msg.params.response && msg.params.response.status >= 400) {
      events.badResponses.push({ url: msg.params.response.url, status: msg.params.response.status });
    }
    if (msg.method === 'Network.requestWillBeSent') {
      events.requests.push(msg.params.request.url);
    }
    if (msg.method === 'Network.webSocketCreated') {
      events.webSockets.push(msg.params.url);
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
    const r = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(
        'eval: ' +
          ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) ||
            r.exceptionDetails.text),
      );
    }
    return r.result.value;
  }

  async function waitFor(expression, timeout = 12000, label = expression, interval = 50) {
    const start = Date.now();
    let lastErr = null;
    while (Date.now() - start < timeout) {
      try {
        if (await ev(expression)) return true;
      } catch (err) {
        lastErr = err;
      }
      await sleep(interval);
    }
    throw new Error('waitFor timeout: ' + label + (lastErr ? ' (' + String(lastErr).slice(0, 200) + ')' : ''));
  }

  async function setViewport(w, h) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(350);
  }

  async function setMedia(value) {
    await send('Emulation.setEmulatedMedia', {
      features: value === null ? [] : [{ name: 'prefers-reduced-motion', value }],
    });
    await sleep(180);
  }

  async function clickAt(x, y, after = 180) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      clickCount: 1,
    });
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      clickCount: 1,
    });
    await sleep(after);
  }

  async function findClickTarget(expression) {
    return ev(`(() => {
      const el = (${expression});
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const b = el.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, disabled: !!el.disabled, text: (el.textContent || '').trim().slice(0, 80), testid: el.getAttribute('data-testid') };
    })()`);
  }

  async function realClick(selector, { text = null, index = 0, after = 180 } = {}) {
    const expr =
      text === null
        ? `document.querySelectorAll(${JSON.stringify(selector)})[${index}]`
        : `Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find((e) => (e.textContent || '').includes(${JSON.stringify(text)}))`;
    const info = await findClickTarget(expr);
    if (!info) throw new Error('click target missing: ' + selector + (text ? ' text=' + text : ''));
    if (info.w === 0 || info.h === 0) throw new Error('zero-size click target: ' + selector);
    await sleep(50);
    await clickAt(info.x, info.y, after);
    return info;
  }

  async function clickInRoot(rootSelector, rootIndex, childSelector, { after = 180 } = {}) {
    const expr = `(() => { const root = document.querySelectorAll(${JSON.stringify(rootSelector)})[${rootIndex}]; return root ? root.querySelector(${JSON.stringify(childSelector)}) : null; })()`;
    const info = await findClickTarget(expr);
    if (!info) throw new Error('root child missing: ' + rootSelector + '[' + rootIndex + '] ' + childSelector);
    if (info.w === 0 || info.h === 0) throw new Error('zero-size root child: ' + childSelector);
    await sleep(50);
    await clickAt(info.x, info.y, after);
    return info;
  }

  async function setInputValue(selector, value) {
    const ok = await ev(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error('input missing: ' + selector);
    await sleep(160);
  }

  async function setFiles(selector, files) {
    await send('DOM.enable');
    const { root } = await send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error('file input missing: ' + selector);
    await send('DOM.setFileInputFiles', { nodeId, files });
    await sleep(500);
  }

  async function pressKey(key, code, vk, text = undefined, after = 200) {
    const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
    await send('Input.dispatchKeyEvent', {
      type: text ? 'keyDown' : 'rawKeyDown',
      ...base,
      ...(text ? { text } : {}),
    });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(after);
  }

  async function shot(name, { fullPage = false, scrollTo = null, scrollSelector = null, qaDir: overrideQaDir = null } = {}) {
    if (!fullPage) {
      if (scrollTo !== null) {
        await ev(`window.scrollTo(0, ${Number(scrollTo)})`);
      } else if (scrollSelector) {
        await ev(`(() => { const el = document.querySelector(${JSON.stringify(scrollSelector)}); if (el) el.scrollIntoView({ block: 'center', inline: 'center' }); })()`);
      } else {
        await ev('window.scrollTo(0, 0)');
      }
    }
    await sleep(140);
    const params = { format: 'png', fromSurface: true };
    if (fullPage) {
      const lm = await send('Page.getLayoutMetrics');
      const cs = lm.cssContentSize || lm.contentSize;
      params.captureBeyondViewport = true;
      params.clip = { x: 0, y: 0, width: Math.round(cs.width), height: Math.round(cs.height), scale: 1 };
    }
    const res = await send('Page.captureScreenshot', params);
    const dir = overrideQaDir || qaDir;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(res.data, 'base64'));
    screenshots.push(name + '.png');
    console.log('SHOT ' + name);
    return name + '.png';
  }

  const screenshots = [];

  async function close() {
    try {
      await send('Browser.close');
    } catch {}
    await sleep(300);
    try {
      ws.close();
    } catch {}
    try {
      child.kill();
    } catch {}
    await sleep(350);
    try {
      fs.rmSync(UDD, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
    } catch {}
  }

  return {
    send,
    ev,
    waitFor,
    setViewport,
    setMedia,
    realClick,
    clickInRoot,
    clickAt,
    setInputValue,
    setFiles,
    pressKey,
    shot,
    close,
    events,
    screenshots,
    sleep,
  };
}
