// 浏览器验收：Edge headless + CDP 操作游戏内「推理动画」屏并截图。
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = process.cwd();
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://127.0.0.1:5180/';
const PORT = 9413;
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-animation-game-integration', 'qa');
const UDD = path.join(os.tmpdir(), 'edge-llm-anim-game-qa-' + Date.now());
const UPLOAD_FILE = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'polish', 's06-end-1600x1000.png');
const screenshotNames = [];
fs.mkdirSync(QA_DIR, { recursive: true });
fs.mkdirSync(UDD, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const child = spawn(
  EDGE,
  [
    '--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + UDD,
    '--window-size=1600,1000',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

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
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    events.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    events.exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    events.logErrors.push(msg.params.entry.text);
  }
  if (msg.method === 'Network.requestWillBeSent') {
    events.requests.push(msg.params.request.url);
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

async function waitFor(expression, timeout = 8000, label = expression) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await ev(expression)) return true;
    } catch {}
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

async function realClick(selector) {
  const info = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, text: (el.textContent || '').trim().slice(0, 30), disabled: !!el.disabled };
  })()`);
  if (!info) throw new Error('click target missing: ' + selector);
  if (info.w === 0 || info.h === 0) throw new Error('click target has zero size: ' + selector);
  await sleep(60);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(130);
  return info;
}

async function setInputValue(selector, value) {
  const result = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false };
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true, value: el.value };
  })()`);
  if (!result.ok) throw new Error('input missing: ' + selector);
  await sleep(120);
  return result.value;
}

async function shot(name, fullPage = false) {
  const params = { format: 'png', fromSurface: true };
  if (fullPage) {
    const lm = await send('Page.getLayoutMetrics');
    const cs = lm.cssContentSize || lm.contentSize;
    params.captureBeyondViewport = true;
    params.clip = { x: 0, y: 0, width: Math.round(cs.width), height: Math.round(cs.height), scale: 1 };
  }
  const res = await send('Page.captureScreenshot', params);
  const file = path.join(QA_DIR, name + '.png');
  fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  screenshotNames.push(name + '.png');
  console.log('SHOT ' + name + (fullPage ? ' (full)' : ''));
  return file;
}

const rootState = () =>
  ev(`(() => {
    const root = document.querySelector('[data-testid="llm-anim"]');
    const title = document.querySelector('[data-testid="llm-anim-scene-title"]');
    const caption = document.querySelector('[data-testid="llm-anim-caption"]');
    const summary = document.querySelector('[data-testid="llm-anim-summary"]');
    const play = document.querySelector('.llm-anim__play');
    const speed = document.querySelector('.llm-anim__controls button[aria-label^="播放速度"]');
    const hint = document.querySelector('.llm-anim__reduced-hint');
    const screen = document.querySelector('[data-testid="llm-animation-screen"]');
    const stage = document.querySelector('.llm-anim__stage-frame');
    const frame = stage ? stage.getBoundingClientRect() : null;
    return {
      hasRoot: !!root,
      sceneId: root && root.getAttribute('data-scene-id'),
      t: root && root.getAttribute('data-t'),
      playing: root && root.getAttribute('data-playing'),
      speed: root && root.getAttribute('data-speed'),
      reduced: root && root.getAttribute('data-reduced'),
      pauseHint: root && root.getAttribute('data-pause-hint'),
      playLabel: play && play.textContent.trim(),
      playAria: play && play.getAttribute('aria-label'),
      speedAria: speed && speed.getAttribute('aria-label'),
      hintHidden: hint ? hint.hidden : null,
      title: title && title.textContent.trim(),
      caption: caption && caption.textContent.trim().slice(0, 80),
      summary: summary && summary.textContent.trim().slice(0, 140),
      stage: frame ? { w: Math.round(frame.width), h: Math.round(frame.height), top: Math.round(frame.top), bottom: Math.round(frame.bottom) } : null,
      viewport: { w: window.innerWidth, h: window.innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, scrollY: Math.round(window.scrollY) },
      hasScreen: !!screen,
      editorOpen: !!document.querySelector('[data-testid="llm-anim-editor"]'),
      imageName: (document.querySelector('[data-testid="llm-anim-image-name"]') || {}).textContent || null,
      errors: (document.querySelector('[data-testid="llm-anim-editor-errors"]') || {}).textContent || null,
      h1Count: document.querySelectorAll('h1').length,
      h1Text: (document.querySelector('h1') || {}).textContent || null,
      save: window.localStorage.getItem('llm-agent-sim/save'),
    };
  })()`);

async function ensurePaused() {
  const st = await rootState();
  if (st.playing === 'true') {
    await realClick('.llm-anim__play');
    await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-playing') === 'false'`, 3000, 'pause');
  }
}

