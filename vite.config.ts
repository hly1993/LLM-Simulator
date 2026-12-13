import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // 单 chunk 应用不需要 modulepreload polyfill（它会注入一段 fetch 调用）。
    // 规格 AC-G-03 要求产物里不出现 fetch(，这里主动关掉。
    modulePreload: { polyfill: false },
  },
});
