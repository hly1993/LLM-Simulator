# 收口报告：闯关首次进入关卡自动展示推理动画浮层

- 日期：2026-12-16
- 用户需求：希望在正常闯关中也能看到推理动画；经确认：**首次进入关卡时自动出现**、**每个存档只出现一次**、浮层能力为**播放 + 预设切换**，并保留侧栏手动重看按钮。
- 设计规格：`docs/superpowers/specs/2026-12-16-game-animation-auto-overlay-design.md`（用户已批准）
- 实现计划：`docs/superpowers/plans/2026-12-16-game-animation-auto-overlay.md`（用户批准 Native 直接实现；20 个实际步骤已全部勾选）
- 状态：**完成**；独立审查（`review.md`）结论 **PASS**（无 blocker/major）；审查列出的 minor 已顺手处理；未 commit/push；dev server 已停止。

## 1. 交付摘要

- 新增 `src/ui/components/GameAnimationModal.tsx`：闯关中的推理动画模态浮层。
  - `ModalDialog` + `LlmProcessAnimation`；标题「推理动画：模型如何读懂一张图」；预设「月夜灯塔 / 橘猫窗台」（切换即 `key` 重挂载、从头播放）；关闭按钮「关闭并继续」；`Esc` 关闭。
  - 浮层内只有播放/暂停、分幕、上一幕/下一幕、重播、速度与预设切换；**无文案编辑、无图片上传**。
  - 打开/切预设后焦点落到动画播放/暂停按钮；Space 不误关浮层；关闭后 `ModalDialog` 归还焦点。
  - 不卸载 `GameScreen`；关闭后留在同一局。
- 新增 `src/storage/gameAnimationSeen.ts`：独立「已看」标记（`llm-agent-sim/game-animation-seen='1'`），不进 `SaveFile` schema；try/catch 隐私模式降级。
- 修改 `src/ui/screens/GameScreen.tsx`：
  - 每次进入关卡（`GameScreen` 挂载）判定一次：`view.result === null && !quickMode && !hasSeenGameAnimation()` → 自动打开浮层；已结算存档恢复时不弹，避免与 `ResultOverlay` 叠加。
  - 自动浮层显示时若 `forcedConcept=true`，概念卡延后；关闭动画后才显示概念卡；`onConceptSeen` 仍由概念卡关闭触发。
  - 浮层打开时 `useKeyboard` 停用；关闭后恢复。`closeGameAnimation` 写入已看标记并处理待显示概念卡。
  - 关闭/Esc 写已看；自动显示本身不写；`quickMode` 跳过自动且不写；手动观看后关闭照常写已看。
  - 侧栏 `.brief-actions` 新增「推理动画」按钮（`data-testid="open-game-animation"`），可随时手动重看同一浮层。
- 修改 `src/App.tsx`：`resetSave()` 调用 `clearGameAnimationSeen()`（标题页重置存档后新存档可再次看到自动浮层）。
- 修改 `src/styles/llm-animation.css`：追加 `.llm-anim-game-modal` / `.llm-anim-game__*` 样式（作用域全部 `.llm-anim*`，无禁用 CSS 特性）；1600×1000 与 1024×768 实测无内部滚动、无横向溢出。
- 修改 `tests/setup.ts`：`beforeEach` 默认写入已看标记（与 intro-seen 同理），既有测试代表「已看」；新测试显式移除复现首次。
- 新增测试：
  - `tests/storage/gameAnimationSeen.test.ts`（2 项）
  - `tests/ui/GameAnimationModal.test.tsx`（4 项）
  - `tests/ui/gameAnimationOverlay.test.tsx`（12 项：首次自动/概念卡排队/标记、已看、quickMode、Esc、已结算存档不自动弹、手动重看/预设/草稿保留/无编辑上传/焦点归还、键盘 `1/s/?` 隔离与恢复、reduced opt-in、quickMode 手动关闭写标记、App 今日挑战状态保持与存档不变、重置存档清标记后再次自动弹、reduced 不写回偏好）。
- 文档：`README.md`「多模态推理动画（游戏内）」新增「闯关中的自动浮层与手动重看」及参考；`standalone/README.md` 路线 B 状态/证据同步；新 spec/plan 与 SDD 报告/QA 已写入 `.superpowers/sdd/game-animation-auto-overlay/`。