async function setSpeed2() {
  for (let i = 0; i < 5; i += 1) {
    const st = await rootState();
    if (st.speed === '2') return;
    await realClick('.llm-anim__controls button[aria-label^="播放速度"]');
    await sleep(120);
  }
  throw new Error('could not set speed 2');
}

async function gotoScenePaused(sceneId) {
  await ensurePaused();
  await realClick(`.llm-anim__scene-tab[data-scene="${sceneId}"]`);
  await waitFor(`document.querySelector('[data-testid="llm-anim"]').getAttribute('data-scene-id') === ${JSON.stringify(sceneId)}`, 3000, 'scene ' + sceneId);
}

async function playFor(sceneId, waitMs, speed2 = true) {
  await gotoScenePaused(sceneId);
  if (speed2) await setSpeed2();
  await realClick('.llm-anim__play');
  await sleep(waitMs);
  await ensurePaused();
  const st = await rootState();
  console.log(`STATE scene=${sceneId} t=${st.t} playing=${st.playing} speed=${st.speed} pauseHint=${st.pauseHint}`);
  return st;
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('DOM.enable');
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: "try { localStorage.setItem('llm-agent-sim/intro-seen', '1'); } catch (e) {}",
});

async function loadApp() {
  await send('Page.navigate', { url: BASE });
  await sleep(300);
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 10000, 'title screen');
  await sleep(300);
}

const results = { screenshots: [], steps: [], states: {}, consoleErrors: [], exceptions: [], logErrors: [], externalRequests: [], finalState: null };
async function logStep(name, payload = {}) {
  results.steps.push({ name, at: new Date().toISOString(), ...payload });
  console.log('STEP ' + name + (Object.keys(payload).length ? ' ' + JSON.stringify(payload) : ''));
}
function snapState(key) {
  return rootState().then((st) => {
    results.states[key] = st;
    return st;
  });
}

