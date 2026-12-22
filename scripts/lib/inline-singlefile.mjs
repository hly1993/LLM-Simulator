import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';

export function findAsset(files, extension) {
  const matches = files.filter((name) => name.endsWith(extension));
  if (matches.length !== 1) {
    throw new Error(`expected exactly one ${extension} asset, got: ${matches.join(', ') || '(none)'}`);
  }
  return matches[0];
}

export function escapeInlineScript(source) {
  return source.replace(/<\/script/gi, '<\\/script');
}

export function escapeInlineStyle(source) {
  return source.replace(/<\/style/gi, '<\\/style');
}

/** 构建期间把 TEMP/TMP 重定向到工作区内临时目录；恢复时不留字符串 'undefined'。 */
function setTempEnv(tempDir) {
  const previousTemp = process.env.TEMP;
  const previousTmp = process.env.TMP;
  process.env.TEMP = tempDir;
  process.env.TMP = tempDir;
  return () => {
    if (previousTemp === undefined) delete process.env.TEMP;
    else process.env.TEMP = previousTemp;
    if (previousTmp === undefined) delete process.env.TMP;
    else process.env.TMP = previousTmp;
  };
}

/**
 * 用 Vite 构建单入口产物并把唯一 JS/CSS 内联进 index.html。
 * 返回内联后的 html 与 outDir 中的其余资源列表（由调用方决定拷贝或丢弃）。
 */
export async function buildSingleFileHtml({ root, entryHtml, outDir, tempDir }) {
  const restoreTemp = setTempEnv(tempDir);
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
          input: entryHtml,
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
    return { html, files, jsName, cssName, js };
  } finally {
    restoreTemp();
  }
}