## 2. 文件哈希（SHA-256）

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `src/storage/gameAnimationSeen.ts` | 789 | `96EDAEE8211C47CBF5D56D9DEBE1AD46E475D038BB3A43C875E9A5E416F14305` |
| `src/ui/components/GameAnimationModal.tsx` | 3,391 | `161956BD2BDA773C0458DDF1C588D127AB817FADE307E8EED62EEDDF3CEDF32F` |
| `src/ui/screens/GameScreen.tsx` | 31,008 | `3C1648DE93D56695B4FB472E77418F0CA4203D9CA671CCC5CCF95FBADE6353F4` |
| `src/App.tsx` | 18,540 | `FA4012C99485B8E0A7D344D4C5BB66556CF477E609F7346140AD9049BFC1FA95` |
| `src/styles/llm-animation.css` | 14,088 | `FDC2C5E4B5D9E176B9D97BAC0831689423DCE660350691D4953C19C5058CDDF9` |
| `tests/setup.ts` | 3,019 | `4C35C9D707E43BDEA44ED4176BA1E45D8C43211B3A42E2A68E5E0665CC853154` |
| `tests/storage/gameAnimationSeen.test.ts` | 1,598 | `F985313D3805E37A9360279D04B68818F1E4D2259A5CD34673A2940A5B7FB38C` |
| `tests/ui/GameAnimationModal.test.tsx` | 5,513 | `080286C329DFB3CB64BE638894DE59C5179FE9F33AF49D222DDD67CF41D9B345` |
| `tests/ui/gameAnimationOverlay.test.tsx` | 11,437 | `B27455A15A20434B1533B39ED416F292DCDD5BBB31B8F2D273CDC497E3A625D6` |
| `standalone/llm-process-animation.html`（未改） | 185,214 | `611FF3F42E6E9C16B6106537EF8BDA5EF340AD00C9DD7972AED8375780A90729` |

> 上表为最终代码/测试/CSS 定稿后哈希；文档与 SDD 报告不参与代码哈希。`standalone/llm-process-animation.html` 仍为上一轮的 185,214 bytes / 同哈希，未改动。

## 3. 验证命令与结果

```powershell
# 定向新增 3 个测试文件
npx vitest run tests/storage/gameAnimationSeen.test.ts tests/ui/GameAnimationModal.test.tsx tests/ui/gameAnimationOverlay.test.tsx --reporter=dot
# → 3 files / 18 tests passed

# 定向回归（含 GameScreen/appFlows/既有动画屏 CSS 静态断言）
npx vitest run tests/ui/gameAnimationOverlay.test.tsx tests/ui/GameAnimationModal.test.tsx tests/storage/gameAnimationSeen.test.ts tests/ui/GameScreen.test.tsx tests/ui/appFlows.test.tsx tests/ui/llmAnimationScreen.test.tsx --reporter=dot
# → 6 files / 61 tests passed

npm run test:client -- --reporter=dot   # 84 files / 679 tests passed
npm run test:server -- --reporter=dot   # 18 files / 180 tests passed
npm run typecheck                       # client + server 均通过
npm run build                           # 通过：136 modules；JS 593.49 kB / gzip 190.36 kB（仅既有 >500kB 警告）
git diff --check                        # 无输出
```

