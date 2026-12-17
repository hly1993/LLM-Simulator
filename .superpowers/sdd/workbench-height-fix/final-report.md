# 工作台矮视口高度挤压修复 · 最终报告

- 日期：2026-12-17
- 触发：用户反馈「画面部分元素高度被挤占无法显示」（Win7 奇安信浏览器环境）。
- 结论：**PASS**；未 commit / 未 push。

## 1. 根因与复现

工作台主容器固定 `height: 100vh; overflow: hidden`，中央列由 `.wb-stream`（聊天/效果流）与 `.wb-input-dock`（动作 + 输入编辑器）纵向排列。输入区最大高度原为 `58vh`（窄屏 `52vh`）且始终可增长到内容高度（实际 331–514px），在真实浏览器内容高度较低时把 `.wb-stream` 挤到几乎为 0：

| 视口（内容区） | 修复前 `.wb-stream` 可见高度 | 修复前 `.wb-input-dock` | 现象 |
|---|---:|---:|---|
| 1024×637 | 29px | 331px | 对话/效果窗几乎不可见 |
| 1280×637 | 2px | 369px | 聊天区完全消失 |
| 1366×650 | 8px | 377px | 聊天区只剩一条线 |
| 1024×768 | 92px | 399px | 聊天不是主操作面 |
| 1600×900 | 124px | 514px | 输入区占中央大部分高度 |

Win7 虚拟机屏幕 1024×768；奇安信 Trusted Browser 1.1.45966.52（Chromium 102）最大化时可用内容高度约 637px（实测窗口内容 996×637；模拟宽度 1024×637 即进入三栏）。该问题与单文件构建/视频修复无关，是 CSS 高度分配策略。

## 2. 修复

- `src/styles/components.css`
  - `.wb-input-dock { max-height: 50%; }`（原 58vh；窄屏覆盖原 52vh 同步改为 50%），保证中央聊天/效果流至少占中央高度约一半。
- `src/styles/layout.css`
  - 新增 `@media (max-height: 760px)`：工作台改为自然高度（`height: auto; min-height: 100vh; overflow: visible`），`.wb-center` / `.wb-stream` / `.wb-input-dock` / `.wb-prep` / `.wb-brief` 解除内部裁切，整页纵向滚动；所有元素（顶栏、聊天、效果窗、动作区、输入编辑器、左右栏、属性区）均可通过页面滚动到达。
  - 常规高度（>760px，如 1024×768 视口、1600×900）仍保持原有固定视口布局，仅输入区高度上限减半。
- `tests/ui/workbenchLayout.test.tsx`：新增静态契约测试（先红后绿）——输入区 `max-height: 50%`、不再使用 58vh/52vh、760px 矮视口规则与解除裁切规则存在。
- 文档同步：主仓 `README.md`、Win7 仓 `README.md` 与 `README-win7.md` 补充矮视口行为说明；新增 `docs/superpowers/specs/2026-12-17-workbench-short-height-layout-design.md` 与 `docs/superpowers/plans/2026-12-17-workbench-short-height-layout.md`（两仓同步）。
- Win7 仓同步：`src/styles/components.css`、`src/styles/layout.css`、`tests/ui/workbenchLayout.test.tsx`、README/规格/计划；用 `npm run build:win7` 重建 `dist/` 与 `dist-win7.zip`。

## 3. 修复后实测

### 本地 Chromium（1600/1280/1366/1024 宽度 CDP 测量）
- 1024×637：文档高度 1114px（整页滚动），`.wb-stream` 312px（原 29px），输入区按内容展开（525px），footer 位于页面底部可滚动到达；无横向溢出。
- 1280×637 / 1280×720 / 1366×650：文档高度 1118px，`.wb-stream` 312px（原 2–37px），页面滚动；无横向溢出。
- 1024×768：固定视口；`.wb-stream` 200px（原 92px），输入区 291px（中央 583px 的 50%）；无整页滚动。
- 1600×900：固定视口；`.wb-stream` 291px（原 124px），输入区 348px；无整页滚动。
- 证据：`edge-results-after.json`、`edge/1024x637-playing.png`、`edge/1024x768-playing.png`、`edge/1280x637-playing.png`、`edge/1600x900-playing.png`、`edge/run-before.out`、`edge/run-after.out`。

### Win7 奇安信（Chromium 102，`file://` 单文件包，CDP）
- 1024×637：`warning=0`；文档高度 1181px、最大滚动 544px；`.wb-stream` 350px、输入区 539px；底部可滚动看到完整输入编辑器与属性区；`errors=[]`。
- 1280×637：文档高度 1173px；`.wb-stream` 324px；输入区 571px；最大滚动 536px。
- 1366×650：文档高度 1157px；`.wb-stream` 324px；最大滚动 507px。
- 1024×768：固定视口；`.wb-stream` 192px、输入区 285px（50%），无整页滚动。
- 1600×900：固定视口；`.wb-stream` 283px、输入区 340px。
- 截图：`qax-1024x637-playing-top.png`、`qax-1024x637-playing-bottom.png`（同一页面上下滚动，上屏可见聊天/效果窗，下屏可见建议/输入框/属性区）、`qax-1024x768-playing-top.png`、`qax-1280x637-playing-top.png` 等；结果：`qax-height-results.json`。

## 4. 门禁

- 主仓：`typecheck:client` 通过；`test:client` **118 files / 1280 tests** 通过；常规 `npm run build` 通过（保持分包结构）。
- Win7 仓：`typecheck:client` 通过；`test:client` **118 files / 1280 tests** 通过；`npm run build:win7` 通过。
- 新增测试：`workbenchLayout.test.tsx` 在 15 用例基础上加 1 条矮视口契约（总 16 条，单文件通过）。
- 未改业务逻辑/数据/测试断言既有语义；未新增依赖。

## 5. 产物

- Win7 `dist/index.html`：886,187 bytes，SHA-256 `69B5D49FFC355902FBB7094C1B0A7FFA58E48945F2F63D7CE88391A76B30B101`
- Win7 `dist/intro/first-person.mp4`：7,383,530 bytes（未变）
- `README-win7.md`：13,400 bytes，SHA-256 `BBFBB4065A0B412280C9CF07CD318165A37466BE9542A0B6954027DD829E78D5`
- [dist-win7.zip](D:/LLM模拟器-win7/dist-win7.zip)：7,656,528 bytes，SHA-256 `ADB09F0276C29247DD7127277AC510E0D4EFB3C2E5609548E13B151E4148C3F5`（仍 3 个条目，逐文件哈希一致）
- 说明：包内 `index.html` 为含本次 CSS 修复的新单文件；`assets/` 不存在；`file://` 与 HTTP 均可打开。

## 6. 限制

- 宽度 <1024px 时仍显示既有全屏宽度提示（不改变设计门槛）；本次解决的是高度不足导致的垂直挤压。
- `file://` 模式仍无真实 LLM `/api`；局域网 LLM 走向 HTTP/Node 服务端。
- 未执行 commit/push；Win7 临时测试进程/端口/防火墙规则/`C:\dsh_win7_debug` 已清理。
- 之前 Win7 单文件修复的旧哈希记录位于 `.superpowers/sdd/win7-singlefile/final-report.md`；本次 index/zip 哈希以本报告为准。
