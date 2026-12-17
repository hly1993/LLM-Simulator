#!/usr/bin/env node
/**
 * 构建「全部动画总览」单文件网页。
 * 源码：standalone/all-animations.src/（React + 现有动画播放器组件）
 * 产物：standalone/all-animations.html（CSS/JS 全部内联，可 file:// 直接打开，无外链）
 *
 * 本地默认 TEMP 下 esbuild 清理临时目录可能被权限拒绝；这里统一把 TEMP/TMP 指向工作区内临时目录。
 */
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'standalone', 'all-animations.src');
const outDir = path.join(root, 'standalone', '.all-animations-build');
const tempDir = path.join(root, 'standalone', '.all-animations-temp');
const target = path.join(root, 'standalone', 'all-animations.html');

function findAsset(files, extension) {
  const matches = files.filter((name) => name.endsWith(extension));
  if (matches.length !== 1) {
    throw new Error(`expected exactly one ${extension} asset, got: ${matches.join(', ') || '(none)'}`);
  }
  return matches[0];
}

await mkdir(tempDir, { recursive: true });
const previousTemp = process.env.TEMP;
const previousTmp = process.env.TMP;
process.env.TEMP = tempDir;
process.env.TMP = tempDir;

try {
  await rm(outDir, { recursive: true, force: true });
  await build({
    configFile: false,
    root: srcDir,
    base: './',
    plugins: [react()],
    logLevel: 'info',
    build: {
      outDir,
      emptyOutDir: true,
      cssCodeSplit: false,
      target: 'es2020',
      modulePreload: { polyfill: false },
      rollupOptions: {
        input: path.join(srcDir, 'index.html'),
        output: {
          inlineDynamicImports: true,
          entryFileNames: 'app.js',
          chunkFileNames: '[name].js',
          assetFileNames: (assetInfo) =>
            assetInfo.name?.endsWith('.css') ? 'app.css' : 'assets/[name][extname]',
        },
      },
    },
  });

  const files = await readdir(outDir);
  const jsName = findAsset(files, '.js');
  const cssName = findAsset(files, '.css');
  const builtHtml = await readFile(path.join(outDir, 'index.html'), 'utf8');
  const js = await readFile(path.join(outDir, jsName), 'utf8');
  const css = await readFile(path.join(outDir, cssName), 'utf8');

  let html = builtHtml
    .replace(/<script\b[^>]*\bsrc="[^"]*app\.js"[^>]*><\/script>\s*/g, '')
    .replace(/<link\b[^>]*\bhref="[^"]*app\.css"[^>]*>\s*/g, '');

  const styleTag = `<style>\n${css.replace(/<\/style/gi, '<\\/style')}\n</style>`;
  const scriptTag = `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`;
  // 使用函数形式替换，避免 CSS/JS 中的 `$&`、`$'` 等被 String.replace 当特殊替换模式。
  html = html
    .replace('</head>', () => `${styleTag}\n</head>`)
    .replace('</body>', () => `${scriptTag}\n</body>`);

  await writeFile(target, html, 'utf8');
  console.log(`Built ${path.relative(root, target)} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KiB)`);
} finally {
  await rm(outDir, { recursive: true, force: true });
  process.env.TEMP = previousTemp;
  process.env.TMP = previousTmp;
  await rm(tempDir, { recursive: true, force: true });
}
