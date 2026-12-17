# Task t8 Report — 全量门禁、逐集真实浏览器 QA 与 README 更新

- Task: `t8`（qa-verifier / attempt 1，`attempt_id=a2903ac4-9237-49f6-8883-a44230456335`）
- 状态：**completed（PASS）**
- 结论：最终门禁全绿；真实浏览器 QA **128/128 项通过**（总览页 43 + 游戏内 85），89 张拍摄截图 + 11 张目检拼图；逐集目检 7 集均为机制示意图主体、无大段文字主体；应用篇动态编辑/上传/预设/动态时长回归通过；`file://` 总览页 9 播放器全部可播停、无外链/无网络/0 控制台错误；README 与 standalone README 已更新且无未决标记。
- 范围遵守：只改文档与 QA 产物；未改产品代码/测试；未 commit/push；未改受保护文件；未新增依赖。

## 1. 修改/新增文件（均在 t8 归属范围）

- 文档：`README.md`（动画章节：7 集 5–6 镜/45–60 秒机制示意图、时长/幕数表、逐集场景表说明、应用篇图形化与动态时长、播放器 5–6 分幕、`mechanism/` 与 `mechanism/episodes/<id>.ts`、总览页 9 播放器与重建命令、应用篇 `appGraphRenderer/*` 说明、已知限制时长、spec/plan/SDD 证据引用）、`standalone/README.md`（顶部总览页说明更新为 45–60 秒/5–6 镜机制动画；新增「图形化动画重做」条目；12.2 落地文件/数据与绘制更新；附录 A 新证据条目；旧系列条目保留并标注历史版本）。未删除既有历史记录。
- QA 产物（`.superpowers/` 已被 `.gitignore:35` 忽略，不进入 git 状态）：
  - `.superpowers/sdd/graphical-animation-redesign/qa-report.md`（本任务详报）
  - `.superpowers/sdd/graphical-animation-redesign/task-qa-report.md`（本文件）
  - `.superpowers/sdd/graphical-animation-redesign/qa/**`：`qa-results.json`、`qa-overview-results.json`、`qa-game-results.json`、门禁日志（`gate-*.log`、`overview-rebuild.log`、`static-audit.txt`）、运行日志、89 张截图、11 张拼图
  - `.superpowers/sdd/graphical-animation-redesign/qa-tools/**`：`_cdp.mjs`、`qa-overview.mjs`、`qa-game.mjs`、`merge-results.mjs`、`make-contact-sheets.ps1`、`fixtures/`
- 未改：`src/**`、`tests/**`、`server/**`、`shared/**`、`package*.json`、配置文件、`standalone/llm-process-animation.html`、既有 spec/plan、`posters/`。`standalone/all-animations.html` 已用构建脚本重建校验，重建前后哈希一致（`3D2DBC08…F6674`），内容未变化。

## 2. 命令与门禁结果

| # | 命令 | 退出码 | 结果/证据 |
|---|---|---|---|
| 1 | `npm run test:client -- --reporter=dot` | 0 | Test Files 118 passed / Tests 1264 passed（`qa/gate-test-client.log`） |
| 2 | `npm run test:server` | 0 | Test Files 18 passed / Tests 180 passed（`qa/gate-test-server.log`） |
| 3 | `npm run typecheck` | 0 | client + server 两个 tsconfig 通过（`qa/gate-typecheck.log`） |
| 4 | `TEMP/TMP=<repo>/.tmp-build` + `npm run build` | 0 | `dist/index.html 0.68 kB`、CSS 104.29 kB、JS 782.30 kB；✓ built in 1.73s（`qa/gate-build.log`）；`.tmp-build` 已清理 |
| 5 | `git diff --check` | 0 | 无输出（`qa/gate-diff-check.log` 空） |
| 6 | `node scripts/build-all-animations.mjs` | 0 | 414.2 KiB / 424,140 bytes；BEFORE=AFTER=`3D2DBC089E10F4FAEF1E5D766C73C22CE2DDD56D963A8ACF6EDA9FE8831F6674`；`SAME=True`（`qa/overview-rebuild.log`） |
| 7 | 静态审计：`git diff --name-only HEAD -- package.json package-lock.json standalone/llm-process-animation.html <既有 spec/plan>` | 0 | 输出为空；package.json diff 为空（无新依赖）（`qa/static-audit.txt`） |
| 8 | `node .superpowers/sdd/graphical-animation-redesign/qa-tools/qa-overview.mjs` | 0 | 43 checks passed / 0 failed；9 张截图（`qa/qa-overview-run.log`、`qa/qa-overview-results.json`） |
| 9 | `node .superpowers/sdd/graphical-animation-redesign/qa-tools/qa-game.mjs`（Vite dev `127.0.0.1:5197`） | 0 | 85 checks passed / 0 failed；80 张截图（`qa/qa-game-run.log`、`qa/qa-game-results.json`） |
| 10 | `pwsh -File .../make-contact-sheets.ps1` | 0 | 11 张拼图 `qa/contact-*.png`（逐集 7 + 应用 2 + 1024 布局 1 + 外壳 1） |
| 11 | `node .../merge-results.mjs` | 0 | `qa/qa-results.json`：checks=128 passed=128 failed=0 screenshots=89 contactSheets=11 |

