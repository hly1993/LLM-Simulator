# 工作台自然高度整页滚动修复 · 最终报告

- 日期：2026-12-22
- 触发：用户反馈「仍然存在显示不全的情况，比如图上」，截图约 1072×879 CSS（1608×1318 @1.5）运行阶段第 1 步调用 `search_docs` 后。
- 结论：**PASS**；主仓与 Win7 仓已同步，未 commit / 未 push。

## 1. 复现与根因

用修复前 dist 在 Edge headless（CDP）真实进入第 1 关 → 挂载两件工具 → 开始任务 → 调用工具 `检索知识库` `{"query":"灰度"}`，实测（`qa-summary.json` 的 `before`，原始数据可用 `repro.mjs` 复跑）：

| 视口 | `.wb-stream` | 聊天可见度 | 徽章条 | `.wb-input-dock` | 动作台可见度 | 状态行/执行按钮可见度 | `.wb-brief`（内部滚动） | 目标清单可见度 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1072×879 | 348 / 内容 510 | 0（被滚出） | 14px / 内容 30px（截半） | 288 / 内容 460 | 0 | 0 / 0 | 299 / 550 | 0.2 |
| 1286×1054 | 427 / 510 | 0.4 | 14 / 30 | 361 / 475 | 0.8 | 0 / 0 | 358 / 501 | 0.5 |
| 1440×900 | 342 / 510 | 0 | 14 / 30 | 293 / 475 | 0 | 0.4 / 0 | 306 / 484 | 0.4 |
| 1600×1000 | 399 / 510 | 0.2 | 14 / 30 | 339 / 475 | 0.5 | 0 / 0 | 340 / 484 | 0.5 |
| 1920×1080 | 444 / 510 | 0.5 | 14 / 30 | 374 / 475 | 1 | 0 / 0 | 367 / 484 | 0.6 |
| 1366×768 | 269 / 510 | 0 | 14 / 30 | 234 / 475 | 0 | 0.8 / 0 | 261 / 484 | 0.2 |

根因：
1. `.game-layout.workbench` 固定 `height: 100vh; overflow: hidden`，把聊天流、徽章、效果卡、完整输入编辑器、左列简报/文件/上下文全部塞进一屏；各列用 `overflow-y: auto` 内部滚动，中央列子项又有 `flex-shrink` 与 `max-height`，互相挤压。
2. `.wb-stream` 的子项可被压缩：`.badges`（自然 30px）被压到 14px（`clientH 12 / scrollH 30`）→ 徽章条只显示一半；`.chat` 被压到 `min-height: 140px`（内容 170px），`.wb-stream` 自身又 `scrollTop = scrollHeight` → 聊天/徽章在折线处被截；效果卡在较矮视口被截。
3. `.wb-input-dock` 被 `max-height: 50%` + `flex: 0 1 auto` 压到 232–374px（自然 460–475px）→ 内部滚动；等待结束后 `target.focus()` 又把 dock 滚走（动作台可见度 0，或状态行/执行按钮/历史在折叠线下可见度 0）。
4. `.wb-brief` 的 `max-height: 34vh` 内滚动只露出约 5/10 条目标且与外层 `.wb-left` 滚动形成双滚动条；`.wb-context .slot-grid__list` 的 34vh 内滚动同样截断槽位卡。
5. 2026-12-17 的 `max-height: 760px` 整页滚动阈值过低：用户约 879px 高度仍走固定视口；即使 1080p 也会压扁徽章条（14px）。

## 2. 修复

- `src/styles/layout.css`
  - `.game-layout.workbench`：去掉 `height: 100vh` / `min-height: 0` / `overflow: hidden`，改为 `min-height: 100vh; height: auto; overflow: visible`。
  - `.wb-left` / `.wb-center` / `.wb-right`：去掉 `overflow-y: auto` / `overflow-x: hidden` / `overflow: hidden` / `min-height: 0`，随内容自然高度展开。
  - 删除 `@media (max-height: 760px)` 特例（自然高度已是默认）；保留 1024–1279px 三栏与 <1024px 静态提示规则。
