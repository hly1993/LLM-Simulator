import { defineConfig } from 'vitest/config';

// 服务端测试：Node 环境，不做 DOM 初始化，不加载客户端 setup。
// 全部 provider 调用注入假 fetch —— 测试不得发起真实外网请求（规格 §16.4）。
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/server/**/*.test.ts'],
    css: false,
    testTimeout: 10000,
  },
});
