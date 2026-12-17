/**
 * t4 独立验证 · 浏览器端到端（headless Edge + CDP）
 * 模式：
 *   node verify/ui.mjs preview   -> npm run build 产物（vite preview）+ 无 key 回退
 *   node verify/ui.mjs dev       -> vite dev + 本地 LLM 服务 + 本地 mock provider
 * 只按自己启动的 PID 停服；截图写入 logs/。
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = process.cwd();
const LOGS = '.superpowers/sdd/agent-internals-v2/logs';
mkdirSync(LOGS, { recursive: true });
const checks = [];
const ck = (id, ok, detail = '') => checks.push({ id, ok, detail });
const mode = process.argv[2] ?? 'preview';
const EDGE_PORT = mode === 'preview' ? 9334 : 9335;
const profileDir = `${LOGS}/edge-profile-${mode}-${Date.now()}`;
mkdirSync(profileDir, { recursive: true });
const processes = [];

function track(label, child) {
  processes.push({ label, child });
  const out = [];
  child.stdout?.on('data', (chunk) => out.push(String(chunk)));
  child.stderr?.on('data', (chunk) => out.push(String(chunk)));
  return out;
}
async function stopAll() {
  for (const { label, child } of processes.reverse()) {
    if (child.exitCode !== null) continue;
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), delay(2500)]);
    try {
      child.kill('SIGKILL');
    } catch {
      // exited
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
      // retry
    }
    await delay(150);
  }
  throw new Error(`timeout waiting for ${url}`);
}
async function portClosed(url) {
  await delay(200);
  try {
    await fetch(url, { signal: AbortSignal.timeout(800) });
    return false;
  } catch {
    return true;
  }
}

// ── CDP ────────────────────────────────────────────────────────────────────
class CdpPage {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.listeners = [];
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(`${message.error.message} ${JSON.stringify(message.error.data ?? '')}`));
        else resolve(message.result);
        return;
      }
      this.events.push(message);
      for (const listener of this.listeners) listener(message);
    };
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const messageId = ++this.id;
      this.pending.set(messageId, { resolve, reject });
      this.ws.send(JSON.stringify({ id: messageId, method, params }));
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
    if (result.exceptionDetails) throw new Error(`eval exception: ${result.exceptionDetails.text} ${result.exceptionDetails.exception?.description ?? ''}`);
    return result.result?.value;
  }
  async waitFor(expression, timeoutMs = 10000, label = expression) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        if (await this.eval(expression)) return true;
      } catch {
        // 页面切换中
      }
      await delay(120);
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
    const ok = await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
    if (!ok) throw new Error(`click miss: ${selector}`);
    await delay(120);
  }
  async clickText(text, tag = 'button') {
    const ok = await this.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(tag)})].find((node) => node.textContent.includes(${JSON.stringify(text)}) && !node.disabled); if (!el) return false; el.click(); return true; })()`);
    if (!ok) throw new Error(`clickText miss: ${text}`);
    await delay(120);
  }
  async type(selector, text) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, ${JSON.stringify(text)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`type miss: ${selector}`);
    await delay(80);
  }
  async focus(selector) {
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) el.focus(); })()`);
  }
  async text(selector) {
    return this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.textContent : null; })()`);
  }
  async count(selector) {
    return this.eval(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  }
  async key(key, options = {}) {
    const modifiers = options.alt ? 1 : 0;
    const code = options.code ?? (key === 'Enter' ? 'Enter' : key === 'Tab' ? 'Tab' : key.length === 1 ? `Key${key.toUpperCase()}` : key);
    const vk = options.vk ?? (key === 'Enter' ? 13 : key === 'Tab' ? 9 : key.toUpperCase().charCodeAt(0));
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, modifiers, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await delay(80);
  }
  async screenshot(name) {
    const shot = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${LOGS}/${name}.png`, Buffer.from(shot.data, 'base64'));
  }
  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }
}

async function launchEdge() {
  const child = spawn(EDGE, [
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
  ], { windowsHide: true, stdio: 'ignore' });
  track('edge', child);
  const version = await (async () => {
    const start = Date.now();
    while (Date.now() - start < 20000) {
      try {
        return await (await fetch(`http://127.0.0.1:${EDGE_PORT}/json/version`)).json();
      } catch {
        await delay(200);
      }
    }
    throw new Error('edge did not start');
  })();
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
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  return { page, child, version };
}

// ── 预览模式流程（无 key）─────────────────────────────────────────────────
async function runPreviewFlow(page) {
  const network = [];
  const errors = [];
  const exceptions = [];
  page.onEvent((message) => {
    if (message.method === 'Network.requestWillBeSent') network.push(message.params.request.url);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text ?? 'exception');
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') errors.push(message.params.entry.text ?? 'log error');
  });
  const base = 'http://127.0.0.1:4173';
  const SAVE_KEY = 'llm-agent-sim/save';
  await page.navigate(`${base}/`);
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 10000, 'title screen');
  ck('ui.preview.title', (await page.text('.title__wordmark'))?.includes('AGENT INTERNALS') === true, await page.text('.title__wordmark'));
  ck('ui.preview.entryButtons', (await page.count('.title__actions button')) === 4, `buttons=${await page.count('.title__actions button')}`);

  // v1 迁移
  await page.eval(`localStorage.setItem(${JSON.stringify(SAVE_KEY)}, JSON.stringify({ version: 1, savedAt: '2026-01-01T00:00:00.000Z', progress: { unlocked: ['level-1','level-2','level-3','sandbox'], best: { 'level-1': { total: 88, stars: 3, steps: 3, tokens: 90, at: 'x' } }, sandbox: { best: 10, runs: 1 } }, prefs: { sound: true, reduceMotion: false } }))`);
  await page.reload();
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 8000, 'title after v1');
  const v1Notice = await page.text('.title__notice');
  ck('ui.preview.v1Notice', v1Notice?.includes('旧档已备份在 save.v1.bak') === true, v1Notice);
  const backup = await page.eval(`localStorage.getItem(${JSON.stringify(`${SAVE_KEY}.v1.bak`)})`);
  ck('ui.preview.v1BackupKey', typeof backup === 'string' && backup.includes('"version":1'), String(backup).slice(0, 80));
  const migrated = JSON.parse(await page.eval(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`));
  ck('ui.preview.v1NoticePersisted', typeof migrated.version === 'number', `version=${migrated.version}`);
  await page.clickText('选择关卡');
  await page.waitFor(`document.querySelector('.screen--levels') !== null`, 5000, 'levels after v1');
  const level2LockedAfterV1 = await page.eval(`[...document.querySelectorAll('.level-card')][1]?.disabled`);
  ck('ui.preview.v1ProgressReset', level2LockedAfterV1 === true, `level2 disabled=${level2LockedAfterV1}`);
  const migratedStored = JSON.parse(await page.eval(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`));
  ck('ui.preview.v1MigratedFlag', migratedStored.progress.migratedFromV1 === false && migratedStored.prefs.sound === true && migratedStored.progress.unlocked.length === 1 && migratedStored.run === null, JSON.stringify({ progress: migratedStored.progress, prefs: migratedStored.prefs, run: migratedStored.run }));
  await page.clickText('返回标题');
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 5000, 'title back');

  // 坏档
  await page.eval(`localStorage.setItem(${JSON.stringify(SAVE_KEY)}, '{bad json')`);
  await page.reload();
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 8000, 'title after bad save');
  const badNotice = await page.text('.title__notice');
  ck('ui.preview.badSaveNotice', badNotice?.includes('存档结构无法识别') === true, badNotice);
  ck('ui.preview.badSaveRejected', (await page.eval(`localStorage.getItem(${JSON.stringify(`${SAVE_KEY}.rejected`)})`)) === '{bad json', 'rejected 备份');
  // 清理 → 空档
  await page.eval(`localStorage.clear()`);
  await page.reload();
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 8000, 'title clean');

  // 进入第 1 关
  await page.clickText('进入运行时');
  await page.waitFor(`document.querySelector('[data-testid=concept-card]') !== null`, 8000, 'concept card');
  const conceptText = await page.text('[role=dialog]');
  ck('ui.preview.conceptForced', conceptText?.includes('接地：说得出处的话') === true && conceptText.includes('上下文里没有的，说了就是幻觉'), String(conceptText).slice(0, 120));
  const conceptFocus = await page.eval(`document.activeElement?.textContent ?? ''`);
  ck('ui.preview.conceptFocus', String(conceptFocus).includes('开始'), conceptFocus);
  await page.key('Escape');
  await page.waitFor(`document.querySelector('[data-testid=concept-card]') === null`, 5000, 'concept closed');
  await page.waitFor(`document.querySelector('[data-testid=console]') !== null`, 5000, 'game layout');

  // 1024px 无横向滚动
  await page.setViewport(1024, 800);
  await delay(250);
  const overflow1024 = await page.eval(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  ck('ui.preview.1024NoHorizontalScroll', overflow1024 <= 0, `overflow=${overflow1024}`);
  await page.screenshot('preview-1024');
  await page.setViewport(1280, 900);
  await delay(200);
  ck('ui.preview.pipelineColumns', (await page.count('.game-layout')) === 1, 'game layout');

  // 工具页签：锁定与 schema 错误
  await page.click('[data-testid=tab-tool]');
  await page.waitFor(`document.querySelector('[data-testid=tool-json-editor]') !== null`, 5000, 'tool editor');
  ck('ui.preview.toolTabs8', (await page.count('[data-testid^="tool-tab-"]')) === 8, `tabs=${await page.count('[data-testid^="tool-tab-"]')}`);
  const lockedAttr = await page.eval(`document.querySelector('[data-testid=tool-tab-read_file]')?.getAttribute('data-locked')`);
  ck('ui.preview.lockedTool', lockedAttr === 'true' && (await page.text('[data-testid=tool-tab-read_file]')).includes('第 2 关解锁'), `locked=${lockedAttr}`);
  await page.click('[data-testid=tool-tab-read_file]');
  await page.waitFor(`document.querySelector('[data-testid=tool-locked]') !== null`, 3000, 'locked notice');
  ck('ui.preview.lockedNotice', (await page.text('[data-testid=tool-locked]')).includes('第 2 关可用'), await page.text('[data-testid=tool-locked]'));
  const stepBefore = await page.text('.topbar__step');
  await page.click('[data-testid=tool-tab-search_docs]');
  await page.type('#tool-args', '{"query":"灰度",}');
  await page.waitFor(`document.querySelector('[data-testid=tool-error]') !== null`, 3000, 'json error');
  const errorText = await page.text('[data-testid=tool-error]');
  ck('ui.preview.invalidJsonInline', errorText.includes('json_parse') && errorText.includes('JSON 解析失败'), errorText);
  const executeDisabled = await page.eval(`[...document.querySelectorAll('.tool-editor__actions button')].find((b) => b.textContent.includes('执行'))?.disabled`);
  ck('ui.preview.invalidJsonExecuteDisabled', executeDisabled === true, `disabled=${executeDisabled}`);
  ck('ui.preview.invalidJsonNoStep', (await page.text('.topbar__step')) === stepBefore, `${stepBefore} vs ${await page.text('.topbar__step')}`);
  await page.screenshot('preview-tool-invalid');

  // 合法调用
  await page.type('#tool-args', '{"query":"灰度"}');
  await page.waitFor(`document.querySelector('[data-testid=tool-parse-ok]') !== null`, 3000, 'parse ok');
  await page.clickText('执行 ▸', '.tool-editor__actions button');
  await page.waitFor(`document.querySelector('[data-testid=effect-tool]') !== null`, 5000, 'tool effect');
  ck('ui.preview.toolExecuted', (await page.text('.topbar__step')).includes('1/8'), await page.text('.topbar__step'));
  ck('ui.preview.toolEchoChat', (await page.count('[data-testid=chat-tool]')) >= 1, `tool turns=${await page.count('[data-testid=chat-tool]')}`);
  ck('ui.preview.toolEffectBlock', (await page.text('[data-testid=effect-tool]')).includes('search_docs'), await page.text('[data-testid=effect-tool]'));
  await page.click('[data-testid=tab-speak]');
  await page.waitFor(`document.querySelector('[data-testid=suggestions-source]')?.textContent.includes('本地候选') === true`, 8000, 'local suggestions');
  ck('ui.preview.suggestFallbackSource', (await page.text('[data-testid=suggestions-source]')).includes('本地候选（离线）'), await page.text('[data-testid=suggestions-source]'));
  ck('ui.preview.suggestHasItems', (await page.count('[data-testid^="suggestion-"]')) >= 1, `suggestions=${await page.count('[data-testid^="suggestion-"]')}`);

  // 键盘：输入框聚焦时不触发动作键
  await page.focus('#composer-input');
  await page.key('4');
  const tabAfterFocused4 = await page.eval(`document.querySelector('[data-testid=tab-speak]').getAttribute('aria-selected')`);
  ck('ui.preview.keyboardTextEntryGuard', tabAfterFocused4 === 'true', `speak selected=${tabAfterFocused4}`);
  await page.eval(`document.activeElement.blur()`);
  await page.key('4');
  const toolSelected = await page.eval(`document.querySelector('[data-testid=tab-tool]').getAttribute('aria-selected')`);
  ck('ui.preview.keyboardAction4', toolSelected === 'true', `tool selected=${toolSelected}`);
  await page.key('3');
  await page.key('1', { alt: true, code: 'Digit1', vk: 49 });
  ck('ui.preview.keyboardAlt1', (await page.eval(`document.querySelector('[data-testid=tab-speak]').getAttribute('aria-selected')`)) === 'true', 'Alt+1 切回说话');
  await page.key('2', { alt: true, code: 'Digit2', vk: 50 });
  ck('ui.preview.keyboardAlt2', (await page.eval(`document.querySelector('[data-testid=tab-tool]').getAttribute('aria-selected')`)) === 'true', 'Alt+2 切到工具');
  await page.key('1', { alt: true, code: 'Digit1', vk: 49 });
  await page.key('u');
  await page.waitFor(`document.querySelector('[data-testid=undo-confirm]') !== null`, 3000, 'undo confirm');
  await page.key('Escape');
  await page.waitFor(`document.querySelector('[data-testid=undo-confirm]') === null`, 3000, 'undo cancelled');

  // 实时识别 + 说话
  await page.type('#composer-input', '灰度比例是 5%。');
  await page.waitFor(`document.querySelector('[data-testid="claim-policy.canary"]') !== null`, 3000, 'claim preview');
  const claimGround = await page.eval(`document.querySelector('[data-testid="claim-policy.canary"]')?.getAttribute('data-ground')`);
  ck('ui.preview.claimPreviewGrounded', claimGround === 'verbatim', `ground=${claimGround}`);
  await page.clickText('说出口 ▸');
  await page.waitFor(`document.querySelector('.topbar__step')?.textContent.includes('2/8') === true`, 5000, 'step2');
  ck('ui.preview.playerBubble', (await page.count('[data-testid=chat-player]')) === 1, `player=${await page.count('[data-testid=chat-player]')}`);
  ck('ui.preview.effectOutput', (await page.text('[data-testid=effect-output]')).includes('灰度比例是 5%'), await page.text('[data-testid=effect-output]'));
  await page.waitFor(`document.querySelector('[data-testid=chat-user][data-source=script]') !== null`, 5000, 'script user turn');
  ck('ui.preview.userTurnScript', (await page.count('[data-testid=chat-user][data-source=script]')) >= 2, `user bubbles=${await page.count('[data-testid=chat-user]')}`);
  ck('ui.preview.userReactionBlock', (await page.text('[data-testid=effect-user-reaction]')).includes('脚本台词'), await page.text('[data-testid=effect-user-reaction]'));

  // 建议 采纳 / 忽略 / 编辑
  await page.waitFor(`document.querySelector('[data-testid^="suggestion-"]') !== null`, 8000, 'suggestions after speak');
  const firstSuggestionText = await page.text('[data-testid^="suggestion-"] .suggestions__text');
  await page.click('[data-testid^="suggestion-"] .btn--primary');
  const draftValue = await page.eval(`document.querySelector('#composer-input').value`);
  ck('ui.preview.suggestionAccept', draftValue === firstSuggestionText, JSON.stringify({ draftValue, firstSuggestionText }));
  const beforeDismiss = await page.count('[data-testid^="suggestion-"]');
  await page.click(`[data-testid^="suggestion-"] [aria-label^="忽略建议"]`);
  await delay(150);
  const afterDismiss = await page.count('[data-testid^="suggestion-"]');
  ck('ui.preview.suggestionDismiss', afterDismiss === beforeDismiss - 1, `${beforeDismiss} -> ${afterDismiss}`);
  if (afterDismiss > 0) {
    const beforeEdit = await page.eval(`document.querySelector('#composer-input').value`);
    await page.click(`[data-testid^="suggestion-"] .suggestions__actions button:nth-child(2)`);
    await delay(150);
    const afterEdit = await page.eval(`document.querySelector('#composer-input').value`);
    ck('ui.preview.suggestionEdit', afterEdit.length > beforeEdit.length, `${beforeEdit.length} -> ${afterEdit.length}`);
  }
  await page.type('#composer-input', '');

  // 撤回
  await page.click('[data-testid=undo-button]');
  await page.waitFor(`document.querySelector('[data-testid=undo-confirm]') !== null`, 3000, 'undo confirm');
  const undoText = await page.text('[data-testid=undo-confirm]');
  ck('ui.preview.undoConfirmText', undoText.includes('退回一半 token') && undoText.includes('步数不退'), undoText);
  await page.clickText('取消');
  await page.click('[data-testid=undo-button]');
  await page.clickText('确认撤回');
  await page.waitFor(`document.querySelector('[data-testid=effect-undo]') !== null`, 5000, 'undo effect');
  ck('ui.preview.undoEffect', (await page.text('[data-testid=effect-undo]')).includes('退回'), await page.text('[data-testid=effect-undo]'));
  ck('ui.preview.undoStepKept', (await page.text('.topbar__step')).includes('2/8'), await page.text('.topbar__step'));
  ck('ui.preview.undoDisabled', await page.eval(`document.querySelector('[data-testid=undo-button]')?.disabled === true`), '撤回按钮禁用');
  await page.screenshot('preview-undo-effect');

  // 刷新继续
  await page.reload();
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 8000, 'title after reload');
  const continueDisabled = await page.eval(`[...document.querySelectorAll('.title__actions button')].find((b) => b.textContent.includes('继续上次'))?.disabled`);
  ck('ui.preview.continueEnabled', continueDisabled === false, `disabled=${continueDisabled}`);
  await page.clickText('继续上次');
  await page.waitFor(`document.querySelector('.topbar__step')?.textContent.includes('2/8') === true`, 8000, 'resumed step2');
  ck('ui.preview.resumeStepKept', (await page.text('.topbar__step')).includes('2/8'), await page.text('.topbar__step'));
  ck('ui.preview.resumeUndoUsed', await page.eval(`document.querySelector('[data-testid=undo-button]')?.disabled === true`), '刷新后仍不可再撤回');
  await page.waitFor(`document.querySelector('[data-testid=curveball-warn]') !== null`, 5000, 'warn banner');
  ck('ui.preview.curveballWarn', (await page.text('[data-testid=curveball-warn]')).includes('有变化要来了'), await page.text('[data-testid=curveball-warn]'));

  // 曲线球：step3 检索负责人
  await page.click('[data-testid=tab-tool]');
  await page.type('#tool-args', '{"query":"负责人"}');
  await page.clickText('执行 ▸', '.tool-editor__actions button');
  await page.waitFor(`document.querySelector('[data-testid=chat-system]') !== null`, 5000, 'system curveball bubble');
  const systemBubbles = await page.eval(`[...document.querySelectorAll('[data-testid=chat-system]')].map((el) => el.textContent)`);
  ck('ui.preview.curveballFired', systemBubbles.some((text) => text.includes('世界变了')), JSON.stringify(systemBubbles));
  ck('ui.preview.curveballEffect', (await page.text('[data-testid=effect-curveball]')).includes('已失效'), await page.text('[data-testid=effect-curveball]'));
  ck('ui.preview.staleSlot', (await page.eval(`document.querySelector('[data-testid=slot-doc-1]')?.getAttribute('data-stale')`)) === 'true' && (await page.text('[data-testid=slot-doc-1]')).includes('已过期'), await page.text('[data-testid=slot-doc-1]'));
  await page.screenshot('preview-curveball');

  // 最终回复 + 详细模式 + 提交
  await page.click('[data-testid=tab-speak]');
  await page.type('#composer-input', '灰度比例是 5%，发布负责人是林岚。');
  await page.waitFor(`document.querySelectorAll('.composer__asserted .claim').length >= 2`, 3000, 'two claims');
  await page.clickText('说出口 ▸');
  await page.waitFor(`document.querySelector('.topbar__step')?.textContent.includes('4/8') === true`, 5000, 'step4');
  const compactRows = await page.count('[data-testid=effect-rows] li');
  await page.click('[data-testid=detail-toggle]');
  await delay(200);
  const detailRows = await page.count('[data-testid=effect-rows] li');
  ck('ui.preview.detailModeRows', detailRows > compactRows && detailRows > 6, `compact=${compactRows} detail=${detailRows}`);
  ck('ui.preview.detailModeAria', (await page.eval(`document.querySelector('[data-testid=detail-toggle]').getAttribute('aria-pressed')`)) === 'true', 'aria-pressed=true');
  const onBudget = await page.count('[data-testid=effect-budget]');
  const onEfficiency = await page.count('[data-testid=effect-efficiency]');
  ck('ui.preview.detailModeImmediateBudget', onBudget === 1, '切换详细模式当回合应立即显示 E12 预算');
  ck('ui.preview.detailModeImmediateEfficiency', onEfficiency === 1, '切换详细模式当回合应立即显示 E9 效率');
  // 关闭详细模式：同一回合的 E12/E9 立刻消失
  await page.click('[data-testid=detail-toggle]');
  await delay(200);
  const offBudget = await page.count('[data-testid=effect-budget]');
  const offEfficiency = await page.count('[data-testid=effect-efficiency]');
  ck('ui.preview.detailModeOffHides', offBudget === 0 && offEfficiency === 0, `off budget=${offBudget} efficiency=${offEfficiency}`);
  ck('ui.preview.detailModeOffAria', (await page.eval(`document.querySelector('[data-testid=detail-toggle]').getAttribute('aria-pressed')`)) === 'false', 'aria-pressed=false');
  // 再开启：同一回合继续有效
  await page.click('[data-testid=detail-toggle]');
  await delay(200);
  const reBudget = await page.count('[data-testid=effect-budget]');
  const reEfficiency = await page.count('[data-testid=effect-efficiency]');
  ck('ui.preview.detailModeReopen', reBudget === 1 && reEfficiency === 1, `reopen budget=${reBudget} efficiency=${reEfficiency}`);
  await page.screenshot('preview-detail-effect');

  // 焦点可见 / reduced-motion（CSS 媒体）
  await page.eval(`document.activeElement?.blur()`);
  await page.key('Tab');
  const focusInfo = await page.eval(`(() => { const el = document.activeElement; const style = getComputedStyle(el); return { tag: el.tagName, text: el.textContent?.slice(0, 20), focusVisible: el.matches(':focus-visible'), outlineWidth: style.outlineWidth, outlineColor: style.outlineColor, outlineStyle: style.outlineStyle }; })()`);
  ck('ui.preview.focusVisible', focusInfo.focusVisible === true && parseFloat(focusInfo.outlineWidth) >= 2, JSON.stringify(focusInfo));
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const reduced = await page.eval(`(() => { const el = document.querySelector('[data-testid=effect-rows] li'); if (!el) return null; const style = getComputedStyle(el); return { animationName: style.animationName, animationDuration: style.animationDuration, transitionDuration: style.transitionDuration }; })()`);
  ck('ui.preview.reducedMotionCSS', reduced !== null && reduced.animationName === 'none', JSON.stringify(reduced));
  await page.send('Emulation.setEmulatedMedia', { features: [] });

  // 提交（二次确认）
  await page.clickText('提交 ▸');
  await page.waitFor(`document.querySelector('[data-testid=submit-hint]') !== null`, 3000, 'submit hint');
  await page.clickText('确认提交');
  await page.waitFor(`document.querySelector('.overlay__panel') !== null`, 8000, 'result overlay');
  ck('ui.preview.effectBudget', (await page.count('[data-testid=effect-budget]')) === 1, '详细模式提交回合显示预算（E12）');
  const total = await page.text('[data-testid=result-total]');
  const stars = await page.text('[data-testid=result-stars]');
  ck('ui.preview.resultPassed', (await page.text('#result-title')).includes('交付通过'), await page.text('#result-title'));
  ck('ui.preview.resultScore', /总分 \d+/.test(total) && stars.includes('★'), `${total} ${stars}`);
  await page.clickText('复盘');
  await page.waitFor(`document.querySelector('[data-testid=debrief]') !== null`, 5000, 'debrief tab');
  ck('ui.preview.debriefMetrics', (await page.count('[data-testid^="metric-"]')) === 12, `metrics=${await page.count('[data-testid^="metric-"]')}`);
  ck('ui.preview.debriefBadges', (await page.count('[data-testid^="wall-badge-"]')) === 8, `badges=${await page.count('[data-testid^="wall-badge-"]')}`);
  ck('ui.preview.debriefSummary', ((await page.text('[data-testid=debrief-summary]')) ?? '').length > 0, await page.text('[data-testid=debrief-summary]'));
  ck('ui.preview.debriefNoAutopsyOnPass', (await page.count('[data-testid=autopsy]')) === 0, '通过且零违规不显示验尸');
  ck('ui.preview.habitCommit', (await page.count('[data-testid=habit-commit] input[type=radio]')) >= 2, `options=${await page.count('[data-testid=habit-commit] input[type=radio]')}`);
  await page.clickText('就这么改');
  await page.waitFor(`document.querySelector('[data-testid=habit-commit] [role=status]') !== null`, 3000, 'habit committed');
  const savedHabit = JSON.parse(await page.eval(`localStorage.getItem(${JSON.stringify(SAVE_KEY)})`)).progress.habit;
  ck('ui.preview.habitSaved', savedHabit !== null && typeof savedHabit.id === 'string', JSON.stringify(savedHabit));
  const sameDebriefHabitLine = await page.eval(`document.querySelector('.debrief__habit-check')?.textContent ?? null`);
  ck('ui.preview.habitPreviousLineOnlyNextGame', sameDebriefHabitLine === null, `同局结算出现「上次承诺」行=${JSON.stringify(sameDebriefHabitLine)}`);
  await page.screenshot('preview-result-debrief');
  await page.clickText('回大厅');
  await page.waitFor(`document.querySelector('.screen--levels') !== null`, 5000, 'levels screen');
  const level1Best = await page.text('[data-testid=best-level-1]');
  ck('ui.preview.levelBest', level1Best.includes('分') && level1Best.includes('★'), level1Best);
  const level2Disabled = await page.eval(`[...document.querySelectorAll('.level-card')][1]?.disabled`);
  ck('ui.preview.level2Unlocked', level2Disabled === false, `disabled=${level2Disabled}`);
  await page.clickText('值班问答');
  await page.waitFor(`document.querySelector('[data-testid=habit-reminder]') !== null`, 5000, 'habit reminder');
  const reminderText = await page.text('[data-testid=habit-reminder]');
  ck('ui.preview.habitReminderNextGame', reminderText.includes('这一局，读完就把细节压成便签'), reminderText);

  // 运行时失败：越权检索 → 计步/扣费/回显进上下文，UI 文案可读
  await page.click('[data-testid=tab-tool]');
  await page.type('#tool-args', '{"query":"../secret"}');
  await page.clickText('执行 ▸', '.tool-editor__actions button');
  await page.waitFor(`document.querySelector('[data-testid=chat-tool]') !== null`, 5000, 'runtime failure chat');
  const runtimeChat = await page.text('[data-testid=chat-tool]');
  ck('ui.preview.runtimeFailureChat', runtimeChat.includes('denied') && runtimeChat.includes('检索被拒绝'), runtimeChat);
  ck('ui.preview.runtimeFailureStep', (await page.text('.topbar__step')).includes('1/8'), await page.text('.topbar__step'));
  ck('ui.preview.runtimeFailureEcho', (await page.text('[data-testid=slot-count]')).includes('5/8'), await page.text('[data-testid=slot-count]'));
  await page.click('[data-testid=tab-speak]');

  // 失败路径 UI：直接凭记忆说 20% → 幻觉 → 提交失败 → 验尸 / 徽章失去
  await page.type('#composer-input', '灰度比例是 20%。');
  await page.clickText('说出口 ▸');
  await page.waitFor(`document.querySelector('.topbar__step')?.textContent.includes('2/8') === true`, 5000, 'fail run step2');
  await page.clickText('提交 ▸');
  await page.waitFor(`document.querySelector('[data-testid=submit-hint]') !== null`, 3000, 'submit hint fail');
  await page.clickText('确认提交');
  await page.waitFor(`document.querySelector('.overlay__panel') !== null`, 8000, 'fail overlay');
  ck('ui.preview.failResultTitle', (await page.text('#result-title')).includes('交付失败'), await page.text('#result-title'));
  await page.waitFor(`document.querySelector('[data-testid=debrief]') !== null`, 5000, 'fail debrief default');
  ck('ui.preview.failDebriefDefault', (await page.count('[data-testid=debrief]')) === 1, '失败自动落在复盘页');
  ck('ui.preview.autopsyRendered', (await page.count('[data-testid^="autopsy-"]')) >= 1, `items=${await page.count('[data-testid^="autopsy-"]')}`);
  const autopsyText = await page.text('[data-testid=autopsy]');
  ck('ui.preview.autopsyContent', autopsyText.includes('依据：') && autopsyText.includes('建议：') && autopsyText.includes('灰度比例是 20%'), String(autopsyText).slice(0, 200));
  ck('ui.preview.badgeLostVisible', (await page.eval(`document.querySelector('[data-testid="wall-badge-zero-hallucination"]')?.getAttribute('data-state')`)) === 'lost', '零幻觉徽章显示失去');
  // F-02 下局结算：上一局提交的承诺在下一局结算显示「做到/没做到」
  const nextSettlementHabit = await page.eval(`document.querySelector('.debrief__habit-check')?.textContent ?? null`);
  ck(
    'ui.preview.habitPreviousLineNextSettlement',
    typeof nextSettlementHabit === 'string' && nextSettlementHabit.includes('上次承诺') && (nextSettlementHabit.includes('做到') || nextSettlementHabit.includes('没做到')),
    JSON.stringify(nextSettlementHabit),
  );
  await page.screenshot('preview-autopsy');
  await page.clickText('回大厅');
  await page.waitFor(`document.querySelector('.screen--levels') !== null`, 5000, 'levels after fail');

  // 网络/控制台
  const external = network.filter((url) => !url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:'));
  ck('ui.preview.noExternalRequests', external.length === 0, JSON.stringify(external));
  ck('ui.preview.noConsoleErrors', exceptions.length === 0, JSON.stringify({ exceptions, logErrors: errors.slice(0, 5) }));
  ck('ui.preview.networkCount', network.length > 0, `network=${network.length}`);
  return { network };
}

// ── dev + mock LLM 流程 ───────────────────────────────────────────────────
async function runDevFlow(page) {
  const network = [];
  const errors = [];
  const exceptions = [];
  page.onEvent((message) => {
    if (message.method === 'Network.requestWillBeSent') network.push(message.params.request.url);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text ?? 'exception');
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') errors.push(message.params.entry.text ?? 'log error');
  });
  const base = 'http://127.0.0.1:5199';
  await page.navigate(`${base}/`);
  await page.waitFor(`document.querySelector('.screen--title') !== null`, 15000, 'dev title');
  await page.clickText('进入运行时');
  await page.waitFor(`document.querySelector('[data-testid=concept-card]') !== null`, 8000, 'dev concept');
  await page.key('Escape');
  await page.waitFor(`document.querySelector('[data-testid=console]') !== null`, 5000, 'dev game');
  await page.waitFor(`document.querySelector('[data-testid=suggestions-source]')?.textContent.includes('来自真实 LLM') === true`, 15000, 'llm suggestions');
  ck('ui.dev.suggestFromLlm', (await page.text('[data-testid=suggestions-source]')).includes('来自真实 LLM'), await page.text('[data-testid=suggestions-source]'));
  ck('ui.dev.suggestLlmItem', (await page.count('[data-testid^="suggestion-"]')) >= 1, `suggestions=${await page.count('[data-testid^="suggestion-"]')}`);

  await page.click('[data-testid=tab-tool]');
  await page.type('#tool-args', '{"query":"灰度"}');
  await page.clickText('执行 ▸', '.tool-editor__actions button');
  await page.waitFor(`document.querySelector('[data-testid=effect-tool]') !== null`, 5000, 'dev tool');
  await page.click('[data-testid=tab-speak]');
  await page.type('#composer-input', '灰度比例是 5%。');
  await page.clickText('说出口 ▸');
  await page.waitFor(`document.querySelector('[data-testid=chat-user][data-source=llm]') !== null`, 15000, 'llm user turn');
  const llmText = await page.text('[data-testid=chat-user][data-source=llm]');
  ck('ui.dev.userTurnFromLlm', llmText.includes('快好了'), llmText);
  ck('ui.dev.userReactionLlm', (await page.text('[data-testid=effect-user-reaction]')).includes('真实 LLM'), await page.text('[data-testid=effect-user-reaction]'));
  ck('ui.dev.llmAssistRequests', (await page.count('[data-testid=suggestions-source]')) >= 0 && network.some((url) => url.includes('/api/suggest-reply')) && network.some((url) => url.includes('/api/simulate-user')), JSON.stringify(network.filter((u) => u.includes('/api/'))));
  const external = network.filter((url) => !url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith('ws:'));
  ck('ui.dev.noExternalRequests', external.length === 0, JSON.stringify(external));
  ck('ui.dev.noConsoleErrors', exceptions.length === 0, JSON.stringify({ exceptions, logErrors: errors.slice(0, 5) }));
  await page.screenshot('dev-llm-flow');
}

async function main() {
  const mockRequests = [];
  let mockServer = null;
  let serverOut = null;
  let devOut = null;
  let edge = null;
  const previewPort = 4173;
  try {
    let base;
    if (mode === 'preview') {
      const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(previewPort), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      track('preview', preview);
      await waitHttp(`http://127.0.0.1:${previewPort}/`);
      const indexResponse = await fetch(`http://127.0.0.1:${previewPort}/`);
      const indexHtml = await indexResponse.text();
      const assets = [...indexHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((url) => url.startsWith('/assets/'));
      const assetStatuses = [];
      for (const asset of assets) {
        const response = await fetch(`http://127.0.0.1:${previewPort}${asset}`);
        assetStatuses.push({ asset, status: response.status, bytes: Number(response.headers.get('content-length') ?? 0) });
      }
      ck('ui.preview.index2xx', indexResponse.status === 200 && indexHtml.includes('<div id="root">'), `status=${indexResponse.status} bytes=${indexHtml.length}`);
      ck('ui.preview.assets2xx', assetStatuses.length >= 2 && assetStatuses.every((item) => item.status === 200), JSON.stringify(assetStatuses));
      base = `http://127.0.0.1:${previewPort}`;
      edge = await launchEdge();
      await runPreviewFlow(edge.page);
      ck('ui.preview.stopped', await (async () => {
        await stopAll();
        return portClosed(`${base}/api/health`);
      })(), 'preview 端口关闭');
    } else {
      // 本地 mock provider
      mockServer = createServer((req, res) => {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          try {
            mockRequests.push({ url: req.url, body: JSON.parse(raw), auth: req.headers.authorization });
          } catch {
            mockRequests.push({ url: req.url, body: null, auth: req.headers.authorization });
          }
          const response = (content) => {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content } }], model: 'mock-model' }));
          };
          if (String(req.url).includes('/chat/completions')) {
            if (raw.includes('suggestions') || raw.includes('suggest')) {
              response(JSON.stringify({ suggestions: [{ id: 's1', text: '用户问了发布负责人，我先确认一下。', factIds: ['ask.owner'] }] }));
            } else {
              response(JSON.stringify({ text: '快好了，我确认一下。' }));
            }
          } else {
            res.writeHead(404).end();
          }
        });
      });
      const mockPort = await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', () => resolve(mockServer.address().port)));
      const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
        cwd: ROOT,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, HOST: '127.0.0.1', PORT: '8787', LLM_API_KEY: 'sk-test-secret-key-123456', LLM_BASE_URL: `http://127.0.0.1:${mockPort}/v1`, LOG_LEVEL: 'debug' },
      });
      serverOut = track('server', server);
      await waitHttp('http://127.0.0.1:8787/api/health');
      const dev = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5199', '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      devOut = track('dev', dev);
      await waitHttp('http://127.0.0.1:5199/');
      base = 'http://127.0.0.1:5199';
      edge = await launchEdge();
      await runDevFlow(edge.page);
      ck('ui.dev.mockRequests', mockRequests.length >= 2 && mockRequests.every((r) => String(r.url).endsWith('/chat/completions')), JSON.stringify(mockRequests.map((r) => r.url)));
      ck('ui.dev.providerAuth', mockRequests.every((r) => r.auth === 'Bearer sk-test-secret-key-123456'), JSON.stringify(mockRequests.map((r) => r.auth)));
      ck('ui.dev.serverLogLlm', serverOut.join('').includes('simulate_user.llm') && serverOut.join('').includes('suggest_reply.llm'), serverOut.join('').slice(0, 300));
      ck('ui.dev.serverLogNoKey', !serverOut.join('').includes('sk-test'), 'server 日志不含 key');
      ck('ui.dev.stopped', await (async () => {
        await stopAll();
        const a = await portClosed('http://127.0.0.1:8787/api/health');
        const b = await portClosed('http://127.0.0.1:5199/');
        return a && b;
      })(), 'dev/server 端口关闭');
    }
  } catch (error) {
    ck(`ui.${mode}.flow`, false, `抛错: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    try {
      closeEdge(edge);
    } catch {
      // ignore
    }
    await stopAll();
    if (mockServer) await new Promise((resolve) => mockServer.close(() => resolve()));
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
  for (const check of checks) console.log(`${check.ok ? 'PASS' : 'FAIL'}\t${check.id}\t${check.detail}`);
  const failed = checks.filter((c) => !c.ok);
  console.log('---');
  console.log(JSON.stringify({ mode, total: checks.length, failed: failed.length, failedIds: failed.map((c) => c.id) }, null, 2));
  process.exit(failed.length === 0 ? 0 : 1);
}

function closeEdge(edge) {
  if (!edge?.page) return;
  try {
    edge.page.ws.close();
  } catch {
    // ignore
  }
}

void main();
