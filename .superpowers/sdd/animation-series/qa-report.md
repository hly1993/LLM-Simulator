# LLM 基础概念短片系列 · QA 报告（t4 初验 + t17 修复后复验）

- 日期：2026-12-16
- 角色：qa-verifier（t4 / 验证与文档；t17 / 修复 F-03/F-04 并重跑门禁与浏览器 QA）
- 依据：`docs/superpowers/specs/2026-12-16-animation-series-design.md`（AC-SER-01..14、AC-EP-01..07、AC-EP-ISO）、`docs/superpowers/plans/2026-12-16-animation-series.md` Task 18、独立审查 `.superpowers/sdd/animation-series/review.md`（F-01..F-06）与 t17 任务要求
- 结论：**PASS** —— 全量门禁全绿；收紧断言后的真实浏览器 QA **231 / 231** 检查通过（0 console error、0 未捕获异常、0 远程请求）；审查 F-01/F-02/F-03/F-04/F-05/F-06 均已复验闭环；未改产品代码；未 commit/push。

> 本报告已按 t17 复验结果更新：删除初验中「浮层标题/搜索/关闭需向上滚动」的旧限制描述（F-02 已由 t14 修复），更新门禁测试数、浏览器检查数、截图清单与 F-01..F-06 复验结论。

---

## 1. 前置核对（7 集最终内容、修复同步与静态约束）

- 7 个剧集文件 `src/features/animation-series/episodes/{attention,self-attention,transformer,tokens-embeddings,positional-encoding,ffn-residual-layernorm,kv-cache-generation}.ts` 均存在，默认导出 `SeriesEpisode`，为纯数据字面量；静态扫描确认 7 集均为最终固定内容、无未完成的临时文案、无 `Math.random`/`Date.now`/`new Date(`/`localStorage`/`fetch(` 等调用；`episodes/index.ts` 按固定顺序注册 7 集；`duration: 30`、`order: 1..7`。
- E05 精确表述已由 t16 同步：`positional-encoding.ts` 的 `takeaway.bullets[2]` 为 `正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法`（旧表述 `正弦/可学习/RoPE 都是常见做法` 静态扫描 0 命中；单集测试与浏览器摘要复核通过）。
- F-05 选项② 修复已落地（t16）：`conceptRenderer.ts` 含单行安全区 `[80,1520]` 适配 `fitLine`（超宽逐级缩小字号，最小字号仍超宽按宽度截断并加 `…`）；长文本夹具与固定 7 集不截断由 `tests/features/conceptRenderer.test.ts` 覆盖。
- F-06 修复已落地（t16）：`ConceptEpisodePlayer.tsx` 内层 `.llm-anim__main` 为 `<div>`，静态扫描无 `<main` 标签；旧 `LlmProcessAnimation`（受保护）未改。
- 7 个单集测试 `tests/features/animationSeriesEpisodes/<id>.test.ts` 均存在（t7–t13 交付，E05 测试已随 t16 同步）。
- 静态约定检查（详见 `qa/qa-results.json` → `meta.states.static`）：`src/styles/llm-animation.css` 禁用特性 0 命中（`color-mix(`、`:has(`、`@container`、`oklch(`、`light-dark(` 均为 0）；新样式选择器均在 `.llm-anim` 作用域；`animation-series/**` 无随机/墙钟/网络/存储；无新增依赖、未改存档 schema。

## 2. 全量门禁（t17 复验，最终工作树）

| 命令 | 结果 | 退出码 | 日志 |
|---|---|---|---|
| 修复定向测试：`npx vitest run tests/features/conceptRenderer.test.ts tests/features/animationSeriesEpisodes/positional-encoding.test.ts tests/ui/conceptEpisodePlayer.test.tsx tests/ui/llmAnimationScreen.test.tsx tests/ui/GameAnimationModal.test.tsx --reporter=dot` | 5 文件 / 72 测试通过（覆盖 F-05 长文本夹具与 7 集不截断、F-06 单一 main、E05 新文案、F-01/F-02 布局结构与 CSS 规则） | 0 | `qa/gate-repair-targeted.log` |
| `npm run test:client -- --reporter=dot` | 97 文件 / 836 测试通过 | 0 | `qa/gate-test-client.log` |
| `npm run test:server -- --reporter=dot` | 18 文件 / 180 测试通过 | 0 | `qa/gate-test-server.log` |
| `npm test`（组合 client + server） | 97 文件 / 836 + 18 文件 / 180 全部通过 | 0 | `qa/gate-npm-test.log` |
| `npm run typecheck`（client + server 双 project） | 通过，无类型错误 | 0 | `qa/gate-typecheck.log` |
| `npm run build`（`tsc --noEmit && vite build`） | 构建成功；仅有既有「chunk > 500 kB」提示（非错误） | 0 | `qa/gate-build.log` |
| `git diff --check` | 无输出（无空白错误） | 0 | `qa/gate-diff-check.log` |

