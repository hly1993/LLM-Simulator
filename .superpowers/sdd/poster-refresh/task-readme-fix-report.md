# t8 修复报告 — 海报 README 素材来源计数两行（review F1 / F2）

- 任务：t8（qa-verifier，attempt 1，attempt_id `b0621fa3-1444-4688-b4de-8729988a1195`）
- 日期：2026-12-17（Asia/Shanghai）
- 依据：`.superpowers/sdd/poster-refresh/review.md` §7 / §8 的 F1、F2（均为 low，仅 `posters/README.md` 第 73–74 行来源归属计数）
- 范围：只改 `posters/README.md` 两行；未改其它 README 内容、HTML / CSS / assets / render.mjs / 产品代码；未 commit / push
- 结论：**完成**。F1 / F2 已修正，计数与 `assets-manifest.md`（15 + 2 + 4 = 21；8 + 3 + 1 + 1 = 13）及实际 `posters/assets/` 41 张一致；`node posters/render.mjs` 重跑 10 行 `OK`、退出码 0、export 内容哈希不变；`git diff --check` 退出码 0；README 无行尾空白 / CRLF，旧文案扫描 0 命中，5 个 export 链接仍存在。

## 1. 修改行（前后对照）

### F1 — `posters/README.md` 第 73 行（工作台素材来源计数）

- 修改前：
  > `- 聊天中心 Agent 工作台 21 张：17 张 1600×1000 整页截图来自 \`.superpowers/sdd/agent-workbench/qa/\`，另有 4 张 1:1 裁切件（属性条 / 工具区 / 5 动作页签 / 结算区块，供二次排版，未被最终 5 幅引用）；其中 \`wb-title.png\`、\`wb-level-select.png\` 为 2026-12-17 用当前工作树新采集的 1600×1000 截图。`
- 修改后：
  > `- 聊天中心 Agent 工作台 21 张：15 张 1600×1000 整页截图来自 \`.superpowers/sdd/agent-workbench/qa/\`，另 2 张（\`wb-title.png\`、\`wb-level-select.png\`）为 2026-12-17 用当前工作树新采集的 1600×1000 截图，另有 4 张 1:1 裁切件（属性条 / 工具区 / 5 动作页签 / 结算区块，供二次排版，未被最终 5 幅引用）；15 + 2 + 4 = 21 张。`
- 修正点：QA 来源 17 → 15；2 张新采（`wb-title.png`、`wb-level-select.png`）单列；保留 4 张裁切件；补 `15 + 2 + 4 = 21 张` 自洽算式。

### F2 — `posters/README.md` 第 74 行（动画素材来源计数）

- 修改前：
  > `- 图形化机制动画 13 张：来自 \`.superpowers/sdd/graphical-animation-redesign/qa/\`——9 张 1600×1000 整页、3 张 \`qa/t10/\` 修复后的 1570×805 画布帧（E03 与 E07 ×2）、1 张 1024×768 小窗；\`anim-series-home.png\` 为 2026-12-17 新采集的 1600×1000 系列主页。`
- 修改后：
  > `- 图形化机制动画 13 张：来自 \`.superpowers/sdd/graphical-animation-redesign/qa/\`——8 张 1600×1000 整页、3 张 \`qa/t10/\` 修复后的 1570×805 画布帧（E03 与 E07 ×2）、1 张 1024×768 小窗；另有 \`anim-series-home.png\` 为 2026-12-17 新采集的 1600×1000 系列主页；8 + 3 + 1 + 1 = 13 张。`
- 修正点：QA 1600×1000 整页 9 → 8（剔除新采集的 `anim-series-home.png`）；新采集单列；补 `8 + 3 + 1 + 1 = 13 张` 自洽算式。

> 仅这两行变更；README 行数仍为 92，其余内容未改。

## 2. 计数核对（实际文件 + 清单）

方法与结果（Node 临时脚本，已清理）：

- `posters/assets/` 实际：总数 **41** = `wb-*` 21 + `anim-*`（非 `anim-app-*`）13 + `anim-app-*` 7。
- 工作台 21：尺寸分布 `1600×1000` 17 张 + 4 张裁切件（`1600×74`、`900×112`、`364×818`、`872×258` 各 1）；17 张中 2 张新采（`wb-title.png`、`wb-level-select.png`），其余 **15** 张为 QA 来源 → 15 + 2 + 4 = 21。`assets-manifest.md` §3 行数 21：`QA 复制` 15 行、`**新采集**` 2 行、`裁切` 4 行。
- 动画 13：尺寸分布 `1600×1000` 9 张（其中 1 张为新采 `anim-series-home.png`，QA 来源 **8** 张）+ `1570×805` 3 张（t10：`anim-e03-transformer.png`、`anim-e07-kvcache.png`、`anim-e07-recompute.png`）+ `1024×768` 1 张（`anim-series-1024.png`）→ 8 + 3 + 1 + 1 = 13。`assets-manifest.md` §4 行数 13：t10 3 行、`**新采集**` 1 行（其余 9 行 = 8 张 QA 整页 + 1 张 1024×768）。
- 应用篇 7：全部 `1600×1000`、QA 来源（README 原句不变）。
- 自洽断言：`wbQaFull(15) + 2 + crops(4) === 21` 为 true；`animQaFull(8) + t10(3) + 1024(1) + fresh(1) === 13` 为 true。

## 3. 验证结果

| 检查 | 命令 / 方法 | 结果 |
|---|---|---|
| 复跑渲染 | `node posters/render.mjs`（Chromium 1243，file://） | **退出码 0；10 行 `OK`、0 行 `BAD`/`FAILED`**：01–04 `1200×1800` / `2400×3600`，05 `1920×1080` / `3840×2160` |
| export 内容未被改动 | 渲染前后 SHA-256 对比（备份于系统临时目录，已清理） | 10/10 哈希完全一致（仅文件 mtime 因重跑更新），`export/` 仍恰好 10 个 PNG |
| tracked diff 空白检查 | `git diff --check` | 退出码 0、无输出（`posters/` 为未跟踪目录；另对 README 做行尾空白 / CRLF 检查：0 处行尾空白、无 CR） |
| 旧文案回归 | README 正则扫描（与 t5 同模式集） | 0 命中 |
| 链接 | README `](export/...)` 5 个链接 | 5/5 存在 |
| 清单一致 | 实际 assets 计数 / `assets-manifest.md` §3–§4 行计数 | 41 = 21 + 13 + 7；来源归属与修改后 README 一致 |
| 范围 | `git status --short -- posters` | 仍为 `?? posters/`；未 `git add/commit/push`；未改 HTML/CSS/assets/render.mjs/产品代码/export 内容 |

## 4. 改动文件

- `posters/README.md`（仅第 73、74 行）
- `.superpowers/sdd/poster-refresh/task-readme-fix-report.md`（本报告）

> 说明：按要求复跑 `node posters/render.mjs` 会重写 `posters/export/` 的 10 个文件；本次前后 SHA-256 完全一致，属确定性重渲染，export 内容无变化。临时计数脚本与备份目录均已清理，未落入项目。
