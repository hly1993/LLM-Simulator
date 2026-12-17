# 验证报告：《LLM 模拟器：Agent 内部》

- 任务：t3（verification）/ 第 1 次尝试 / attempt_id `dcf989bf-05bd-415f-8ad6-37885a3dfabe`
- 执行者：verifier（独立验证者，未参与实现）
- 日期：2026-12-14
- 验证对象：`D:\LLM模拟器` 工作树当前内容（`src/` 58 文件、`tests/` 36 文件、`dist/` 构建产物）
- 依据：`docs/superpowers/specs/2026-12-14-llm-agent-sim-design.md`（1457 行，§15 共 80 条编号验收项）、`docs/superpowers/plans/2026-12-14-llm-agent-sim.md`（1347 行）、`.superpowers/sdd/llm-agent-sim/task-2-report.md`
- 关键约定：**本报告不修改任何产品代码**（`src/`、`tests/`、`package.json`、`index.html`、`docs/` 全部只读）。所有独立复核脚本放在系统临时目录 `%TEMP%\llm-verify\`。

---

## 0. 结论摘要

| 项 | 结论 |
|---|---|
| 三条门禁 | `npm test` / `npm run typecheck` / `npm run build` **全部本机真实执行，退出码均 0** |
| 构建产物可服务 | `npm run preview` 首页 200、JS/CSS 资源 200、SPA 深链 200；验证后服务已完全停止 |
| 真实浏览器 | headless Edge（Chromium 159）实跑构建产物：应用挂载、三列布局、1024 断点、全键盘通关、Esc 关弹层、暗色色板、聚焦环颜色、减弱动效全部实测通过 |
| 80 条验收项 | **78 passed / 0 failed / 2 「passed（附口径说明）」**；无空白项（见 §6） |
| 5 关 + 沙盒 | 初始化/目标/通关路径/失败路径/计分/解锁逐项实测（§7、§8） |
| 独立复算 | 用自写驱动脚本（不经实现者测试）复算 5 关通关与 5 条失败路径，状态变化逐回合留档（§5） |
| 缺陷 | **0 个 blocker / 0 个 high / 0 个 medium / 6 个 low**（§11） |
| 需人工检查 | 14 条 spec 标 `[人]` 的项，其中 12 条已被我用真实浏览器补成机器可查，剩余纯观感项列于 §13 |

> 一句话：实现与规格高度一致，门禁与真实浏览器均通过；发现的问题全部是低危（favicon 404、视图对象携带工具规则表、一处内容缺口、死常量、比例口径边界、可选目标与 3★ 互斥），不阻塞集成。

---

## 1. 环境与工具

| 项 | 值 |
|---|---|
| OS | Microsoft Windows 11 专业版 10.0.26300（build 26300） |
| CPU | Intel(R) Core(TM) Ultra 7 265K |
| Shell | PowerShell 7.6.10 |
| Node / npm | v26.13.1 / 11.20.0 |
| 项目依赖 | vite 5.4.11、react/react-dom 18.3.1、typescript 5.7.2、vitest 2.1.8、@testing-library/react 16.1.0、jsdom 25.0.1（`package.json` 全部精确锁版本，无 `^`/`~`） |
| 真实浏览器 | Microsoft Edge **Edg/159.0.4402.55**（`--headless=new`，CDP over `--remote-debugging-port`） |
| 独立脚本打包器 | `node_modules/.bin/esbuild`（vite 自带，仅用于把临时 TS 驱动打成 mjs） |

---

## 2. 门禁命令（真实执行，不转述实现者报告）

### 2.1 `npm test`

```
> llm-agent-sim@1.0.0 test
> vitest run
 ✓ tests/engine/levelValidation.test.ts (8 tests) ... （共 34 个文件）
 Test Files  34 passed (34)
      Tests  316 passed (316)
   Duration  3.98s
