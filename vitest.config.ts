import { defineConfig } from 'vitest/config';

// 客户端测试：jsdom。tests/server/** 由 vitest.server.config.ts 单独跑（规格 §15.3）。
export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['tests/server/**', 'node_modules/**', 'dist/**'],
    css: false,
  },
});
