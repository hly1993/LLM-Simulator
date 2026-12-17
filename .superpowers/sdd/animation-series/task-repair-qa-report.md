# t17 任务报告：修复 F-03/F-04 并重跑全量门禁与浏览器 QA

- 任务：t17 [work] 修复 F-03/F-04 并重跑全量门禁与浏览器 QA
- 执行成员：qa-verifier（验证与文档）
- 尝试：attempt 1，attempt_id `343ad832-81e7-4b14-8153-d8eec41135e2`
- 日期：2026-12-16
- 依赖：t14（F-01/F-02 修复）、t15（规格修订/E05 表述）、t16（F-05/F-06 修复 + E05 同步）均已完成；t4 QA/文档为初验基线。
- 结论：**完成 / PASS**。F-03 断言已收紧；F-04 文档已修正；全量门禁全绿；Edge headless + CDP 浏览器 QA **231/231** 通过（0 console error/异常/远程请求）；F-01/F-02/F-05/F-06 与 E05 新表述复验通过；未改产品代码；未 commit/push。

## 1. 完成内容

### 1.1 F-03：QA 脚本断言收紧（`.superpowers/sdd/animation-series/qa-tools/qa-series.mjs`）

- 新增 `inViewport(rect, innerW, innerH)`：控件在视口内必须同时满足 `x >= 0`、`y >= 0`、`right <= innerW + 1`、`bottom <= innerH + 1`（旧断言只查部分横向/纵向边界，构成假通过）。
- 新增 `seriesFirstScreen(s)`：系列主页 1600×1000（编辑器关闭）断言 `scrollH <= innerH + 1`、`scrollW <= innerW + 1`、`scrollY === 0`，并逐项断言返回按钮、进度、搜索框、7 集目录、应用篇入口、详情头、播放器根节点、画布、字幕条、分幕 tab、播放控件、页脚均在视口内。应用场景：默认概念态、默认推荐态、应用篇初始态、应用篇自定义应用后（编辑器关闭）。
- 新增 `modalInitialFit(m)`：浮层初始打开态（**不做 `scrollTop = 0` 掩盖**）断言 `scrollTop === 0`、`modalScroll.scrollH <= clientH + 1`、`modalScroll.scrollW <= clientW + 1`，并逐项断言 dialog、标题、当前集、关闭按钮、搜索框、7 个剧集 chips、应用篇 chip、预设（应用篇）、播放按钮均在视口内。
- 覆盖点：自动推荐逐集解锁 7 次（`auto[1..7]`）、手动打开、7 集逐一切换后、应用篇切换/预设切换、quickMode 手动打开、reduced 自动浮层、1024×768 自动浮层概念态与应用篇；并断言概念播放器内无 `main`（F-06）。
- 删除旧的 `scrollTop = 0` 掩盖逻辑与两条过时/宽松断言（`浮层初始可见性仅查横向`、`dialog 允许内部纵向滚动（内容高于可视区）`）；将 `modal1024` 检查替换为初始态四边在视口内 + 无内部滚动 + 焦点 `.llm-anim__play`。
- 新增浏览器内 E05 新表述复核（切到 `positional-encoding` 的 takeaway 摘要包含 `正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法`）。
- 新增静态检查：`conceptRenderer.ts` 含 `fitLine`；`ConceptEpisodePlayer.tsx` 无 `<main` 标签且保留 `llm-anim__main` 类；E05 新 bullet 存在、旧表述不存在。
- 其它「主要控件在视口内」检查同步收紧：系列页/应用篇/推荐页首屏、自动/手动/切集/应用篇/预设/quickMode/reduced 浮层、1024 概念/应用篇浮层。
- 顺带修复一处 QA 测试自身时序抖动（搜索框键盘隔离用例）：先在 takeaway 幕暂停再聚焦搜索框按 `R`/`→`，避免播放自然结束导致 `playing` 变化干扰断言（产品行为未变；场景与播放状态均验证不被键盘控制）。
- 截图脚本清理并更新：旧 `02-series-player-1600x1000.png` → `02-series-takeaway-1600x1000.png`；旧 `34-modal-auto-1024x768-bottom.png` → `34-modal-app-1024x768.png`；其余截图按修复后布局重新生成（共 39 张）。

