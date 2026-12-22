#!/usr/bin/env node
/**
 * 并发启动客户端（Vite）与本地 LLM 服务（server/index.ts）。
 * 规格 §15.3：不引入 concurrently；stdio 直接继承；SIGINT 一起退出。
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const children = new Set();
let shuttingDown = false;

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  process.exitCode = code;
  // 给子进程一点收尾时间，之后强制退出，避免 Ctrl+C 卡住终端。
  setTimeout(() => process.exit(code), 300).unref();
}

function start(name, args) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  children.add(child);
  child.on('error', (error) => {
    console.error(`[dev] ${name} 启动失败：${error.message}`);
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    children.delete(child);
    if (shuttingDown) return;
    if (signal) {
      console.error(`[dev] ${name} 被信号 ${signal} 结束`);
      shutdown(1);
      return;
    }
    if (code !== 0) {
      console.error(`[dev] ${name} 退出码 ${code}`);
      shutdown(code ?? 1);
      return;
    }
    // 任一子进程正常退出（例如 server 收到 SIGTERM 干净退出）也结束另一个，避免留下孤儿进程。
    shutdown(0);
  });
  return child;
}

const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
if (!existsSync(viteBin)) {
  console.error('[dev] 找不到 vite，请先运行 npm install');
  process.exit(1);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('[dev] 启动客户端（Vite）与 LLM 服务（127.0.0.1:8787）…');
start('server', ['--watch', '--import', 'tsx', 'server/index.ts']);
start('client', [viteBin]);
