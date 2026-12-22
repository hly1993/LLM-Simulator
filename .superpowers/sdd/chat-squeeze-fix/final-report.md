# 工作台聊天流挤压修复 · 最终报告

- 日期：2026-12-22
- 触发：用户反馈「进入任务后，用户聊天窗口还是被挤得看不见，能滚动但是可视窗口只有一行，滚动没有意义」。
- 结论：**PASS**；主仓与 Win7 仓已同步，未 commit / 未 push。

## 1. 复现与根因

用当前 dist 在 Edge headless（CDP）真实进入任务（运行阶段，任务简报默认展开）实测：

| 视口 | 修复前 `.wb-stream` | 修复前 `.wb-brief` | 修复前 `.wb-input-dock` |
|---|---:|---:|---:|
| 1024×768 | 0px | 261px | 291px |
| 1280×800 | 0px | 272px | 296px |
| 1366×768 | 0px | 261px | 280px |
| 1600×900 | 0px | 306px | 348px |
| 1600×1000 | 0px | 340px | 398px |
| 1920×1080 | 32px（约一行） | 367px | 411px |
| 2560×1440 | 331px | 428px | 411px |

根因：`.wb-center` 固定高度下，`.wb-center__bar` + 默认展开的 `.wb-brief`（max-height 34vh）+ 不可收缩的 `.wb-input-dock`（flex: 0 0 auto，max-height 50%）叠加超过中央高度；`.wb-stream` 为 `flex: 1 1 auto; min-height: 0`，被压成 0–32px。内部 `.chat`（min-height 140px）/`.chat__list`（min-height 120px）仍带自身滚动，因此用户只看到一条缝/一行，滚动的也是被压扁的外层容器。2026-12-17 的矮视口修复只限制了输入区 50%，未计入默认展开的简报，也没有给聊天流保底高度。

## 2. 修复

- `src/ui/workbench/Workbench.tsx`
  - 运行阶段（`phase === 'playing'`）把 `BriefPanel` 渲染到 `.wb-left` 顶部（`brief-drawer`，默认展开、`brief-toggle` 仍可折叠）；准备阶段保持原样（`prep-brief` 仍在中央）。依据设计规格 §8.2「任务简报……不长期占据聊天中心」。
- `src/styles/components.css`
  - `.wb-stream { min-height: 180px; }`：聊天流永远保留可视高度（仍 `flex: 1 1 auto; overflow-y: auto`）。
  - `.wb-input-dock { flex: 0 1 auto; min-height: 0; }`：保留 `max-height: 50%`，极端高度下可收缩并内部滚动，优先保住聊天保底高度。
  - `.wb-brief` 保留 `max-height: 34vh; overflow-y: auto`，在左列内独立滚动。
  - 未改动 ≤760px 内容高度的整页滚动媒体查询、聊天/效果卡/自动滚动逻辑与业务代码。
- `tests/ui/workbenchLayout.test.tsx`：新增 2 条测试（先红后绿）——运行阶段简报在左列且不在中央、默认展开/可折叠；`.wb-stream` 保底 180px、`.wb-input-dock` 可收缩、`.wb-brief` 仍受 34vh 限制。
- 文档：`docs/superpowers/specs/2026-12-22-workbench-chat-squeeze-fix-design.md`、`docs/superpowers/plans/2026-12-22-workbench-chat-squeeze-fix.md`；`README.md` / `README-win7.md` 同步布局说明。
- Win7 仓 `D:\LLM模拟器-win7`：同步上述源码/测试/文档与 README，重建单文件 `dist/` 与 `dist-win7.zip`（3 条目）。

## 3. 修复后实测（真实浏览器）

主仓 dist（Edge headless/CDP）与 Win7 单文件 dist（`vite preview` 托管同一构建产物）结果一致：

| 视口 | `.wb-stream` | `.wb-chat` | `.wb-input-dock` | 输入区/中央 | 简报在左列 | 横向溢出 |
|---|---:|---:|---:|---:|---|---|
| 1024×768 | 214px | 140px | 277px | 0.48 | 是 | 无 |
| 1280×800 | 239px | 140px | 296px | 0.50 | 是 | 无 |
| 1366×768 | 223px | 140px | 280px | 0.50 | 是 | 无 |
| 1600×900 | 291px | 165px | 348px | 0.50 | 是 | 无 |
| 1600×1000 | 341px | 213px | 398px | 0.50 | 是 | 无 |
| 1920×1080 | 407px | 260px | 411px | 0.47 | 是 | 无 |
| 2560×1440 | 767px | 260px | 411px | 0.33 | 是 | 无 |
| 1280×720（≤760 整页滚动） | 758px | 260px | 411px | 0.34 | 是 | 无 |

