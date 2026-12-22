// 按玩家游玩流程逐页操作并截图确认（标题 → 关卡选择 → 概念卡 → 准备阶段 → 运行阶段各动作 → 结算/复盘 → 下一关准备）。
// 用法：node .superpowers/sdd/workbench-natural-flow/playthrough.mjs [--vp=1072x879] [--dpr=1.5] [--tag=name]
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, '.superpowers', 'sdd', 'workbench-natural-flow', 'playthrough');
mkdirSync(OUT_DIR, { recursive: true });
const PREVIEW_PORT = 4319;
const CDP_PORT = 9435;
const BASE = `http://127.0.0.1:${PREVIEW_PORT}/`;
const vpArg = process.argv.find((a) => a.startsWith('--vp='));
const [WIDTH, HEIGHT] = (vpArg ? vpArg.slice(5) : '1072x879').split('x').map(Number);
const dprArg = process.argv.find((a) => a.startsWith('--dpr='));
const DPR = dprArg ? Number(dprArg.slice(6)) : 1.5;
const tagArg = process.argv.find((a) => a.startsWith('--tag='));
const TAG = tagArg ? tagArg.slice(6) : `vp${WIDTH}x${HEIGHT}@${DPR}`;
const SHOT_DIR = path.join(OUT_DIR, 'shots', TAG);
mkdirSync(SHOT_DIR, { recursive: true });

const procs = [];
function track(label, child) {
  procs.push({ label, child });
  child.on('error', (e) => console.error(`[${label}] spawn error`, e));
  return child;
}
async function stopAll() {
  for (const { child } of procs.reverse()) {
    if (child.exitCode !== null) continue;
    try {
      if (process.platform === 'win32' && child.pid) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        child.kill();
      }
    } catch {}
    await Promise.race([new Promise((r) => child.once('exit', r)), delay(2000)]);
  }
}

const preview = track('preview', spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' }));
let previewReady = false;
for (let i = 0; i < 80; i += 1) {
  try {
    const r = await fetch(BASE);
    if (r.ok) { previewReady = true; break; }
  } catch {}
  await delay(150);
}
if (!previewReady) { await stopAll(); throw new Error('preview not ready: ' + BASE); }

const userDataDir = path.join(os.tmpdir(), `agent-internals-playthrough-${Date.now()}`);
try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
const edge = track('edge', spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--remote-debugging-port=' + CDP_PORT,
  '--user-data-dir=' + userDataDir,
  '--window-size=1600,1000',
  'about:blank',
], { stdio: 'ignore' }));

