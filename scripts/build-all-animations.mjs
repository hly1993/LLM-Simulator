#!/usr/bin/env node
/**
 * 构建「全部动画总览」单文件网页。
 * 源码：standalone/all-animations.src/（React + 现有动画播放器组件）
 * 产物：standalone/all-animations.html（CSS/JS 全部内联，可 file:// 直接打开，无外链）
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSingleFileHtml } from './lib/inline-singlefile.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'standalone', 'all-animations.src');
const outDir = path.join(root, 'standalone', '.all-animations-build');
const tempDir = path.join(root, 'standalone', '.all-animations-temp');
const target = path.join(root, 'standalone', 'all-animations.html');

try {
  const { html } = await buildSingleFileHtml({
    root: srcDir,
    entryHtml: path.join(srcDir, 'index.html'),
    outDir,
    tempDir,
  });
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, html, 'utf8');
  console.log(`Built ${path.relative(root, target)} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KiB)`);
} finally {
  await rm(outDir, { recursive: true, force: true });
  await rm(tempDir, { recursive: true, force: true });
}