- `src/styles/components.css`
  - `.wb-stream`、`.wb-stream .chat`、`.wb-stream .chat__list`、`.wb-input-dock`、`.wb-prep` 全部 `flex: 0 0 auto`，取消内部 `max-height` 与 `overflow-y: auto`（`overflow: visible`）。
  - `.wb-brief` 取消 `max-height: 34vh; overflow-y: auto`；`.wb-context .slot-grid__list` 取消 34vh 内滚动；删除 `max-width: 1279px` 下 `.wb-input-dock { max-height: 50% }`。
- `src/ui/workbench/Workbench.tsx`
  - 新响应/新效果/用户回合/结果变化时滚动到 `response-pending` 或 `effect-window`（`scrollIntoView({ block: 'start' })`）；首次挂载不滚动；若未来流仍是滚动容器则保留 `scrollTop = scrollHeight` 兜底。
  - 等待结束焦点回编辑器改用 `focus({ preventScroll: true })`，避免把新效果卡顶出视野。
- `tests/ui/workbenchLayout.test.tsx`
  - CSS 契约更新为「自然高度整页滚动 + 无内部滚动裁切 / 无 flex 压缩」；新增行为测试「新响应/新效果滚动到对应卡片；进入页面不自动滚动；焦点回编辑器不滚动页面」「进入关卡/阶段切换回到页面顶部」。先红（3 条失败）后绿（18/18）。
- 逐页游玩确认中发现的连带问题（整页可滚动后暴露，已修复）：
  - `.overlay__panel` 被 HUD 面板规则设成 `position: relative`（实际计算为 absolute），模态 `<dialog>` 随文档滚动漂移（页面滚动 300px 时结算弹层 y 67 → -233，概念卡 y 141 → -59；`?` 快捷键帮助弹层甚至贴在 x=0 且在滚动时漂移）；同时 dialog 继承 UA `CanvasText`，color-scheme 未生效时正文变黑字。
  - `src/styles/components.css`：新增 `dialog.overlay__panel, dialog.help--modal { position: fixed; inset: 0; margin: auto; color: var(--c-text); }`，模态框固定在视口顶层居中且正文色稳定。
  - `src/ui/workbench/Workbench.tsx`：进入关卡/阶段切换（准备→运行）时回到页面顶部；结算弹层打开时不再滚动背后的工作台（避免「下一关」沿用被滚走的页面位置）。
- 文档：`docs/superpowers/specs/2026-12-22-workbench-natural-flow-design.md`、`docs/superpowers/plans/2026-12-22-workbench-natural-flow.md`、`README.md` 响应式说明；Win7 仓同步 `README.md` / `README-win7.md`。

## 3. 修复后实测（真实浏览器）

主仓 dist（Edge headless/CDP，`repro.mjs`，`qa-summary.json` 的 `after`）：

| 视口 | 文档尺寸（无横向溢出） | `.wb-stream` | 聊天 | 徽章条 | 效果卡 | `.wb-input-dock` | `.wb-brief` | 目标清单可见度 | 祖先裁切 | 执行后效果卡在视口内 | 执行后输入区在视口内 |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1072×879 | 1057×1960 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 461.5/460 | 501/501 | 1 | 0 | 1 | 1（scrollY 315） |
| 1286×1054 | 1271×1914 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 476.5/475 | 484.5/484 | 1 | 0 | 1 | 1（scrollY 343） |
| 1440×900 | 1425×1885 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 476.5/475 | 484.5/484 | 1 | 0 | 1 | 1（scrollY 343） |
| 1600×1000 | 1585×1850 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 476.5/475 | 484.5/484 | 1 | 0 | 1 | 1（scrollY 343） |
| 1920×1080 | 1905×1800 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 476.5/475 | 463.7/464 | 1 | 0 | 1 | 1（scrollY 343） |
| 2560×1440 | 2545×1800 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 476.5/475 | 463.7/464 | 1 | 0 | 1 | 1（scrollY 343） |
| 1366×768 | 1351×1885 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 476.5/475 | 484.5/484 | 1 | 0 | 1 | 0.9（页面再滚 48px 可达） |
| 1024×768 | 1009×1975 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 461.5/460 | 501/501 | 1 | 0 | 1 | 0.9（页面再滚 48px 可达） |
| 1072×879 @1.5（1608×1318） | 1057×1960 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 461.5/460 | 501/501 | 1 | 0 | 1 | 1 |
| 1366×637 @1.5（≤760 高度） | 1351×1885 | 523/523 | 136/134 | 31.5/30 | 339.5/338 | 476.5/475 | 484.5/484 | 1 | 0 | 1 | 0.6（整页滚动可达） |