> 说明：`test:client` 中既有 React `act(...)` 提示为测试输出噪声，不影响通过（97 文件 / 836 测试全部通过）。

## 3. 真实浏览器 QA（t17 复验，Edge headless + CDP）

### 3.1 环境与方式

- 启动：`npm run dev:client -- --host 127.0.0.1 --port 5173`（Vite 6.4.6，`http://127.0.0.1:5173/`）；QA 完成后已停止，端口 5173 已关闭。
- 浏览器：本机 Microsoft Edge headless（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`），`--headless=new` + `--remote-debugging-port`（临时 9431），通过原始 CDP（Node WebSocket）驱动真实鼠标点击、键盘事件、滚动、视口与媒体查询模拟、文件上传（`DOM.setFileInputFiles`）。
- 自动化脚本：`.superpowers/sdd/animation-series/qa-tools/qa-series.mjs`（不进入产品源码）；已结算存档夹具生成脚本：`.superpowers/sdd/animation-series/qa-tools/make-settled-fixture.ts`。
- 输出：`qa/qa-results.json`（检查清单、状态快照、错误统计）、`qa/qa-run.log`、`qa/vite-dev.log`、39 张 PNG 截图、`qa/settled-run-fixture.json`、`qa/qa-upload.png`（上传夹具）。
- 视口：1600×1000 与 1024×768；`prefers-reduced-motion` 通过 `Emulation.setEmulatedMedia` 显式切换。

### 3.2 汇总（t17 收紧断言后）

| 指标 | 结果 |
|---|---|
| 浏览器检查项 | **231 / 231 通过**（`verdict: pass`，脚本退出码 0；初验为 198 项，复验新增 33 项 F-01/F-02/F-03/F-05/F-06/E05 相关收紧断言） |
| Console error | **0** |
| 未捕获异常（Runtime.exceptionThrown） | **0** |
| Console warning | 0 |
| 远程请求（非 `127.0.0.1:5173`、非 `data:`/`blob:`） | **0**（全部请求同源） |
| 资源日志噪声（记录不计失败） | 1 条：浏览器默认请求 `http://127.0.0.1:5173/favicon.ico` 返回 404（`index.html` 未声明 favicon，为既有入口的浏览器默认请求；非 console error、非远程请求） |
| 截图 | 39 张（1600×1000 为主，含 1024×768 系列页/编辑器/播放器/浮层概念与应用篇） |

### 3.3 F-03 收紧后的断言口径

- 控件「在视口内」必须同时满足 `x >= 0`、`y >= 0`、`right <= innerW + 1`、`bottom <= innerH + 1`（不再只查横向边界）。
- 浮层初始打开态断言直接读取初始快照（不做 `scrollTop = 0` 掩盖）；同时断言 `modal.scrollTop === 0`、`modalScroll.scrollH <= clientH + 1`（无内部滚动）。覆盖：自动推荐 7 集（逐集解锁全链）、手动打开、7 集切换后、应用篇切换/预设切换、reduced、quickMode、1024×768 概念与应用篇。
- 系列主页 1600×1000（编辑器关闭）断言 `scrollHeight <= innerHeight + 1`、`scrollY === 0`，并逐项检查顶栏返回按钮、进度、搜索框、7 集目录、应用篇入口、详情头、播放器根节点、画布、字幕条、分幕 tab、播放控件、页脚均在视口内（默认概念态、默认推荐态、应用篇初始态、应用篇自定义应用后）。
- 移除过时断言「dialog 允许内部纵向滚动（内容高于可视区）」，替换为「初始打开态无内部滚动且关键控件在视口内」。
- 新增：系列页/推荐页仅 1 个 `main` landmark 且概念播放器内无 `main`（F-06）；浏览器内复核 E05 新 bullet 摘要（F-05 同步）；静态复核 `fitLine`/无 `<main>` 标签/E05 新表述。