### 1.2 F-04：README 快速模式/reduced 表述修正

- `README.md` 概念短片播放器条目：改为「系统 `prefers-reduced-motion: reduce` 或存档 `prefs.reduceMotion` 开启时，系列主页与播放器初始为终态静帧……；游戏内浮层/关卡内还会把 `quickMode` 视为减弱动态」。
- `README.md` 浮层减弱动态条目：改为「系列主页只跟随系统 `prefers-reduced-motion` 或存档 `prefs.reduceMotion`（快速模式不影响系列主页）；游戏内浮层/关卡内跟随 `reduceMotionEffective`（系统偏好 / 存档 `prefs.reduceMotion` / `quickMode` 任一为真）」。
- `README.md` 玩法「快速模式」条目补充：快速模式会让游戏内系列浮层/关卡内按减弱动态呈现，系列主页本身不受快速模式影响。
- `README.md` 已知限制中的布局描述更新为修复后实测口径（删除旧「浮层需向上滚动」限制；1600×1000 系列主页编辑器关闭与浮层初始一屏完整可见/无内部滚动；1024×768 浮层初始完整可见、系列主页允许纵向滚动）。
- `standalone/README.md` 经核对：仅说明 `quickMode` 跳过自动推荐且不写已看，未夸大快速模式对系列主页 reduced 的生效范围，本轮无需修改。

### 1.3 全量门禁重跑（日志在 `.superpowers/sdd/animation-series/qa/`）

| 命令 | 结果 | 退出码 | 日志 |
|---|---|---|---|
| 修复定向测试（conceptRenderer / E05 / conceptEpisodePlayer / llmAnimationScreen / GameAnimationModal） | 5 文件 / 72 测试通过 | 0 | `gate-repair-targeted.log` |
| `npm run test:client -- --reporter=dot` | 97 文件 / 836 测试通过 | 0 | `gate-test-client.log` |
| `npm run test:server -- --reporter=dot` | 18 文件 / 180 测试通过 | 0 | `gate-test-server.log` |
| `npm test` | client + server 全部通过 | 0 | `gate-npm-test.log` |
| `npm run typecheck` | client + server 双 project 通过 | 0 | `gate-typecheck.log` |
| `npm run build` | 构建成功（仅既有 chunk > 500 kB 提示） | 0 | `gate-build.log` |
| `git diff --check` | 无输出 | 0 | `gate-diff-check.log` |

### 1.4 浏览器 QA 重跑（Edge headless + CDP，Vite dev 127.0.0.1:5173，结束已停止）

- 结果：`qa-results.json` → **231 / 231 通过，verdict=pass**（初验 198 项；复验新增 33 项 F-01/F-02/F-03/F-05/F-06/E05 相关断言）；0 console error、0 未捕获异常、0 远程请求、0 console warning；`/favicon.ico` 404 仍作为既有开发服务器资源噪声单列记录（非 console error / 非远程请求）。
- F-01 实测：系列主页默认概念态/推荐态/应用篇（编辑器关闭）/自定义应用后 1600×1000 均 `scrollH=1000`、`scrollW=1600`、`scrollY=0`；播放控件 bottom 909（概念）/924（应用），页脚 bottom 932/946；所有关键区域/控件在视口内（截图 `01`、`02`、`05`、`06`、`08`）。
- F-02 实测（初始态未滚动）：1600×1000 浮层 dialog y90–910、`scrollTop=0`、`scrollH=clientH=819`，close 101–135、search 146–174、7 chips 178–210、app 214–240、play 852–880；1024×768 dialog y76–692、`scrollTop=0`、`scrollH=615=clientH=615`，close 87–121、search 132–160、7 chips 164–232、app 203–229、play 634–662；概念/应用篇/切集 7 集/预设/reduced/quickMode 均无内部滚动且控件在视口内，焦点在 `.llm-anim__play`（截图 `09-*`、`15`–`19`、`33`、`34`）。
- F-05/F-06/E05 复核：
  - F-05：定向测试（`conceptRenderer.test.ts` 长文本夹具 + 固定 7 集不截断）通过；静态扫描 `fitLine` 存在；7 集浏览器渲染/摘要正常。
  - F-06：静态扫描 `ConceptEpisodePlayer.tsx` 无 `<main` 标签；浏览器系列页/推荐页 `main` 数 = 1、概念播放器内 `main` 数 = 0（系列页、浮层、1024 均校验）。
  - E05：静态扫描新 bullet 存在且旧表述不存在；浏览器 modal-ep5 takeaway 摘要包含新表述；单集测试通过。
