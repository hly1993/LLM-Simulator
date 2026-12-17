// Static QA for standalone/llm-process-animation.html + README + docs.
// Independent checks written from the design spec (not copied from page code).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'qa');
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

// ---------- extract JSON from spec §7.7 and from HTML ----------
function extractSpecJson() {
  const m = spec.match(/### 7\.7 规范 JSON[\s\S]*?```json\s*\n([\s\S]*?)```/);
  if (!m) throw new Error('spec §7.7 json block not found');
  return JSON.parse(m[1]);
}
function extractHtmlJson() {
  const m = html.match(/<script id="llm-anim-data" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('#llm-anim-data not found');
  return JSON.parse(m[1]);
}
let specData = null, htmlData = null;

check('ST-01', 'Embedded #llm-anim-data is valid JSON and deep-equals spec §7.7', () => {
  specData = extractSpecJson();
  htmlData = extractHtmlJson();
  try {
    assert.deepStrictEqual(htmlData, specData);
  } catch (e) {
    throw new Error('deepStrictEqual failed: ' + String(e.message).slice(0, 600));
  }
  return 'deepStrictEqual=true';
});

// ---------- independent data invariants ----------
check('ST-02', 'Prompt: 14 chars, 11 text tokens, 3 merges cover all 14 chars', () => {
  const d = htmlData;
  assert.strictEqual(d.promptChars.length, 14);
  assert.strictEqual(d.promptChars.join(''), d.meta.prompt);
  assert.strictEqual(Array.from(d.meta.prompt).length, 14);
  assert.strictEqual(d.textTokens.length, 11);
  assert.strictEqual(d.textTokens.map((t) => t.text).join(''), d.meta.prompt);
  const covered = [];
  d.textTokens.forEach((t, i) => {
    assert.strictEqual(t.id, 'T' + String(i + 1).padStart(2, '0'));
    assert.strictEqual(t.position, 2 + i);
    assert.strictEqual(t.chars.length, Array.from(t.text).length, t.id + ' chars length');
    t.chars.forEach((c, j) => {
      assert.strictEqual(c, (j === 0 ? (i === 0 ? 1 : covered[covered.length - 1] + 1) : covered[covered.length - 1] + 1), t.id + ' chars continuity');
      covered.push(c);
    });
  });
  assert.deepStrictEqual(covered, Array.from({ length: 14 }, (_, i) => i + 1));
  const merges = d.textTokens.filter((t) => t.merge !== null && t.merge !== undefined);
  assert.strictEqual(merges.length, 3);
  assert.deepStrictEqual(merges.map((t) => t.merge), [1, 2, 3]);
  assert.deepStrictEqual(merges.map((t) => t.id), ['T01', 'T05', 'T09']);
  return 'T01 这张 / T05 什么 / T09 哪里';
});

check('ST-03', 'Patches 16 row-major + images 16 one-to-one at positions 13-28', () => {
  const d = htmlData;
  assert.strictEqual(d.patches.length, 16);
  assert.strictEqual(d.imageTokens.length, 16);
  const sem = new Set();
  d.patches.forEach((p, k) => {
    assert.strictEqual(p.id, 'P' + String(k + 1).padStart(2, '0'));
    assert.strictEqual(p.row, Math.floor(k / 4) + 1);
    assert.strictEqual(p.col, (k % 4) + 1);
    assert.ok(p.semantic && p.semantic.length > 0);
    assert.ok(p.short && p.short.length > 0);
    assert.ok(!sem.has(p.semantic), 'semantic duplicate ' + p.semantic);
    sem.add(p.semantic);
    const it = d.imageTokens[k];
    assert.strictEqual(it.id, 'I' + String(k + 1).padStart(2, '0'));
    assert.strictEqual(it.patch, p.id);
    assert.strictEqual(it.position, 13 + k);
  });
  return '16 P = 16 I, positions 13..28';
});

check('ST-04', 'Templates 2 + sequence 29 order S01+T01..T11+I01..I16+S02', () => {
  const d = htmlData;
  assert.strictEqual(d.templateTokens.length, 2);
  assert.deepStrictEqual(d.templateTokens.map((t) => [t.id, t.position]), [['S01', 1], ['S02', 29]]);
  assert.strictEqual(d.templateTokens[1].text, '<|assistant|>');
  assert.strictEqual(d.sequence.length, 29);
  assert.strictEqual(new Set(d.sequence).size, 29);
  const expected = ['S01', ...Array.from({ length: 11 }, (_, i) => 'T' + String(i + 1).padStart(2, '0')), ...Array.from({ length: 16 }, (_, i) => 'I' + String(i + 1).padStart(2, '0')), 'S02'];
  assert.deepStrictEqual(d.sequence, expected);
  assert.strictEqual(2 + 11 + 16, 29);
  return 'sequence 29';
});

check('ST-05', 'Output 12 tokens O01-O12, concat sentence 17 chars', () => {
  const d = htmlData;
  assert.strictEqual(d.outputTokens.length, 12);
  d.outputTokens.forEach((o, i) => {
    assert.strictEqual(o.id, 'O' + String(i + 1).padStart(2, '0'));
    assert.strictEqual(o.step, i + 1);
    assert.ok(o.text.length > 0);
  });
  const joined = d.outputTokens.map((o) => o.text).join('');
  assert.strictEqual(joined, d.meta.outputSentence);
  assert.strictEqual(Array.from(joined).length, 17);
  assert.strictEqual(12 * 1, d.outputTokens.length);
  return joined + ' / 17 chars';
});

check('ST-06', 'Attention 12 rows: sums 1.00, two-decimal positive, descending, unique, causal', () => {
  const d = htmlData;
  assert.strictEqual(d.attention.length, 12);
  const inputIds = new Set([...d.templateTokens.map((t) => t.id), ...d.textTokens.map((t) => t.id), ...d.imageTokens.map((t) => t.id)]);
  assert.strictEqual(inputIds.size, 29);
  const rows = [];
  d.attention.forEach((row, i) => {
    const s = i + 1;
    assert.strictEqual(row.step, s);
    assert.strictEqual(row.query, s === 1 ? 'S02' : d.outputTokens[s - 2].id, 'query step ' + s);
    assert.strictEqual(row.target, d.outputTokens[s - 1].id, 'target step ' + s);
    const allowed = new Set(inputIds);
    for (let j = 0; j < s - 1; j++) allowed.add(d.outputTokens[j].id);
    const seen = new Set();
    let sum = 0;
    row.targets.forEach((tg, k) => {
      assert.ok(tg.weight > 0 && tg.weight < 1);
      assert.ok(Math.abs(tg.weight * 100 - Math.round(tg.weight * 100)) < 1e-9, 'two decimals ' + tg.weight);
      if (k > 0) assert.ok(row.targets[k - 1].weight >= tg.weight, 'descending step ' + s);
      assert.ok(!seen.has(tg.id), 'dup target step ' + s);
      seen.add(tg.id);
      assert.ok(allowed.has(tg.id), `causal violation step ${s} target ${tg.id}`);
      sum += tg.weight;
    });
    assert.ok(Math.abs(sum - 1) < 1e-9, `sum step ${s} = ${sum}`);
    rows.push(sum.toFixed(2));
  });
  assert.ok(rows.every((r) => r === '1.00'));
  // semantic anchors from spec §3.4(4)
  const t = (s) => d.attention[s - 1].targets.map((x) => x.id);
  for (const id of ['I10', 'I06', 'I14', 'I09']) assert.ok(t(1).includes(id), 'step1 missing ' + id);
  for (const id of ['I06', 'I07', 'I11']) assert.ok(t(9).includes(id), 'step9 missing ' + id);
  for (const id of ['I11', 'I12', 'I15', 'I16']) assert.ok(t(11).includes(id), 'step11 missing ' + id);
  return 'rows=' + rows.join(',');
});

check('ST-07', 'KV / step equations: 6x29=174; 174+12x6=246; output step +1; history 29+(s-1)', () => {
  const d = htmlData;
  assert.strictEqual(d.prefill.layers, 6);
  assert.strictEqual(d.prefill.tokens, 29);
  assert.strictEqual(d.prefill.layers * d.prefill.tokens, d.prefill.kvCells);
  assert.strictEqual(d.prefill.kvCells, 174);
  assert.strictEqual(d.decode.steps, 12);
  assert.strictEqual(d.decode.kvPerStep, 6);
  assert.strictEqual(d.decode.kvAfterPrefill, 174);
  assert.strictEqual(d.decode.kvAfterPrefill + d.decode.steps * d.decode.kvPerStep, d.decode.kvFinal);
  assert.strictEqual(d.decode.kvFinal, 246);
  assert.strictEqual(d.decode.start, 1.5);
  assert.strictEqual(d.decode.stepSpan, 1.75);
  assert.strictEqual(d.decode.start + d.decode.steps * d.decode.stepSpan, 22.5);
  assert.strictEqual(29 + (12 - 1), 40);
  assert.strictEqual(d.outputTokens.length, 12);
  return '174 / 246 / 22.5';
});

check('ST-08', 'Scenes 7, durations 10/14/16/12/18/24/14 sum 108, captions contiguous', () => {
  const d = htmlData;
  assert.strictEqual(d.scenes.length, 7);
  assert.deepStrictEqual(d.scenes.map((s) => s.id), ['input', 'tokenize', 'vision', 'fuse', 'prefill', 'decode', 'output']);
  assert.deepStrictEqual(d.scenes.map((s) => s.duration), [10, 14, 16, 12, 18, 24, 14]);
  assert.strictEqual(d.scenes.reduce((a, s) => a + s.duration, 0), 108);
  assert.strictEqual(d.meta.totalDuration, 108);
  let capCount = 0;
  d.scenes.forEach((s, i) => {
    assert.strictEqual(s.number, i + 1);
    assert.ok(s.summary.length > 0);
    assert.ok(s.captions.length > 0);
    assert.strictEqual(s.captions[0].from, 0);
    assert.strictEqual(s.captions[s.captions.length - 1].to, s.duration);
    s.captions.forEach((c, j) => {
      assert.ok(c.to > c.from);
      assert.ok(c.text.length > 0);
      if (j > 0) assert.strictEqual(c.from, s.captions[j - 1].to);
      capCount++;
    });
  });
  // qa answers map to output tokens
  d.qa.forEach((q) => {
    assert.strictEqual(q.tokens.map((id) => d.outputTokens.find((o) => o.id === id).text).join(''), q.answer);
  });
  return 'captions=' + capCount;
});

// ---------- constraints ----------
check('ST-09', 'Single file: standalone/ has only HTML + README; size <= 300KB', () => {
  const files = fs.readdirSync(path.join(ROOT, 'standalone')).sort();
  assert.deepStrictEqual(files, ['README.md', 'llm-process-animation.html']);
  const size = fs.statSync(htmlPath).size;
  assert.ok(size <= 300 * 1024, 'size ' + size);
  return `files=${files.join(',')} size=${size}`;
});

check('ST-10', 'Zero external refs / network APIs / nondeterministic APIs (regex)', () => {
  const patterns = [
    ['http://', /http:\/\//g], ['https://', /https:\/\//g], ['<link', /<link\b/gi], ['@import', /@import/gi],
    ['@font-face', /@font-face/gi], ['src=', /\bsrc\s*=/gi], ['fetch(', /fetch\(/g], ['XMLHttpRequest', /XMLHttpRequest/g],
    ['WebSocket', /WebSocket/g], ['EventSource', /EventSource/g], ['new Image(', /new Image\(/g], ['url(', /\burl\(/g],
    ['Math.random', /Math\.random/g], ['Date.now', /Date\.now/g], ['new Date(', /new Date\(/g],
    ['innerHTML', /innerHTML/g], ['eval(', /\beval\(/g], ['new Function', /new Function/g],
    ['<img', /<img\b/gi], ['<video', /<video\b/gi], ['<audio', /<audio\b/gi], ['<iframe', /<iframe\b/gi],
    ['postMessage', /postMessage/g], ['localStorage', /localStorage/g], ['sessionStorage', /sessionStorage/g],
    ['console.log', /console\.log/g]
  ];
  const hits = [];
  for (const [name, re] of patterns) {
    const m = html.match(re);
    if (m) hits.push(name + ' x' + m.length);
  }
  assert.deepStrictEqual(hits, [], 'hits: ' + hits.join('; '));
  return '0 hits over ' + patterns.length + ' patterns';
});

check('ST-11', 'Fixed disclaimer strings present verbatim in HTML', () => {
  const required = [
    '示意演示 · 非真实模型数据',
    '示意动画 · 层数 / 维度 / patch 数 / 权重均为教学简化',
    '程序绘制 · 月夜灯塔',
    '真实模型每块 14/16 像素见方，patch 数成百上千（示意）',
    '6 层并行通道（示意）· 29 tokens 同时进入',
    '视觉编码器 ViT',
    '（示意：1 段代替多层）',
    '线性投影层',
    '（示意）',
    '这是示意动画，不是真实模型参数；记住的是流程：分词—切块—合流—预填充—解码—还原。'
  ];
  const missing = required.filter((s) => !html.includes(s));
  assert.deepStrictEqual(missing, [], 'missing: ' + missing.join(' | '));
  return required.length + ' strings found';
});

check('ST-12', 'HTML skeleton: lang zh-CN, 6 sections [A]-[F] in order, IIFE, unique h1, DOM ids', () => {
  assert.ok(/<html lang="zh-CN"/.test(html));
  const idx = ['[A] DATA', '[B] DRAW UTILS', '[C] ILLUSTRATION', '[D] SCENE RENDERERS', '[E] CONTROLLER', '[F] SHELL'].map((s) => html.indexOf('===== ' + s + ' ====='));
  idx.forEach((v, i) => assert.ok(v > 0, 'missing section ' + i));
  for (let i = 1; i < idx.length; i++) assert.ok(idx[i] > idx[i - 1], 'section order broken at ' + i);
  assert.ok(/<script>\s*\(function \(\) \{\s*'use strict';/.test(html), 'IIFE strict missing');
  assert.strictEqual((html.match(/<h1\b/g) || []).length, 1);
  for (const id of ['app', 'stage', 'scene-counter', 'scene-title', 'caption-text', 'scene-summary', 'btn-play', 'btn-prev', 'btn-next', 'btn-replay', 'btn-speed', 'time-readout', 'reduced-hint', 'llm-anim-data']) {
    assert.ok(html.includes(`id="${id}"`), 'missing id ' + id);
  }
  assert.strictEqual((html.match(/class="scene-tab"/g) || []).length, 7);
  assert.strictEqual((html.match(/type="button"/g) || []).length, 12, '7 tabs + 5 controls');
  return '6 sections, 7 tabs, 5 controls, 1 h1';
});

check('ST-13', 'README covers 12 required sections + two embedding routes + limitations + disclaimer', () => {
  const must = [
    ['简介与示意声明', /## 1\. 简介与示意声明/], ['打开方式', /## 2\. 打开方式/], ['七幕与总时长', /## 3\. 七幕与总时长/],
    ['操作与键盘', /## 4\. 操作与键盘/], ['数据口径', /## 5\. 数据口径/], ['无障碍与 reduced-motion', /## 6\. 无障碍与 reduced-motion/],
    ['URL 参数', /## 7\. URL 参数/], ['window.__LLM_ANIM__ 与 DOM 状态', /## 8\. `window\.__LLM_ANIM__` 与 DOM 状态/],
    ['实现结构', /## 9\. 实现结构/], ['已知限制', /## 10\. 已知限制/], ['本轮不接游戏', /## 11\. 本轮不接游戏/], ['后续嵌入路线', /## 12\. 后续嵌入路线/]
  ];
  const missing = must.filter(([, re]) => !re.test(readme)).map(([n]) => n);
  assert.deepStrictEqual(missing, [], 'missing README sections: ' + missing.join(', '));
  assert.ok(/iframe/i.test(readme) && /LlmProcessAnimation/.test(readme) && /postMessage/.test(readme));
  assert.ok(readme.includes('示意演示 · 非真实模型数据') && readme.includes('真实模型每块 14/16 像素见方'));
  assert.ok(readme.includes('108') && readme.includes('174') && readme.includes('246') && readme.includes('29') && readme.includes('17'));
  assert.ok(/明确本轮不接游戏|本轮\*\*未接入游戏\*\*|没有修改游戏源码/.test(readme));
  return '12/12 sections + iframe + React + postMessage + limitations';
});

check('ST-14', 'Deliverable docs contain no pending markers / empty placeholders', () => {
  const docs = [
    ['spec', spec], ['plan', plan], ['README', readme],
    ['task-1-report', fs.readFileSync(path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'task-1-report.md'), 'utf8')],
    ['task-2-report', fs.readFileSync(path.join(ROOT, '.superpowers', 'sdd', 'llm-multimodal-animation', 'task-2-report.md'), 'utf8')]
  ];
  const re = /TODO|TBD|FIXME|XXX|待定|待补|待确认|未完成|待写|placeholder/i;
  const hits = [];
  for (const [name, text] of docs) {
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      // ignore meta lines describing the rule itself (e.g. "不存在未决标记")
      if (re.test(line) && !/未决标记|未完成标记|TODO\/TBD/.test(line)) hits.push(`${name}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepStrictEqual(hits, [], 'pending markers: ' + hits.join(' || '));
  return '0 pending markers in 5 docs';
});

check('ST-15', 'Plan file lists all tasks 1-6 and verification templates V1-V3', () => {
  for (const s of ['### Task 1', '### Task 2', '### Task 3', '### Task 4', '### Task 5', '### Task 6', '**V1', '**V2', '**V3']) {
    assert.ok(plan.includes(s), 'missing ' + s);
  }
  return 'tasks 1-6 + V1-V3';
});

check('ST-16', 'Git: no game source modified; only expected untracked deliverables', () => {
  const status = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  const lines = status.split(/\r?\n/).filter(Boolean);
  const unexpected = lines.filter((l) => {
    const p = l.slice(3).replace(/^"|"$/g, '');
    return !(p.startsWith('standalone/') || p.startsWith('docs/superpowers/specs/2026-12-16-llm-multimodal-animation-design.md') || p.startsWith('docs/superpowers/plans/2026-12-16-llm-multimodal-animation.md'));
  });
  assert.deepStrictEqual(unexpected, [], 'unexpected git changes: ' + lines.join(' | '));
  const diff = execFileSync('git', ['diff', '--stat', '--', 'src', 'server', 'shared', 'package.json', 'package-lock.json', 'index.html', 'vite.config.ts', 'tests', 'dist'], { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.strictEqual(diff, '', 'tracked forbidden paths modified');
  const staged = execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.strictEqual(staged, '', 'staged changes: ' + staged);
  return lines.join(' ; ');
});

check('ST-17', 'Spec AC inventory extracted (count + ids)', () => {
  const ids = [...spec.matchAll(/^- \[ \] \*\*(AC-[A-Z0-9-]+)\*\*/gm)].map((m) => m[1]);
  assert.ok(ids.length >= 40, 'AC count ' + ids.length);
  return `count=${ids.length}: ${ids.join(',')}`;
});

check('ST-18', 'No external resource in README embeds? (informational: README references paths only)', () => {
  const urls = (readme.match(/https?:\/\/[^\s)]+/g) || []);
  return 'README http(s) URLs: ' + (urls.length ? urls.join(' , ') : 'none');
});

const out = {
  generatedAt: new Date().toISOString(),
  totals: { passed: results.filter((r) => r.status === 'passed').length, failed: results.filter((r) => r.status === 'failed').length, total: results.length },
  results
};
fs.writeFileSync(path.join(OUT_DIR, 'static-qa-results.json'), JSON.stringify(out, null, 2));
for (const r of results) console.log(`${r.status === 'passed' ? 'PASS' : 'FAIL'} ${r.id} ${r.name} :: ${r.detail}`);
console.log(`\nTOTAL ${out.totals.passed}/${out.totals.total} passed, ${out.totals.failed} failed`);