- 「祖先裁切」= 任何非文档滚动祖先 `overflow` 对被测元素（stream/chat/chatList/badges/effect/dock/deck/editor/全部 tool-editor 部件/brief 各块/objectives/左右列子项）的 `visFrac < 1` 数量，全部为 0；各模块 `scrollH == clientH`（无内部滚动框）。
- 动作后页面自动滚动：效果卡顶部对齐视口顶部（`inView = 1`）；1072×879@1.5、1286×1054、1440×900、1600×1000、1920×1080、2560×1440 下效果卡 + 输入区（动作台、页签、hint、schema、参数说明、JSON 预览、textarea、状态行、插入示例/执行按钮、最近调用）全部 `inView = 1`。
- 准备阶段同样自然高度：目标清单 10 条、全部槽位卡、工具库与「开始任务」全部完整渲染。
- 截图（本地保留）：`.superpowers/sdd/workbench-natural-flow/shots/prep-*.png`、`after-tool-top-*.png`、`after-tool-*.png`（含 `after-tool-1072x879@1.5.png` 1608×1319，与用户截图同尺寸）。

## 3.1 玩家流程逐页操作确认（2026-12-22）

用全新存档（清空 localStorage 并重载，触发首次开场与概念卡），按真实玩家顺序操作并逐页截图：`node .superpowers/sdd/workbench-natural-flow/playthrough.mjs --vp=1072x879 --dpr=1.5 --tag=1072x879@1.5`（另跑 `--vp=1600x1000 --dpr=1`）。脚本只对不在视口内的控件滚动（模拟玩家），对每页做同一套审计（文档尺寸/横向溢出/非文档祖先裁切），并诊断模态框在滚动时的位置。

流程与截图（`playthrough/shots/<tag>/01..18*.png`，每页 26 张）：

