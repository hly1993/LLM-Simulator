import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 本地 LLM 服务（server/index.ts）默认 127.0.0.1:8787。
// 允许用 LLM_SERVER_URL / PORT 覆盖，其它一律走默认值（客户端始终 fetch('/api/*')）。
const apiTarget =
  process.env.LLM_SERVER_URL ?? `http://127.0.0.1:${process.env.PORT ?? '8787'}`;

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    // 单 chunk 应用不需要 modulepreload polyfill（它会注入一段 fetch 调用）。
    // 规格 AC-G-03 要求产物里不出现 fetch(，这里主动关掉。
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        // 把 React 与关卡/引擎数据拆成独立缓存块，避免单 chunk 超过 500KB 警告。
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (
            id.includes('/src/engine/') ||
            id.includes('/src/levels/') ||
            id.includes('/src/features/player-profile/')
          ) {
            return 'game-core';
          }
          return undefined;
        },
      },
    },
  },
});
