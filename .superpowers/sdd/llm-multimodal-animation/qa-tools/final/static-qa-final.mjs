// t6 final static QA (independent re-verification; original QA files untouched).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa-final');
fs.mkdirSync(OUT_DIR, { recursive: true });
const results = [];
function check(id, name, fn) {
  try {
    const detail = fn();
    results.push({ id, name, status: 'passed', detail: detail === undefined ? '' : String(detail) });
  } catch (e) {
    results.push({ id, name, status: 'failed', detail: e.message });
  }
}
const htmlPath = path.join(ROOT, 'standalone', 'llm-process-animation.html');
const readmePath = path.join(ROOT, 'standalone', 'README.md');
const specPath = path.join(ROOT, 'docs', 'superpowers', 'specs', '2026-12-16-llm-multimodal-animation-design.md');
const planPath = path.join(ROOT, 'docs', 'superpowers', 'plans', '2026-12-16-llm-multimodal-animation.md');
const html = fs.readFileSync(htmlPath, 'utf8');
const readme = fs.readFileSync(readmePath, 'utf8');
const spec = fs.readFileSync(specPath, 'utf8');
const plan = fs.readFileSync(planPath, 'utf8');
const SDD = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation');

function extractSpecJson() { return JSON.parse(spec.match(/### 7\.7 规范 JSON[\s\S]*?```json\s*\n([\s\S]*?)```/)[1]); }
function extractHtmlJson() { return JSON.parse(html.match(/<script id="llm-anim-data" type="application\/json">([\s\S]*?)<\/script>/)[1]); }
let specData = null, htmlData = null;

check('S01', 'Embedded #llm-anim-data deep-equals spec §7.7', () => {
  specData = extractSpecJson(); htmlData = extractHtmlJson();
  assert.deepStrictEqual(htmlData, specData);
  return 'deepStrictEqual=true; outputTokens=' + htmlData.outputTokens.map((o) => o.id).join(',');
});

check('S02', 'Prompt/tokenize/sequence/patch/output/attention invariants (independent recompute)', () => {
  const d = htmlData;
  assert.strictEqual(d.promptChars.length, 14);
  assert.strictEqual(d.promptChars.join(''), d.meta.prompt);
  assert.strictEqual(d.textTokens.length, 11);
  assert.strictEqual(d.textTokens.map((t) => t.text).join(''), d.meta.prompt);
  let next = 1; const merges = [];
  d.textTokens.forEach((t, i) => {
    assert.strictEqual(t.id, 'T' + String(i + 1).padStart(2, '0'));
    assert.strictEqual(t.position, 2 + i);
    t.chars.forEach((c, j) => { assert.strictEqual(c, next++, t.id + ' chars'); });
    if (t.merge !== null && t.merge !== undefined) merges.push([t.id, t.merge]);
  });
  assert.strictEqual(next, 15);
  assert.deepStrictEqual(merges, [['T01', 1], ['T05', 2], ['T09', 3]]);
  assert.strictEqual(d.patches.length, 16);
  const sem = new Set();
  d.patches.forEach((p, k) => {
    assert.strictEqual(p.id, 'P' + String(k + 1).padStart(2, '0'));
    assert.strictEqual(p.row, Math.floor(k / 4) + 1);
    assert.strictEqual(p.col, (k % 4) + 1);
    assert.ok(p.semantic && p.short); assert.ok(!sem.has(p.semantic)); sem.add(p.semantic);
    assert.strictEqual(d.imageTokens[k].id, 'I' + String(k + 1).padStart(2, '0'));
    assert.strictEqual(d.imageTokens[k].patch, p.id);
    assert.strictEqual(d.imageTokens[k].position, 13 + k);
  });
  assert.strictEqual(d.templateTokens.length, 2);
  assert.deepStrictEqual(d.templateTokens.map((t) => [t.id, t.position]), [['S01', 1], ['S02', 29]]);
  const expectedSeq = ['S01', ...Array.from({ length: 11 }, (_, i) => 'T' + String(i + 1).padStart(2, '0')), ...Array.from({ length: 16 }, (_, i) => 'I' + String(i + 1).padStart(2, '0')), 'S02'];
  assert.deepStrictEqual(d.sequence, expectedSeq);
  assert.strictEqual(new Set(d.sequence).size, 29);
  assert.strictEqual(d.outputTokens.length, 12);
  const outStr = d.outputTokens.map((o) => o.text).join('');
  assert.strictEqual(outStr, d.meta.outputSentence);
  assert.strictEqual(Array.from(outStr).length, 17);
  d.outputTokens.forEach((o, i) => { assert.strictEqual(o.id, 'O' + String(i + 1).padStart(2, '0')); assert.strictEqual(o.step, i + 1); });
  assert.strictEqual(d.attention.length, 12);
  const inputIds = new Set([...d.templateTokens, ...d.textTokens, ...d.imageTokens].map((t) => t.id));
  assert.strictEqual(inputIds.size, 29);
  d.attention.forEach((row, i) => {
    const s = i + 1;
    assert.strictEqual(row.step, s);
    assert.strictEqual(row.query, s === 1 ? 'S02' : d.outputTokens[s - 2].id);
    assert.strictEqual(row.target, d.outputTokens[s - 1].id);
    const allowed = new Set(inputIds); for (let j = 0; j < s - 1; j++) allowed.add(d.outputTokens[j].id);
    const seen = new Set(); let sum = 0;
    row.targets.forEach((tg, k) => {
      assert.ok(tg.weight > 0 && tg.weight < 1);
      assert.ok(Math.abs(tg.weight * 100 - Math.round(tg.weight * 100)) < 1e-9);
      if (k > 0) assert.ok(row.targets[k - 1].weight >= tg.weight);
      assert.ok(!seen.has(tg.id)); seen.add(tg.id);
      assert.ok(allowed.has(tg.id), `causal step ${s} ${tg.id}`);
      sum += tg.weight;
    });
    assert.ok(Math.abs(sum - 1) < 1e-9, `sum step ${s}`);
  });
  assert.strictEqual(d.prefill.layers * d.prefill.tokens, 174);
  assert.strictEqual(d.decode.kvAfterPrefill + d.decode.steps * d.decode.kvPerStep, 246);
  assert.strictEqual(d.scenes.reduce((a, s) => a + s.duration, 0), 108);
  assert.deepStrictEqual(d.scenes.map((s) => s.duration), [10, 14, 16, 12, 18, 24, 14]);
  let caps = 0; d.scenes.forEach((s) => { assert.strictEqual(s.captions[0].from, 0); assert.strictEqual(s.captions[s.captions.length - 1].to, s.duration); caps += s.captions.length; });
  return `prompt14 tokens11 patches16 seq29 output12(17 chars) attention12 sums=1.00 kv174/246 scenes7 durations ok captions=${caps}`;
});

check('S03', 'Single-file constraints: standalone/ only 2 files; size <= 300KB', () => {
  const files = fs.readdirSync(path.join(ROOT, 'standalone')).sort();
  assert.deepStrictEqual(files, ['README.md', 'llm-process-animation.html']);
  const size = fs.statSync(htmlPath).size;
  assert.ok(size <= 300 * 1024, 'size ' + size);
  return `files=${files.join(',')} html=${size} bytes readme=${fs.statSync(readmePath).size} bytes`;
});

check('S04', 'Zero external refs / network APIs / nondeterministic APIs (regex)', () => {
  const patterns = [
    ['http://', /http:\/\//g], ['https://', /https:\/\//g], ['<link', /<link\b/gi], ['@import', /@import/gi], ['@font-face', /@font-face/gi],
    ['src=', /\bsrc\s*=/gi], ['fetch(', /fetch\(/g], ['XMLHttpRequest', /XMLHttpRequest/g], ['WebSocket', /WebSocket/g], ['EventSource', /EventSource/g],
    ['new Image(', /new Image\(/g], ['url(', /\burl\(/g], ['Math.random', /Math\.random/g], ['Date.now', /Date\.now/g], ['new Date(', /new Date\(/g],
    ['innerHTML', /innerHTML/g], ['eval(', /\beval\(/g], ['new Function', /new Function/g], ['<img', /<img\b/gi], ['<video', /<video\b/gi],
    ['<audio', /<audio\b/gi], ['<iframe', /<iframe\b/gi], ['postMessage', /postMessage/g], ['localStorage', /localStorage/g], ['sessionStorage', /sessionStorage/g], ['console.log', /console\.log/g]
  ];
  const hits = [];
  for (const [name, re] of patterns) { const m = html.match(re); if (m) hits.push(name + ' x' + m.length); }
  assert.deepStrictEqual(hits, [], hits.join('; '));
  return '0 hits over ' + patterns.length + ' patterns';
});

check('S05', 'Fixed disclaimer strings still present verbatim', () => {
  const required = [
    '示意演示 · 非真实模型数据', '示意动画 · 层数 / 维度 / patch 数 / 权重均为教学简化', '程序绘制 · 月夜灯塔',
    '真实模型每块 14/16 像素见方，patch 数成百上千（示意）', '6 层并行通道（示意）· 29 tokens 同时进入',
    '视觉编码器 ViT', '（示意：1 段代替多层）', '线性投影层', '（示意）',
    '这是示意动画，不是真实模型参数；记住的是流程：分词—切块—合流—预填充—解码—还原。'
  ];
  const missing = required.filter((s) => !html.includes(s));
  assert.deepStrictEqual(missing, [], 'missing: ' + missing.join(' | '));
  return required.length + ' strings found';
});

check('S06', 'HTML skeleton: lang zh-CN, [A]-[F] order, IIFE, unique h1, DOM ids, 7 tabs, 12 buttons', () => {
  assert.ok(/<html lang="zh-CN"/.test(html));
  const idx = ['[A] DATA', '[B] DRAW UTILS', '[C] ILLUSTRATION', '[D] SCENE RENDERERS', '[E] CONTROLLER', '[F] SHELL'].map((s) => html.indexOf('===== ' + s + ' ====='));
  idx.forEach((v, i) => assert.ok(v > 0, 'missing section ' + i));
  for (let i = 1; i < idx.length; i++) assert.ok(idx[i] > idx[i - 1], 'section order broken at ' + i);
  assert.ok(/<script>\s*\(function \(\) \{\s*'use strict';/.test(html));
  assert.strictEqual((html.match(/<h1\b/g) || []).length, 1);
  for (const id of ['app', 'stage', 'scene-counter', 'scene-title', 'caption-text', 'scene-summary', 'btn-play', 'btn-prev', 'btn-next', 'btn-replay', 'btn-speed', 'time-readout', 'reduced-hint', 'llm-anim-data']) {
    assert.ok(html.includes(`id="${id}"`), 'missing id ' + id);
  }
  assert.strictEqual((html.match(/class="scene-tab"/g) || []).length, 7);
  assert.strictEqual((html.match(/type="button"/g) || []).length, 12);
  return '6 sections, 7 tabs, 5 controls, 1 h1';
});

check('S07', 't4 feature markers present in HTML (init schedule / optIn / pause hint / viewport fit / O· display)', () => {
  const needles = ['function optIn()', "label = '播放动效'", "aria = '播放动效（覆盖减弱动态偏好）'", '减弱动态：手动分幕 · 可点播放动效',
    'data-pause-hint', '已暂停在起点 · 按空格或点击「播放」开始', 'function fitShellToViewport()', 'function drawPauseHint(ctx)', "function outId(k) { return 'O·' + pad2(k); }",
    'if (state.playing && !state.reduced) {', 'controller.optIn()', 'data-mode="reduced"', '@media (max-height: 1080px)', '@media (max-width: 1100px)'];
  const missing = needles.filter((s) => !html.includes(s));
  assert.deepStrictEqual(missing, [], 'missing markers: ' + missing.join(' | '));
  return needles.length + ' markers found';
});

check('S08', 'README 12 required sections + t4 behavior keywords + routes + limitations', () => {
  const must = [
    ['1 简介与示意声明', /^## 1\. 简介与示意声明/m], ['2 打开方式', /^## 2\. 打开方式/m], ['3 七幕与总时长', /^## 3\. 七幕与总时长/m],
    ['4 操作与键盘', /^## 4\. 操作与键盘/m], ['5 数据口径', /^## 5\. 数据口径/m], ['6 无障碍与 reduced-motion', /^## 6\. 无障碍与 reduced-motion/m],
    ['7 URL 参数', /^## 7\. URL 参数/m], ['8 句柄与 DOM 状态', /^## 8\. `window\.__LLM_ANIM__` 与 DOM 状态/m], ['9 实现结构', /^## 9\. 实现结构/m],
    ['10 已知限制', /^## 10\. 已知限制/m], ['11 本轮不接游戏', /^## 11\. 本轮不接游戏/m], ['12 后续嵌入路线', /^## 12\. 后续嵌入路线/m]
  ];
  const missing = must.filter(([, re]) => !re.test(readme)).map(([n]) => n);
  assert.deepStrictEqual(missing, [], 'missing sections: ' + missing.join(', '));
  const keywords = ['播放动效', '播放动效（覆盖减弱动态偏好）', '减弱动态：手动分幕 · 可点播放动效', 'data-pause-hint', '已暂停在起点 · 按空格或点击「播放」开始',
    'O·01', 'O·12', '1600×1000', '1024×768', '1600×1320', '1328×747', '987×555', 'LlmProcessAnimation', 'postMessage', 'optIn',
    '示意演示 · 非真实模型数据', '真实模型每块 14/16 像素见方', '108', '174', '246', '17', '明确本轮不接游戏|未接入游戏|没有修改游戏源码'];
  const miss = keywords.filter((k) => !(k.includes('|') ? new RegExp(k).test(readme) : readme.includes(k)));
  assert.deepStrictEqual(miss, [], 'missing README keywords: ' + miss.join(' | '));
  assert.ok(/iframe/i.test(readme));
  return '12 sections + ' + keywords.length + ' keywords + iframe/React/postMessage';
});

check('S09', 'README has no stale absolute "default reduce=true" claims (conditional/historical only)', () => {
  const lines = readme.split(/\r?\n/);
  const flagged = [];
  lines.forEach((line, i) => {
    const bad = /(本机[^。\n]{0,20}默认[^。\n]{0,20}reduce=true|默认就报告\s*`?prefers-reduced-motion|自动化验证环境[^。\n]{0,30}默认|必须显式带\s*`?reduced=0`?[^。\n]{0,10}否则)/i.test(line);
    if (bad && !/历史|曾|条件|若|以运行时|为例|if/i.test(line)) flagged.push((i + 1) + ': ' + line.trim().slice(0, 140));
  });
  assert.deepStrictEqual(flagged, [], 'stale claims: ' + flagged.join(' || '));
  assert.ok(/初始模式由 `prefers-reduced-motion` 决定/.test(readme));
  assert.ok(/历史观测参考/.test(readme) && /以页面运行时 `data-reduced`/.test(readme));
  return '0 stale absolute claims; conditional + historical wording present';
});

check('S10', 'Deliverable docs (spec/plan/README/task 1-4 reports) have no pending markers', () => {
  const docs = [['spec', spec], ['plan', plan], ['README', readme]];
  for (const n of ['task-1-report.md', 'task-2-report.md', 'task-3-report.md', 'task-4-report.md']) docs.push([n, fs.readFileSync(path.join(SDD, n), 'utf8')]);
  const re = /TODO|TBD|FIXME|XXX|待定|待补|待确认|未完成|待写|placeholder/i;
  const hits = [];
  for (const [name, text] of docs) {
    text.split(/\r?\n/).forEach((line, i) => {
      if (re.test(line) && !/未决标记|未完成标记|TODO\/TBD/.test(line)) hits.push(`${name}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepStrictEqual(hits, [], 'pending markers: ' + hits.join(' || '));
  return '0 pending markers in 7 docs';
});

check('S11', 'Plan tasks 1-6 + V1-V3 intact; spec 44 AC inventory intact', () => {
  for (const s of ['### Task 1', '### Task 2', '### Task 3', '### Task 4', '### Task 5', '### Task 6', '**V1', '**V2', '**V3']) assert.ok(plan.includes(s), 'missing ' + s);
  const ids = [...spec.matchAll(/^- \[ \] \*\*(AC-[A-Z0-9-]+)\*\*/gm)].map((m) => m[1]);
  assert.strictEqual(ids.length, 44, 'AC count ' + ids.length);
  return 'plan ok; AC count=44';
});

check('S12', 'Git: only design docs + standalone/ untracked; no protected paths modified', () => {
  const status = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  const lines = status.split(/\r?\n/).filter(Boolean);
  const unexpected = lines.filter((l) => {
    const p = l.slice(3).replace(/^"|"$/g, '');
    return !(p.startsWith('standalone/') || p.startsWith('docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md') || p.startsWith('docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md'));
  });
  assert.deepStrictEqual(unexpected, [], 'unexpected: ' + lines.join(' | '));
  const diff = execFileSync('git', ['diff', '--stat', '--', 'src', 'server', 'shared', 'package.json', 'package-lock.json', 'index.html', 'vite.config.ts', 'tests', 'dist'], { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.strictEqual(diff, '', 'protected diff: ' + diff);
  const staged = execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.strictEqual(staged, '', 'staged: ' + staged);
  return lines.join(' ; ');
});

check('S13', 'QA originals (task-3 report, qa/, qa-tools top-level) untouched by t4', () => {
  const t4m = fs.statSync(path.join(SDD, 'task-4-report.md')).mtimeMs;
  const names = ['task-3-report.md', path.join('qa', 'qa-suite-results.json'), path.join('qa', 'task-3-report.md'), path.join('qa-tools', 'qa-suite.mjs'), path.join('qa-tools', 'static-qa.mjs')];
  const touched = [];
  for (const n of names) {
    const p = path.join(SDD, n);
    if (!fs.existsSync(p)) continue;
    const m = fs.statSync(p).mtimeMs;
    if (m > t4m) touched.push(n + ' mtime=' + new Date(m).toISOString());
  }
  assert.deepStrictEqual(touched, [], 'QA originals modified after t4 report: ' + touched.join(' | '));
  const qaFiles = fs.readdirSync(path.join(SDD, 'qa')).filter((f) => f.endsWith('.png'));
  const newer = qaFiles.filter((f) => fs.statSync(path.join(SDD, 'qa', f)).mtimeMs > t4m);
  assert.deepStrictEqual(newer, [], 'qa png modified after t4: ' + newer.join(','));
  return `task-3-report + qa(${qaFiles.length} png) + qa-tools untouched (mtimes < task-4 report)`;
});

check('S14', 'Sizes consistent with task-4 report (HTML 185,214; README 60,219) and artifact inventory', () => {
  assert.strictEqual(fs.statSync(htmlPath).size, 185214);
  assert.strictEqual(fs.statSync(readmePath).size, 60219);
  const polishPng = fs.readdirSync(path.join(SDD, 'polish')).filter((f) => f.endsWith('.png')).length;
  assert.ok(polishPng === 66, 'polish png count ' + polishPng);
  assert.ok(fs.existsSync(path.join(SDD, 'polish', 'interactive-evidence.json')));
  return `html=185214 readme=60219 polishPng=${polishPng} + interactive-evidence.json`;
});

check('S15', 'README references t4 behavior docs consistently with code strings', () => {
  const pairs = [
    ['opt-in button label', '播放动效', '播放动效'],
    ['opt-in aria', '播放动效（覆盖减弱动态偏好）', '播放动效（覆盖减弱动态偏好）'],
    ['hint text', '减弱动态：手动分幕 · 可点播放动效', '减弱动态：手动分幕 · 可点播放动效'],
    ['pause hint', '已暂停在起点 · 按空格或点击「播放」开始', '已暂停在起点 · 按空格或点击「播放」开始'],
    ['display id', 'O·01', 'O·01']
  ];
  const missing = pairs.filter(([, a, b]) => !(readme.includes(a) && html.includes(b))).map(([n]) => n);
  assert.deepStrictEqual(missing, [], 'inconsistent docs/code: ' + missing.join(', '));
  return pairs.length + ' behavior strings consistent';
});

const out = { generatedAt: new Date().toISOString(), totals: { passed: results.filter((r) => r.status === 'passed').length, failed: results.filter((r) => r.status === 'failed').length, total: results.length }, results };
fs.writeFileSync(path.join(OUT_DIR, 'static-qa-results.json'), JSON.stringify(out, null, 2));
for (const r of results) console.log(`${r.status === 'passed' ? 'PASS' : 'FAIL'} ${r.id} ${r.name} :: ${r.detail}`);
console.log(`\nTOTAL ${out.totals.passed}/${out.totals.total} passed, ${out.totals.failed} failed`);