async function getTarget() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await delay(200);
  }
  throw new Error('Edge CDP target not found');
}
const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (evt) => {
  const m = JSON.parse(evt.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
});
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
await send('Page.enable');
await send('Runtime.enable');
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result?.value;
};
async function waitFor(expr, timeout = 12000, label = expr) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await ev(expr)) return true; } catch {}
    await delay(100);
  }
  throw new Error('waitFor timeout: ' + label);
}
async function realClick(selector, text = null) {
  const info = await ev(`(() => {
    const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
    let el = ${text === null ? 'els[0]' : `els.find((e) => (e.textContent || '').includes(${JSON.stringify(text)}) && !e.disabled)`};
    if (!el) return { missing: true };
    const before = el.getBoundingClientRect();
    const inView = before.top >= 0 && before.left >= 0 && before.bottom <= innerHeight && before.right <= innerWidth;
    if (!inView) el.scrollIntoView({ block: 'center', inline: 'center' });
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, disabled: !!el.disabled };
  })()`);
  if (info.missing) throw new Error('missing click target ' + selector + (text ? ` (${text})` : ''));
  if (info.w === 0 || info.h === 0) throw new Error('zero-size click target ' + selector);
  await delay(40);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await delay(180);
}
async function setReactValue(selector, value) {
  const res = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false };
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    return { ok: true, value: el.value };
  })()`);
  if (!res.ok) throw new Error('setReactValue missing: ' + selector);
  await delay(120);
}
const shot = async (name) => {
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(path.join(SHOT_DIR, name + '.png'), Buffer.from(res.data, 'base64'));
};
const scrollTo = async (x, y) => { await ev(`window.scrollTo(${x}, ${y})`); await delay(120); };

// 逐页审计：文档尺寸、横向溢出、非文档滚动祖先裁切、关键可见区域。
const audit = (label) => ev(`(() => {
  const round = (n) => Math.round(n * 10) / 10;
  const clipped = [];
  const seen = new Set();
  const roots = Array.from(document.querySelectorAll('[data-testid="workbench"], [data-testid="title-screen"], [data-testid="level-select"], dialog[open], [data-testid="intro-sequence"]'));
  for (const root of roots) {
    const els = root.querySelectorAll('[data-testid], section, button, aside, footer, h1, h2, h3, p, li');
    for (const el of els) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (el.closest('.visually-hidden')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      let clipTop = -Infinity, clipBottom = Infinity, clipLeft = -Infinity, clipRight = Infinity, clipper = null;
      let node = el.parentElement;
      let docScrollable = false;
      while (node && node !== document.body && node !== document.documentElement) {
        const ncs = getComputedStyle(node);
        if (/(auto|scroll|hidden|clip)/.test(ncs.overflowX + ' ' + ncs.overflowY)) {
          const nr = node.getBoundingClientRect();
          const top = Math.max(clipTop, nr.top);
          const bottom = Math.min(clipBottom, nr.bottom);
          const left = Math.max(clipLeft, nr.left);
          const right = Math.min(clipRight, nr.right);
          if (bottom - top < clipBottom - clipTop || right - left < clipRight - clipLeft) {
            clipper = String(node.className || node.tagName);
          }
          clipTop = top; clipBottom = bottom; clipLeft = left; clipRight = right;
        }
        node = node.parentElement;
      }
      const visH = Math.max(0, Math.min(r.bottom, clipBottom) - Math.max(r.top, clipTop));
      const visW = Math.max(0, Math.min(r.right, clipRight) - Math.max(r.left, clipLeft));
      if (visH < r.height - 1 || visW < r.width - 1) {
        clipped.push({
          id: el.getAttribute('data-testid') || el.className || el.tagName,
          tag: el.tagName,
          w: round(r.width), h: round(r.height),
          visW: round(visW), visH: round(visH),
          by: clipper,
        });
      }
    }
  }
  const dialog = document.querySelector('dialog[open]');
  const overlay = dialog ? dialog.closest('.overlay') : null;
  const dRect = dialog ? dialog.getBoundingClientRect() : null;
  const oRect = overlay ? overlay.getBoundingClientRect() : null;
  const dCs = dialog ? getComputedStyle(dialog) : null;
  const bodyScroller = dialog ? dialog.querySelector('.overlay__body') : null;
  return {
    label: ${JSON.stringify(label)},
    viewport: [innerWidth, innerHeight],
    scrollY: Math.round(window.scrollY),
    doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    dialogs: dialog ? {
      cls: dialog.className,
      scrollH: dialog.scrollHeight, clientH: dialog.clientHeight, scrollTop: dialog.scrollTop,
      rect: [round(dRect.x), round(dRect.y), round(dRect.width), round(dRect.height)],
      modal: dialog.matches(':modal'),
      position: dCs.position, margin: dCs.margin, maxH: dCs.maxHeight, overflowY: dCs.overflowY,
      overlayRect: oRect ? [round(oRect.x), round(oRect.y), round(oRect.width), round(oRect.height)] : null,
      overlayPosition: overlay ? getComputedStyle(overlay).position : null,
      body: bodyScroller ? { scrollH: bodyScroller.scrollHeight, clientH: bodyScroller.clientHeight, scrollTop: bodyScroller.scrollTop } : null,
      active: document.activeElement?.getAttribute('data-testid') || document.activeElement?.textContent?.trim().slice(0, 20) || document.activeElement?.tagName,
    } : null,
    clipped: clipped.slice(0, 12),
    clippedCount: clipped.length,
    bodyTextHead: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 80),
  };
})()`);

const steps = [];
const record = (auditResult) => {
  steps.push(auditResult);
  console.log(`[${auditResult.label}] doc=${auditResult.doc.join('x')} scrollY=${auditResult.scrollY} hOverflow=${auditResult.horizontalOverflow} clipped=${auditResult.clippedCount}` + (auditResult.clippedCount ? ' ' + JSON.stringify(auditResult.clipped.slice(0, 3)) : ''));
};

const results = { meta: { at: new Date().toISOString(), base: BASE, viewport: [WIDTH, HEIGHT], dpr: DPR, tag: TAG }, steps, errors };
try {
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: DPR, mobile: false });
  await send('Page.navigate', { url: BASE });
  await waitFor(`location.href.startsWith(${JSON.stringify(BASE)}) && document.readyState === 'complete'`, 15000, 'navigate');
  await delay(300);
  // 确保是全新玩家存档（清空后重载，触发首次开场与概念卡）
  await ev(`localStorage.clear()`);
  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.readyState === 'complete' && (document.querySelector('[data-testid="intro-sequence"]') !== null || document.querySelector('[data-testid="title-screen"]') !== null)`, 15000, 'fresh reload');
  await delay(300);

  // 00 开场（首次进入自动播放）
  const hasIntro = await ev(`!!document.querySelector('[data-testid="intro-sequence"]')`);
  if (hasIntro) {
    await delay(1800);
    await shot('01-intro');
    record(await audit('01 开场'));
    const skip = await ev(`(() => { const b = document.querySelector('[data-testid="intro-skip"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (skip) await realClick('[data-testid="intro-skip"]');
  }
  await waitFor(`document.querySelector('[data-testid="title-screen"]') !== null`, 12000, 'title');
  await waitFor(`!document.querySelector('[data-testid="intro-sequence"]')`, 12000, 'intro gone');
  await scrollTo(0, 0);

  // 02 标题页
  await shot('02-title-top');
  record(await audit('02 标题页（顶部）'));
  await ev(`window.scrollTo(0, document.documentElement.scrollHeight)`);
  await delay(200);
  await shot('02b-title-bottom');
  record(await audit('02b 标题页（底部）'));
  await scrollTo(0, 0);

  // 03 关卡选择
  await realClick('.title__actions .btn', '选择关卡');
  await waitFor(`document.querySelector('[data-testid="level-select"]') !== null`, 8000, 'level select');
  await delay(300);
  await scrollTo(0, 0);
  await shot('03-level-select-top');
  record(await audit('03 关卡选择（顶部）'));
  await ev(`window.scrollTo(0, document.documentElement.scrollHeight)`);
  await delay(200);
  await shot('03b-level-select-bottom');
  record(await audit('03b 关卡选择（底部）'));

  // 04 选择第 1 关 → 概念卡
  await realClick('[data-node="level-1"]');
  await waitFor(`document.querySelector('[data-testid="workbench"]') !== null`, 8000, 'workbench');
  await delay(400);
  const concept = await ev(`!!document.querySelector('[data-testid="concept-card"]')`);
  if (concept) {
    await shot('04-concept-card');
    record(await audit('04 概念卡'));
    await realClick('[data-testid="brief-deploy"]');
    await delay(300);
  }

  // 05 准备阶段（挂载工具）
  await waitFor(`document.querySelector('[data-testid="prep-phase"]') !== null`, 8000, 'prep');
  await scrollTo(0, 0);
  await delay(200);
  await shot('05-prep-top');
  record(await audit('05 准备阶段（顶部）'));
  for (const id of ['search_docs', 'ask_user']) {
    const checked = await ev(`(() => { const el = document.querySelector('[data-testid="mount-toggle-${id}"]'); return el ? el.checked : null; })()`);
    if (checked === false) { await realClick(`[data-testid="mount-toggle-${id}"]`); await delay(150); }
  }
  // 滚到右侧「开始任务」附近截图（已挂载 2 件工具、按钮可用）
  await ev(`document.querySelector('[data-testid="start-mission"]')?.scrollIntoView({ block: 'center' })`);
  await delay(250);
  await shot('05b-prep-mounted');
  record(await audit('05b 准备阶段（已挂载工具/开始任务）'));
  await realClick('[data-testid="start-mission"]');
  await waitFor(`document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase') === 'playing'`, 10000, 'playing');
  await delay(400);
  await scrollTo(0, 0);

  // 06 运行阶段初始
  await shot('06-playing-start-top');
  record(await audit('06 运行阶段初始（顶部）'));

  // 07 聚焦观察
  await realClick('#action-tab-focus');
  await delay(300);
  await shot('07-focus-editor');
  record(await audit('07 聚焦编辑器'));
  await setReactValue('[data-testid="focus-slot-select"]', 'mem-1');
  await delay(150);
  await realClick('[data-testid="focus-execute"]');
  await waitFor(`document.querySelector('[data-testid="effect-headline"]')?.textContent?.includes('聚焦了一格上下文')`, 8000, 'focus effect');
  await delay(500);
  await shot('08-focus-effect');
  record(await audit('08 聚焦效果卡'));

  // 09 调用工具：检索灰度
  await realClick('#action-tab-tool');
  await delay(300);
  await shot('09-tool-editor');
  record(await audit('09 工具 JSON 编辑器'));
  await setReactValue('[data-testid="tool-args"]', '{"query":"灰度"}');
  await delay(200);
  await realClick('.tool-editor__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="effect-headline"]')?.textContent?.includes('工具 检索知识库 成功') && !document.querySelector('[data-testid="response-pending"]')`, 15000, 'tool effect 1');
  await delay(500);
  await shot('10-tool-result-gray');
  record(await audit('10 工具效果卡（灰度）'));

  // 09b 滚动状态下打开快捷键帮助（? 键；先把焦点从 textarea 移到动作页签按钮）
  await realClick('#action-tab-tool');
  await delay(120);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: '?', code: 'Slash', text: '?', windowsVirtualKeyCode: 191 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: '?', code: 'Slash', windowsVirtualKeyCode: 191 });
  await waitFor(`document.querySelector('[data-testid="shortcut-help"]') !== null`, 4000, 'shortcut help');
  await delay(400);
  await shot('10b-help-modal-scrolled');
  record(await audit('10b 快捷键帮助（页面已滚动）'));
  results.helpScrollProbe = await ev(`(() => { const d = document.querySelector('dialog[open]'); const before = d.getBoundingClientRect().toJSON(); window.scrollBy(0, 200); const after = d.getBoundingClientRect().toJSON(); const sy = window.scrollY; window.scrollBy(0, -200); return { before: [Math.round(before.x), Math.round(before.y), Math.round(before.width), Math.round(before.height)], after: [Math.round(after.x), Math.round(after.y)], scrollY: sy, pos: getComputedStyle(d).position, modal: d.matches(':modal') }; })()`);
  console.log('helpScrollProbe', JSON.stringify(results.helpScrollProbe));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await waitFor(`document.querySelector('[data-testid="shortcut-help"]') === null`, 4000, 'shortcut help closed');
  await delay(200);

  // 10 调用工具：检索负责人（第 3 步，可能触发曲线球）
  await setReactValue('[data-testid="tool-args"]', '{"query":"负责人"}');
  await delay(200);
  await realClick('.tool-editor__actions .btn--primary');
  await waitFor(`document.querySelector('[data-testid="effect-tool"]')?.textContent?.includes('政策正文（负责人）') && !document.querySelector('[data-testid="response-pending"]')`, 15000, 'tool effect 2');
  await delay(600);
  await shot('11-tool-result-owner');
  record(await audit('11 工具效果卡（负责人）'));

  // 11 说话
  await realClick('#action-tab-speak');
  await delay(300);
  await shot('12-speak-editor');
  record(await audit('12 说话编辑器'));
  await setReactValue('[data-testid="composer-input"]', '灰度比例是 5%。发布负责人是林岚。');
  await delay(300);
  await shot('12b-speak-typed');
  record(await audit('12b 说话草稿与断言预览'));
  await realClick('.composer__meta .btn--primary');
  await waitFor(`document.querySelector('[data-testid="effect-headline"]')?.textContent?.includes('有依据') && !document.querySelector('[data-testid="response-pending"]')`, 15000, 'speak effect');
  await delay(400);
  await shot('13-speak-result');
  record(await audit('13 说话效果卡'));
  // 等用户模拟回合（正在输入 → 用户新消息）结束
  await waitFor(`!document.querySelector('[data-testid="user-typing"]') && document.querySelectorAll('[data-testid="chat-user"]').length >= 2`, 10000, 'user turn').catch(() => null);
  await delay(600);
  await shot('13b-speak-user-reply');
  record(await audit('13b 说话后用户回复'));

  // 12 提交
  await scrollTo(0, 0);
  await shot('14-before-submit-top');
  record(await audit('14 提交前（顶部）'));
  await realClick('[data-testid="submit-button"]');
  await delay(200);
  await realClick('[data-testid="confirm-submit"]');
  await waitFor(`document.querySelector('[data-testid="mission-debrief"]') !== null`, 10000, 'result overlay');
  await delay(900);
  await shot('15-result-top');
  record(await audit('15 结算·本局结果（顶部）'));
  // 诊断：模态框打开时滚动背后页面，确认模态框仍固定在视口中
  results.modalScrollProbe = await ev(`(() => { const d = document.querySelector('dialog[open]'); const before = d.getBoundingClientRect().toJSON(); window.scrollTo(0, 300); const after = d.getBoundingClientRect().toJSON(); const sy = window.scrollY; window.scrollTo(0, 0); return { beforeY: Math.round(before.y), afterY: Math.round(after.y), scrollYWhileScrolled: sy }; })()`);
  console.log('modalScrollProbe', JSON.stringify(results.modalScrollProbe));
  results.resultStyleProbe = await ev(`(() => {
    const out = {};
    for (const sel of ['.result-panel', '.overlay__title', '.overlay__capability', '.debrief__notes', '.overlay__total']) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const c = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + Math.min(40, r.width / 2), r.y + r.height / 2);
      out[sel] = { color: c.color, opacity: c.opacity, animation: c.animationName, topEl: top ? (top.className || top.tagName) + (top.closest('dialog') ? ' (in dialog)' : '') : null, rect: [Math.round(r.x), Math.round(r.y)] };
    }
    return out;
  })()`);
  console.log('resultStyleProbe', JSON.stringify(results.resultStyleProbe));
  await ev(`(() => { const b = document.querySelector('.result-panel .overlay__body'); if (b) b.scrollTop = b.scrollHeight; const d = document.querySelector('.result-panel'); if (d) d.scrollTop = d.scrollHeight; return true; })()`);
  await delay(250);
  await shot('15b-result-bottom');
  record(await audit('15b 结算·本局结果（底部）'));

  // 13 复盘页签
  await realClick('#result-tab-debrief');
  await delay(500);
  await ev(`(() => { const b = document.querySelector('.result-panel .overlay__body'); if (b) b.scrollTop = 0; const d = document.querySelector('.result-panel'); if (d) d.scrollTop = 0; return true; })()`);
  await delay(250);
  await shot('16-debrief-top');
  record(await audit('16 结算·复盘（顶部）'));
  await ev(`(() => { const b = document.querySelector('.result-panel .overlay__body'); if (b) b.scrollTop = b.scrollHeight; const d = document.querySelector('.result-panel'); if (d) d.scrollTop = d.scrollHeight; return true; })()`);
  await delay(250);
  await shot('16b-debrief-bottom');
  record(await audit('16b 结算·复盘（底部）'));

  // 14 下一关 → 第 2 关准备阶段
  await realClick('.overlay__actions .btn--primary', '下一关');
  await delay(700);
  const concept2 = await ev(`!!document.querySelector('[data-testid="concept-card"]')`);
  if (concept2) {
    await shot('17-level2-concept-card');
    record(await audit('17 第 2 关概念卡'));
    // 诊断：模态概念卡打开时滚动背后页面，概念卡应保持在视口内居中
    results.conceptScrollProbe = await ev(`(() => { const d = document.querySelector('dialog[open]'); const before = d.getBoundingClientRect().toJSON(); window.scrollTo(0, 200); const after = d.getBoundingClientRect().toJSON(); const sy = window.scrollY; window.scrollTo(0, 0); return { before: [Math.round(before.x), Math.round(before.y)], after: [Math.round(after.x), Math.round(after.y)], scrollY: sy, pos: getComputedStyle(d).position, modal: d.matches(':modal') }; })()`);
    console.log('conceptScrollProbe', JSON.stringify(results.conceptScrollProbe));
    await realClick('[data-testid="brief-deploy"]');
    await delay(400);
  }
  await waitFor(`document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase') === 'prep'`, 8000, 'level2 prep');
  await scrollTo(0, 0);
  await delay(300);
  await shot('18-level2-prep');
  record(await audit('18 第 2 关准备阶段'));

  writeFileSync(path.join(OUT_DIR, `playthrough-${TAG}.json`), JSON.stringify(results, null, 2));
  console.log('\nerrors:', errors.length ? errors : 'none');
  console.log('saved', path.join(OUT_DIR, `playthrough-${TAG}.json`), 'shots:', SHOT_DIR);
} catch (err) {
  console.error('FAILED:', err);
  try { await shot('99-failure'); } catch {}
  console.error('state:', await ev(`(() => ({ url: location.href, phase: document.querySelector('[data-testid="workbench"]')?.getAttribute('data-phase'), title: !!document.querySelector('[data-testid="title-screen"]'), levels: !!document.querySelector('[data-testid="level-select"]'), dialog: document.querySelector('dialog[open]')?.className || null, testids: Array.from(document.querySelectorAll('[data-testid]')).slice(0, 30).map((e) => e.getAttribute('data-testid')) }))()`).catch(() => null));
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch {}
  await stopAll();
  await delay(500);
  try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  writeFileSync(path.join(OUT_DIR, `playthrough-${TAG}.json`), JSON.stringify(results, null, 2));
}
process.exit(process.exitCode ?? 0);
