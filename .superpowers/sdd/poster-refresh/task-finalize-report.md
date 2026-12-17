# t7 · 海报组收口任务报告（task-finalize-report）

- 任务：`t7` — 修复审查发现并完成海报组收口
- 执行：art-director（attempt 1，`attempt_id=ca310627-0abe-4338-997a-aad44a2055d6`）
- 日期：2026-12-17（Asia/Shanghai）
- 依赖：`t1` brief → `t2` assets → `t3`/`t4` 海报源码 → `t5` 渲染/QA/README → `t6` 审查（needs_revision：F1/F2）→ `t8` README F1/F2 修复 → `t9` 复审（最终 PASS，0 未解决 findings）。
- 结论：**完成 / 通过收口检查**。`review.md` 最终 verdict=PASS、未解决 findings=0；t7 复核后无需再改海报源码、素材或 README，仅新增 `final-report.md` 与 `task-finalize-report.md`，并复跑渲染确认成品逐字节一致。

## 1. t7 实际改动

| 文件 | 改动 |
|---|---|
| `.superpowers/sdd/poster-refresh/final-report.md` | 新增：最终交付清单、素材来源、10 个成品尺寸/哈希、事实口径、F1/F2 处置、验证记录、已知限制、未 commit 声明 |
| `.superpowers/sdd/poster-refresh/task-finalize-report.md` | 新增：本任务报告 |

- 没有改动 `posters/src/**`、`posters/assets/**`、`posters/README.md`、`posters/render.mjs`、产品代码/测试/配置。原因：`review.md` F1/F2 已由 `t8` 修复（仅 README:73–74 两行），`t9` 独立复审确认 resolved 并给出最终 PASS；t7 复核未发现新问题。
- 复跑 `node posters/render.mjs` 仅刷新 `posters/export/` 10 个 PNG 的 mtime，SHA-256 与 t5/t8 时完全一致（10/10）。

## 2. F1/F2 处置结果

- **F1（low）** `posters/README.md:73` 工作台素材来源计数：现为「15 张 1600×1000 QA 整页 + 2 张新采（`wb-title.png`、`wb-level-select.png`）+ 4 张 1:1 裁切件 = 21 张」；与实际 41 张素材（wb 21 / anim 13 / app 7）及 `assets-manifest.md` 一致。**已解决**。
- **F2（low）** `posters/README.md:74` 动画素材来源计数：现为「8 张 1600×1000 整页 + 3 张 `qa/t10` 1570×805 + 1 张 1024×768 + 1 张新采 `anim-series-home.png` = 13 张」；与 assets/manifest 一致。**已解决**。
- `review.md` §12 记录：t9 复审最终 **verdict=PASS**，未解决 findings=0；OBS-1…OBS-9 继续作为非阻塞已知限制/设计取舍记录（详见 `final-report.md` §6）。

## 3. 最终验证（t7 独立执行）

| 检查 | 结果 |
|---|---|
| `node posters/render.mjs` | 退出码 0；10 行 `OK`，无 `BAD`；输出 1200×1800 ×4、2400×3600 ×4、1920×1080 ×1、3840×2160 ×1 |
| export 完整性 | `posters/export/` 恰好 10 个 PNG；10/10 SHA-256 与 `qa-report.md` 中 t5 成品表完全一致（e.g. 01-1x `BCCD2C66…E000A5`，05-2x `FA7DD483…FB44E3`） |
| 逐幅目检 | `read_image` 复核 5 个 1x 成品：01 新工作台准备 + 属性条、02 新工作台运行 + 3.0s 子 Agent 等待条、03 六关能力标签 + 新关卡选择窗、04 系列主页 + E01/E03/E07 + 应用篇解码 + 7 集账本、05 新工作台 + E07 拼贴；无旧 HUD/旧文字卡/boot 画面/破图/明显裁字溢出 |
| 素材 | `posters/assets/` 41 张（wb 21 / anim 13 / app 7）；旧 9 张素材 0 存在；11 处 `<img>`（9 个不同文件）全部存在；5 处 `<link>` 均为本地 `poster.css`，无外链/脚本 |
| 旧口径扫描 | `posters/src/*.html` + `poster.css` + `README.md` 正则扫描真实命中 0；5 处字面命中为误报（4 ×「10–16 格上下文」被 `6 格上下文` 命中，1 × README:67 允许的 L1「8 步」示例） |
| README | 92 行；第 73–74 行与 t9 §12 记录一致；5 个成品链接全部存在；素材计数自洽（15+2+4=21；8+3+1+1=13；+7=41） |
| 范围/空白 | `git diff --check` 退出码 0；`git status --short -- posters` 仍为 `?? posters/`；无临时文件残留；产品代码/配置未被海报组修改（工作树中产品改动来自并行会话，见 review §10 / OBS-8） |

## 4. 最终交付快照

- 海报源码：`posters/src/poster-01-keyart.html`、`poster-02-gameplay.html`、`poster-03-missions.html`、`poster-04-animation.html`、`poster-05-hero-wide.html`、`poster.css`。
- 素材：`posters/assets/` 41 张（最新工作台 21 + 图形化动画 13 + 应用篇 7；旧 9 张已删）。
- 成品：`posters/export/` 10 个 PNG（哈希见 `final-report.md` §1.3 与 `qa-report.md`）。
- 文档：`posters/README.md`（92 行）。
- 报告：`.superpowers/sdd/poster-refresh/{brief,assets-manifest,task-design-a-report,task-design-b-report,qa-report,task-qa-report,task-readme-fix-report,review,final-report,task-finalize-report}.md`。

## 5. 已知限制 / 未决

- 产品侧 `src/ui/IntroSequence.tsx` 开场 boot 屏仍含 `8-SLOT CONTEXT`（非海报范围，海报与素材均未使用该画面；建议产品侧另行跟进）。
- review OBS-1…OBS-9（HTML 属性条重建、pin/等待条叠加、04 窗口式裁切、05 叠放遮挡、2x 轻度上采样、04 入口文案、新采集时点与并行产品改动、本地证据路径）均为非阻塞已知限制/设计取舍；无未解决 findings。
- 2x 分辨率受 1600×1000 / 1570×805 源图限制（OBS-5），如需 2x 原生锐利需另采 2x 源图。

## 6. 未 commit 声明

- t7（及海报组 t1–t9）**未执行 `git add` / `git commit` / `git push`**。
- 未修改产品源码、测试、配置、受保护文件。
- `posters/` 仍为未跟踪目录（`?? posters/`）；`.superpowers/sdd/poster-refresh/**` 为 `.gitignore` 忽略的本地报告目录。