| # | 页面/操作 | 截图 | 结果 |
|---|---|---|---|
| 01 | 首次进入自动开场 | `01-intro` | 正常（视频 cover 裁切为设计行为） |
| 02 | 标题页 顶/底 | `02-title-top` / `02b-title-bottom` | 整页可见，无裁切 |
| 03 | 选择关卡 → 关卡选择 顶/底 | `03-level-select-top` / `03b-…` | 整页可见，无裁切 |
| 04 | 点第 1 关 → 概念卡 | `04-concept-card` | 完整居中，标题/三点/威胁/工具/按钮全可见 |
| 05 | 概念卡「开始」→ 准备阶段 顶/已挂载 | `05-prep-top` / `05b-prep-mounted` | 10 条目标 + 槽位 + 工具库/开始任务全可见 |
| 06 | 开始任务 → 运行初始 | `06-playing-start-top` | 简报/目标、聊天、徽章、效果空卡、动作台 + 说话编辑器全部可见（自然高度、整页可滚） |
| 07 | 聚焦观察：选槽编辑器 | `07-focus-editor` | 完整 |
| 08 | 选「旧记忆（摘要）」→ 执行聚焦 | `08-focus-effect` | 自动滚动到效果卡，效果卡 + 输入区完整 |
| 09 | 调用工具 JSON 编辑器 | `09-tool-editor` | 页签/参数/JSON/textarea/状态/执行按钮完整 |
| 10 | 检索「灰度」执行 | `10-tool-result-gray` | 自动滚动到效果卡（工具结果/目标推进/教练）+ 完整输入区 |
| 10b | 滚动状态下按 `?` 打开快捷键帮助 | `10b-help-modal-scrolled` | 弹层 fixed 居中（x=319,y=268），背后页面滚 200px 后位置不变；Esc 关闭 |
| 11 | 检索「负责人」执行 | `11-tool-result-owner` | 效果卡 + 完整输入区 |
| 12 | 说话编辑器 / 输入草稿 | `12-speak-editor` / `12b-speak-typed` | 建议、参考句、断言预览完整 |
| 13 | 说出口 → 效果卡 / 用户回复 | `13-speak-result` / `13b-speak-user-reply` | 效果卡（含曲线球提示）+ 输入区完整 |
| 14 | 滚回顶部准备提交 | `14-before-submit-top` | 目标清单、聊天、徽章、效果卡完整 |
| 15 | 提交 → 结算「本局结果」顶/底 | `15-result-top` / `15b-result-bottom` | 弹层 fixed 居中；顶部/底部信息经 `.overlay__body` 滚动完整可达；固定底部操作条可见 |
| 16 | 切换「复盘」顶/底 | `16-debrief-top` / `16b-debrief-bottom` | 指标/徽章墙/习惯承诺完整可达 |
| 17 | 点「下一关」→ 第 2 关概念卡 | `17-level2-concept-card` | 完整居中；滚动背后页面 200px 时位置不变（y=141） |
| 18 | 概念卡「开始」→ 第 2 关准备 | `18-level2-prep` | 完整，无裁切 |

- 两个视口（1072×879 @1.5 与 1600×1000 @1）全部 26 个步骤通过；除上述 01（视频 cover 裁切）、15/15b/16/16b（结算与复盘弹层 `.overlay__body` 的有意滚动）外，所有页面的祖先裁切数均为 0，全部无横向溢出，无控制台异常。
- 模态框滚动诊断：`helpScrollProbe` before/after 位置一致（`pos: fixed`）、`modalScrollProbe` result 弹层 y 67 → 67、`conceptScrollProbe` y 141 → 141；`resultStyleProbe` 正文色 `rgb(215, 227, 244)`。
- 原始证据：`playthrough/playthrough-1072x879@1.5.json`、`playthrough/playthrough-1600x1000@1.json`；Win7 单文件构建复跑 1072×879@1.5 结果一致（`win7-playthrough-1072x879@1.5.log`）。
- 截图右侧的粉色圆形悬浮按钮来自宿主浏览器安装的翻译扩展，不属于本应用 UI。

## 4. 门禁

- 主仓定向：`npx vitest run tests/ui/workbenchLayout.test.tsx -c vitest.config.ts` → 18/18 通过（修复前新增/更新的 3 条断言先红）。
- 主仓：`npm run test:client` → **122 files / 1321 tests** 通过；`npm run test:server` → **18 files / 186 tests** 通过；`npm run typecheck`（client + server + node）通过；`npm run build` 通过。
- 玩家流程逐页走查（主仓 dist）：`playthrough.mjs --vp=1072x879 --dpr=1.5` 与 `--vp=1600x1000 --dpr=1` 均退出码 0，26 步骤全部审计通过；模态框滚动诊断位置不变。
- Win7 仓：`npx vitest run tests/ui/workbenchLayout.test.tsx -c vitest.config.ts` → 18/18；`npm run test:client` → **122 files / 1321 tests** 通过；`npm run typecheck:client` 通过；`npm run build:win7` 通过；单文件 dist 复跑 `playthrough.mjs --vp=1072x879 --dpr=1.5` 通过。
- `git diff --check` 通过；未 commit / 未 push。

## 5. Win7 发布产物（重建后）

