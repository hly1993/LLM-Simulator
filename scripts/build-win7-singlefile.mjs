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
 *
 * 本地默认 TEMP 下 esbuild 清理临时目录可能被权限拒绝；这里统一把 TEMP/TMP 指向工作区内临时目录。
 */
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, '.win7-singlefile-build');
const tempDir = path.join(root, '.win7-singlefile-temp');
const distDir = path.join(root, 'dist');

function findAsset(files, extension) {
  const matches = files.filter((name) => name.endsWith(extension));
  if (matches.length !== 1) {
    throw new Error(`expected exactly one ${extension} asset, got: ${matches.join(', ') || '(none)'}`);
  }
  return matches[0];
}

function escapeInlineScript(source) {
  return source.replace(/<\/script/gi, '<\\/script');
}

function escapeInlineStyle(source) {
  return source.replace(/<\/style/gi, '<\\/style');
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
    root,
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
        input: path.join(root, 'index.html'),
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
    .replace(/<link\b[^>]*\bhref="[^"]*app\.css"[^>]*>\s*/g, '')
    .replace(/<link\b[^>]*\brel="modulepreload"[^>]*>\s*/g, '');

  const styleTag = `<style>\n${escapeInlineStyle(css)}\n</style>`;
  const scriptTag = `<script type="module">\n${escapeInlineScript(js)}\n</script>`;
  // 使用函数形式替换，避免 CSS/JS 中的 `$&`、`$'` 等被 String.replace 当特殊替换模式。
  html = html
    .replace('</head>', () => `${styleTag}\n</head>`)
    .replace('</body>', () => `${scriptTag}\n</body>`);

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
  process.env.TEMP = previousTemp;
  process.env.TMP = previousTmp;
  await rm(tempDir, { recursive: true, force: true });
}
