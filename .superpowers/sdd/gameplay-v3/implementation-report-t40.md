# t40 修复报告：关闭 F-39-01（L6 路径严格支配）

- 任务背景：t39 唯一 blocker F-39-01；只动 L6/design/tests，不回退 L2/L5/L1/L3/L4/沙盒。
- 结论：old-new 与 new-old 均保留，新增 **L6-O12（先旧版后现行）**；old-new 获得 unique optional，new-old 保留 unique **L6-O11**，二者同资源/同分但可区分，**无严格支配**。

## 改动

`src/levels/level6-knowledge.ts`
- 新增 optional `L6-O12`：
  `toolSequence [view_chunk policy-old, view_chunk policy-v2]`。
- old-new：O10 true / O11 false / **O12 true**；
- new-old：O10 true / **O11 true** / O12 false；
- narrow：O10/O11/O12 全 false，O7 失败。

`tests/levels/level6.test.ts`
- old-new 断言 O11=false、O12=true；
- new-old 断言 O11=true、O12=false；
- 两条路径均 3★ / attention2 / O9+O9b；narrow 仍失败。

`design.md §12`
- 更新 L6 口径：不再声称 old-new 被支配；两条路径各拿 unique optional，均 5 步/350/attention2/3★/90。
- O8 删除口径保持（t38）。

## 证据

```text
npm test        client 67 files / 459 tests; server 16 / 141; exit 0
npm run typecheck  exit 0
npm run build      exit 0; js 393.91 kB / css 69.73 kB
probe-t36-fixed:
  L6-old-new 5/350/70%/attention2/3★/90 O10+O12
  L6-new-old 5/350/70%/attention2/3★/90 O10+O11
  L6-narrow failed O7
probe-t37-dominance:
  "L6 old==new": false
  "L6 one-view failed": true
  L2 wait>rework=false; L5 notify>publish=false; L1/L3 按 design §12 接受
```

报告：本文件、`logs/t40-*.log`。未改 server/shared/deploy/public/package/vite/tsconfig。