## 3. 验收结果对照

| 验收要点 | 结果 | 证据 |
|---|---|---|
| 门禁全绿证据齐全 | 通过 | 上表 1–6；`qa/gate-*.log`、`qa/overview-rebuild.log`、`qa/static-audit.txt` |
| 全部动画总览页 `file://` 9 播放器全部播放/暂停、无外链/无网络、0 console error | 通过 | 43/43 检查：9 挂载、默认暂停、全部播放/暂停、9 个逐个播放/暂停、键盘隔离、reduced、卡片时长/幕数、1024 无溢出；0 http 请求/0 异常/0 console error |
| 逐集真实浏览器关键帧 + 机制图形主体 + 无大段文字主体 + 45–60s + 新场景数 | 通过 | 7 集 54 帧（early/mid/end）+ 7 张 `contact-ep*.png` 目检；时长 53/53/53/47/46/52/54s、6/6/6/5/5/6/6 幕；每幕场景 id/标题/计数/字幕变化/像素非空/帧间哈希不同/末幕重播态均通过 |
| 字幕/分幕/速度/键盘/reduced | 通过 | 系列页 & 浮层：aria-live、字幕起始≠55%、→/←/Space/R、速度 1→1.5→2→0.5→1、系统 reduce 与存档 reduceMotion 初始静帧 + 「播放动效」opt-in；总览页键盘隔离与 reduced |
| 应用篇动态编辑/上传/预设 | 通过 | 预设月夜灯塔/橘猫；编辑器初态与 5 类校验错误；非图片/5MB 拒绝；合法 PNG 预览与 12 字截断名 `qa-upload-de`；恢复当前图片；自定义 7 token（99.25s / decode 15.3s / 共 7 步 / KV 150→192）；单 token（88.75s / decode 4.8s / 共 1 步 / KV 132→138）；取消/预设恢复/键盘/1024 布局 |
| 游戏内自动/手动浮层 | 通过 | 自动推荐 ep1、切集/应用篇/预设、搜索隔离、焦点 `.llm-anim__play`、关闭按当前展示写已看（应用篇只写旧键 / 概念写按集键）、Esc 关闭归还焦点、草稿保留、reduced、1024 |
| 0 console error/异常/外部请求 | 通过 | 总览 0/0/0；游戏 0/0/0；游戏 `Log error`/失败响应仅 Vite dev `/favicon.ico` 404（README 已知限制，精确过滤后 0） |
| README.md 与 standalone/README.md 更新准确、无未决标记 | 通过 | 见 §1；未决标记关键词扫描无命中；`git diff -- 两 README` 已复核；历史段落保留并标注版本 |

## 4. 发现与观察

- **阻断问题：无**。所有 128 项浏览器检查通过，门禁全绿。
- **范围外观察（非本轮回归，不阻断）**：`GameScreen` 从准备阶段进入 `PlayingGame` 会重挂载 `Workbench`，因此准备阶段关闭自动浮层后点击「开始任务」会按「下一集已解锁未看」再次自动弹出浮层（本次为第 1 集注意力，焦点在播放按钮，关闭正常写按集键）。该行为位于既有 `Workbench/GameScreen` 阶段切换（本轮未改这两个文件），t8 不改产品代码；已在 `qa-results.json` → `keyStates.secondAutoAfterStart` 与 `qa-report.md` §6 记录，建议后续如需「每次进入关卡只弹一次」另立任务处理。QA 已按正确流程验证进行阶段的浮层/手动重开/焦点归还/草稿保留全部正常。
- **已知开发服务器噪声**：Vite dev `/favicon.ico` 404（README 已知限制）；非 console error、非外部请求。
- **覆盖限制**：仅 Edge headless（Chromium）；未做 1 倍速全程人工实时观看（以 2x 真实播放采样 + 逐幕帧/拼图目检验证）；应用篇按契约不压入 45–60 秒。
- `posters/` 未跟踪目录在任务开始前已存在，未改动。

## 5. 清理与交付状态

- 已停止 Vite dev server（`http://127.0.0.1:5197/` 已不可达），无残留 Edge/CDP 进程；Edge 临时用户目录已由脚本清理；`.tmp-build` 已删除。
- 未 commit/push（工作树保留 t2–t7 预期改动与本任务 README 更新及 QA 产物）。