try {
  // ---------- 1600x1000 默认入口 ----------
  await setMedia('no-preference');
  await setViewport(1600, 1000);
  await loadApp();
  await shot('00-title-1600x1000');
  const saveBefore = await ev(`window.localStorage.getItem('llm-agent-sim/save')`);
  await realClick('[data-testid="open-llm-animation"]');
  await waitFor(`document.querySelector('[data-testid="llm-animation-screen"]') !== null`, 5000, 'animation screen');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]') !== null`, 5000, 'anim root');
  await sleep(600);
  const initial = await snapState('initial');
  await shot('01-animation-input-start-1600x1000');
  await logStep('entered_animation', { h1Count: initial.h1Count, title: initial.title, playing: initial.playing, stage: initial.stage, viewport: initial.viewport });
  const saveAfterEnter = await ev(`window.localStorage.getItem('llm-agent-sim/save')`);
  results.saveUnchangedOnEnter = saveBefore === saveAfterEnter;
  await logStep('save_unchanged_on_enter', { unchanged: saveBefore === saveAfterEnter });

  // 输入幕：2x 等待约 3.4s → t≈6.8，暂停后截灯塔
  const inputState = await playFor('input', 3600, true);
  await snapState('input');
  await shot('02-input-1600x1000');
  await logStep('input_captured', { t: inputState.t });

  // 分词幕
  const tokenizeState = await playFor('tokenize', 2900, true);
  await snapState('tokenize');
  await shot('03-tokenize-1600x1000');
  await logStep('tokenize_captured', { t: tokenizeState.t });

  // 视觉编码幕
  const visionState = await playFor('vision', 4000, true);
  await snapState('vision');
  await shot('04-vision-1600x1000');
  await logStep('vision_captured', { t: visionState.t });

  // 合流幕
  const fuseState = await playFor('fuse', 5600, true);
  await snapState('fuse');
  await shot('05-fuse-1600x1000');
  await logStep('fuse_captured', { t: fuseState.t });

  // 预填充幕（中间态：t≈6.2）
  const prefillState = await playFor('prefill', 3100, true);
  await snapState('prefill');
  await shot('06-prefill-1600x1000');
  await logStep('prefill_captured', { t: prefillState.t });

  // 解码幕（第 6 步左右）
  await setSpeed2IfNeeded();
  const decodeState = await playFor('decode', 5600, true);
  await snapState('decode');
  await shot('07-decode-step-1600x1000');
  await logStep('decode_captured', { t: decodeState.t, summary: decodeState.summary });

  // 输出还原幕
  const outputState = await playFor('output', 6600, true);
  await snapState('output');
  await shot('08-output-1600x1000');
  await logStep('output_captured', { t: outputState.t });

  // ---------- 编辑器：文案动态 ----------
  await ensurePaused();
  await realClick('[data-testid="llm-anim-edit-toggle"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor open');
  const editorState = await snapState('editor-open');
  await shot('09-editor-open-1600x1000');
  await logStep('editor_open', { editorOpen: editorState.editorOpen, imageName: editorState.imageName, errors: editorState.errors, viewport: editorState.viewport });

  await setInputValue('[data-testid="llm-anim-prompt-input"]', '');
  await sleep(200);
  const emptyErr = await snapState('editor-empty-error');
  await logStep('validation_empty_prompt', { errors: emptyErr.errors, applyDisabled: await ev(`document.querySelector('[data-testid="llm-anim-apply"]').disabled`) });
  await setInputValue('[data-testid="llm-anim-prompt-input"]', '请描述图片的主要内容');
  await setInputValue('[data-testid="llm-anim-answer-input"]', '一只橘猫趴在窗台上。');
  await sleep(250);
  const customDraft = await snapState('editor-custom-draft');
  await logStep('custom_draft_ready', { errors: customDraft.errors, promptCounter: await ev(`document.querySelector('[data-testid="llm-anim-prompt-counter"]').textContent`), answerCounter: await ev(`document.querySelector('[data-testid="llm-anim-answer-counter"]').textContent`) });
  await shot('10-editor-custom-1600x1000');
  await realClick('[data-testid="llm-anim-apply"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 3000, 'editor closed');
  await sleep(500);
  const customApplied = await snapState('custom-applied');
  await shot('11-custom-applied-1600x1000');
  await logStep('custom_applied', { summary: customApplied.summary, playing: customApplied.playing, sceneId: customApplied.sceneId, saveUnchanged: saveBefore === (await ev(`window.localStorage.getItem('llm-agent-sim/save')`)) });

  // 自定义场景：解码幕（7 步）与输出幕
  const customDecode = await playFor('decode', 5600, true);
  await snapState('custom-decode');
  await shot('12-custom-decode-1600x1000');
  await logStep('custom_decode', { t: customDecode.t, summary: customDecode.summary });
  const customOutput = await playFor('output', 6600, true);
  await snapState('custom-output');
  await shot('13-custom-output-1600x1000');
  await logStep('custom_output', { t: customOutput.t, summary: customOutput.summary });

  // ---------- 预设：橘猫 ----------
  await realClick('[data-testid="llm-anim-preset-cat"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]').textContent.includes('窗台上的橘猫')`, 4000, 'cat preset applied');
  await sleep(400);
  const catState = await snapState('cat-initial');
  await shot('14-cat-input-start-1600x1000');
  await logStep('cat_preset', { summary: catState.summary, playing: catState.playing });
  const catInput = await playFor('input', 3600, true);
  await snapState('cat-input');
  await shot('15-cat-input-1600x1000');
  await logStep('cat_input', { t: catInput.t });
  const catVision = await playFor('vision', 4200, true);
  await snapState('cat-vision');
  await shot('16-cat-vision-1600x1000');
  await logStep('cat_vision', { t: catVision.t });

  // ---------- 预设：月夜灯塔 + 上传本地图片 ----------
  await realClick('[data-testid="llm-anim-preset-lighthouse"]');
  await sleep(300);
  await realClick('[data-testid="llm-anim-edit-toggle"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor reopen');
  await setInputValue('[data-testid="llm-anim-prompt-input"]', '把这张截图当成图片输入');
  await setInputValue('[data-testid="llm-anim-answer-input"]', '截图里正在展示自回归解码。');
  const nodeRes = await send('Runtime.evaluate', { expression: `document.querySelector('[data-testid="llm-anim-image-input"]')` });
  await send('DOM.setFileInputFiles', { files: [UPLOAD_FILE], objectId: nodeRes.result.objectId });
  await waitFor(`document.querySelector('[data-testid="llm-anim-image-name"]') !== null && document.querySelector('[data-testid="llm-anim-image-name"]').textContent.includes('s06-end-1600')`, 6000, 'uploaded image name');
  const uploadedDraft = await snapState('uploaded-draft');
  await shot('17-editor-upload-1600x1000');
  await logStep('upload_draft', { imageName: uploadedDraft.imageName, errors: uploadedDraft.errors });
  await realClick('[data-testid="llm-anim-apply"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') === null`, 3000, 'editor closed after upload');
  await sleep(700);
  const uploadApplied = await snapState('upload-applied');
  await logStep('upload_applied', { summary: uploadApplied.summary });
  const uploadInput = await playFor('input', 3600, true);
  await snapState('upload-input');
  await shot('18-upload-input-1600x1000');
  await logStep('upload_input', { t: uploadInput.t, summary: uploadInput.summary });
  const uploadVision = await playFor('vision', 4300, true);
  await snapState('upload-vision');
  await shot('19-upload-vision-1600x1000');
  await logStep('upload_vision', { t: uploadVision.t });

  // ---------- 返回标题 & 1024x768 ----------
  await realClick('[data-testid="llm-anim-back"]');
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 4000, 'back to title');
  await logStep('back_to_title', { saveUnchanged: saveBefore === (await ev(`window.localStorage.getItem('llm-agent-sim/save')`)) });

  await setViewport(1024, 768);
  await realClick('[data-testid="open-llm-animation"]');
  await waitFor(`document.querySelector('[data-testid="llm-animation-screen"]') !== null`, 4000, 'animation at 1024');
  await sleep(700);
  const state1024 = await snapState('1024-initial');
  await shot('20-animation-1024x768');
  await logStep('layout_1024', { stage: state1024.stage, viewport: state1024.viewport });
  // 1024×768 带应用状态行（切到橘猫预设）仍应一屏可见、无横向溢出。
  await realClick('[data-testid="llm-anim-preset-cat"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-summary"]').textContent.includes('窗台上的橘猫')`, 5000, 'cat preset 1024');
  await sleep(500);
  const state1024Status = await snapState('1024-status');
  await shot('20b-animation-1024x768-status');
  await logStep('layout_1024_status', {
    stage: state1024Status.stage,
    viewport: state1024Status.viewport,
    summary: state1024Status.summary,
  });
  await realClick('[data-testid="llm-anim-edit-toggle"]');
  await waitFor(`document.querySelector('[data-testid="llm-anim-editor"]') !== null`, 3000, 'editor 1024');
  await sleep(300);
  const editor1024 = await snapState('1024-editor');
  await shot('21-editor-1024x768');
  await logStep('editor_1024', { viewport: editor1024.viewport, editorOpen: editor1024.editorOpen });
  await realClick('[data-testid="llm-anim-cancel"]');

  // ---------- reduced-motion 模拟（系统偏好 reduce + 存档默认） ----------
  await setViewport(1600, 1000);
  await setMedia('reduce');
  await loadApp();
  await realClick('[data-testid="open-llm-animation"]');
  await waitFor(`document.querySelector('[data-testid="llm-animation-screen"]') !== null`, 5000, 'animation reduced');
  await waitFor(`document.querySelector('[data-testid="llm-anim"]') !== null`, 5000, 'anim root reduced');
  await sleep(500);
  const reducedState = await snapState('reduced-initial');
  await shot('22-reduced-initial-1600x1000');
  await logStep('reduced_initial', { reduced: reducedState.reduced, playing: reducedState.playing, playLabel: reducedState.playLabel, hintHidden: reducedState.hintHidden, t: reducedState.t, sceneId: reducedState.sceneId });
  await realClick('.llm-anim__play');
  await sleep(900);
  const optInState = await snapState('reduced-optin');
  await shot('23-reduced-optin-1600x1000');
  await logStep('reduced_optin', { reduced: optInState.reduced, playing: optInState.playing, playLabel: optInState.playLabel, hintHidden: optInState.hintHidden, sceneId: optInState.sceneId, t: optInState.t });
  await ensurePaused();

  results.consoleErrors = events.consoleErrors;
  results.exceptions = events.exceptions;
  results.logErrors = events.logErrors;
  results.externalRequests = Array.from(new Set(events.requests.filter((u) => !u.startsWith('http://127.0.0.1:5180') && !u.startsWith('data:') && !u.startsWith('blob:'))));
  results.allRequestCount = events.requests.length;
  results.finalState = await rootState();
  results.steps.push({ name: 'final_ok', at: new Date().toISOString() });
  results.screenshots = screenshotNames;
  fs.writeFileSync(path.join(QA_DIR, 'qa-results.json'), JSON.stringify(results, null, 2), 'utf8');
  console.log('QA DONE externalRequests=' + results.externalRequests.length + ' consoleErrors=' + events.consoleErrors.length + ' exceptions=' + events.exceptions.length);
} catch (err) {
  results.error = String(err && err.stack ? err.stack : err);
  results.consoleErrors = events.consoleErrors;
  results.exceptions = events.exceptions;
  results.logErrors = events.logErrors;
  results.externalRequests = Array.from(new Set(events.requests.filter((u) => !u.startsWith('http://127.0.0.1:5180') && !u.startsWith('data:') && !u.startsWith('blob:'))));
  results.allRequestCount = events.requests.length;
  results.finalState = await rootState().catch(() => null);
  results.screenshots = screenshotNames;
  fs.writeFileSync(path.join(QA_DIR, 'qa-results.json'), JSON.stringify(results, null, 2), 'utf8');
  await shot('99-error-state').catch(() => {});
  console.error('QA FAILED', results.error);
  process.exitCode = 1;
} finally {
  ws.close();
  child.kill();
}

// 放在函数声明后仍可提升
async function setSpeed2IfNeeded() {
  const st = await rootState();
  if (st.speed === '1') await setSpeed2();
}