- 通过 UI 输入并发送一条消息后：`chat__turn` 3 条；`.wb-stream` 高度在 287–767px，可滚动查看效果卡（1024×768：stream 287px，scrollTop 可达 235px）；无横向溢出，无控制台异常。
- 截图：`.superpowers/sdd/chat-squeeze-fix/shots/after-*.png`、`after-send-*.png`；数据：`repro-before.json`、`repro-after.json`、Win7 仓 `.superpowers/sdd/chat-squeeze-fix/win7-repro-after.json`。
- 手工确认：1024×768 聊天面板与首条「用户」消息可见；任务简报在左列顶部（34vh 内部滚动）且默认展开，下方文件/上下文可经左列滚动到达；输入区完整可用。

## 4. 门禁

- 主仓：`npx vitest run tests/ui/workbenchLayout.test.tsx -c vitest.config.ts` → 17/17 通过（修复前新增 2 条失败：简报不在左列、stream 无 180px 保底）。
- 主仓：`npm run test:client` → **122 files / 1305 tests** 通过；`npm run typecheck`（client+server）通过；`npm run build` 通过。
- Win7 仓：`npm run test:client` → **122 files / 1305 tests** 通过；`typecheck:client` 通过；`npm run build:win7` 通过。
- `git diff --check` 通过；未 commit / 未 push。

## 5. Win7 发布产物（重建后）

- `D:\LLM模拟器-win7\dist\index.html`：896,932 bytes，SHA-256 `B022DC23A48A252789B8E97650F7225139CCD4236C56D3BBBF2C4C88707254E6`（含 `min-height:180px` 等布局修复标记，以及概念卡标题「接地：说有出处的话」）。
- `dist\intro\first-person.mp4`：7,383,530 bytes（未变），SHA-256 `1810CC59820CFEA9BF00B3EA4277C00106C99653B8DC853D6F5615AC17E20616`。
- `README-win7.md`：14,425 bytes，SHA-256 `FF80BB53069BBEAFD48D308706EEA6394E091E09355AE4CB9D196D2DC62084ED`。
- `D:\LLM模拟器-win7\dist-win7.zip`：7,660,898 bytes，SHA-256 `655EC9793EE6DF98D66BBBBC8A5476823FAB3EBEF039EFEFDC7C035F791941F0`；3 个条目（index.html、intro/first-person.mp4、README-win7.md）逐一哈希校验 OK。

## 5.1 后续文案修正（2026-12-22）

- 用户指出概念卡标题「接地：说得出处的话」有语病（易误读为“说得出/处的话”）。已改为「接地：说有出处的话」，同步 `src/levels/concepts.ts`、`docs/superpowers/specs/2026-12-14-agent-internals-v2-design.md` 及 Win7 仓；主仓 `npm run build`、Win7 `npm run build:win7` 与上述 zip 均已重建并复算哈希。
- 相关定向测试：`tests/levels/allLevels.test.ts`、`tests/ui/LevelSelect.test.tsx`（主仓与 Win7 仓均 18/18 通过）。

## 6. 变更文件

- 主仓：`src/ui/workbench/Workbench.tsx`、`src/styles/components.css`、`tests/ui/workbenchLayout.test.tsx`、`README.md`、两个 docs 文件。
- Win7 仓：同上（`README-win7.md` 另更新说明）+ 重建的 `dist/`、`dist-win7.zip`。

## 7. 说明与限制

- 运行阶段任务简报改在左列顶部是本次为释放中央聊天高度做的布局调整（符合设计规格 §8.2）；准备阶段交互不变。
- 未改动效果卡在聊天流末尾滚动呈现的既有行为；发送后若效果卡较长，聊天流仍可向上滚动查看历史消息。
- 宽度 <1024px 的静态提示、≤760px 内容高度的整页滚动策略、业务/数据/测试语义均未改动。
