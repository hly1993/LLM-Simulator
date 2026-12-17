#!/usr/bin/env node
// Render the poster HTML sources to PNG with headless Chromium.
// Usage: node posters/render.mjs [name-filter]
//   e.g. node posters/render.mjs 01
// Env: CHROME_PATH overrides the Chromium/Chrome executable.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const srcDir = path.join(root, 'posters', 'src');
const outDir = path.join(root, 'posters', 'export');
mkdirSync(outDir, { recursive: true });

const jobs = [
  { file: 'poster-01-keyart.html', w: 1200, h: 1800, name: 'poster-01-keyart', scales: [1, 2] },
  { file: 'poster-02-gameplay.html', w: 1200, h: 1800, name: 'poster-02-gameplay', scales: [1, 2] },
  { file: 'poster-03-missions.html', w: 1200, h: 1800, name: 'poster-03-missions', scales: [1, 2] },
  { file: 'poster-04-animation.html', w: 1200, h: 1800, name: 'poster-04-animation', scales: [1, 2] },
  { file: 'poster-05-hero-wide.html', w: 1920, h: 1080, name: 'poster-05-hero-wide', scales: [1, 2] },
];

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.LOCALAPPDATA &&
      path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe'),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error('No Chromium/Chrome found. Set CHROME_PATH.');
}

const chrome = findChrome();
const filters = process.argv.slice(2);
const selected = jobs.filter(
  (job) => filters.length === 0 || filters.some((f) => job.name.includes(f) || job.file.includes(f)),
);
if (selected.length === 0) {
  console.error('No poster matched filter:', filters.join(' '));
  process.exit(1);
}

function pngSize(file) {
  const buf = readFileSync(file);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

for (const job of selected) {
  const src = path.join(srcDir, job.file);
  if (!existsSync(src)) {
    console.error(`Missing source: ${src}`);
    process.exitCode = 1;
    continue;
  }
  const url = pathToFileURL(src).href;
  for (const scale of job.scales) {
    const outW = job.w * scale;
    const outH = job.h * scale;
    const out = path.join(outDir, `${job.name}-${outW}x${outH}.png`);
    const args = [
      '--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=' + scale,
      `--window-size=${job.w},${job.h}`,
      `--screenshot=${out}`,
      url,
    ];
    const res = spawnSync(chrome, args, { encoding: 'utf8', timeout: 90000 });
    if (!existsSync(out)) {
      console.error(`FAILED ${job.name} @${scale}x (exit ${res.status})`);
      console.error((res.stderr || '').split('\n').slice(-6).join('\n'));
      process.exitCode = 1;
      continue;
    }
    const { w, h } = pngSize(out);
    const ok = w === outW && h === outH;
    console.log(`${ok ? 'OK ' : 'BAD'} ${path.basename(out)}  ${w}x${h}${ok ? '' : ` (expected ${outW}x${outH})`}`);
    if (!ok) process.exitCode = 1;
  }
}