### 3.4 F-01 / F-02 修复后实测数据（初始态，未滚动）

| 场景 | 视口 | 实测 |
|---|---|---|
| 系列主页默认概念态（7 集含锁定提示，编辑器关闭） | 1600×1000 | `scrollH=1000`、`scrollW=1600`、`scrollY=0`；目录 y107–145、播放器 y207–909、播放控件 y881–909、页脚 y915–932；全部关键控件在视口内、无横向溢出 |
| 系列主页应用篇（编辑器关闭） | 1600×1000 | `scrollH=1000`、`scrollY=0`；播放控件 y896–924、页脚 y930–946；全部关键控件在视口内 |
| 系列主页默认推荐态（1 通关 / 第 1 集已看，第 2 集推荐） | 1600×1000 | `scrollH=1000`、`scrollW=1600`、`scrollY=0`；全部关键控件在视口内 |
| 游戏内系列浮层初始打开（概念第 1 集，自动推荐） | 1600×1000 | dialog y90–910（h821）；`scrollTop=0`、`scrollH=clientH=819`、`scrollW=clientW=1178`；标题 y107–128、当前集 y114–127、关闭 y101–135、搜索 y146–174、7 chips y178–210、应用篇 y214–240、播放按钮 y852–880；焦点 `.llm-anim__play` |
| 游戏内系列浮层初始打开（概念第 1 集，自动推荐） | 1024×768 | dialog y76–692（h617）；`scrollTop=0`、`scrollH=clientH=615`、`scrollW=clientW=961`；标题 y93–114、关闭 y87–121、搜索 y132–160、7 chips y164–232（两行）、应用篇 y203–229、播放按钮 y634–662；焦点 `.llm-anim__play` |
| 游戏内系列浮层应用篇初始态 | 1600×1000 / 1024×768 | 无内部滚动、`scrollTop=0`、预设按钮与关闭/搜索/chips/播放按钮均在视口内，焦点仍在 `.llm-anim__play` |
| 系列主页 1024×768 | 1024×768 | `scrollW=1024`（无横向溢出）；`scrollH=944`（按规格允许纵向滚动）；编辑器打开无横向溢出 |

### 3.5 场景覆盖

