// 游戏内首次进入关卡自动展示推理动画浮层：浏览器验收（Edge headless + CDP）。
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://127.0.0.1:5180/';
const PORT = 9416;
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'game-animation-auto-overlay', 'qa');
const UDD = path.join(os.tmpdir(), 'edge-game-anim-overlay-' + Date.now());
fs.mkdirSync(QA_DIR, { recursive: true });
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ANIM_KEY = 'llm-agent-sim/game-animation-seen';
const screenshotNames = [];

const child = spawn(EDGE, ['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + UDD, '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });

async function getTarget() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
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
const events = { consoleErrors: [], exceptions: [], logErrors: [], requests: [] };
ws.addEventListener('message', (evt) => {
  const msg = JSON.parse(evt.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') events.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    events.exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') events.logErrors.push(msg.params.entry.text);
  if (msg.method === 'Network.requestWillBeSent') events.requests.push(msg.params.request.url);
});
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
  return r.result.value;
}
async function waitFor(expression, timeout = 10000, label = expression) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await ev(expression)) return true; } catch {}
    await sleep(60);
  }
  throw new Error('waitFor timeout: ' + label);
}
async function setViewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(180);
}
async function setMedia(value) {
  await send('Emulation.setEmulatedMedia', value === null ? { features: [] } : { features: [{ name: 'prefers-reduced-motion', value }] });
  await sleep(120);
}
async function realClick(selector, text = null) {
  const info = await ev(`(() => {
    const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
    const el = ${text === null ? 'els[0]' : `els.find((e) => (e.textContent || '').includes(${JSON.stringify(text)}))`};
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, text: (el.textContent || '').trim().slice(0, 40), disabled: !!el.disabled };
  })()`);
  if (!info) throw new Error('click target missing: ' + selector + (text ? ' text=' + text : ''));
  if (info.w === 0 || info.h === 0) throw new Error('zero-size click target: ' + selector);
  await sleep(50);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(160);
  return info;
}
async function setComposerValue(value) {
  const res = await ev(`(() => {
    const el = document.querySelector('#composer-input');
    if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  if (!res) throw new Error('composer input missing');
  await sleep(120);
}
async function shot(name) {
  await ev('window.scrollTo(0, 0)');
  await sleep(100);
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(QA_DIR, name + '.png'), Buffer.from(res.data, 'base64'));
  screenshotNames.push(name + '.png');
  console.log('SHOT ' + name);
}
const readState = () => ev(`(() => {
  const modal = document.querySelector('[data-testid="game-animation-modal"]');
  const concept = document.querySelector('[data-testid="concept-card"]');
  const title = document.querySelector('[data-testid="title-screen"]');
  const game = document.querySelector('[data-testid="agent-os-status"]');
  const root = document.querySelector('[data-testid="llm-anim"]');
  const play = document.querySelector('.llm-anim__play');
  const summary = document.querySelector('[data-testid="llm-anim-summary"]');
  const composer = document.querySelector('#composer-input');
  const active = document.activeElement;
  const saveRaw = window.localStorage.getItem('llm-agent-sim/save');
  let saveKeys = null;
  let saveHasMarker = null;
  try {
    if (saveRaw) {
      saveKeys = Object.keys(JSON.parse(saveRaw)).sort();
      saveHasMarker = saveRaw.includes('game-animation-seen');
    }
  } catch {}
  const modalRect = modal ? modal.getBoundingClientRect() : null;
  const player = document.querySelector('[data-testid="llm-anim"]');
  const playerRect = player ? player.getBoundingClientRect() : null;
  return {
    title: !!title,
    game: !!game,
    modal: !!modal,
    modalOpen: modal ? modal.hasAttribute('open') : false,
    concept: !!concept,
    marker: window.localStorage.getItem(${JSON.stringify(ANIM_KEY)}),
    saveKeys,
    saveHasMarker,
    active: active ? { tag: active.tagName, className: String(active.className || ''), text: (active.textContent || '').trim().slice(0, 30), testid: active.getAttribute('data-testid') } : null,
    anim: root ? {
      sceneId: root.getAttribute('data-scene-id'),
      t: root.getAttribute('data-t'),
      playing: root.getAttribute('data-playing'),
      reduced: root.getAttribute('data-reduced'),
      summary: (summary ? summary.textContent : '').trim().slice(0, 100),
      playText: play ? play.textContent.trim() : null,
      playAria: play ? play.getAttribute('aria-label') : null,
    } : null,
    composerValue: composer ? composer.value : null,
    modalRect: modalRect ? { x: Math.round(modalRect.x), y: Math.round(modalRect.y), w: Math.round(modalRect.width), h: Math.round(modalRect.height) } : null,
    modalScroll: modal ? { scrollH: modal.scrollHeight, clientH: modal.clientHeight, scrollW: modal.scrollWidth, clientW: modal.clientWidth } : null,
    playerRect: playerRect ? { x: Math.round(playerRect.x), y: Math.round(playerRect.y), w: Math.round(playerRect.width), h: Math.round(playerRect.height) } : null,
    viewport: { w: window.innerWidth, h: window.innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, scrollY: Math.round(window.scrollY) },
    fileInputs: document.querySelectorAll('input[type="file"]').length,
    editor: !!document.querySelector('[data-testid="llm-anim-editor"]'),
    presetCat: (() => { const b = document.querySelector('[data-testid="game-animation-preset-cat"]'); return b ? b.getAttribute('aria-pressed') : null; })(),
    presetLighthouse: (() => { const b = document.querySelector('[data-testid="game-animation-preset-lighthouse"]'); return b ? b.getAttribute('aria-pressed') : null; })(),
    manualButton: !!document.querySelector('[data-testid="open-game-animation"]'),
    quickToggle: (() => { const els = Array.from(document.querySelectorAll('.title__toggles .btn--tiny')); const el = els.find((e) => (e.textContent || '').includes('快速模式')); return el ? el.textContent.trim() : null; })(),
  };
})()`);

async function reloadToTitle() {
  await send('Page.reload', { ignoreCache: true });
  await sleep(300);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 10000, 'title screen');
  await sleep(250);
}
async function clearMarker() {
  await ev(`localStorage.removeItem(${JSON.stringify(ANIM_KEY)})`);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: "try { localStorage.setItem('llm-agent-sim/intro-seen', '1'); } catch (e) {}",
});

const results = { steps: [], states: {}, consoleErrors: [], exceptions: [], logErrors: [], externalRequests: [], screenshots: [] };
async function record(key) {
  const st = await readState();
  results.states[key] = st;
  return st;
}
function step(name, payload = {}) {
  results.steps.push({ name, at: new Date().toISOString(), ...payload });
  console.log('STEP ' + name + ' ' + JSON.stringify(payload));
}

try {
  await setMedia('no-preference');
  await setViewport(1600, 1000);
  await send('Page.navigate', { url: BASE });
  await sleep(300);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 10000, 'title');
  await sleep(300);
  await clearMarker();
  step('prepared_fresh_first_entry');

  // 1) 首次进入关卡：自动浮层，概念卡延后
  await realClick('.title__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 5000, 'auto modal');
  await sleep(6200);
  const autoOpen = await record('autoOpen');
  await shot('01-auto-overlay-1600x1000');
  step('auto_open', {
    modal: autoOpen.modal, concept: autoOpen.concept, marker: autoOpen.marker,
    playing: autoOpen.anim && autoOpen.anim.playing, reduced: autoOpen.anim && autoOpen.anim.reduced,
    active: autoOpen.active, modalRect: autoOpen.modalRect, playerRect: autoOpen.playerRect,
    modalScroll: autoOpen.modalScroll, fileInputs: autoOpen.fileInputs, editor: autoOpen.editor,
  });

  // 2) 关闭浮层 → 写标记 → 显示概念卡
  await realClick('[data-testid="game-animation-close"]');
  await waitFor(`document.querySelector('[data-testid="concept-card"]') !== null`, 4000, 'concept after animation');
  await sleep(300);
  const afterClose = await record('afterAnimationClose');
  await shot('02-concept-after-animation-1600x1000');
  step('concept_after_animation', {
    modal: afterClose.modal, concept: afterClose.concept, marker: afterClose.marker,
    active: afterClose.active, saveKeys: afterClose.saveKeys, saveHasMarker: afterClose.saveHasMarker,
  });

  // 3) 关闭概念卡 → 关卡正常；输入草稿；手动重开浮层并切预设
  await realClick('[data-testid="brief-deploy"]');
  await waitFor(`document.querySelector('[data-testid="concept-card"]') === null`, 4000, 'concept closed');
  await sleep(250);
  const gameActive = await record('gameActive');
  await shot('03-game-sidebar-1600x1000');
  step('game_active', { game: gameActive.game, modal: gameActive.modal, concept: gameActive.concept, manualButton: gameActive.manualButton, active: gameActive.active });

  await setComposerValue('闯关草稿');
  await realClick('[data-testid="open-game-animation"]');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 4000, 'manual modal');
  await sleep(300);
  const manualOpen = await record('manualOpen');
  // 切到橘猫，等画面显影
  await realClick('[data-testid="game-animation-preset-cat"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]')?.textContent?.includes('窗台上的橘猫')`, 4000, 'cat summary');
  await realClick('.llm-anim__controls button[aria-label^="播放速度"]');
  await realClick('.llm-anim__controls button[aria-label^="播放速度"]');
  await sleep(3600);
  const manualCat = await record('manualCat');
  await shot('04-manual-cat-1600x1000');
  step('manual_open_cat', {
    modal: manualOpen.modal, markerAtManualOpen: manualOpen.marker, presetCat: manualCat.presetCat,
    presetLighthouse: manualCat.presetLighthouse, playing: manualCat.anim && manualCat.anim.playing,
    t: manualCat.anim && manualCat.anim.t, fileInputs: manualCat.fileInputs, editor: manualCat.editor,
  });
  await realClick('[data-testid="game-animation-close"]');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'manual modal closed');
  await sleep(200);
  const afterManual = await record('afterManualClose');
  step('manual_closed', { game: afterManual.game, modal: afterManual.modal, marker: afterManual.marker, composerValue: afterManual.composerValue });

  // 4) 刷新后第二次进入：不再自动弹
  await reloadToTitle();
  await realClick('.title__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="agent-os-status"]') !== null`, 5000, 'game second entry');
  await sleep(1200);
  const secondEntry = await record('secondEntry');
  await shot('05-second-entry-no-overlay-1600x1000');
  step('second_entry', { modal: secondEntry.modal, concept: secondEntry.concept, marker: secondEntry.marker, game: secondEntry.game });

  // 5) quickMode 跳过自动且不写标记；关闭 quickMode 后首次出现
  await reloadToTitle();
  await clearMarker();
  await realClick('.title__toggles .btn--tiny', '快速模式');
  await waitFor(`Array.from(document.querySelectorAll('.title__toggles .btn--tiny')).some((e) => (e.textContent || '').includes('快速模式：开'))`, 3000, 'quick on');
  const quickTitle = await readState();
  await realClick('.title__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="agent-os-status"]') !== null`, 5000, 'game quick');
  await sleep(900);
  const quickOn = await record('quickModeOn');
  await shot('06-quickmode-no-overlay-1600x1000');
  step('quickmode_on', { modal: quickOn.modal, marker: quickOn.marker, game: quickOn.game, quickToggle: quickTitle.quickToggle });
  await reloadToTitle();
  await realClick('.title__toggles .btn--tiny', '快速模式');
  await waitFor(`Array.from(document.querySelectorAll('.title__toggles .btn--tiny')).some((e) => (e.textContent || '').includes('快速模式：关'))`, 3000, 'quick off');
  await realClick('.title__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 5000, 'auto after quick off');
  const quickOff = await record('quickModeOff');
  step('quickmode_off_auto', { modal: quickOff.modal, marker: quickOff.marker, game: quickOff.game });
  await realClick('[data-testid="game-animation-close"]');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') === null`, 4000, 'quick off modal close');
  await sleep(200);

  // 6) 重置存档清除标记 → 再次自动出现
  await reloadToTitle();
  await realClick('.title__actions button', '重置存档');
  await sleep(300);
  const afterReset = await record('afterResetSave');
  await realClick('.title__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 5000, 'auto after reset');
  const resetAuto = await record('resetAuto');
  step('reset_save', { markerAfterReset: afterReset.marker, modalAfterReset: resetAuto.modal, conceptAfterReset: resetAuto.concept });
  await realClick('[data-testid="game-animation-close"]');
  await waitFor(`document.querySelector('[data-testid="concept-card"]') !== null`, 4000, 'concept after reset auto');
  await sleep(200);

  // 7) reduced：自动浮层静帧 + 点击播放动效 opt-in
  await clearMarker();
  await setMedia('reduce');
  await reloadToTitle();
  await clearMarker();
  await realClick('.title__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 5000, 'reduced auto modal');
  await sleep(500);
  const reducedAuto = await record('reducedAuto');
  await shot('07-reduced-auto-1600x1000');
  step('reduced_auto', {
    modal: reducedAuto.modal, concept: reducedAuto.concept, reduced: reducedAuto.anim && reducedAuto.anim.reduced,
    playing: reducedAuto.anim && reducedAuto.anim.playing, playText: reducedAuto.anim && reducedAuto.anim.playText, marker: reducedAuto.marker,
  });
  await realClick('.llm-anim__play');
  await sleep(900);
  const reducedOptin = await record('reducedOptin');
  await shot('08-reduced-optin-1600x1000');
  step('reduced_optin', { reduced: reducedOptin.anim && reducedOptin.anim.reduced, playing: reducedOptin.anim && reducedOptin.anim.playing, sceneId: reducedOptin.anim && reducedOptin.anim.sceneId, t: reducedOptin.anim && reducedOptin.anim.t });

  // 8) 1024×768 布局
  await setMedia('no-preference');
  await setViewport(1024, 768);
  await clearMarker();
  await reloadToTitle();
  await clearMarker();
  await realClick('.title__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="game-animation-modal"]') !== null`, 5000, '1024 modal');
  await sleep(1000);
  const layout1024 = await record('layout1024');
  await shot('09-auto-overlay-1024x768');
  step('layout_1024', {
    modalRect: layout1024.modalRect, playerRect: layout1024.playerRect, modalScroll: layout1024.modalScroll,
    viewport: layout1024.viewport, active: layout1024.active,
  });
  await realClick('[data-testid="game-animation-close"]');
  await waitFor(`document.querySelector('[data-testid="concept-card"]') !== null`, 5000, '1024 concept');
  await sleep(450);
  await realClick('[data-testid="brief-deploy"]');
  await waitFor(`document.querySelector('[data-testid="concept-card"]') === null`, 4000, '1024 concept closed');
  await sleep(300);
  const layout1024Game = await record('layout1024Game');
  await shot('10-game-sidebar-1024x768');
  step('layout_1024_game', { viewport: layout1024Game.viewport, manualButton: layout1024Game.manualButton, active: layout1024Game.active });

  results.consoleErrors = events.consoleErrors;
  results.exceptions = events.exceptions;
  results.logErrors = events.logErrors;
  results.externalRequests = Array.from(new Set(events.requests.filter((u) => !u.startsWith('http://127.0.0.1:5180') && !u.startsWith('data:') && !u.startsWith('blob:'))));
  results.requestCount = events.requests.length;
  results.screenshots = screenshotNames;
  results.finalState = await readState();
  fs.writeFileSync(path.join(QA_DIR, 'qa-results.json'), JSON.stringify(results, null, 2), 'utf8');
  console.log('QA DONE errors=' + events.consoleErrors.length + ' exceptions=' + events.exceptions.length + ' external=' + results.externalRequests.length + ' logErrors=' + events.logErrors.length);
} catch (err) {
  results.error = String(err && err.stack ? err.stack : err);
  results.consoleErrors = events.consoleErrors;
  results.exceptions = events.exceptions;
  results.logErrors = events.logErrors;
  results.externalRequests = Array.from(new Set(events.requests.filter((u) => !u.startsWith('http://127.0.0.1:5180') && !u.startsWith('data:') && !u.startsWith('blob:'))));
  results.requestCount = events.requests.length;
  results.screenshots = screenshotNames;
  fs.writeFileSync(path.join(QA_DIR, 'qa-results.json'), JSON.stringify(results, null, 2), 'utf8');
  await shot('99-error-state').catch(() => {});
  console.error('QA FAILED', results.error);
  process.exitCode = 1;
} finally {
  ws.close();
  child.kill();
}