- 改动范围检查：已跟踪修改为本任务相关的 `src/App.tsx`、`src/ui/screens/GameScreen.tsx`、`src/styles/llm-animation.css`（新文件未跟踪）、`tests/setup.ts`、`README.md`、`standalone/README.md`，以及上一轮路线 B 未提交的工作树（`src/main.tsx`、`tokens.css`、TitleScreen/LevelSelectScreen、`src/features/llm-animation/`、`src/ui/screens/LlmAnimationScreen.tsx`、相关测试、旧 spec/plan）；未修改 `server/`、`shared/`、`tests/server/`、`.env*`、`package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、既有 spec/plan 与 `standalone/llm-process-animation.html`。
- 工作区另有未跟踪 `posters/` 目录（非本任务创建，未触碰）。
- 浏览器 QA（Edge headless + CDP；`.superpowers/sdd/game-animation-auto-overlay/qa/`，10 张截图 + `qa-results.json`）：
  - `consoleErrors=0`、`exceptions=0`、`externalRequests=0`（876 条请求全部本地）；`logErrors=7` 为 7 次页面 reload 的 `/favicon.ico` 404（仓库原有，无 favicon）。
  - 首次进入自动浮层：`data-playing=true`、`data-reduced=false`、marker=null、无编辑/上传、焦点在 `BUTTON.llm-anim__play`；概念卡不叠加；关闭后 marker='1'、概念卡出现（焦点 `brief-deploy`）。
  - 1600×1000：弹窗 1180×911（内部 `scrollHeight=909/clientHeight=909`、无内部滚动、无横向溢出）；1024×768：弹窗 980×694（内部 692/692）、播放器区 779×592、文档 `scrollWidth=1024`。
  - 手动重看/切橘猫正常、关闭后输入草稿仍在；刷新第二次进入不自动弹；quickMode 不弹且 marker=null，关闭 quickMode 后再次出现；重置存档清除 marker 后再次自动弹；reduced 初始静帧（10.00、无 rAF、按钮「播放动效」）→ 点击 opt-in 播放；1024×768 关卡侧栏手动按钮存在。
  - 详细结果见 `qa-report.md` 与 `qa-results.json`。

## 4. AC 通过情况

| AC | 结果 | 证据 |
|---|---|---|
| AC-GAME-ANIM-01 | PASS | 自动显示/不叠概念卡/显示不写 marker/焦点与布局 QA；已结算存档不自动弹（单元测试） |
| AC-GAME-ANIM-02 | PASS | 关闭后概念卡出现、`onConceptSeen` 正常；forcedConcept=false 直接回关卡（测试） |
| AC-GAME-ANIM-03 | PASS | 关闭按钮/Esc 写独立 key；SaveFile keys 不含 marker；重置存档清标记并再次出现 |
| AC-GAME-ANIM-04 | PASS | 已看/quickMode 不弹；quickMode 不写 marker；关闭 quickMode 后首次出现；手动关闭 quickMode 写 marker |
| AC-GAME-ANIM-05 | PASS | 预设切换从头播放；播放/暂停/切幕/重播/速度均在组件内；无编辑/上传入口 |
| AC-GAME-ANIM-06 | PASS | reduced 静帧、无 rAF、「播放动效」可点；opt-in 不写回 `prefs.reduceMotion` |
| AC-GAME-ANIM-07 | PASS | 浮层打开时 `1/s/?` 不触发游戏动作；关闭后恢复 `1`/`?`；动画内 Space/←/→/R 测试；焦点归还 |
| AC-GAME-ANIM-08 | PASS | 1600×1000 与 1024×768 浮层无内部滚动/无横向溢出、控件可见；CSS 作用域与禁用特性通过既有断言 |
| AC-GAME-ANIM-09 | PASS | 侧栏「推理动画」按钮打开同一浮层、可切预设/关闭、草稿保留、可重开；不自动打开 |
| AC-GAME-ANIM-10 | PASS | 今日挑战（非持久化模式）开关浮层后仍同局、草稿保留、存档 JSON 不变；无网络/LLM/引擎调用 |
| AC-GAME-ANIM-11 | PASS | 定向 18/61、客户端 679、服务端 180、双 typecheck、build 通过；无依赖/受保护文件改动 |
| AC-GAME-ANIM-12 | PASS | README/standalone README、新 spec/plan、task 1–3 报告、qa-report、review、本报告与 plan 勾选均已同步 |

独立审查 `review.md` 结论 PASS；无 blocker/major。审查 minor 处置：F-01 已修复（`view.result === null` 守卫 + 已结算存档测试）；F-02 已补测（键盘 `1`、Space 不关闭、焦点归还、quickMode 手动关闭写 marker、reduced 不写偏好）；F-03 README/standalone README 措辞修正；F-04 本报告/plan 已生成。`review.md` 中「final-report 待生成」的记录为审查当时状态，现已满足。

## 5. 已知限制

- 每个存档自动出现一次；标记保存在 localStorage 并只由标题页「重置存档」清除（不随 `save.run`/关卡变化）；隐私模式 localStorage 不可写时无法记住已看，之后进入关卡可能重复自动弹出（组件按 try/catch 正常降级）。
- 浮层内仅播放与预设切换，不提供编辑/上传；完整动态文案/图片仍在标题页「推理动画」完整屏。
- `quickMode` 会跳过自动浮层；手动打开后关闭仍写已看标记；未关闭就刷新时下次仍会出现（尚未写标记）。
- 恢复已结算存档（带 `result` 的 `initialState`）不自动弹，避免与结算层叠加。
- 7 条 QA `logErrors` 均为仓库原有 `/favicon.ico` 404；`npm run build` 有既有 chunk >500kB 警告；现有 GameScreen/App 测试存在既有 React `act(...)` 警告。
- "正常闯关" 覆盖按钮/焦点/键盘/模态交互，但未用真实屏幕阅读器/对比度工具人工验证；<1024px 不在本轮保证范围。
- 浏览器 QA 由 Captain 执行并在 Edge headless 检查了 10 张截图；独立审查抽查了关键截图与 JSON，未逐张重跑浏览器。
- 未 commit/未 push；dev server 已停止；工作区 `posters/` 非本任务创建，未触碰。