| 场景 | 覆盖要点 | 证据（检查名/截图） |
|---|---|---|
| 系列主页默认态（0 通关/全新已看） | 标题页「推理动画」进入；唯一 `h1`=系列标题；`h2`=默认第 1 集标题；场景标题为 `h3`；进度 `已解锁 1 / 7 · 已看 0 / 7`；7 集目录按固定顺序；第 1 集未看可选、第 2–7 集锁定禁用且显示 `锁定 · 通关第 N 关解锁`；卡片含 `30 秒`/短标签；搜索默认 `共 7 集`、`label`/`type=search`/placeholder/`role=status`+`aria-live=polite`；应用篇入口独立且未看；概念播放器自动播放 `attention`、canvas `role=img` + 16:9 + 随幕 `aria-label`/`aria-describedby` 有效、字幕 `aria-live=polite`、4 个分幕 tab 仅当前 `aria-current=step`；概念集无预设/编辑/上传；加载与默认选中不写已看键；打开页面不改写存档；页脚声明；**1600×1000 首屏一屏可见 + 关键控件在视口内（F-01/F-03）**；**唯一 main landmark（F-06）**；分幕（拆解/对比/总结）、播放/暂停、速度循环；点击第 1 集写按集键并刷新 `已看 1 / 7`；搜索框聚焦按 `R`/`→` 不触发重播/切幕（暂停态断言） | 截图 `01-series-default-1600x1000.png`、`02-series-takeaway-1600x1000.png`；`series:*` 检查 |
| 系列主页搜索与锁定 | 搜索 `KV Cache` 仅命中第 7 集且保持锁定禁用+提示 `通关第 6 关解锁`，点击无效；`transformer` 仅第 3 集；`位置` 命中第 5/6 集（均锁定）；`注意力` 命中第 1/2/3/5 集（`找到 4 集`）；不存在词显示空态与状态文案；`清除搜索` 恢复 7 集并把焦点放回输入框；搜索不改变当前选中/详情/播放 | 截图 `03-series-search-locked-1600x1000.png`、`04-series-search-empty-1600x1000.png` |
| 应用篇既有能力 | 点击 `series-app-entry` 写旧键且不计入 7 集进度（保持 `已看 1 / 7`）；`h2`=`应用篇：多模态大模型如何读懂一张图`；既有预设与编辑入口保留；无概念标记、摘要含月夜灯塔；切橘猫窗台生效并显示状态行；编辑器展开；空提问显示中文错误并禁用生成；自定义文案（`图里是谁？`/`一只猫。`）可应用并显示状态行；本地上传 PNG 显示文件名 `qa-upload` 与预览并可随自定义场景应用；编辑器打开 1600×1000 无横向溢出且允许纵向滚动；**应用篇（编辑器关闭）与自定义应用后仍首屏一屏可见（F-01）**；切回概念集关闭编辑器并挂载概念播放器；返回标题不改写存档 | 截图 `05-series-app-1600x1000.png`、`06-series-app-custom-1600x1000.png`、`07-series-app-editor-1600x1000.png`；`app:*` 检查 |
| 默认推荐与解锁规则 | 种入 `level-1` 1 星且第 1 集已看 → `已解锁 2 / 7 · 已看 1 / 7`，默认选中 `self-attention` 并自动播放，加载不写已看；**推荐页 1600×1000 一屏可见 + 唯一 main（F-01/F-06）**；搜索 `多头` 命中且不改选中；只通关 `level-2` 按通关数量解锁 2 集；`stars: 0` 不计入（仍 1 集） | 截图 `08-series-recommended-1600x1000.png` |
| 自动推荐逐集解锁（0–6 关通关） | 对 n=0..6：种入前 n 关 1 星、前 n 集已看，进入运行时自动浮层展示第 n+1 集（`attention`→`kv-cache-generation` 全链 7 次）；浮层 `h2`=系列标题、`game-animation-current`=`第 k / 7 集 · 标题`、关闭按钮 `关闭并继续`；chips 7 个状态（前 n 已看、第 n+1 未看且 `aria-current`、其余锁定禁用并带解锁提示）；概念播放器自动播放、无编辑/上传/预设、**概念播放器内无 main（F-06）**；焦点在 `.llm-anim__play`；打开/展示不写已看；**初始打开态（未滚动）无内部滚动、标题/当前集/关闭/搜索/7 chips/应用篇/播放按钮均在视口内（F-02/F-03）**；无横向溢出；关闭（按钮或 `Esc`）写当前集按集键、旧键保持空、游戏继续 | 截图 `09-modal-auto-ep1..ep7-1600x1000.png`；`auto[k]:*` 检查 |
| 无可推荐不弹 / 旧键 / 已结算存档 / 手动入口 | 第 1 集已看且第 2 集锁定 → 不弹且不写键；7 集全解锁已看 → 不弹；只写旧键 `game-animation-seen='1'`、按集未看 → 仍自动推荐 `attention`（旧键只映射应用篇）；自动浮层内切到应用篇后关闭 → 写旧键、不写 `attention` 按集键；恢复已结算存档（`settled-run-fixture.json`）→ 不自动弹且不写任何已看键；手动入口初始为 `attention`、打开不写已看、**手动打开初始态无内部滚动且关键控件在视口内（F-02/F-03）**、`Esc` 关闭归还焦点到 `open-game-animation`、保留局内草稿 `闯关草稿`、不写未展示键；关闭后可再次手动重开 | 截图 `10-no-auto-no-recommendation-1600x1000.png`；`no-auto:*`、`old-key:*`、`modal-app:*`、`settled:*`、`manual:*` 检查 |
| MISSION BRIEF 排队 | 有待展示概念卡时，进入关卡先自动打开系列浮层且概念卡不叠加；关闭浮层后才显示概念卡并写 `attention` 已看 | 截图 `11-mission-brief-queued-1600x1000.png` |
| quickMode 与重置存档 | `quickMode=true` 跳过自动浮层且不写任何已看键；手动打开浮层受快速模式降级为 reduced 静帧（`t=6.00`、`播放动效`）、**无内部滚动且关键控件在视口内（F-02/F-03）**，可点击 opt-in 播放，关闭仍写当前集已看；重置存档清除旧键 + 7 个按集键，再次进入关卡自动推荐第 1 集 `attention` | 截图 `12-quickmode-no-auto-1600x1000.png`、`13-quickmode-manual-reduced-1600x1000.png`、`14-reset-save-1600x1000.png` |
| 浮层 7 集切换、搜索、应用篇、键盘 | 全部解锁/已看状态下手动打开浮层：7 chips 全部可点、已看；**切集后每次均保持无内部滚动且标题/当前集/关闭/搜索/7 chips/应用篇/播放按钮在视口内（F-02/F-03）**；搜索 `KV Cache` 仅 1 个 chip 且当前播放/标题不变；搜索框聚焦按 `Space` 不切换播放；无结果空态与清除恢复；依次切换 7 集（循环从 `self-attention` 到 `attention`，每次真实重挂载）均验证自动播放、`t` 推进、4 分幕 tab、canvas 16:9/`role=img`、hook 标题、摘要含概念标签与 hook 问题、当前标签、焦点回到 `.llm-anim__play`、概念播放器内无 main（F-06）；ep7 另验证拆解/对比/总结幕摘要关键文本、暂停、`→` 切幕、`R` 重播；**ep5 浏览器复核 E05 新表述 `正弦/可学习（加性）/RoPE（旋转 Q/K）都是常见做法`**；应用篇 chip 显示既有播放器与 2 个预设、无编辑/上传、切到应用篇及切橘猫后仍无内部滚动且控件在视口内（F-02/F-03）；切回概念集再切回应用篇保留橘猫预设；关闭应用篇写旧键 | 截图 `15-modal-manual-1600x1000.png`、`16-modal-search-1600x1000.png`、`17-modal-ep1..ep7-*.png`、`18-modal-ep7-takeaway-1600x1000.png`、`19-modal-app-cat-1600x1000.png` |
| reduced-motion | `prefers-reduced-motion: reduce` 下系列页初始静帧（`data-reduced=true`、`playing=false`、`t=6.00`、`播放动效`、提示可见、time 不推进）；body `Space` 不退出 reduced 不播放；7 集逐一切换均为静帧且摘要含概念标签；点击 `.llm-anim__play` 后退出 reduced 并播放；自动浮层在 reduced 下同样静帧、无内部滚动且控件在视口内（F-02/F-03），点击 opt-in 播放，关闭写已看 | 截图 `20-series-reduced-1600x1000.png`、`21-series-reduced-optin-1600x1000.png`、`22-modal-reduced-1600x1000.png` |
| 关卡选择入口与返回 | 标题页 `选择关卡` → 关卡选择 `open-llm-animation` 文案 `推理动画` → 系列页返回按钮 `← 返回关卡` → 返回关卡选择；全程不改写存档 | `levels:*` 检查 |
| 1024×768 布局 | 系列页无横向溢出（允许纵向滚动）；应用篇编辑器打开无横向溢出且编辑器在视口内；播放器截图；**自动浮层初始打开态（未滚动）无内部滚动、dialog 内容适配且标题/当前集/关闭/搜索/7 集 chips/应用篇/播放控件均在视口内（F-02/F-03）**；**切到应用篇后同样在视口内且无内部滚动（F-02/F-03）**；概念播放器内无 main（F-06） | 截图 `30-series-1024x768.png`、`31-series-app-editor-1024x768.png`、`32-series-player-1024x768.png`、`33-modal-auto-1024x768.png`、`34-modal-app-1024x768.png` |

