# Task 4 浏览器 QA 报告（Edge headless + CDP）

- 日期：2026-12-16
- 环境：Windows，Microsoft Edge headless（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`），CDP 脚本 `qa-tools/qa-game-animation.mjs`；Vite 6 dev `npm run dev:client -- --host 127.0.0.1 --port 5180 --strictPort`，完成后已停止。
- 证据：`.superpowers/sdd/game-animation-auto-overlay/qa/`（10 张截图 `01`–`10` + `qa-results.json`，`screenshots` 数组列出 10 个文件名）。
- 逐张目检：10 张截图均经 `read_image` 查看（自动浮层、概念卡排队、关卡侧栏、手动重看/切橘猫、第二次进入不弹、quickMode 不弹、reduced 静帧/opt-in、1024×768 浮层与关卡）。
- 日志：`consoleErrors=0`、`exceptions=0`、`externalRequests=0`（876 条请求全部本地 127.0.0.1:5180 模块/资源）；`logErrors=7` 均为 `/favicon.ico` 的 404（7 次页面 reload 各 1 次；仓库 `index.html` 无 favicon，与上一轮一致，非动画代码错误）。

## 主流程与断言

| 场景 | 结果 |
|---|---|
| 首次进入（清空 marker，新 profile） | 点标题页「进入运行时」→ `game-animation-modal` 出现；`concept-card` 不出现；`data-playing=true`、`data-reduced=false`；marker 仍为 null；`fileInputs=0`、`editor=false`；焦点 `activeElement` 为 `BUTTON.llm-anim__play`（文案「暂停」）；截图 `01-auto-overlay-1600x1000.png` |
| 1600×1000 浮层布局 | 弹窗 x=210,y=45,w=1180,h=911；`modalScroll={scrollH:909,clientH:909,scrollW:1178,clientW:1178}`（无内部滚动、无横向溢出）；播放器区 1120×794（含外壳）；等待 6.2s 时动画 t=6.38、prompt/灯塔画面清晰 |
| 关闭自动浮层 | 点「关闭并继续」→ modal 消失、marker='1'、`concept-card` 出现（不与动画同时打开）；焦点落在 `brief-deploy`（开始按钮）；`saveKeys=['prefs','progress','run','savedAt','version']`、`saveHasMarker=false`；截图 `02-concept-after-animation-1600x1000.png` |
| 关闭概念卡后的关卡 | 点「开始 DEPLOY」→ 概念卡关闭；`game=true`、`manualButton=true`；右侧信息栏显示「概念 / 详细模式 / 推理动画」；截图 `03-game-sidebar-1600x1000.png` |
| 手动重看 + 预设切换 | 输入草稿「闯关草稿」→ 点「推理动画」→ modal 打开（marker 保持 '1'、无编辑/上传入口、`fileInputs=0`）；切「橘猫窗台」→ `aria-pressed` 正确、摘要含「窗台上的橘猫」、从头播放；加速后 t=8.14 时画面正常；截图 `04-manual-cat-1600x1000.png` |
| 手动关闭后 | modal 消失、`game=true`、marker='1'、`#composer-input` 值仍为「闯关草稿」；不触发 `onExit`/`onResult`（单元测试覆盖） |
| 刷新后第二次进入 | reload → 点「进入运行时」→ `modal=false`、`concept=false`、`marker='1'`、`game=true`；截图 `05-second-entry-no-overlay-1600x1000.png` |
| quickMode 跳过 | reload、清空 marker、标题页切「快速模式：开」→ 进入关卡：`modal=false`、marker=null、`game=true`；截图 `06-quickmode-no-overlay-1600x1000.png` |
| 关闭 quickMode 后 | reload、切回「快速模式：关」→ 进入关卡：自动浮层出现（marker 仍 null）；关闭后正常；单元测试验证再次进入的标记行为 |
| 重置存档 | 标题页「重置存档」→ marker=null；点「进入运行时」→ 自动浮层出现、概念卡未同时出现（`resetAuto` 状态）；关闭后按既有流程显示概念卡 |
| reduced 初始 | 模拟 `prefers-reduced-motion: reduce`、清空 marker → 自动浮层出现：`data-reduced=true`、`data-playing=false`、t=10.00（input 终态）、按钮「播放动效」、marker=null；截图 `07-reduced-auto-1600x1000.png` |
| reduced opt-in | 点「播放动效」→ `data-reduced=false`、`data-playing=true`、进入 tokenize 且 t≈0.98；截图 `08-reduced-optin-1600x1000.png` |
| 1024×768 浮层 | 弹窗 x=22,y=37,w=980,h=694；`modalScroll={scrollH:692,clientH:692,scrollW:978,clientW:978}`（无内部滚动/横向溢出）；播放器区 779×592；`documentElement.scrollWidth=1024`（无横向溢出；底层游戏页纵向滚动不影响模态）；焦点为 `llm-anim__play`；截图 `09-auto-overlay-1024x768.png` |
| 1024×768 关卡/侧栏 | 关闭动画→概念卡→开始：仍留在同一局；`manualButton=true`、`viewport.scrollW=1024`；截图 `10-game-sidebar-1024x768.png` |

## QA 过程说明

- 首轮脚本在 1024×768 的「概念卡 → 开始」步骤因概念卡扫描动画尚未稳定时点击未命中而超时；在等待概念卡后增加 450ms 稳定等待并重跑，全部步骤通过；失败截图已删除，不计入证据。
- `quickToggle=null` 是首轮状态读取时机（已离开标题页）的日志小瑕疵；第二轮改为进入关卡前读取，记录为「快速模式：开」。
- 7 次 reload 的 favicon 404 已与仓库现状核对（`index.html` 无 favicon）；动画/浮层本身无 console error、无异常、无远程请求。
- 未修改引擎/存档/服务端/standalone HTML；marker 独立于 `SaveFile`（`saveHasMarker=false`、save keys 未增加）。

## 结论

浏览器 QA **通过**。首次自动浮层、概念卡排队、关闭继续、手动重看、预设切换、quickMode 跳过、重置存档清除、reduced、1024×768 与 1600×1000 布局均符合规格；无阻断问题。