- `D:\LLM模拟器-win7\dist\index.html`：900,071 bytes，SHA-256 `B9602AD245AA135B76E0FF2E245C1B9736403ABA8E4029023301133B9EADF04E`。
- `D:\LLM模拟器-win7\dist\intro\first-person.mp4`：7,383,530 bytes（未变），SHA-256 `1810CC59820CFEA9BF00B3EA4277C00106C99653B8DC853D6F5615AC17E20616`。
- `D:\LLM模拟器-win7\README-win7.md`：16,444 bytes，SHA-256 `17012AF71406D8D6C83563676DE0BE4F1307F709F3577F571253FFA24346DB19`。
- `D:\LLM模拟器-win7\dist-win7.zip`：7,658,136 bytes，SHA-256 `3AB49BEBA26AFCFC986F1F9C005D0829F6B05EDFC611E0EE1D5CC98FB53BA47B`（提交后重新打包；zip 内时间戳变化会改变哈希）；3 个条目（index.html、intro/first-person.mp4、README-win7.md）逐一哈希校验 OK。
- Win7 单文件 dist 复跑 `repro.mjs`（1072×879、1600×1000）与 `playthrough.mjs`（1072×879@1.5）：文档尺寸、自然高度、祖先裁切 0、执行后 `effect.inView = 1` / `dock.inView = 1`、模态框滚动位置不变、无控制台异常，与主仓 dist 一致。
- Linux 安装包（主仓 `npm run build:linux` + `npm run smoke:linux`）：`dist-linux/Agent-Internals-Setup-2.0.0-linux.run` 7,749,152 bytes，SHA-256 `72354cf1ddbcea038d28c6c1936e11b2b9f5b11504ab9cfc5bfb1b0bfb69bfc1`（内含 8 个文件，payload sha256 `555a8297…c5c6`）；冒烟 7 步全部 PASS（安装/启动与 HTTP/升级保留 .env/卸载/损坏包拒绝/非法前缀拒绝）。
- 提交与推送（2026-12-22）：主仓 `cbf118b`（workbench 自然高度 + 模态修复）、`2e95535`（Linux .run 打包）已推送 `origin/main`；Win7 仓 `8e3e327` 已推送 `github/win7`。

## 6. 变更文件

- 主仓：`src/styles/layout.css`、`src/styles/components.css`、`src/ui/workbench/Workbench.tsx`、`tests/ui/workbenchLayout.test.tsx`、`README.md`、`docs/superpowers/specs/2026-12-22-workbench-natural-flow-design.md`、`docs/superpowers/plans/2026-12-22-workbench-natural-flow.md`、`.superpowers/sdd/workbench-natural-flow/`（`repro.mjs`、`playthrough.mjs`、`qa-summary.json`、`playthrough/playthrough-*.json`、本报告；日志与截图本地保留）。
- Win7 仓：同上（另同步 `README-win7.md`、`README.md`）+ 重建的 `dist/`、`dist-win7.zip`（dist/zip 不入 git）。

## 7. 说明与限制

- 工作台现在是「按内容自然高度 + 整页纵向滚动」：视口不够高时页面变长（1072×879 约 1960px），顶栏/底栏随页面滚动，需要滚动查看底部属性区；这是为保证任何区块不被截断而做的取舍，取代了「固定 100vh 内部嵌套滚动」策略（含 2026-12-17 的 ≤760px 特例，特例已删除）。
- 动作完成后自动滚动到新效果卡/响应中提示；焦点回编辑器不滚动页面（`preventScroll`），键盘焦点仍落到对应控件。
- 未改业务逻辑、数据、评分、可达性、动画；<1024px 静态提示与所有既有交互测试保持不变。
- 结算/复盘弹层保留内部滚动区（`.overlay__body`，max-height 56vh）与固定底部操作条；这是模态弹层的有意滚动，顶/底截图确认全部内容可达。
- 逐页走查发现并一并修复了整页可滚动后模态框随文档漂移（`dialog.overlay__panel` 被 HUD 规则覆盖 position）与 UA 正文色变黑（显式 `color: var(--c-text)`）问题；弹层现在始终固定居中。
- 截图右侧的粉色圆形悬浮按钮来自宿主浏览器安装的翻译扩展，不属于本应用。