### 3.6 截图清单（39 张，位于 `qa/`）

- 系列页/搜索/应用篇（1600×1000）：`01-series-default-1600x1000.png`、`02-series-takeaway-1600x1000.png`、`03-series-search-locked-1600x1000.png`、`04-series-search-empty-1600x1000.png`、`05-series-app-1600x1000.png`、`06-series-app-custom-1600x1000.png`、`07-series-app-editor-1600x1000.png`、`08-series-recommended-1600x1000.png`
- 自动推荐浮层逐集解锁（1600×1000）：`09-modal-auto-ep1-1600x1000.png` … `09-modal-auto-ep7-1600x1000.png`（7 张）
- 无推荐/MISSION BRIEF/quickMode/重置（1600×1000）：`10-no-auto-no-recommendation-1600x1000.png`、`11-mission-brief-queued-1600x1000.png`、`12-quickmode-no-auto-1600x1000.png`、`13-quickmode-manual-reduced-1600x1000.png`、`14-reset-save-1600x1000.png`
- 浮层切换/搜索/7 集/应用篇（1600×1000）：`15-modal-manual-1600x1000.png`、`16-modal-search-1600x1000.png`、`17-modal-ep1-attention-1600x1000.png`、`17-modal-ep2-self-attention-1600x1000.png`、`17-modal-ep3-transformer-1600x1000.png`、`17-modal-ep4-tokens-embeddings-1600x1000.png`、`17-modal-ep5-positional-encoding-1600x1000.png`、`17-modal-ep6-ffn-residual-layernorm-1600x1000.png`、`17-modal-ep7-kv-cache-generation-1600x1000.png`、`18-modal-ep7-takeaway-1600x1000.png`、`19-modal-app-cat-1600x1000.png`
- reduced（1600×1000）：`20-series-reduced-1600x1000.png`、`21-series-reduced-optin-1600x1000.png`、`22-modal-reduced-1600x1000.png`
- 1024×768：`30-series-1024x768.png`、`31-series-app-editor-1024x768.png`、`32-series-player-1024x768.png`、`33-modal-auto-1024x768.png`、`34-modal-app-1024x768.png`

