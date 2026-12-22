#!/usr/bin/env node
/**
 * Linux 安装包冒烟：临时前缀安装 → 启动本地服务并访问 /api/health 与首页 →
 * 覆盖升级保留 .env → 卸载清理 → 损坏包与非法前缀被拒绝。
 *
 * 用法：npm run smoke:linux [-- <path/to/Agent-Internals-Setup-*.run>]
 */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  accessSync,
  constants,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseDir = path.join(root, 'dist-linux');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toShellPath(filePath) {
  if (process.platform !== 'win32') return filePath;
  const normalized = filePath.replace(/\\/g, '/');
  const match = /^([A-Za-z]):\/(.*)$/.exec(normalized);
  return match ? `/${match[1].toLowerCase()}/${match[2]}` : normalized;
}

function check(condition, message, detail = '') {
  if (!condition) {
    throw new Error(detail ? `${message}\n${String(detail).trim()}` : message);
  }
}

function runShell(args, options = {}) {
  const result = spawnSync('sh', args, {
    encoding: 'utf8',
    timeout: 180_000,
    ...options,
  });
  if (result.error) throw result.error;
  return result;
}

function combinedOutput(result) {
  return `${result.stdout ?? ''}${result.stderr ?? ''}`;
}

function isExecutable(filePath) {
  if (process.platform === 'win32') return existsSync(filePath);
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function newestInstaller() {
  if (!existsSync(releaseDir)) return null;
  const candidates = readdirSync(releaseDir)
    .filter((name) => /^Agent-Internals-Setup-.*-linux\.run$/.test(name))
    .map((name) => path.join(releaseDir, name));
  candidates.sort((left, right) => right.localeCompare(left));
  return candidates[0] ?? null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function waitForHealth(port, child, getLogs) {
  const deadline = Date.now() + 10_000;
  let lastError = '';
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`本地服务提前退出（exit ${child.exitCode}）\n${getLogs()}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return await response.json();
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await sleep(150);
  }
  throw new Error(`本地服务未在 10 秒内就绪（${lastError}）\n${getLogs()}`);
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    await Promise.race([once(child, 'exit'), sleep(3000)]).catch(() => undefined);
    return;
  }
  child.kill('SIGTERM');
  const exited = await Promise.race([
    once(child, 'exit').then(() => true),
    sleep(4000).then(() => false),
  ]);
  if (!exited) {
    child.kill('SIGKILL');
    await Promise.race([once(child, 'exit'), sleep(2000)]).catch(() => undefined);
  }
}

async function main() {
  const requested = process.argv[2] ? path.resolve(process.argv[2]) : newestInstaller();
  check(Boolean(requested) && existsSync(requested), '找不到 Linux 安装包；请先运行 npm run build:linux');
  const installerWin = requested;
  const installerShell = toShellPath(installerWin);
  console.log(`使用安装包: ${path.relative(root, installerWin)}`);

  const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'agent-internals-smoke-'));
  const prefixWin = path.join(tempRoot, 'Agent-Internals');
  const prefixShell = toShellPath(prefixWin);
  let serverProcess = null;

  try {
    console.log('[1/7] 检查 --help 与非法前缀守卫');
    const help = runShell([installerShell, '--help']);
    check(
      help.status === 0 && combinedOutput(help).includes('--prefix'),
      '安装包 --help 失败',
      combinedOutput(help),
    );
    const rootGuard = runShell([installerShell, '--yes', '--console', '--no-desktop', '--prefix', '/']);
    check(
      rootGuard.status !== 0 && combinedOutput(rootGuard).includes('拒绝'),
      '安装根守卫未拒绝 --prefix /',
      `${combinedOutput(rootGuard)}exit=${rootGuard.status}`,
    );
    const occupiedWin = path.join(tempRoot, 'occupied');
    const occupiedShell = toShellPath(occupiedWin);
    runShell(['-c', 'mkdir -p "$1" && printf keep > "$1/keep.txt"', 'sh', occupiedShell]);
    const occupiedGuard = runShell([
      installerShell,
      '--yes',
      '--console',
      '--no-desktop',
      '--prefix',
      occupiedShell,
    ]);
    check(
      occupiedGuard.status !== 0 && combinedOutput(occupiedGuard).includes('不是既有'),
      '安装根守卫未拒绝非空非安装目录',
      combinedOutput(occupiedGuard),
    );
    check(
      readFileSync(path.join(occupiedWin, 'keep.txt'), 'utf8') === 'keep',
      '安装根守卫改动了非安装目录内容',
    );

    console.log('[2/7] 临时前缀安装（--yes --console --no-desktop）');
    const install = runShell([
      installerShell,
      '--yes',
      '--console',
      '--no-desktop',
      '--prefix',
      prefixShell,
    ]);
    check(install.status === 0, '安装失败', combinedOutput(install));
    const appDirWin = path.join(prefixWin, 'agent-internals');
    for (const relative of [
      'agent-internals/start.sh',
      'agent-internals/server.mjs',
      'agent-internals/dist/index.html',
      'agent-internals/dist/intro/first-person.mp4',
      'agent-internals/.env.example',
      'agent-internals/README-linux.md',
      'install_desktop.sh',
      'app_logo.png',
      'uninstall.sh',
      '.agent-internals-install-root',
    ]) {
      check(existsSync(path.join(prefixWin, relative)), `安装后缺少文件: ${relative}`);
    }
    check(isExecutable(path.join(appDirWin, 'start.sh')), 'start.sh 不可执行');
    check(isExecutable(path.join(prefixWin, 'uninstall.sh')), 'uninstall.sh 不可执行');
    const marker = readFileSync(path.join(prefixWin, '.agent-internals-install-root'), 'utf8').trim();
    check(marker === prefixShell, `安装根标记不匹配: ${marker} !== ${prefixShell}`);
    const previewIndex = path.join(releaseDir, 'Agent-Internals', 'agent-internals', 'dist', 'index.html');
    if (existsSync(previewIndex)) {
      check(
        Buffer.compare(
          readFileSync(previewIndex),
          readFileSync(path.join(appDirWin, 'dist', 'index.html')),
        ) === 0,
        '安装后的 index.html 与 dist-linux 预览树不一致',
      );
    }

    console.log('[3/7] 启动安装后的本地服务并验证 HTTP');
    const port = await getFreePort();
    const serverEnv = { ...process.env };
    delete serverEnv.HOST;
    delete serverEnv.PORT;
    let serverLogs = '';
    serverProcess = spawn('bash', ['start.sh', '--no-open', '--port', String(port)], {
      cwd: appDirWin,
      env: serverEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProcess.stdout.on('data', (chunk) => {
      serverLogs += chunk.toString('utf8');
    });
    serverProcess.stderr.on('data', (chunk) => {
      serverLogs += chunk.toString('utf8');
    });
    const health = await waitForHealth(port, serverProcess, () => serverLogs);
    check(
      health?.ok === true && health?.llm?.mode === 'fallback' && health?.llm?.enabled === false,
      '未配置 key 时 /api/health 应为 fallback',
      JSON.stringify(health),
    );
    const homeResponse = await fetch(`http://127.0.0.1:${port}/`);
    const homeHtml = await homeResponse.text();
    check(homeResponse.status === 200, `GET / 返回 ${homeResponse.status}`);
    check(
      homeHtml.includes('Agent 内部 2.0') && homeHtml.includes('id="root"'),
      'GET / 未返回客户端页面',
    );
    const videoHead = await fetch(`http://127.0.0.1:${port}/intro/first-person.mp4`, {
      method: 'HEAD',
    });
    check(
      videoHead.status === 200 &&
        (videoHead.headers.get('content-type') ?? '').startsWith('video/mp4'),
      `开场视频响应异常: ${videoHead.status} ${videoHead.headers.get('content-type')}`,
    );
    await stopServer(serverProcess);
    serverProcess = null;

    console.log('[4/7] 覆盖升级保留 agent-internals/.env');
    const sentinelEnv = '# smoke sentinel\nLLM_API_KEY=\nSMOKE_PRESERVED=yes\n';
    const envWin = path.join(appDirWin, '.env');
    writeFileSync(envWin, sentinelEnv, 'utf8');
    const upgrade = runShell([
      installerShell,
      '--yes',
      '--console',
      '--no-desktop',
      '--prefix',
      prefixShell,
    ]);
    check(upgrade.status === 0, '覆盖升级失败', combinedOutput(upgrade));
    check(
      readFileSync(envWin, 'utf8') === sentinelEnv,
      '覆盖升级后 .env 未原样保留',
    );

    console.log('[5/7] 卸载并确认安装目录清理');
    const uninstallShell = toShellPath(path.join(prefixWin, 'uninstall.sh'));
    const uninstall = runShell([uninstallShell], { input: 'y\n' });
    check(uninstall.status === 0, '卸载失败', combinedOutput(uninstall));
    check(!existsSync(prefixWin), `卸载后安装目录仍存在: ${prefixWin}`);

    console.log('[6/7] 损坏载荷应被 sha256 校验拒绝');
    const corruptedWin = path.join(tempRoot, 'corrupted.run');
    const bytes = Buffer.from(readFileSync(installerWin));
    bytes[bytes.length - 1] ^= 0xff;
    writeFileSync(corruptedWin, bytes);
    const corruptPrefixShell = toShellPath(path.join(tempRoot, 'Corrupt-Install'));
    const corrupted = runShell([
      toShellPath(corruptedWin),
      '--yes',
      '--console',
      '--no-desktop',
      '--prefix',
      corruptPrefixShell,
    ]);
    check(
      corrupted.status !== 0 && combinedOutput(corrupted).includes('校验不符'),
      '损坏安装包未被 sha256 校验拒绝',
      `${combinedOutput(corrupted)}exit=${corrupted.status}`,
    );
    check(
      !existsSync(path.join(tempRoot, 'Corrupt-Install')),
      '损坏安装包失败后仍创建了安装目录',
    );

    console.log('[7/7] 全部通过');
    console.log('PASS: 安装 / 启动与 HTTP / 升级保留 .env / 卸载 / 损坏包拒绝 / 非法前缀拒绝');
  } finally {
    await stopServer(serverProcess);
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

try {
  await main();
} catch (error) {
  console.error(`[FAIL] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
