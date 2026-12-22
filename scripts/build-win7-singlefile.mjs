#!/usr/bin/env node
/**
 * Win7 离线单文件发布构建。
 *
 * 背景：Win7 发布包原来直接使用 Vite 的 /assets/ 外部 module 脚本与 CSS；在奇安信可信浏览器
 * （Chromium 102）里双击 index.html（file://）会因绝对路径 + file:// 的 ES module CORS 拦截而
 * 全部资源加载失败，只剩深色底（“全黑”）。该构建把唯一的 JS/CSS 内联进 index.html，所有动态
 * import 内联到同一个模块，并以相对路径保留 public/intro/first-person.mp4。
 *
 * 产物（dist/）：
 *   index.html                 CSS/JS 全部内联，可 file:// 直接打开，也可 HTTP/子目录托管
 *   intro/first-person.mp4     相对路径素材（不内联大视频）
 *
 * 常规 `npm run build`（云端/本地服务用分包产物）不受影响。
 */
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSingleFileHtml } from './lib/inline-singlefile.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, '.win7-singlefile-build');
const tempDir = path.join(root, '.win7-singlefile-temp');
const distDir = path.join(root, 'dist');

try {
  const { html, files, jsName, cssName, js } = await buildSingleFileHtml({
    root,
    entryHtml: path.join(root, 'index.html'),
    outDir,
    tempDir,
  });

  if (/<script\b[^>]*\bsrc=/.test(html) || /<link\b[^>]*\brel="stylesheet"/.test(html)) {
    throw new Error('singlefile build still contains external script/stylesheet tags');
  }
  if (html.includes(js.slice(0, 80)) === false) {
    throw new Error('singlefile build did not inline the JS bundle');
  }

  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });
  await writeFile(path.join(distDir, 'index.html'), html, 'utf8');

  // 复制 public 资源（当前为 intro/first-person.mp4）以及任何 Vite 产出的非内联资源。
  const extras = files.filter((name) => name !== 'index.html' && name !== jsName && name !== cssName);
  for (const name of extras) {
    await cp(path.join(outDir, name), path.join(distDir, name), { recursive: true });
  }

  console.log(
    `Built Win7 single-file dist: index.html ${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KiB` +
      ` + ${extras.length} external asset/folder(s)` +
      (extras.length ? ` (${extras.join(', ')})` : ''),
  );
} finally {
  await rm(outDir, { recursive: true, force: true });
  await rm(tempDir, { recursive: true, force: true });
}