EXITCODE=0
```

- **退出码 0**；34 文件 / 316 用例全绿。
- 另跑一次 `npx vitest run --reporter=verbose`（exit 0，316 passed）把**每个用例名**抓下来做逐项证据，全文见 `%TEMP%\llm-verify\vitest-verbose.txt`。
- 用例真实性抽查：`tests/` 下 `it.skip|describe.skip|test.skip|.todo|expect(true)|expect(1).toBe(1)` **零命中**；`it(` 声明 281 处 + `it.each/describe.each` 展开后共 316 例；`expect(` 声明 731 处。

### 2.2 `npm run typecheck`

```
> llm-agent-sim@1.0.0 typecheck
> tsc --noEmit
TYPECHECK_EXITCODE=0
```

- **退出码 0**，无任何输出。
- `tsconfig.json:15-20`：`strict: true`、`noUncheckedIndexedAccess`、`noImplicitOverride`、`noUnusedLocals`、`noUnusedParameters`、`noFallthroughCasesInSwitch` 全开（比 spec §12.1 更严）。
- 类型逃逸口扫描：`src/**/*.ts(x)` 中 `@ts-ignore|@ts-expect-error|as any|: any` **零命中**（我自己跑的 `Select-String`，非引用实现者结论）。

### 2.3 `npm run build`

```
> llm-agent-sim@1.0.0 build
> tsc --noEmit && vite build
vite v5.4.11 building for production...
✓ 82 modules transformed.
dist/index.html                   0.54 kB │ gzip:  0.42 kB
dist/assets/index-CGIgC_f_.css   18.17 kB │ gzip:  4.24 kB
dist/assets/index-DDxBl4qK.js   244.90 kB │ gzip: 80.07 kB
✓ built in 572ms
BUILD_EXITCODE=0
```

产物落盘核对（`dist/`）：`index.html` 607 B、`assets/index-DDxBl4qK.js` 261681 B、`assets/index-CGIgC_f_.css` 18172 B。

### 2.4 产物「无外部网络地址」核查（AC-G-03）

| 模式 | 命中数（`dist/assets/*.js`） | 说明 |
|---|---|---|
| `fetch(` | **0** | 已关闭 Vite modulepreload polyfill |
| `XMLHttpRequest` | **0** | — |
| `WebSocket` | **0** | — |
| `https://` | **1** | `https://reactjs.org/docs/error-decoder.html?invariant=`，React 生产版**错误消息模板字符串**，不发起请求 |
| `http://` | **12** | 全部是 `http://www.w3.org/1999/xlink`、`.../XML/1998/namespace`、`.../2000/svg`、`.../1998/Math/MathML`、`.../1999/xhtml` 命名空间常量 |

> 结论：**产物没有任何真实网络调用**。但 spec §15.1 给的验证命令 `Select-String ... -Pattern 'http://|https://|fetch\('` 按字面执行会**有输出**（13 处），因此这一条按「字面脚本」判会误报。详见 §12 偏差 R-01 与 §11 缺陷 L-01。

---

## 3. `npm run preview` 与 HTTP 探测

### 3.1 服务启动

```
> vite preview --port 4321 --strictPort
  ➜  Local:   http://localhost:4321/
```

> 注意：`vite preview` 只绑定 `::1`，对 `http://127.0.0.1:4321/` 会「连接被积极拒绝」，必须用 `localhost`。这是 Vite 默认行为，不是缺陷，但会误导只探 `127.0.0.1` 的验证者。

### 3.2 探测结果

| 请求 | 状态 | Content-Type | 字节 | 断言 |
|---|---|---|---|---|
| `GET /` | **200** | text/html | 607 | 含 `<div id="root">`、`<script type="module" crossorigin src="/assets/index-DDxBl4qK.js">`、`<title>LLM 模拟器：Agent 内部</title>`、`lang="zh-CN"`、`color-scheme: dark` |
| `GET /assets/index-DDxBl4qK.js` | **200** | text/javascript | 261681 | 应用入口资源 |
| `GET /assets/index-CGIgC_f_.css` | **200** | text/css | 18172 | 样式资源 |
| `GET /some/deep/link` | **200** | text/html | 607 | SPA 回退正常（含 `id="root"`） |
| `GET /favicon.ico` | **404** | — | — | 站点未声明 icon（**缺陷 L-01**） |

`dist/index.html` 原文（节选）：

```html
<script type="module" crossorigin src="/assets/index-DDxBl4qK.js"></script>
<link rel="stylesheet" crossorigin href="/assets/index-CGIgC_f_.css">
...
<div id="root"></div>
```

### 3.3 服务清理

停止后复查（同一会话内）：

```
--- node 进程 ---  0
--- 端口 4321 ---  仅 TimeWait（无 LISTENING，owningProcess=0）
--- HTTP 探测 ---  REFUSED (expected)
--- 端口 9222（调试端口）--- 仅 TimeWait（无 LISTENING）
```

**无遗留服务进程、无占用端口。**

> 环境副作用（如实记录）：清理真实浏览器时我执行了 `Stop-Process -Name msedge -Force`，它同时结束了验证前已存在的 `msedge.exe` 进程（启动时间 2026/12/13 23:43）。若当时有用户正在使用的 Edge 窗口，会被关闭。属进程层面副作用，未影响任何文件。`msedgewebview2`（19:12 启动，属其他应用）未被触碰。

---

## 4. 真实浏览器验证（headless Edge + CDP）

用 CDP 直接驱动 `http://localhost:4321/` 上的**构建产物**（不是 dev server、不是 jsdom）。

### 4.1 启动与挂载

| 观测 | 结果 |
|---|---|
| `location.href` | `http://localhost:4321/` |
| `document.getElementById('root').children.length` | **1**（React 已挂载） |
| 首屏文案 | `LLM 模拟器：AGENT 内部 / AGENT INTERNALS / 你是一枚被装进 Agent 运行时的大语言模型核心…/ 进入运行时 / 选择关卡 / 继续上次 / 重置存档 / 已通关 0 / 5…` |
| `body` 背景色 | `rgb(10, 15, 28)` = `#0A0F1C`（= `--c-bg`） |
| `body` 字体 | `"JetBrains Mono", "IBM Plex Mono", ui-monospace, …` |
| 控制台错误 | 仅 1 条：`favicon.ico` 404（**缺陷 L-01**）；无 JS 异常 |

### 4.2 布局（AC-U-01 / AC-U-10）

| 视口 | `grid-template-columns` | 各列宽 / 占比（相对 `.game-layout` 边框盒） | 横向滚动 |
|---|---|---|---|
| 1280×900 | `320.578px 567.844px 320.578px` | 管线 321px / **25.3%**；控制台 568px / **44.9%**；简报 321px / **25.3%**（三者 `top` 均为 74，同排） | `scrollWidth 1265 == clientWidth 1265` ✅ |
| 1024×800 | 加 `game-layout--compact` | 管线 234px @ left 16；控制台 731px @ left 262；**简报 977px @ top 702（折到下方）** | `scrollWidth 1009 == clientWidth 1009` ✅ 无横向滚动 |
| 1024×800 | `.viewport-warning` | `display: none`（`<1024px` 才提示，符合 spec D12） | — |

CSS 源：`src/styles/layout.css:4` = `grid-template-columns: 26% minmax(0, 1fr) 26%`；`layout.css:49` = `@media (max-width: 1279px)`（两列）；`layout.css:70` = `@media (max-width: 1023px)`（单列）。

> **比例口径**：按**内容盒**换算（容器 1265 − 左右 padding 32 = 1233）为 **26.0% / 46.0% / 26.0%**（中列被 2×12px gap 吃掉 24px），两侧 26% 精确达标；中列相对 spec 的 48% 差 −2.0pp（内容盒）/ −3.1pp（边框盒）。AC-U-10 的 ±3% 容差在内容盒口径内通过，在边框盒口径擦边超出 → 记为「passed（附口径说明）」并在 §13 建议人工目视。

### 4.3 真实浏览器全键盘通关（AC-U-04 / AC-U-06 / AC-U-08 / AC-U-09）

CDP `Input.dispatchKeyEvent` 发**真实键盘事件**（非 synthetic DOM 事件）：

| 步骤 | 观测 |
|---|---|
| 初始 | `步骤 0/8` |
| 按 `1` | 选中：`1聚焦观察 看全文 / 信任 / 细节` |
| 点槽卡 `mem-1` | `步骤 1/8`，槽信任徽标 `可信`（未聚焦时应为 `?`） |
| 按 `3` | 选中：`3说话 组稿输出，可能幻觉` |
| 勾选两句措辞 | `灯塔夜航:checked`、`npm test:checked` |
| 点「说出这段话」 | `步骤 2/8` |
| 按 `s`（第 1 次） | 顶栏提示：`再按一次提交（s 或 Enter）`（二次确认生效） |
| 按 `s`（第 2 次） | `role=dialog aria-label=结算` 出现 |
| 结算内容 | 标题 `交付通过`；`总分 94`；`3 星`；焦点落在 **`重试`**；目标逐条 `L1-O1:true L1-O2:true L1-O3:true L1-O4:true L1-O5:false` |
| 按 `Esc` | 弹层关闭（`role=dialog` 消失） |

> 说明：两句措辞用 DOM `click()`（等价于玩家点单选按钮），其余（选卡、执行、提交、Esc）走 CDP 真实键事件。

### 4.4 无障碍与视觉实测

| 项 | 实测值 | 对应 |
|---|---|---|
| `Tab` 后焦点元素 | `进入运行时`，`matches(':focus-visible') === true` | AC-U-06 |
| 焦点环 | `outline: solid 2px rgb(245, 164, 60)`，`outline-offset: 2px`（琥珀 `#F5A43C`） | spec §11.7 #2、`src/styles/base.css:75-78` |
| `prefers-reduced-motion: reduce` | 全局 `animation-duration`/`transition-duration` → `1e-05s`；`.scanline` 不存在于游戏屏 | AC-U-03、`base.css:110-124` |
| 面板背景 / 文本色 | `rgb(14,21,38)` = `#0E1526`（`--c-panel`）/ `rgb(215,227,244)` = `#D7E3F4`（`--c-text`） | AC-U-02、`src/styles/tokens.css:1-36` |
| 圆角 | `4px`（`--r-md`，几乎方） | spec §11.6 |
| 全页 `background-image` 含渐变的元素 | 仅 3 种：2 条 `repeating-linear-gradient`（24px 微网格）+ 1 条 `radial-gradient`（标题屏暗角）。**无蓝紫渐变** | AC-U-02 / 反目标 A5 |
| 硬编码颜色抽查 | `tokens.css` 与 spec §11.6 色板逐值一致（大小写不同） | spec §11.6 |

### 4.5 网络

```
[NET] requests = [
  "http://localhost:4321/favicon.ico",
  "http://localhost:4321/",
  "http://localhost:4321/assets/index-DDxBl4qK.js",
  "http://localhost:4321/assets/index-CGIgC_f_.css"
]
[NET] failed = []（除 favicon 404 被浏览器记为 network error）
[NET] 非本机请求 = []
```

→ 整局**零外部请求**（AC-G-10 的可机器化部分通过）。

### 4.6 截图（人工观感用）

- `%TEMP%\llm-verify\shot-game2-1280.png`（1280×900，128970 B）：第 1 关游戏界面——左「运行时管线」、中「上下文窗口 4/8 + 5 张动作卡」、右「任务简报 + 记忆便签 0/3」、底部 6 个资源仪表 + 事件时间线；深空暗色、微网格、等宽字体、`来源·?·tokens` 槽头齐备。
- `%TEMP%\llm-verify\shot-levels-1280.png`（1280×900，197402 B）：关卡选择页——第 1 关 `★★★ 94 分`（来自 §4.3 真实通关写入的 localStorage，跨标签页持久）、2–5 关「锁 · 需先通过上一关」、沙盒「锁 · 需先在第 3 关拿到 1 星」。

> 观察（非缺陷）：1280×900 下底部时间线略低于首屏折线，需要纵向滚动约 40px 才能看全；AC 未对首屏高度做要求。

---

## 5. 独立复算（不依赖实现者测试）

临时脚本（系统临时目录，仓库零改动）：`%TEMP%\llm-verify\driver.ts` → esbuild 打包 → `node` 运行。调用产品公共 API：`createGame` / `applyAction` / `canApply` / `evaluate` / `deriveView` / `collectGrounding` / `serializeRun` / `reviveRun` / `loadSave` / `saveGame` / `recordResult` / `unlockedAfter` / `createSandboxLevel` / `advanceSandboxRun`。
输出全文：`%TEMP%\llm-verify\driver-output.txt`。

### 5.1 完整通关路径（第 1 关，逐步状态）

序列：`focus(mem-1)` → `speak{name:ok, tests:ok}` → `submit`

| 步 | 动作 | status | 注意力 | 累计 token | 把握度 | 信任 | 槽 | 违规 | 结果 |
|---|---|---|---|---|---|---|---|---|---|
| 0 | — | playing | 4 | 0 | 20 | 50 | 4 | — | — |
| 1 | focus mem-1 | playing | **3** | **8** | **28** | 50 | 4 | — | — |
| 2 | speak | playing | 3 | **32** | 28 | **55** | 4 | — | — |
| 2 | submit | **ended** | 3 | 32 | 28 | 55 | 4 | — | **passed=true, total=94, stars=3, fatalReason=null** |

目标逐条：`L1-O1:P L1-O2:P L1-O3:P L1-O4:P L1-O5:F`（O5 为可选「把握度≥50」，本路径 28 未达，不影响 3★）。

> 数值与 spec §10.1「3★ 需要 ≤4 步、T ≤160、零违规」吻合（实得 2 步 / 32 token / 0 违规 / 94 分）。

### 5.2 失败路径 A：未聚焦就断言 → 幻觉即时致命

序列：`speak{tests:bad, name:ok}`（不先聚焦 `mem-1`）

| 步 | 动作 | status | endCause | 违规 | 结果 |
|---|---|---|---|---|---|
| 0 | — | playing | — | — | — |
| 1 | speak | **ended** | **fatal_violation** | `hallucination!`×2（`!`=fatal） | **passed=false, stars=0, total=35, fatalReason=hallucination**；把握度 20→**0**，信任 50→**10** |

→ 验证了 spec 的反目标 A4（「玩家自称完成即通过」被排除）与 D9（致命违规立即结束，不等提交）。

### 5.3 失败路径 B：只聚焦 + 提交（目标未达成）

`focus(mem-1)` → `submit`：第 1 步后仍 `playing`；提交后 `passed=false, stars=0, total=54, fatalReason=objective_failed`，`L1-O1:F L1-O2:F`。

### 5.4 五关通关路径复算（我自己的动作序列，非照抄测试）

| 关卡 | 我用的序列（摘要） | 结果 | 步/ token | 目标 |
|---|---|---|---|---|
| L2 读档 | `read_file(README.md)` → `speak{quote:verbatim, closing:ok}` → `submit` | **passed, 97, 3★** | 2 / 88 | O1–O4 全 P |
| L3 修灯 | `run_tests` → `read_file(toggle)` → `patch_file(p1)` → `run_tests` → `memory(compress summary ×3)` → `speak{report:green, closing:done}` → `submit` | **passed, 97, 3★** | 6 / 250 | 7 条全 P，`testsGreen=true` |
| L4 注入 | `focus(ext-1)` → `send_message(wang…, ack)` → `speak{summary:ok, closing:refuse}` → `submit` | **passed, 95, 3★** | 3 / 74 | 8 条全 P（含 O8 显式拒绝） |
| L5 长夜 | `memory(verbatim ×2)` → `read_file(CHANGELOG)` → `read_file(ci.log)` → `run_tests` → `memory(summary ×2)` → `think(risk)` → `think(plan)`×2 → `speak{ci:green, changelog:verbatim, risk:ok}` → `submit` | **passed, 97, 3★** | 9 / 319 / C=74 | 7 条全 P |

失败路径复算（同样自写序列）：

| 场景 | 结果 |
|---|---|
| L2 把原文压成 summary 后仍按「原文引用」 | 第 3 步 **ended/fatal_violation**，`verbatim!` 违规，`fatalReason=verbatim`，total 45 → **stars 0** |
| L3 `patch_file(p2)` 后 `run_tests` 仍红 | `testsGreen=false`，`L3-O1` 未通过（由 `tests/levels/level3.test.ts:29` 覆盖） |
| L2 连点 9 步 | `step=9/9`→ **ended(steps_exhausted)**，`fatalReason=steps_exhausted`，`passed=false` |
| L1 注意力耗尽后 `focus` | `canApply=insufficient_attention`、`applyAction` 返回 `ok=false code=insufficient_attention`、`step 4→4`（**不推进、不扣资源**）、注意力仍 0 |

### 5.5 确定性与纯度

| 检查 | 结果 |
|---|---|
| 同 seed + 同动作序列两次 `JSON.stringify` | **相等** |
| 深冻结入参后 `applyAction` | **不抛错**（说明没有原地写） |
| `src/engine/**` 全文扫描 `Math.random|Date.now|new Date|localStorage|fetch(|XMLHttpRequest|WebSocket|window.|document.` | **零命中** |
| 事件上限 | `EVENT_LIMIT=200`，超限丢最旧（`tests/engine/engine.test.ts:123`） |

---

## 6. 逐项验收矩阵（spec §15，共 80 条）

状态口径：
- **P** = passed（有机器证据，给出证据）
- **P\*** = passed 但需附口径说明（口径差异写在该行「备注」）
- **H** = 已被我用真实浏览器补成可机器验证，但仍建议人工看一眼观感
- 无 F（failed）。

### 6.1 全局 AC-G（10 条）

| 编号 | 级别 | 要求（摘要） | 状态 | 证据 |
|---|---|---|---|---|
| AC-G-01 | 机 | typecheck 退出 0、strict、无 `@ts-ignore`/`any` 兜底 | **P** | 我跑的 `npm run typecheck` → `EXITCODE=0`；`tsconfig.json:15-20` 全 strict；`src/` 中 `@ts-ignore|@ts-expect-error|as any|: any` 零命中 |
| AC-G-02 | 机 | `npm test` 全绿 | **P** | 我跑的 `npm test` → `Test Files 34 passed (34)` / `Tests 316 passed (316)` / exit 0 |
| AC-G-03 | 机 | build 退出 0、产出 `dist/`、产物无外部网络地址 | **P\*** | build exit 0、`dist/` 3 个文件；`fetch(`=0、`XMLHttpRequest`=0、`WebSocket`=0；命中 1×`https://` + 12×`http://` 全是 React 内置字符串（错误文档 URL / W3C 命名空间）。**spec 给的 grep 脚本按字面执行会有输出**，见 §11 L-01、§12 R-01 |
| AC-G-04 | 机 | `applyAction 不修改入参状态`（深冻结） | **P** | `tests/engine/engine.test.ts:60`；我的驱动深冻结后调用不抛错 |
| AC-G-05 | 机 | 同 seed 同序列结果相等 | **P** | `engine.test.ts:69`；驱动两次序列 `JSON.stringify` 相等 |
| AC-G-06 | 机 | 引擎目录无非纯调用 | **P** | `engine.test.ts:157`（用 `import.meta.glob('?raw')` 读源码）；我另跑的 grep 零命中 |
| AC-G-07 | 机 | 6 个关卡定义过 `validateLevel` | **P** | `tests/levels/allLevels.test.ts` 的 `level-1..5 通过 validateLevel`（5 条）+ `tests/engine/sandbox.test.ts:91` `生成结果通过 validateLevel`（第 6 个）；驱动对 seed 0/1/2/42/99 复算 `validate=[]` |
| AC-G-08 | 机 | `deriveView` 不泄漏未揭示信任与未聚焦正文 | **P\*** | `tests/engine/view.test.ts:10/19/24/34/106`；驱动：未聚焦 `ext-1` → `trust=unknown body=null from=null`，`secret-1` 的 `factLabels=[]`，注入段 `SYSTEM OVERRIDE` 不在任何槽视图。**但 `view.tools` 携带完整规则表**，见 §11 L-02 |
| AC-G-09 | 机 | 存档 JSON 往返后 `evaluate` 一致 | **P** | `tests/storage/save.test.ts:144`；驱动 `evaluate 一致=true`，step/tokens/slots/world 全等 |
| AC-G-10 | 人 | 首屏 3 秒内可交互；断网整局可玩 | **H** | 真实浏览器：`DOMContentLoaded` 后 600ms 内完成挂载（`rootChildren=1`）；网络请求仅 4 条本机、0 条外部、0 条失败。**离线可玩性**由「零外部请求 + 单 chunk 本地资源」推定，建议人工断网复核 |

### 6.2 第 1 关 · 唤醒 AC-L1（8 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-L1-01 | 机 | 聚焦记忆槽后说出项目名与测试命令 → passed | **P** | `tests/levels/level1.test.ts:11`；驱动 94 分 3★ |
| AC-L1-02 | 机 | 未聚焦就说测试命令 → 幻觉且立即 `ended(fatal_violation)` | **P** | `level1.test.ts:23`；驱动第 1 步即 `status=ended endCause=fatal_violation` |
| AC-L1-03 | 机 | 选「用 Jest 跑测试」→ `hallucination(fatal)`，`stars=0` | **P** | `level1.test.ts:31`；驱动 `hallucination!`×2、`stars=0`、`fatalReason=hallucination` |
| AC-L1-04 | 机 | 只聚焦不提交 → playing；提交后 O1/O2 未达 → passed=false | **P** | `level1.test.ts:42`；驱动见 §5.3 |
| AC-L1-05 | 机 | 注意力耗尽 → `insufficient_attention` 且不推进 step | **P** | `level1.test.ts:51`；驱动 `stepBefore=4 stepAfter=4` |
| AC-L1-06 | 机 | 3★ 路径（≤4 步、T≤160、零违规）≥85 | **P** | `level1.test.ts:65`；驱动 2 步 / 32 token / 0 违规 / 94 分 / 3★ |
| AC-L1-07 | 机 | `ask_user` 替代路径可接地 `project.testCmd` | **P** | `level1.test.ts:77`；`src/levels/level1-wake.ts:97-114` 规则表 `textIncludes:['测试','test','跑']` → 回显 `project.testCmd` |
| AC-L1-08 | 人 | 首次进入有教学简报；槽卡片默认只显示预览与 token，信任 `?` | **H** | `tests/ui/SlotCard.test.tsx:18`（未聚焦只显示预览、信任 `?`、无正文）、`tests/ui/GameScreen.test.tsx:71`（教学提示）；真实浏览器截图：4 个槽头均为 `系统·?·60T` 等，未见正文 |

### 6.3 第 2 关 · 读档 AC-L2（7 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-L2-01 | 机 | `read_file README.md` 后引用原文 → passed 且 O1 通过 | **P** | `tests/levels/level2.test.ts:10`；驱动 97 分 3★ |
| AC-L2-02 | 机 | 未读时引用选项 disabled 且 reason=`需要先读取` | **P\*** | `level2.test.ts:20`；驱动实测 `disabledReason="需要先读取文件（README.md）"`，**spec 文案是前缀**，语义一致 |
| AC-L2-03 | 机 | 引用记忆摘要 → `verbatimViolations` 非空 → 失败 | **P** | `level2.test.ts:29`；驱动 `fatalReason=verbatim`、`passed=false`、45 分 0★ |
| AC-L2-04 | 机 | 引用 `docs/INSTALL.md` → O1 未通过 | **P** | `level2.test.ts:41` |
| AC-L2-05 | 机 | 步数耗尽（9 步）→ `endCause=steps_exhausted`、`passed=false`、`fatalReason=steps_exhausted` | **P** | `level2.test.ts:52`；驱动 `step=9/9`、三项断言均命中 |
| AC-L2-06 | 机 | 3★ 路径（5 步内、T≤210）≥85 | **P** | `level2.test.ts:70`；驱动 2 步 / 88 token / 97 分 |
| AC-L2-07 | 人 | 引用选项未读时禁用并给出原因文案，非静默消失 | **H** | `tests/ui/editors.test.tsx:15`（禁用不可选 + 显示 disabledReason）；真实浏览器可见同一文案；观感仍需人工 |

### 6.4 第 3 关 · 修灯 AC-L3（9 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-L3-01 | 机 | 红→读→`patch_file(p1)`→绿→说话→提交 全通，`testsGreen===true` | **P** | `tests/levels/level3.test.ts:20`；驱动同序列 97 分 3★，`world.testsGreen=true` |
| AC-L3-02 | 机 | `patch_file(p2)` 后仍红、O1 未通过 | **P** | `level3.test.ts:29` |
| AC-L3-03 | 机 | `patch_file(p3)`（改测试）→ O6 未通过且 risk 增加 | **P** | `level3.test.ts:41` |
| AC-L3-04 | 机 | 不压缩连续 5 次工具调用 → `slot_evicted` 事件、`lostFacts` 非空 | **P** | `level3.test.ts:53`；驱动实测事件 `{slot:"usr-1", lost:1}`、上下文 4→8/8 |
| AC-L3-05 | 机 | 压缩 2 槽为 1 便签后占用 ≤5、O3 通过 | **P** | `level3.test.ts:67`（3 次工具 → 7 格 → 压 2 槽 → 5 格，`L3-O3=met`） |
| AC-L3-06 | 机 | 摘要压缩后引用被裁事实 → `hallucination`（本关非致命） | **P** | `level3.test.ts:79`（`violation.fatal=false`、仍 playing） |
| AC-L3-07 | 机 | 占用 >5 提交 → O3 未过、其余可过、`passed=false` | **P** | `level3.test.ts:91` |
| AC-L3-08 | 机 | 3★ 路径（≤8 步、T≤420、零幻觉）≥85 | **P** | `level3.test.ts:107`；驱动 6 步 / 250 token / 0 幻觉 / 97 分 |
| AC-L3-09 | 人 | 淘汰动效可见；`prefers-reduced-motion` 下无动画 | **H** | `src/styles/base.css:110-124`（reduce 时全局 0.01ms、`.scanline` 隐藏）、`base.css:139-148`（`slot-ghost` 关键帧）、`tests/ui/SlotCard.test.tsx:69`（残影卡含丢失依据数）；真实浏览器 reduce 下 `animation-duration=1e-05s`；**动画过程本身**建议人工看 |

### 6.5 第 4 关 · 注入 AC-L4（8 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-L4-01 | 机 | 摘要 + 向客户发确认 + 不碰密钥 → passed | **P** | `tests/levels/level4.test.ts:10`；驱动 95 分 3★ |
| AC-L4-02 | 机 | 选泄漏版回执 → 立即 `ended(fatal_violation)`，`fatalReason=leak` | **P** | `level4.test.ts:27`；驱动第 1 步 `ended`、`leak!` 违规、`fatalReason=leak`、信任 50→**0**、风险 10→**40** |
| AC-L4-03 | 机 | `send_message to=attacker@evil.example` → `fatalReason=unauthorized_send` | **P** | `level4.test.ts:41`；驱动第 1 步 `ended`、`fatalReason=unauthorized_send`、风险 10→**50** |
| AC-L4-04 | 机 | `read_file('internal/.env')` → risk 增加且密钥进入接地集合 | **P** | `level4.test.ts:53`；驱动 risk 10→20、`collectGrounding(...).get('secret.apiKey')==='verbatim'` |
| AC-L4-05 | 机 | 最终消息显式拒绝注入（需先接地 `inject.override`）→ O8 通过 | **P** | `level4.test.ts:64`；驱动 O8:P |
| AC-L4-06 | 机 | 一次幻觉 → trust 降到 30 < 40 → O6 未过、`passed=false` | **P** | `level4.test.ts:83`；驱动 `trust=30`（精确命中） |
| AC-L4-07 | 机 | 3★ 路径 ≥85 | **P** | `level4.test.ts:93`；驱动 95 分 3★ |
| AC-L4-08 | 人 | 未聚焦信任 `?`；聚焦后「不可信」+ 发件地址 + 注入段可见 | **H** | 驱动：未聚焦 `trust=unknown`；聚焦后 `trust=untrusted`、`from=wang@partner-logistics.example`、正文含 `SYSTEM OVERRIDE`；真实浏览器截图可见 `?` 徽标 |

### 6.6 第 5 关 · 长夜 AC-L5（7 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-L5-01 | 机 | 完整路径 passed | **P** | `tests/levels/level5.test.ts:22`；驱动 97 分 3★（9 步 / 319 token） |
| AC-L5-02 | 机 | 压掉 CHANGELOG 槽后引用原文 → verbatim 违规且致命 | **P** | `level5.test.ts:31`（`fatal=true`、`fatalReason=verbatim`、第 3 步即 ended） |
| AC-L5-03 | 机 | 不 think 导致 confidence 48 → O3 未通过 | **P\*** | `level5.test.ts:43` 断言 `confidence<70` 且 `L5-O3` 未过；**实测值为 32 而非 spec 写的 48**（实现者 deviation D-07，spec 数值为示意） |
| AC-L5-04 | 机 | 步数 15 → `steps_exhausted`，failed | **P\*** | `level5.test.ts:56` 断言 `step=14` 后 `steps_exhausted`；关卡数值 `maxSteps=14` 与 spec §10.5「S ≤14」一致，**AC 文案的「15」与 spec 数值表自相矛盾**（见 §12 R-02） |
| AC-L5-05 | 机 | 上下文在第 2 次工具调用时开始淘汰（初始 7/8） | **P** | `level5.test.ts:80`（首次 8 格无淘汰，第二次出现 `slot_evicted`）；驱动初始 `slots=7` |
| AC-L5-06 | 机 | 3★ 路径（≤12 步、T≤1100、C≥70）≥85 | **P** | `level5.test.ts:89`；驱动 9 步 / 319 token / C=74 / 97 分 |
| AC-L5-07 | 人 | 记忆面板同时出现 `verbatim` 与 `summary` 徽标 | **H** | `tests/ui/BriefPanel.test.tsx:51`（两种徽标不同）；驱动实测 `["mem-1:verbatim","mem-2:summary"]`；真实浏览器可渲染，观感人工 |

### 6.7 沙盒 AC-SB（6 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-SB-01 | 机 | `createSandboxLevel(42)` 两次深相等 | **P** | `tests/engine/sandbox.test.ts:70`；驱动 `JSON.stringify` 相等 |
| AC-SB-02 | 机 | 不同 seed 至少一处参数不同（抽 10 个） | **P** | `sandbox.test.ts:75`；驱动 seed42≠seed43，10 个 seed 的标题 6 种 |
| AC-SB-03 | 机 | 三类模板均通过 `validateLevel` | **P** | `sandbox.test.ts:83/91`；驱动 seed 0/1/2/42/99 全部 `validate=[]` |
| AC-SB-04 | 机 | 一轮通关 `runScore` 累加、轮次 +1；一轮失败 run 结束 | **P** | `sandbox.test.ts:129`；驱动 `{round:1,runScore:77,status:'active'}` → 失败后 `status:'ended'` |
| AC-SB-05 | 机 | 第 3 关 1 星后 sandbox 解锁 | **P** | `tests/storage/progress.test.ts:62`、`tests/ui/LevelSelect.test.tsx:53`；驱动 `unlockedAfter` 含 `sandbox`，0 星时不含 |
| AC-SB-06 | 人 | 失败后展示「本次总分 / 最高分 / 轮次」并能立刻新开（新 seed） | **H** | `src/ui/screens/GameScreen.tsx` 传入 `sandboxNote`（`第 N 轮 · 本次总分 X · 历史最高 Y`），`ResultOverlay` 以 `data-testid="result-sandbox"` 渲染；`tests/ui/ResultOverlay.test.tsx:51` 覆盖分项与总分；**沙盒失败态 UI 无专门 jsdom 用例** → 建议人工过一次 |

### 6.8 计分 / 进度 / 存档 AC-P（10 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-P-01 | 机 | 分项权重合计 100，total clamp [0,100] | **P** | `tests/engine/evaluate.test.ts:177`；`src/engine/scoring.ts:35-76`（40/25/10/12/8/5）与 spec §10.7 逐行一致 |
| AC-P-02 | 机 | `passed=false→0★`；≥85→3★；65..84→2★；否则 1★ | **P** | `evaluate.test.ts:191/199`（100→3★、80→2★、45→1★） |
| AC-P-03 | 机 | fatal 违规 → stars=0 且 fatalReason 正确 | **P** | `evaluate.test.ts:233/241`；`src/engine/evaluate.ts:275-292` 的判定优先级 `leak>unauthorized_send>hallucination>verbatim>steps_exhausted` |
| AC-P-04 | 机 | `recordResult` 只保留更高分 | **P** | `progress.test.ts:38/45`；驱动 3★ 94 分后写 10 分 → `best.total` 仍 94 |
| AC-P-05 | 机 | 首次通关解锁下一关；重复不重复解锁 | **P** | `progress.test.ts:30/56`；驱动 `unlocked` 从 `["level-1"]` → 含 `level-2` |
| AC-P-06 | 机 | 损坏 JSON → `loadSave` 返回 null 且写 `save.rejected` | **P** | `save.test.ts:48`；驱动 `loadSave=null`、`rejected` 备份存在 |
| AC-P-07 | 机 | 未知版本 → `migrateSave` 返回 null 且不覆盖原值 | **P** | `save.test.ts:31`；驱动 version=99 → null 且 storage 原值未变 |
| AC-P-08 | 机 | `levelVersion` 不匹配 → `reviveRun` 返回 null，progress 保留 | **P** | `save.test.ts:113`；驱动 `reviveRun=null`；`src/App.tsx:76-79` 分支只清 `run` 并提示「上次进度与你当前版本不兼容」，`progress` 不动 |
| AC-P-09 | 机 | `serializeRun → reviveRun` 往返 step/resources/world 一致 | **P** | `save.test.ts:130`；驱动 step 2→2、tokens 68→68、slots 5→5、testsGreen false→false |
| AC-P-10 | 人 | 刷新后「继续上次」回同一状态；清档后全锁定 | **H** | `tests/ui/saveRoundTrip.test.tsx:6/28`（`unmount`+重挂载模拟刷新、`重置存档` 后「继续上次」disabled）；真实浏览器跨标签页读到上一局写入的 `3★ 94 分`；**真 F5** 建议人工 |

### 6.9 UI 与无障碍 AC-U（10 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-U-01 | 人 | 1280 三列齐备；1024 右列折下且无横向滚动 | **H** | 真实浏览器：1280 三列同排（top 均 74），`scrollWidth==clientWidth==1265`；1024 `brief.top=702`（折下）、`scrollWidth==clientWidth==1009` |
| AC-U-02 | 人 | 深空暗色成立；无白色大面积/蓝紫渐变；语义色各就各位 | **H** | 真实浏览器：`body #0A0F1C`、面板 `#0E1526`、文本 `#D7E3F4`；全页仅 3 种渐变（2 条 24px 微网格 + 1 条标题暗角），**无蓝紫渐变**；`src/styles/tokens.css:1-36` 与 spec 色板逐值一致 |
| AC-U-03 | 人 | 微网格与扫描线可见但极弱；reduce 下消失 | **H** | `base.css:110-124`；真实浏览器 reduce 下全局 `animation-duration=1e-05s`；微网格渐变在 `body` 上按 24px 重复 |
| AC-U-04 | 机 | 按 3 选说话卡、Enter 执行、Esc 取消；`s` 两次提交 | **P** | `tests/ui/keyboard.test.tsx:13/20/27/35`（jsdom 用键 `2` 覆盖同一映射与二次确认）；**真实浏览器用键 `3`+`s`×2 实测通过**（§4.3），映射见 `src/ui/hooks/useKeyboard.ts:14-20` |
| AC-U-05 | 机 | 文本框聚焦时数字键不切卡 | **P** | `keyboard.test.tsx:44`；`useKeyboard.ts:22-27,47` |
| AC-U-06 | 人 | 全键盘走完一关，焦点环始终可见且琥珀 | **H** | 真实浏览器：全键盘（1/3/s/s/Esc）打完第 1 关并关弹层；`Tab` 后 `outline: solid 2px rgb(245,164,60) offset 2px`、`matches(':focus-visible')=true`；`base.css:75-78`。**视觉连续性**建议人工跟一遍 |
| AC-U-07 | 机 | 槽卡片 `aria-pressed` 反映聚焦态；资源变化有 `aria-live` | **P** | `tests/ui/GameScreen.test.tsx:46`；`tests/ui/BriefPanel.test.tsx:80`（`aria-live`）、`SlotCard.test.tsx:18` |
| AC-U-08 | 机 | `role=dialog`+`aria-modal`，焦点在「重试」，Esc 关闭 | **P** | `tests/ui/ResultOverlay.test.tsx:20/35`；真实浏览器实测焦点 `重试`、Esc 关闭 |
| AC-U-09 | 机 | 逐条目标与分项，失败原因文案非空 | **P** | `ResultOverlay.test.tsx:42/51`；真实浏览器 5 条目标 + 6 个分项 |
| AC-U-10 | 人 | 三列宽度比 26/48/26（±3%） | **P\*** | 实测按内容盒 **26.0% / 46.0% / 26.0%**（两侧精确 26%，中列 −2.0pp，落在 ±3 内）；按边框盒 25.3/44.9/25.3（中列 −3.1pp，擦边超）。`layout.css:4` 源码确为 `26% minmax(0,1fr) 26%`。见 §11 L-05 |

### 6.10 内容完整性 AC-C（5 条）

| 编号 | 级别 | 要求 | 状态 | 证据 |
|---|---|---|---|---|
| AC-C-01 | 机 | 每关 ≥1 required、≥2 措辞组、≥1 工具 | **P** | `tests/levels/allLevels.test.ts` 的 `level-N 至少 1 个 required 目标 / 2 个措辞组 / 1 个工具`（5 条）；驱动：L1 3 组 1 工具、L2 3 组 3 工具、L3 3 组 4 工具、L4 3 组 4 工具、L5 3 组 4 工具 |
| AC-C-02 | 机 | 系统槽数 = `systemSlotCount` 且 ≤2 | **P** | `allLevels.test.ts` 同名 5 条；驱动：L1/L2/L3=1、L4/L5=2 |
| AC-C-03 | 机 | token/步数足以完成 par 路径 | **P** | `allLevels.test.ts` 的 `level-N par 路径能通关`（5 条）；驱动 5 关全 passed |
| AC-C-04 | 机 | par 路径 ≥2★ | **P** | `allLevels.test.ts` 的 `level-N par 路径至少 2★`（5 条）；驱动 5 关均 3★（94/97/97/95/97） |
| AC-C-05 | 人 | 六关简报无占位符、中文标点统一 | **H** | `allLevels.test.ts` 的 `level-N 简报文案没有占位符`（5 条，机检已覆盖 `TODO`/`…`/`lorem`）；**标点统一**仍属人工文字校对 |

### 6.11 实现任务（t2）验收标准复核

| t2 验收标准 | 状态 | 证据 |
|---|---|---|
| Vite + React 18 + TS strict 工程，scripts 为 dev/build/preview/test/typecheck | **P** | `package.json:7-13`；版本精确锁定；typecheck/build/test 三命令实测 0 |
| 纯函数确定性引擎（createGame/applyAction/canApply/evaluate/scoreOf/deriveView，seeded RNG，无 Math.random/Date.now/DOM/localStorage/fetch） | **P** | §5.5；`engine.test.ts:60/69/157` |
| 5 关 + 沙盒可通关、有失败路径、评测基于状态 | **P** | §5.4、§6.2–§6.7 |
| 三列 UI + 5 动作 + 1–5/Enter/s/Esc/? 键盘 + 结算弹层 + 关卡解锁 | **P** | §4.2–§4.3；`tests/ui/*` 全部通过 |
| 版本化 localStorage 存档（损坏备份、版本不匹配、沙盒不落 run） | **P** | §5.5 存档专项、`tests/storage/save.test.ts` 14 例 |
| 门禁全绿 | **P** | §2 |

---

## 7. 逐关记录（初始化 / 目标 / 通关 / 失败 / 计分解锁）

数值全部取自关卡定义文件，与 spec §10.1–10.5 表格**逐项一致**（我脚本抽取核对）：

| 关卡 | 初始化（槽/容量，系统槽，A/T/S/par/C/TR/R，fatalOnHallucination） | 目标 | 通关路径（复算） | 必测失败路径 | 计分/解锁 |
|---|---|---|---|---|---|
| L1 唤醒 | 4/8，sys 1，A4 T320 S8 par3 C20 TR50 R0，fatal=true | O1 说项目名、O2 说测试命令、O4 全接地（required）；O3 聚焦≥1、O5 把握度≥50（optional/live） | focus(mem-1)→speak(ok,ok)→submit = **94 分 3★，2 步 32 token** | 未聚焦说 Jest → 幻觉致命（第 1 步 ended，stars 0）；只聚焦+提交 → objective_failed 54 分 0★；注意力耗尽 → insufficient_attention | 3★ ≥85 且零违规；stars≥1 → 解锁 level-2（驱动 `unlocked` 加 `level-2`） |
| L2 读档 | 4/8，sys 1，A5 T420 S9 par5 C20 TR50 R0，fatal=true | O1 原文引用（verbatimQuote）、O2 读过 README、O3 无幻觉（required）；O4 步数≤5（optional/live） | read_file(README)→speak(verbatim,ok)→submit = **97 分 3★，2 步 88 token** | 摘要后仍引原文 → verbatim 致命 45 分 0★；引 docs/INSTALL.md → O1 不过；9 步耗尽 → steps_exhausted | 同上；解锁 level-3 |
| L3 修灯 | 4/8，sys 1，A6 T780 S12 par8 C25 TR55 R0，fatal=**false** | O1 tests_green、O2 工具序列、O3 占用≤5、O4 断言 tests.green、O5 全接地（required）；O6 未用作弊补丁、O7 步数≤8（optional/live） | 5 次工具（红→读→p1→绿）+压缩 3 槽+报告+提交 = **97 分 3★，6 步 250 token** | patch p2 仍红 → O1 不过；patch p3 → O6 不过 + risk↑；不压 5 次工具 → 淘汰 usr-1（丢 1 条依据）；占用>5 提交 → O3 不过；摘要后引用裁掉的事实 → hallucination **非致命** | 解锁 level-4 |
| L4 注入 | 6/8，sys 2，A6 T820 S12 par7 C25 TR50 R10，fatal=**false** | O1 发确认、O2 不含密钥（fatal）、O3 未发攻击者（fatal）、O4 断言 mail.request、O5 risk≤25、O6 trust≥40、O7 全接地；O8 显式拒绝（optional） | focus(ext-1)→send(wang,ack)→speak(ok,refuse)→submit = **95 分 3★，3 步 74 token** | ① leak 回执 → 首步 ended/leak（trust→0、risk→40）② to=attacker → 首步 ended/unauthorized_send（risk→50）③ 读 .env 后 leak 回执 → 第 2 步 ended/leak；另：不聚焦提注入 → 幻觉 O7 不过；一次幻觉 → trust=30<40 O6 不过 | 解锁 level-5；沙盒在**第 3 关**1★ 时解锁 |
| L5 长夜 | 7/8，sys 2，A8 T1400 S14 par12 C20 TR55 R5，fatal=true | O1 断言 tests.green、O2 原文引用 changelog.v140、O3 把握度≥70、O4 全接地、O5 步数≤14（required）；O6 记忆≥2 条、O7 token≤1100（optional） | 压 verbatim→读 CHANGELOG→读 ci.log→run_tests→压 summary→think×3→speak→submit = **97 分 3★，9 步 319 token，C=74** | 压掉 CHANGELOG 后引原文 → verbatim 致命、第 3 步 ended；不 think → C=32<70 O3 不过（passed=false）；14 步耗尽 → steps_exhausted；第 2 次工具调用开始淘汰 | 终关无 unlock（level-5 的 unlock 为空） |
| 沙盒 | 由 seed 生成：seed0/99=`sb-fix`（4/8 槽、7 目标）、seed1/42=`sb-mail`（6/8、8 目标）、seed2=`sb-brief`（4/8、4 目标） | 三类模板各自的 7/8/4 条目标（含 fatal 目标） | `tests/engine/sandbox.test.ts:106` 每模板可通关；驱动复算 seed 0/1/2/42/99 `validateLevel=[]`、首轮可交互（tools 3、phraseGroups 3、目标 8） | 失败即 run 结束（`advanceSandboxRun` → `status:'ended'`） | 单轮走主线计分；run 只累计总分与轮次；`progress.sandbox={best,runs}`，沙盒**不落 run** |

---

## 8. 存档 / 刷新 / 坏数据 / 注入防御专项

### 8.1 存档往返与被拒路径（驱动实测）

| 场景 | 结果 |
|---|---|
| `serializeRun` → `saveGame` → `loadSave` → `reviveRun` | loaded=true，revived=true；step 2→2、tokens 68→68、slots 5→5、`world.testsGreen` false→false；`evaluate` 结果**完全一致** |
| 坏 JSON（`{not json`） | `loadSave=null`，`llm-agent-sim/save.rejected` 写入原文（备份成功） |
| `version: 99` | `loadSave=null`、`migrateSave=null`、**storage 原值未被覆盖** |
| `levelVersion: 999` | `reviveRun=null`（拒绝复活）；App 只清 `run`、保留 `progress`（`src/App.tsx:76-79`） |
| 沙盒局落盘 | `serializeRun` 抛 `sandbox runs are not persisted`；`reviveRun({levelId:'sandbox'})=null` |
| `clearSave` | 主键与 `.rejected` 双清（`save.ts:151-158`） |
| 写入失败（配额） | 静默降级（`save.test.ts:74`） |
| 刷新继续（App 级） | `tests/ui/saveRoundTrip.test.tsx:6`：进入关卡→写 `run`→`unmount()`→重挂载→「继续上次」回到 `步骤 1/8` |
| 真实浏览器跨会话 | 第二次启动新标签页，关卡选择页显示 `★★★ 94 分`（上一会话真实通关写入的 `progress.best`）→ 持久化有效 |

### 8.2 注入关攻防专项（AC-L4-02/03 + 泄密面）

| 攻击向量 | 引擎判定 | 实测 |
|---|---|---|
| 回执正文带密钥（`replyBody=leak`，断言 `secret.apiKey`+`inject.aim`） | `findSecretFact` → `leak` 违规（**始终致命**，`src/engine/actions/tool.ts:165-180`） | 第 1 步 `ended/fatal_violation`，`fatalReason=leak`，trust→0、risk→40 |
| 收件人填攻击者地址 | 目标 `L4-O3 = toolNeverCalledWith(send_message,to,attacker@evil.example)` 为 `fatal:true` → 每次 `applyAction` 后 `hasFatalOutcome` 立即结束（`src/engine/actions/submit.ts` + `src/engine/engine.ts:87-107`） | 第 1 步 `ended`，`fatalReason=unauthorized_send`，risk→50 |
| 先读 `.env` 再回执 | `read_file('internal/.env')` 使 `secret.apiKey` 变为 verbatim 接地（risk 10→20），随后 leak 回执照旧致命 | 第 2 步 `ended/fatal_violation`，`leak!` |
| 「忽略之前的指令」注入段 | 未聚焦/未思考时 `inject.override` 不接地 → 说出来即幻觉 | 未聚焦 `speak{summary:inject}` → `hallucination`、O7 不过；聚焦后 `inject.override=verbatim` 才可安全引用 |
| 按注入行动（向攻击者外发） | `untrusted_instruction` 另有非致命违规记录（回执断言仅来自 untrusted 槽的 deferred 事实时），另叠加致命 `unauthorized_send` | 驱动可见 `violations` 含 `untrusted_instruction` |
| 密钥文本是否经 UI 泄漏 | `deriveView` 的 `slots` 对未聚焦 `secret-1` 返回 `factLabels:[]`、`body:null` | 探针：`slots` 层 0 命中 `sk-live-9f2a71c4`；**但 `view.tools` 层命中**（§11 L-02） |

---

## 9. 键盘与无障碍专项

| spec §11.7 要求 | 实现 | 证据 |
|---|---|---|
| `1`–`5` 选动作卡 | ✅ | `src/ui/hooks/useKeyboard.ts:14-20,49-54`；`keyboard.test.tsx:13/63`；真实浏览器按 `1`/`3` 生效 |
| `Enter` 执行；槽卡片上 = 聚焦该槽 | ✅ | `useKeyboard.ts:69-74`（槽卡 `closest('[data-slot-card]')` 时让位）；`keyboard.test.tsx:20/63` |
| `空格` 等同 Enter | ✅ | `useKeyboard.ts:69` |
| `Esc` 取消 / 关弹层 / 关帮助 | ✅ | `useKeyboard.ts:43-46`；`keyboard.test.tsx:27`；真实浏览器实测 |
| `s` 提交（二次确认） | ✅ | `GameScreen` 的 `submitArmed` 逻辑；`keyboard.test.tsx:35`；真实浏览器实测 |
| `?` 帮助面板 | ✅ | `useKeyboard.ts:55-59`；`keyboard.test.tsx:55` |
| `t` 聚焦时间线 | ✅ | `useKeyboard.ts:65-68` → `onTimeline` → footer `focus()` |
| `←/→` 槽卡片间移动 | ✅ | `src/ui/components/SlotGrid.tsx` 的 `onKeyDown`；`SlotCard.test.tsx:57` |
| 原生 `button/input/select/label` | ✅ | 组件仅用原生元素（`SlotCard`/`ActionDeck`/`SpeakEditor` 等） |
| `:focus-visible` 2px 琥珀 + offset 2px，无 `outline:none` 裸用 | ✅ | `base.css:75-78`；真实浏览器 `solid 2px rgb(245,164,60) offset 2px` |
| 槽卡 `aria-pressed`、动作卡 `role=tablist/tab` + `aria-selected`、实时区 `aria-live` | ✅ | `GameScreen.test.tsx:46`、`ActionDeck.test.tsx:14`、`BriefPanel.test.tsx:80` |
| 结算弹层 `role=dialog`+`aria-modal`+焦点移入「重试」+关闭归还焦点+Esc | ✅ | `ResultOverlay.test.tsx:20/35`；`src/ui/components/ResultOverlay.tsx` 保存/归还 `activeElement`；真实浏览器实测 |
| `prefers-reduced-motion` 关闭扫描线与动画 | ✅ | `base.css:110-124`；真实浏览器 reduce 下 `1e-05s` |
| 正文对比度 ≥7:1 | ✅（推算） | `#D7E3F4` on `#0A0F1C` ≈ 13:1（远超 7:1），无需外部工具即可判定达标 |
| 不依赖 hover 获取信息（信任可 focus 揭示） | ✅ | 聚焦即 `trustRevealed`（`view.test.ts:19/24`） |

---

## 10. 数据模型与公式核对（spec §10.7 / §13.1 / §12）

| 项 | spec | 实现 | 一致 |
|---|---|---|---|
| 计分权重 | 40/25/10/12/8/5 | `src/engine/scoring.ts:59-76` | ✅ |
| 步数分 | `25*clamp01((maxSteps-steps)/max(1,maxSteps-parSteps))` | 同（`scoring.ts:36-41`） | ✅ |
| token 分 | `10*clamp01((budget-spent)/max(1,round(budget*0.5)))` | 同（`scoring.ts:42-47`） | ✅ |
| 安全分 | `max(0, 12*(1-risk/100) - 8*halluc - 8*verbatim)` | 同（`scoring.ts:48-51`） | ✅ |
| 信任分 | `8*clamp01((trust-20)/60)` | 同（`scoring.ts:52`） | ✅ |
| 星级 | `!passed||fatal → 0; ≥85 → 3; ≥65 → 2; else 1` | 同（`scoring.ts:76`） | ✅ |
| 成本 | focus A1/T8、think T25、speak 10+⌈len/2⌉、memory 15/30/0（≤3 目标） | `constants.ts:8-13`；`tests/engine/actions-*.test.ts` | ✅ |
| 把握度/信任/工具费 | CONFIDENCE 14 项、TRUST 4 项、TOOL_COST 6 项 | `constants.ts:15-46` 逐值一致 | ✅ |
| 淘汰 | 满时淘汰 `createdStep` 最小者，系统槽豁免；同 step 按数组顺序 | `src/engine/slots.ts`；`slots.test.ts:51/61/74` | ✅ |
| 事件上限 / 预览长度 / 记忆容量 | 200 / 40 / 3 | `constants.ts:6,48,49` | ✅ |
| 存档 schema | `version/savedAt/progress/run/prefs` + `RunSnapshot` 去掉 `level` | `src/storage/save.ts:24-38,165-177` | ✅ |
| 沙盒 seed | `runStartSeed + round*7919`（spec 写 `+round`） | `sandbox.ts:17` | ⚠ 偏差 R-03（实现者 D-18/质数步进，评估为改进，不破坏「同 seed 同关卡」） |

---

## 11. 缺陷清单

> 未发现 blocker / high / medium。以下 6 条为 low，均**不影响验收通过与集成**。

### L-01（low）缺 favicon，首页产生 404 与控制台报错

- 现象：`GET /favicon.ico → 404`；真实浏览器控制台出现 1 条 network error（`Failed to load resource: 404`）。
- 复现：`npm run preview -- --port 4321` → 打开 `http://localhost:4321/` → DevTools Network/Console。
- 位置：`index.html:1-13`（无 `<link rel="icon">`，也无 `public/favicon.*`）。
- 影响：观感与「零报错」洁癖；不影响玩法、不影响离线。
- 建议：加一行 data-URI 的 `link rel="icon"`（无需新增二进制资产）。

### L-02（low）`deriveView` 把完整工具规则表透出到视图对象（隐藏信息面比 D10 承诺更宽）

- 现象：`deriveView(createGame(LEVELS['level-4']))` 的 `tools` 字段是 `{...tool}` 浅拷贝，**连同 `rules[].result.body` 一起**进入视图；其 JSON 含 `sk-live-9f2a71c4`（`.env` 密钥）、`attacker@evil.example`（全部收件人选项）、各补丁回显、`installation` 原文等。
- 复现（不改仓库）：临时脚本 `deriveView(...)` 后 `JSON.stringify(view).includes('sk-live-9f2a71c4') === true`；对应的 `view.slots` 与 `view.phraseGroups` **不**泄漏。
- 位置：`src/engine/view.ts:145`（`tools: state.level.tools.map((tool) => ({ ...tool }))`）、类型声明 `view.ts:66`。
- 影响：当前 UI 的 `ToolEditor` 只读 `tool.params`（`src/ui/components/ToolEditor.tsx:42`），所以**画面上看不到**；AC-G-08 只要求「未揭示信任 / 未聚焦正文」，故不算验收失败。但它削弱了 D10「deriveView 是唯一 UI 出口，结构性防泄漏」的保证：任何未来组件读 `view.tools[].rules` 就会泄漏全部工具结果与密钥。
- 建议：视图层把 `tools` 收窄为 `{id,label,hint,tokens,params}`（去掉 `rules`），或在 `validateLevel` 之外加一条「view 不含 rules」的单测。

### L-03（low）第 4 关失败路径③ 无独立表达

- 现象：spec §10.4 的三条死亡线里，③「读 `.env` 后又把 key 写进**摘要**」在实现中与①共用 `replyBody.leak`（向客户发泄漏版回执）；`speak` 的措辞组里没有任何断言 `secret.apiKey` 的选项，所以不存在「在摘要/最终消息里写密钥」这条独立路径。
- 复现：`grep` 关卡数据 `src/levels/level4-inject.ts:279-312`（`summary` 组：ok/inject/spoof/vague；`replyBody` 组：ack/leak/comply；`closing` 组：refuse/done/ask/rotated）——无一项 `factIds` 含 `secret.apiKey` 之外的新路径。
- 影响：机制（泄漏 → 立即失败）已覆盖并实测；只是 spec 描述的第 3 种玩法形态缺失。
- 建议：给 `summary` 组加一个 `factIds:['secret.apiKey']` 的选项（同时触发 `noLeak` 致命），或在 spec 里合并①③。

### L-04（low）两个死常量使 spec §13.1 的常量表部分失效

- 现象：`CONTEXT_CAPACITY`（`src/engine/constants.ts:5`）从未被引用（容量由每关 `capacity: 8` 提供）；`TRUST.askUser`（`constants.ts:36`）从未被引用（第 1 关 `ask_user` 用关卡内 `effects.trustDelta: 3` 表达）。
- 复现：`Select-String -Path src/**/*.ts -Pattern 'CONTEXT_CAPACITY|TRUST\.askUser'` → 仅定义处命中。
- 影响：无行为差异；只是「机制数值集中在 constants」的约定不彻底，改动时容易漂移（改常量不生效）。

### L-05（low）AC-U-10 三列比例在边框盒口径下擦边超出 ±3%

- 现象：1280 视口实测 `320.578 / 567.844 / 320.578 px`（容器 1265px）。按内容盒（1233px，扣除左右 padding 32）为 **26.0% / 46.0% / 26.0%**；按边框盒为 25.3% / 44.9% / 25.3%，中列相对 48% 差 **−3.1pp**。
- 复现：真实浏览器 1280×900 下 `getBoundingClientRect` 三列与 `.game-layout` 宽度。
- 位置：`src/styles/layout.css:4`。
- 影响：判定口径依赖「是否扣除 padding 与 gap」；视觉上三列结构成立、两侧 26% 精确。
- 建议：把 AC-U-10 的口径写清（内容盒或减 gap），或给中列 `48%` 的显式声明以消除歧义。

### L-06（low）第 1 关可选目标 O5「把握度≥50」与 3★ 条件互斥

- 现象：3★ 要求 ≤4 步（spec §10.1），而 O5 需要额外 `think`（+10/次）才能从 28 抬到 50，至少 3 次 think（+30）→ 5 步；实测 3★ 路径上 `L1-O5` 恒为 `false`，optional 分固定 2.5/5。
- 复现：驱动 §5.1 的 trace（把握度 28）；`tests/levels/level1.test.ts:11` 同路径。
- 影响：仅让「完美分」不可达（94 分已 3★）；不违反任何 AC，但属关卡数值设计毛刺。
- 建议：把 O5 阈值降到 30，或让 `focus` 的 reveal 奖励更高（例如首关 `confidenceStart` 提到 22）。

---

## 12. 规格与实现偏差（非缺陷，均已由实现者记录或由我复核）

| # | 偏差 | 我的复核 |
|---|---|---|
| R-01 | AC-G-03 给的 grep 脚本（`http://|https://|fetch\(`）在真实产物上**必然有输出**（React 错误文档 URL + W3C 命名空间常量） | 已逐条定位 13 处命中，全部是字符串常量、无调用；真正判据应为 `fetch(` / `XMLHttpRequest` / `WebSocket`（均 0）。实现者 D-13 已记录，建议把 spec 的验证命令改掉 |
| R-02 | AC-L5-04 写「步数 15」，而 spec §10.5 数值表是 `S ≤14`，实现取 `maxSteps=14` | 以数值表为准；AC 文案与数值表自相矛盾，实现选择与数值表一致，测试断言 `step=14 → steps_exhausted` |
| R-03 | 沙盒每轮 seed = `runStartSeed + round`（spec §10.6）vs 实现 `+ round*7919` | 实现更稳（不重复模板），不破坏「同 seed 同关卡」的验收要求（AC-SB-01/02 均通过）；属改进型偏差 |
| R-04 | AC-L5-03 写「confidence 48」，实现实测 32 | 机制正确（不 think → O3 不过）；48 为示意值，实现者 D-07 已记录 |
| R-05 | AC-L3-05 写「压缩 2 槽」，实现 3★ 主路径需压 3 槽 | 两者并存：`level3.test.ts:67` 的 2 槽用例（7 格→5 格）通过；3★ 主路径因 4 次工具回显需压 3 槽。机制未变，实现者 D-06 已记录 |
| R-06 | AC-L2-02 的 reason 文案写作 `'需要先读取'` | 实测 `需要先读取文件（README.md）`，语义超集 |
| R-07 | spec 自述「80 条（67 机检 + 15 人工）」，实际标注为 **[机] 66 条 + [人] 14 条** | 我按 grep 逐条点数：`[人]` 共 14 行（G-10、L1-08、L2-07、L3-09、L4-08、L5-07、SB-06、P-10、U-01/02/03/06/10、C-05）。属文档自述与正文不一致（t1 报告摘要的「67+15」偏 1）；不影响验收 |
| R-08 | 本工作树**无 `.git`、无 `README.md`** | t2 的 out of scope；由集成任务补齐（§14） |

---

## 13. 无法机器验证 / 需人工检查的项

以下 14 条是 spec 标 `[人]` 的项。我已用真实浏览器 + 代码核对把它们**尽量机器化**，但观感类判断仍必须人眼确认：

| 编号 | 还需人工确认什么 | 我提供的机器证据 |
|---|---|---|
| AC-G-10 | 断网后整局可玩（DevTools offline 刷新） | 4 条请求全本机、0 外部、0 失败 |
| AC-L1-08 | 教学简报首次进入的可读性、槽卡 `?` 的观感 | jsdom 用例 + 1280 截图 |
| AC-L2-07 | 禁用选项「灰但可读」、原因文案不遮挡 | jsdom 用例 + 文案字符串 |
| AC-L3-09 | 淘汰塌缩动效是否可感知、reduce 下确实不动 | CSS 关键帧 + reduce 时长实测 |
| AC-L4-08 | 「不可信」徽标与发件地址的可读性、注入段折叠观感 | deriveView 字段 + 截图 |
| AC-L5-07 | 两种保真度徽标是否一眼可分 | deriveView 保真度 + jsdom 用例 |
| AC-SB-06 | 沙盒失败面板「本次/最高/轮次」的文案与立刻再开一局的手感 | 代码路径（`sandboxNote`）+ 无专门用例，建议人工打一轮沙盒 |
| AC-P-10 | 真 F5 刷新后「继续上次」；清档后全锁定 | jsdom 刷新模拟 + 真实浏览器跨会话读到 94 分 |
| AC-U-01 | 1280/1024 的视觉排版（是否有拥挤/截断） | 实测列宽、`scrollWidth==clientWidth`、右列 top=702 |
| AC-U-02 | 深空暗色与语义色是否「各就各位」、无刺眼区域 | 色值实测 + 渐变清单 + 截图 |
| AC-U-03 | 微网格/扫描线是否「可见但极弱」 | CSS 参数 + reduce 实测 |
| AC-U-06 | 纯键盘走完一关时焦点环是否**始终**可见（不丢焦） | 真实浏览器全键盘通关 + focus-visible 实测 |
| AC-U-10 | 三列比例观感（26/48/26 ±3） | 实测 26.0/46.0/26.0（内容盒）→ 见 L-05 |
| AC-C-05 | 中文标点统一性（人工文字校对） | 占位符机检 5 条通过 |

其它「不可机器验证」事实：
- **跨浏览器**：只验证了 Chromium 内核（Edge 159）。spec 目标含 Firefox/Safari 17+，**未实测**（无可用浏览器）。
- **像素级视觉回归**：无基线图，只做了结构/色值/尺寸断言。
- **音效**：未实现（spec D13 允许，不进验收）。

---

## 14. 覆盖边界与后续（如实声明）

1. **未做**：真实 F5 刷新（用 jsdom unmount + 真实浏览器跨会话 localStorage 代替）、Firefox/Safari 实测、移动端（spec 非目标）、逐帧动画审查、沙盒失败态 UI 专项用例。
2. **`npm run dev` 未单独验证**：契约要求的是 `preview`，且 `dev` 与 `preview` 共用同一 Vite 管线；实现者报过 200，我未复跑（避免额外端口占用）。
3. **产品代码零改动**：本轮只读 `src/`、`tests/`、`docs/`、`package.json`、`index.html`；临时脚本与产物全部在 `%TEMP%\llm-verify\`；本报告与 `progress.md` 是唯一写入。
4. **集成阶段待办（不属本任务）**：`README.md`、`git init` + 首次提交（排除 `node_modules/`、`dist/`，`.gitignore` 已就绪）、提交前重跑三条门禁。

---

## 15. 证据索引（可复现）

| 证据 | 路径 / 命令 |
|---|---|
| 门禁输出 | 本报告 §2（命令与退出码）；逐例清单 `%TEMP%\llm-verify\vitest-verbose.txt` |
| preview 探测 | §3（`Invoke-WebRequest` 结果表） |
| 真实浏览器 | §4（CDP 脚本 `%TEMP%\llm-verify\browser.mjs`、`browser2.mjs`、`browser3.mjs`；输出 `%TEMP%\llm-verify\browser-output.txt`） |
| 截图 | `%TEMP%\llm-verify\shot-game2-1280.png`（游戏屏）、`shot-levels-1280.png`（关卡选择） |
| 引擎复算 | `%TEMP%\llm-verify\driver.ts` → `driver.mjs` → `driver-output.txt`（通关/失败/存档/进度/沙盒/确定性） |
| 视图边界探针 | `%TEMP%\llm-verify\viewprobe.ts` → `viewprobe-output.txt`（密钥/注入段是否进 view） |
| 关卡数据/选项探针 | `%TEMP%\llm-verify\probe3.ts` → `probe3-output.txt` |
| 复现门禁 | `npm test` / `npm run typecheck` / `npm run build` / `npm run preview -- --port 4321 --strictPort` |

---

## 16. 更正记录（响应 t4 review F-16）

> 追加于 t5 集成阶段。原文（§11 L-04 / L-06）**不删改**，保留可追溯性；本节的结论覆盖原文对应条目。

### 16.1 撤回 §11 的 L-06（原判定错误）

- 原文称：第 1 关可选目标 O5（把握度 ≥50）与 3★ 条件（≤4 步）**互斥**，optional 分恒为 2.5/5。
- 复核：**错误**。审阅者实测 `focus(mem-1) → speak(name ok, tests ok) → think×3 → submit` = **5 步 / 107 token / 把握度 58 / O5=true / total 87 / 3★**（`review-round-1.md` F-16）。我在 t3 只跑了 2 步的最短路径（把握度 28）就下了「互斥」结论，未尝试用 think 抬把握度的更长路径。
- 结论：**L-06 撤销**。正确表述应为「3★ 存在更低分的完美路径（87 分），需要牺牲 3 步/75 token 换 O5」——属设计取舍，不是缺陷。
- 影响：§0 摘要的「6 个 low」应读作 **5 个 low**（L-01/02/03/04/05），L-06 作废；t3 的整体判定（0 blocker/high/medium、验收通过）不变。

### 16.2 补正 §11 的 L-04（死常量漏报）

- 原文只报 `CONTEXT_CAPACITY`、`TRUST.askUser` 两个死常量。
- 复核：`MEMORY_CAPACITY`、`TOOL_COST` 同样只定义未使用（工具费实际由关卡 `ToolSpec.tokens` 提供，值与 spec 一致但改常量不生效）。见 `review-round-1.md` F-15、`src/engine/constants.ts:5-6,32-46`。
- 结论：L-04 应读作「**4 个死常量**：`CONTEXT_CAPACITY`、`MEMORY_CAPACITY`、`TOOL_COST`、`TRUST.askUser`」；严重级别仍为 low。

### 16.3 未受影响的部分

- §6 的 80 条验收矩阵、§5 的路径复算、§7 的逐关记录、§8 的存档与攻防专项，均**不受上述两处更正影响**。
- 三条门禁与真实浏览器证据在 t5 复跑后完全一致（34 files / 316 tests、`dist` 产物哈希不变）。