> 与初验相比：`02-series-player-1600x1000.png`（旧滚动截图）改为 `02-series-takeaway-1600x1000.png`（一屏布局下总结幕）；`34-modal-auto-1024x768-bottom.png`（旧滚动到底截图）改为 `34-modal-app-1024x768.png`（1024 应用篇初始可见性）；其余截图均按修复后紧凑布局重新生成。

## 4. 审查 F-01..F-06 复验结论

| Finding | 严重度 | 复验结论 | 证据 |
|---|---|---|---|
| F-01 系列主页 1600×1000 首屏 | major | **已修复（PASS）** | `seriesDefault`/`seriesApp`/`seriesRecommended` 均 `scrollH=1000`、`scrollW=1600`、`scrollY=0`；播放控件 bottom 909/924、页脚 bottom 932/946；`seriesFirstScreen` 逐项断言 13 个区域/控件在视口内（默认概念态、应用篇初始、自定义应用后、推荐态）；对应截图 `01`、`05`、`06`、`08`、`02` 一屏呈现 |
| F-02 浮层初始打开可见性 | major | **已修复（PASS）** | 1600×1000 自动/手动/切集（7 集）/应用篇/预设/reduced/quickMode 与 1024×768 概念/应用篇均在初始态（未滚动）`scrollTop=0`、`scrollH<=clientH`、标题/当前集/关闭/搜索/7 chips/应用篇/预设/播放按钮全部在视口内，焦点仍在 `.llm-anim__play`；实测数据见 §3.4；截图 `09-*`、`15`、`16`、`17-*`、`19`、`33`、`34` |
| F-03 QA 可见性断言假通过 | minor | **已修复（PASS）** | `qa-series.mjs` 新增 `inViewport`（x/y/right/bottom 四边检查）、`seriesFirstScreen`、`modalInitialFit`；删除 `scrollTop=0` 掩盖与过时「允许内部滚动」断言；复验 231 项检查全部通过且不再存在只查横向的「在视口内」断言（初验 198 项 → 复验 231 项） |
| F-04 README 快速模式/reduced 范围夸大 | minor | **已修复（PASS）** | `README.md` 已改为：系列主页只跟随系统 `prefers-reduced-motion` 或存档 `prefs.reduceMotion`（快速模式不影响系列主页）；游戏内浮层/关卡内跟随 `reduceMotionEffective`（含 `quickMode`）；概念播放器与快速模式说明同步；`standalone/README.md` 经核对无同类夸大表述（仅说明 quickMode 跳过自动推荐且不写已看，准确），本轮未改 |
| F-05 渲染器长文本安全区 | minor | **已修复（PASS，选项②）** | t16 实现单行安全区 `[80,1520]` 适配 `fitLine`（缩字号 → 最小字号截断 + `…`）；`conceptRenderer.test.ts` 长文本夹具 4 幕记录 fillText 文本/字号/宽度/位置并断言不越界/不折行/至少一段 `…` 结尾，固定 7 集不截断；定向测试 5 文件/72 通过；浏览器 7 集 4 幕与 E05 摘要正常；静态检查含 `fitLine` |
| F-06 嵌套 main landmark | minor | **已修复（PASS）** | t16 将 `ConceptEpisodePlayer` 内层 `.llm-anim__main` 改为 `<div>`；静态扫描无 `<main` 标签；`conceptEpisodePlayer.test.tsx` 断言嵌入宿主 main 后仅 1 个 main；浏览器系列页（默认/推荐）`main` 数 = 1、概念播放器内 `main` 数 = 0（系列页/浮层/1024 均校验）；旧 `LlmProcessAnimation` 未改（其嵌套属历史遗留，不在本 finding 修改范围） |

