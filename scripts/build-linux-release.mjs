#!/usr/bin/env node
/**
 * Linux 发布包构建（参照 pycode-agent-linux 的 .run 交付形式）：
 * 单文件客户端 + 本地 Node 服务 + 启动/桌面/卸载脚本，打成自解压单文件安装包
 * （POSIX sh 头 + xz 压缩 tar 载荷）。
 *
 * 产物（dist-linux/）：
 *   Agent-Internals-Setup-<版本>-linux.run   自解压安装包
 *   Agent-Internals/                        解包后的安装根预览
 *     agent-internals/                      应用本体（start.sh、server.mjs、dist/、说明）
 *     install_desktop.sh
 *     app_logo.png
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as esbuild } from 'esbuild';
import { buildSingleFileHtml } from './lib/inline-singlefile.mjs';

const TAR_BLOCK_BYTES = 512;
const APP_DIR_NAME = 'agent-internals';
const INSTALL_ROOT_NAME = 'Agent-Internals';
const PAYLOAD_MARKER = '#__PAYLOAD_BELOW__';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(root, '.linux-build');
const tempDir = path.join(root, '.linux-temp');
const releaseDir = path.join(root, 'dist-linux');
const installRootDir = path.join(releaseDir, INSTALL_ROOT_NAME);
const appStageDir = path.join(installRootDir, APP_DIR_NAME);

function writeTarText(buffer, offset, length, text) {
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length > length) {
    throw new Error(`tar field overflow (${bytes.length} > ${length}): ${text}`);
  }
  bytes.copy(buffer, offset);
}

function writeTarOctal(buffer, offset, length, value) {
  const text = value.toString(8);
  if (text.length > length - 1) {
    throw new Error(`tar octal overflow: ${value}`);
  }
  buffer.write(text.padStart(length - 1, '0'), offset, length - 1, 'ascii');
  buffer[offset + length - 1] = 0;
}

function splitTarPath(entryPath) {
  if (Buffer.byteLength(entryPath) <= 100) {
    return { name: entryPath, prefix: '' };
  }
  for (let index = 0; index < entryPath.length; index += 1) {
    if (entryPath[index] !== '/') continue;
    const prefix = entryPath.slice(0, index);
    const name = entryPath.slice(index + 1);
    if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100) {
      return { name, prefix };
    }
  }
  throw new Error(`tar path too long: ${entryPath}`);
}

function createTarHeader({ entryPath, mode, size, mtime, directory }) {
  const header = Buffer.alloc(TAR_BLOCK_BYTES);
  const { name, prefix } = splitTarPath(entryPath);
  writeTarText(header, 0, 100, name);
  writeTarOctal(header, 100, 8, mode);
  writeTarOctal(header, 108, 8, 0);
  writeTarOctal(header, 116, 8, 0);
  writeTarOctal(header, 124, 12, size);
  writeTarOctal(header, 136, 12, mtime);
  header.fill(0x20, 148, 156);
  header.write(directory ? '5' : '0', 156, 1, 'ascii');
  writeTarText(header, 257, 6, 'ustar\0');
  writeTarText(header, 263, 2, '00');
  writeTarText(header, 265, 32, 'root');
  writeTarText(header, 297, 32, 'root');
  writeTarOctal(header, 329, 8, 0);
  writeTarOctal(header, 337, 8, 0);
  writeTarText(header, 345, 155, prefix);

  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.write(checksum.toString(8).padStart(6, '0'), 148, 6, 'ascii');
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

function createTarBuffer(entries, mtime) {
  const chunks = [];
  for (const entry of entries) {
    chunks.push(
      createTarHeader({
        entryPath: entry.entryPath,
        mode: entry.mode,
        size: entry.directory ? 0 : entry.data.length,
        mtime,
        directory: entry.directory,
      }),
    );
    if (entry.directory) continue;
    chunks.push(entry.data);
    const padding = (TAR_BLOCK_BYTES - (entry.data.length % TAR_BLOCK_BYTES)) % TAR_BLOCK_BYTES;
    if (padding > 0) chunks.push(Buffer.alloc(padding));
  }
  chunks.push(Buffer.alloc(TAR_BLOCK_BYTES * 2));
  return Buffer.concat(chunks);
}

function compressXz(data) {
  const result = spawnSync('xz', ['-9', '-c'], {
    input: data,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new Error('未找到 xz 命令；构建 Linux 安装包需要 xz-utils（提供 xz 命令）');
    }
    throw result.error;
  }
  if (result.status !== 0 || !result.stdout || result.stdout.length === 0) {
    const stderr = result.stderr ? result.stderr.toString('utf8').trim() : '';
    throw new Error(`xz 压缩失败 (exit ${result.status ?? 'unknown'})${stderr ? `: ${stderr}` : ''}`);
  }
  return result.stdout;
}

async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      paths.push(...(await listFiles(path.join(directory, entry.name), relative)));
    } else if (entry.isFile()) {
      paths.push(relative);
    }
  }
  return paths.sort();
}

function renderHeader(template, version, payloadSha256, installSize) {
  let header = template;
  const replacements = [
    ['@APP_VERSION@', version],
    ['@PAYLOAD_SHA256@', payloadSha256],
    ['@INSTALL_SIZE@', String(installSize)],
  ];
  for (const [token, value] of replacements) {
    if (!header.includes(token)) {
      throw new Error(`installer header template missing placeholder: ${token}`);
    }
    header = header.split(token).join(value);
  }
  if (/@[A-Z][A-Z0-9_]*@/.test(header)) {
    throw new Error('installer header contains unresolved placeholders');
  }
  if (header.includes('\r')) {
    throw new Error('installer header must use LF line endings');
  }
  if (!header.endsWith(`${PAYLOAD_MARKER}\n`)) {
    throw new Error('installer header must end with the payload marker line and a newline');
  }
  const markerLines = header.split('\n').filter((line) => line === PAYLOAD_MARKER);
  if (markerLines.length !== 1) {
    throw new Error('installer header must contain exactly one payload marker line');
  }
  return Buffer.from(header, 'utf8');
}

try {
  const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const version = String(packageJson.version ?? '').trim();
  if (!/^[0-9A-Za-z._-]+$/.test(version)) {
    throw new Error(`package.json version is missing or unsafe for a file name: "${version}"`);
  }

  const { html, files, jsName, cssName, js } = await buildSingleFileHtml({
    root,
    entryHtml: path.join(root, 'index.html'),
    outDir: buildDir,
    tempDir,
  });

  if (/<script\b[^>]*\bsrc=/.test(html) || /<link\b[^>]*\brel="stylesheet"/.test(html)) {
    throw new Error('singlefile build still contains external script/stylesheet tags');
  }
  if (!html.includes(js.slice(0, 80))) {
    throw new Error('singlefile build did not inline the JS bundle');
  }

  await esbuild({
    entryPoints: [path.join(root, 'server/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: path.join(buildDir, 'server.mjs'),
    logLevel: 'warning',
  });

  await rm(releaseDir, { recursive: true, force: true });
  await mkdir(path.join(appStageDir, 'dist'), { recursive: true });

  await writeFile(path.join(appStageDir, 'dist', 'index.html'), html, 'utf8');
  const extras = files.filter((name) => name !== 'index.html' && name !== jsName && name !== cssName);
  for (const name of extras) {
    await cp(path.join(buildDir, name), path.join(appStageDir, 'dist', name), { recursive: true });
  }
  await cp(path.join(buildDir, 'server.mjs'), path.join(appStageDir, 'server.mjs'));
  await cp(path.join(root, 'packaging/linux/start.sh'), path.join(appStageDir, 'start.sh'));
  await cp(path.join(root, 'packaging/linux/README-linux.md'), path.join(appStageDir, 'README-linux.md'));
  await cp(path.join(root, '.env.example'), path.join(appStageDir, '.env.example'));
  await cp(path.join(root, 'packaging/linux/install_desktop.sh'), path.join(installRootDir, 'install_desktop.sh'));
  await cp(path.join(root, 'packaging/linux/app_logo.png'), path.join(installRootDir, 'app_logo.png'));

  if (process.platform !== 'win32') {
    await chmod(path.join(appStageDir, 'start.sh'), 0o755);
    await chmod(path.join(installRootDir, 'install_desktop.sh'), 0o755);
  }

  for (const scriptPath of [
    path.join(appStageDir, 'start.sh'),
    path.join(installRootDir, 'install_desktop.sh'),
    path.join(root, 'packaging/linux/installer-header.sh'),
  ]) {
    const scriptText = await readFile(scriptPath, 'utf8');
    if (scriptText.includes('\r')) {
      throw new Error(`${path.relative(root, scriptPath)} contains CR characters; Linux scripts require LF line endings`);
    }
  }

  const payloadPaths = await listFiles(installRootDir);
  for (const required of [
    `${APP_DIR_NAME}/start.sh`,
    `${APP_DIR_NAME}/server.mjs`,
    `${APP_DIR_NAME}/dist/index.html`,
    `${APP_DIR_NAME}/dist/intro/first-person.mp4`,
    `${APP_DIR_NAME}/.env.example`,
    `${APP_DIR_NAME}/README-linux.md`,
    'install_desktop.sh',
    'app_logo.png',
  ]) {
    if (!payloadPaths.includes(required)) {
      throw new Error(`Linux payload is missing required file: ${required}`);
    }
  }

  const executableFiles = new Set(['install_desktop.sh', `${APP_DIR_NAME}/start.sh`]);
  const directoryPaths = new Set();
  for (const relative of payloadPaths) {
    const parts = relative.split('/');
    for (let index = 1; index < parts.length; index += 1) {
      directoryPaths.add(parts.slice(0, index).join('/'));
    }
  }
  const directoryEntries = [...directoryPaths].sort().map((directory) => ({
    entryPath: `${directory}/`,
    mode: 0o755,
    directory: true,
    data: Buffer.alloc(0),
  }));
  const fileEntries = [];
  let installSize = 0;
  for (const relative of payloadPaths) {
    const data = await readFile(path.join(installRootDir, relative));
    installSize += data.length;
    fileEntries.push({
      entryPath: relative,
      mode: executableFiles.has(relative) ? 0o755 : 0o644,
      directory: false,
      data,
    });
  }

  const tarBuffer = createTarBuffer(
    [...directoryEntries, ...fileEntries],
    Math.floor(Date.now() / 1000),
  );
  const payload = compressXz(tarBuffer);
  const payloadSha256 = createHash('sha256').update(payload).digest('hex');

  const headerTemplate = await readFile(path.join(root, 'packaging/linux/installer-header.sh'), 'utf8');
  const header = renderHeader(headerTemplate, version, payloadSha256, installSize);
  const installerPath = path.join(releaseDir, `Agent-Internals-Setup-${version}-linux.run`);
  const installer = Buffer.concat([header, payload]);
  await writeFile(installerPath, installer);
  if (process.platform !== 'win32') {
    await chmod(installerPath, 0o755);
  }
  const installerSha256 = createHash('sha256').update(installer).digest('hex');

  console.log(
    `Built Linux installer: ${path.relative(root, installerPath)}` +
      ` (${(installer.length / 1024 / 1024).toFixed(2)} MiB, ${payloadPaths.length} files, ` +
      `index.html ${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KiB + ${extras.length} external asset/folder(s))`,
  );
  console.log(
    `Unpacked install root preview: ${path.relative(root, installRootDir)}; ` +
      `install size ${(installSize / 1024 / 1024).toFixed(2)} MiB`,
  );
  console.log(`payload sha256=${payloadSha256} installer sha256=${installerSha256}`);
} finally {
  await rm(buildDir, { recursive: true, force: true });
  await rm(tempDir, { recursive: true, force: true });
}