- 既有场景全部回归通过：系列页 7 集锁定/解锁/已看/进度/搜索、应用篇预设/编辑/上传、7 集播放与 reduced、自动推荐逐集解锁（0–6 关）、无推荐不弹、旧键只映射应用篇、已结算存档、MISSION BRIEF 排队、手动入口/焦点/草稿、quickMode、重置存档、浮层搜索/切换/关闭/已看、关卡选择入口、1600×1000 与 1024×768 无横向溢出。
- 服务器与浏览器已停止（端口 5173 关闭）；`qa-report.md` 已更新（删除旧滚动限制描述，加入 F-01..F-06 复验结论、实测数据、新的截图清单）。

## 2. 证据路径

- QA 结果与日志：`.superpowers/sdd/animation-series/qa/qa-results.json`、`qa/qa-run.log`、`qa/vite-dev.log`、`qa/gate-repair-targeted.log`、`qa/gate-test-client.log`、`qa/gate-test-server.log`、`qa/gate-npm-test.log`、`qa/gate-typecheck.log`、`qa/gate-build.log`、`qa/gate-diff-check.log`
- 截图（39 张）：`.superpowers/sdd/animation-series/qa/*.png`（含 `02-series-takeaway-1600x1000.png`、`34-modal-app-1024x768.png`）
- QA 工具：`.superpowers/sdd/animation-series/qa-tools/qa-series.mjs`、`qa-tools/make-settled-fixture.ts`
- 报告：`.superpowers/sdd/animation-series/qa-report.md`、本文件、上游 `task-repair-ui-report.md` / `task-repair-spec-report.md` / `task-repair-engine-report.md`、`review.md`

## 3. 改动文件（仅文档/QA 产物）

- 修改：`README.md`（F-04 修正 + 布局限制更新）、`.superpowers/sdd/animation-series/qa-tools/qa-series.mjs`（F-03 断言收紧 + F-01/F-02/F-05/F-06/E05 复验）、`.superpowers/sdd/animation-series/qa-report.md`
- 更新/新增：`.superpowers/sdd/animation-series/qa/`（`qa-results.json`、`qa-run.log`、`vite-dev.log`、`gate-*.log`、39 张截图、夹具）、`.superpowers/sdd/animation-series/task-repair-qa-report.md`
- 未修改产品源码/测试/配置/受保护文件；`standalone/README.md` 经核对无需修改；未 commit/push。

## 4. 限制与交接

- 非阻塞观察：`/favicon.ico` 404 仍存在（既有入口未声明 favicon，Vite dev 默认请求，非 console error / 非远程请求）；浏览器 QA 未逐一执行今日挑战/沙盒/专家/短训的非持久化状态保持（由 `tests/ui/gameAnimationOverlay.test.tsx` 覆盖）；应用篇「恢复当前演示图片」按钮由 `tests/ui/llmAnimationScreen.test.tsx` 覆盖；1024×768 系列主页按规格允许纵向滚动（浮层初始完整可见）。
- 交接 t5（复审）：F-01/F-02/F-03/F-04/F-05/F-06 均已复验闭环，可基于最新 `qa-report.md`、`qa-results.json`（231/231）与截图复审。
- 交接 t6（收口）：全量门禁全绿（`npm test`、`npm run typecheck`、`npm run build`、`git diff --check`）；收口报告可引用本次复验的数据与日志；最终收口报告请继续保持文档/报告无未决标记。