## 5. 观察与限制（如实记录，均非阻塞）

1. **`/favicon.ico` 404**：`index.html` 未声明 favicon，浏览器默认请求 `/favicon.ico`，Vite dev 返回 404，DevTools Log 记录一条资源错误（`qa/qa-results.json` → `meta.logErrors`/`meta.badResponses`）。属既有入口的开发服务器噪声，不是 console error、不是未捕获异常、不是远程请求，不影响功能；QA 将其单列记录且不计入失败。
2. **1024×768 系列主页纵向滚动**：按规格 1024×768 允许系列主页纵向滚动（实测 `scrollH=944`、`scrollW=1024`，无横向溢出）；浮层在 1024×768 初始即完整在视口内（无内部滚动）。编辑器打开时（任何视口）允许纵向滚动。
3. **非持久化模式状态**：浏览器 QA 验证了标准关卡内输入草稿在手动浮层打开/Esc 关闭后保留；今日挑战/沙盒/专家/短训的局内状态保持由客户端测试 `tests/ui/gameAnimationOverlay.test.tsx` 覆盖，本次未在浏览器中逐个模式重复执行。
4. **应用篇「恢复当前演示图片」按钮**：浏览器 QA 覆盖了预设、编辑校验、自定义应用与本地图片上传；「恢复当前演示图片」与取消按钮的行为由 `tests/ui/llmAnimationScreen.test.tsx` 覆盖。
5. 概念短片均为教学示意，画布/文案中固定声明「教学示意 · 非真实模型参数」；QA 未评估教学内容的学科准确性（属独立审查 t5 范围；E05 RoPE 表述已按 t15 修订同步）。

## 6. 文档更新

- `README.md`（t4 更新，t17 修正 F-04 与布局限制描述）：
  - 章节「LLM 基础概念短片系列（推理动画）」：7 集清单/短标签/解锁条件表、逐集硬解锁规则、按集已看与旧键映射应用篇、独立应用篇既有能力、系列页与浮层搜索规则、概念播放器/键盘/reduced。
  - 「闯关中的系列浮层与手动重看」：按进度自动推荐、关闭写已看、MISSION BRIEF 排队、旧键兼容、浮层能力、手动重看、减弱动态（明确系列主页 vs 浮层/关卡内的范围）、重置存档。
  - 「应用篇动态文案与图片」「组件复用」：明确仅应用篇可编辑/上传；新增 `ConceptEpisodePlayer` 与系列纯函数/已看 API。
  - 键盘与无障碍、已知限制、参考链接同步；已知限制中布局描述已改为修复后实测口径（1600×1000 系列主页编辑器关闭与浮层初始一屏完整可见、无内部滚动；1024×768 浮层初始完整可见）。
- `standalone/README.md`（t4 更新）：顶部路线 B 状态、第 11/12 节与附录 A 补充 LLM 基础概念短片系列（7 集、应用篇保留、解锁/已看/搜索/浮层规则、spec/plan/QA 链接）；明确独立 HTML 未改动；经 t17 复核无 quickMode/reduced 夸大表述。
- 两文档与报告已检查，无未决标记或待办类关键词命中。

## 7. 范围声明

- t17 仅修改：`README.md`、`.superpowers/sdd/animation-series/qa-tools/qa-series.mjs`、`.superpowers/sdd/animation-series/qa/`（`qa-results.json`、`qa-run.log`、`vite-dev.log`、`gate-*.log`、截图、夹具/上传文件）、`.superpowers/sdd/animation-series/qa-report.md`、`.superpowers/sdd/animation-series/task-repair-qa-report.md`。`standalone/README.md` 经复核无需修改，本轮未改。
- 未修改任何产品源码、测试、共享引擎、各集剧集文件、UI、样式、`tests/setup.ts`、`src/features/llm-animation/*`、`standalone/llm-process-animation.html`、`package.json`/`package-lock.json`、`server/`/`shared/`、spec/plan。F-01/F-02/F-05/F-06 的产品修复来自 t14/t16（已在其报告中记录），t17 只做复验与 QA/文档收口。
- 未 commit、未 push；Vite dev 服务器与 headless Edge 进程已在 QA 结束后停止（端口 5173/9431 已关闭）。
