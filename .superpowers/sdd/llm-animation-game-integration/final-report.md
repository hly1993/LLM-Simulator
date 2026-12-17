# 路线 B 收口报告：多模态推理动画接入游戏 + 动态文案/图片

- 日期：2026-12-16
- 范围：用户要求「直接把 standalone 动画抽成游戏内 React 组件，并且文案和图片最好可以动态变化」（路线 B）；不使用 iframe、不改既有玩法/存档、不新增依赖。
- 状态：**完成**；独立审查最终结论 **PASS**（见 `review.md`，含 F-01~F-06 复审记录）；全部 gate 通过；dev server 已停止；未 commit/push。

## 1. 交付总览

- 游戏内入口：标题页与关卡选择的「推理动画」按钮（`data-testid="open-llm-animation"`）进入专用动画屏；返回回到来源屏；查看动画不写存档、不触发迁移/计分。
- 动画屏（`src/ui/screens/LlmAnimationScreen.tsx`）：
  - 唯一 `h1`「多模态大模型如何读懂一张图」；两个预设「月夜灯塔」「橘猫窗台」；编辑器位于播放器上方。
  - 编辑文案：提问 1–14 个非空白字符；回答 1–24 个非空白字符且 ≤12 token；实时计数、中文错误 `role="alert"`、错误时禁用「生成并播放」；不自动截断。
  - 上传本地图片：`image/*`、≤5MB、FileReader data URL、仅本地不上传；显示名称/预览；过期读取/恢复图片竞态处理；`imageName` 去扩展名、截 12 字、回退「上传图片」。
  - 应用：草稿与预设一致时复用预设（保留手写内容/双问答卡）；自定义场景重新编译、关闭编辑器、从头播放、滚动回播放器（reduced 时 `auto`）；「取消」放弃草稿。
  - 不持久化；刷新/离开恢复默认预设；不引入网络请求。
- 原生 React 组件（`src/features/llm-animation/LlmProcessAnimation.tsx`）：
  - props：`scenario/autoplay/speed/startScene/startTime/reduced/showChrome/showHeader/headingLevel/className/onSceneChange/onReducedChange/onEnd`。
  - handle：`getState/getData/goTo/play/pause/replay/next/prev/selectScene/setSpeed/optIn`；`getState` 冻结快照；`getData` 返回递归冻结的只读编译数据；非法 `goTo`/`setSpeed` 抛 `RangeError`。
  - 数据驱动：`k` 文本 token（1–11）、`N=k+18` 输入 token（19–29）、`M` 输出 token（1–12）；7 幕所有布局/计数/KV/解码步数/字幕/摘要/QA 卡/总时长 `87+1.75M` 动态重算；默认灯塔保留 v1 手写内容与视觉口径。
  - reduced：初始静帧无 rAF；仅按钮原生激活或 handle `optIn()` 退出；程序化 `play()` 与 body Space 不绕过；`play` 按钮「播放动效」；CSS 过渡关闭；系统媒体查询 `change` 跟随（未传 prop 时）。
  - 键盘：仅焦点在组件内或 body 时生效；外部任何可聚焦元素（原生控件、role 型控件、`tabIndex=-1` 容器）不拦截；组件内原生交互元素 Space 不拦截；Space/←/→/R。
  - DOM 同步按实际 DOM 值比较，父组件重渲染可补齐且同值字幕不重写（保护 `aria-live`）；旧控制器/rAF/图片加载在数据变化或卸载时失效。
- 动态编译：分词按 Unicode code point（含 emoji/非 BMP 的单字判断基于 `chars.length`）；词典 + 补充合并上限；确定性示意注意力（因果、权重和=1.00、降序、4–7 目标）；字幕连续覆盖；输入校验。
- 样式：`src/styles/llm-animation.css` 全部 `.llm-anim*` / `.llm-anim-screen*` 作用域；`tokens.css` 仅新增 `--c-image-token: #7ce38b`；`main.tsx` 引入；CSS 禁用特性 0 命中。
- 文档：`README.md` 新增「多模态推理动画（游戏内）」章节（入口、动态编辑限制、组件 API、与独立文件关系、已知限制、参考）；`standalone/README.md` 更新路线 B 已落地状态、组件文件/接口、与独立文件关系及 QA 证据路径；新 spec/plan 已同步最终差异。

## 2. 文件清单与最终哈希（SHA-256）

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `src/features/llm-animation/types.ts` | 5,815 | `210F2D45D3301A7E4FFFB3617BF85E1B9994D41EB595ECDD8F6F9B6C46FD2849` |
| `src/features/llm-animation/tokenize.ts` | 3,397 | `39DBD37AA60244FF3DFEAD545524E6B33495CA9EA03171E79A557A05265AB1F4` |
| `src/features/llm-animation/lighthouseAuthored.ts` | 16,765 | `B2C9DD4171BBB5DD45AC8034A183A8DC50E3F7C546A41976F77FC18CA82259C8` |
| `src/features/llm-animation/presets.ts` | 6,956 | `E54B682A292306148BE05123FEE5AFFA6BC5021DE56194FDD11461380F469998` |
| `src/features/llm-animation/scenario.ts` | 32,338 | `6F894873D287A79C38BD61E99F03CAA56F48B2736E34E9C25977BF8ABD5A8593` |
| `src/features/llm-animation/controller.ts` | 11,165 | `0B251764F25190B2B65414DE371E13662FD895C2706379C06ECEF663A32A8DDB` |
| `src/features/llm-animation/renderer.ts` | 133,010 | `C752DD1B4DF74CA7FB7765823C18EBAE3B588F3E10A0D7C7122B09C89E7DA108` |
| `src/features/llm-animation/LlmProcessAnimation.tsx` | 29,978 | `5472767136768D88DDDDBC8045A4CD2242899EF5A470F5AF136455553E9159B2` |
| `src/ui/screens/LlmAnimationScreen.tsx` | 16,020 | `A8D22B3EC6B4BB766617DC631A54B211FB2A00F6D6A4566E4C999624947D59E3` |
| `src/styles/llm-animation.css` | 12,433 | `40437834A9253CB810CC132FC4D32387ACB13026DED721A5163442A66A0DDF95` |
| `src/App.tsx` | 18,440 | `816B07EC044AD2E30F470BD22B6F43C32BB64D99345BB7D212E95293DF6A272A` |
| `src/ui/screens/TitleScreen.tsx` | 4,682 | `883F85FF53EFF373018980C0F40B84BC4C3A11A872B8A61D9B8C255A702A4251` |
| `src/ui/screens/LevelSelectScreen.tsx` | 7,593 | `72FB75B574B9C7AF3A0C19AEBB3C9D6D7846568F354014A968FBE8CB62F78823` |
| `src/main.tsx` | 377 | `457F0B2CDE66B505C7A93D0DF495D91DE91608650F70F6D320859019BEA48D9D` |
| `src/styles/tokens.css` | 1,023 | `31DFF64B86C58D1BCECA3AF033842BFD07110A63375090844856D14C3C92DF62` |
| `tests/features/llmAnimationScenario.test.ts` | 22,791 | `5F5DE57D10DFB5BF2C0E164DEEB4AC4D5A219610054EEAE673C9F40037BE485D` |
| `tests/features/llmAnimationController.test.ts` | 15,096 | `14B8EF74574392407AB55A69349C3007751BF7D06648683B55486E9448C7FF97` |
| `tests/features/llmAnimationRenderer.test.ts` | 9,524 | `DD96E780FDF2722C2DC61BFFA85D9380B105CD275E6B1430E3EBBCE8FBF8E80F` |
| `tests/ui/llmAnimation.test.tsx` | 32,372 | `E4FEE50EA6D1ED5B4CF033E9A6A8C427A32262C994EDBC0D94E580FE2C146581` |
| `tests/ui/llmAnimationScreen.test.tsx` | 22,079 | `CCA25AA990B4EF5C5FDEA3E30F41D752AD77EE190F129E42A7F250B12985062E` |
| `tests/helpers/canvasMock.ts` | 7,040 | `21D1C32916A51FAA163D5B5988D07F0C4959AAD7A4B6CC81EF10154C62B3A48F` |
| `standalone/llm-process-animation.html`（未改） | 185,214 | `611FF3F42E6E9C16B6106537EF8BDA5EF340AD00C9DD7972AED8375780A90729` |

> 注：上表哈希在最终代码/测试/CSS 定稿后计算；`README.md`、`standalone/README.md`、spec/plan 与 SDD 报告为文档，不参与代码哈希。`standalone/llm-process-animation.html` 与上一任务记录的 185,214 bytes 一致，且本次工作未修改该文件（该目录整体未纳入 git，无法用 diff 证明）。

## 3. 最终门禁与验证

```powershell
# 新增定向测试（5 个文件）
npx vitest run tests/features/llmAnimationScenario.test.ts tests/features/llmAnimationController.test.ts tests/features/llmAnimationRenderer.test.ts tests/ui/llmAnimation.test.tsx tests/ui/llmAnimationScreen.test.tsx --reporter=dot
# → 5 files / 85 tests passed（25 场景 + 15 控制器 + 7 渲染器 + 21 组件 + 17 屏幕）

npm run test:client -- --reporter=dot   # 81 files / 661 tests passed
npm run test:server -- --reporter=dot   # 18 files / 180 tests passed
npm run typecheck                       # client + server 均通过
npm run build                           # 通过；134 modules，JS 591.11 kB / gzip 189.12 kB；仅有既有 chunk >500 kB 警告
git diff --check                        # 无输出
```

- 工作树范围：`git diff --name-only` 仅 6 个已跟踪文件（`README.md`、`src/App.tsx`、`src/main.tsx`、`src/styles/tokens.css`、`src/ui/screens/TitleScreen.tsx`、`src/ui/screens/LevelSelectScreen.tsx`）；其余为新增未跟踪文件（`src/features/llm-animation/`、`LlmAnimationScreen.tsx`、`llm-animation.css`、5 个测试文件 + `canvasMock.ts`、新 spec/plan 与上一任务未提交的 `standalone/` 等）。未修改 `server/`、`shared/`、`tests/server/`、`.env*`、`package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、既有 spec/plan。
- 独立审查：`review.md` 初审 1 major（F-01）+ 5 minor；Captain 修复后复审 **PASS**、无 blocker/major 遗留；AC 21/21（AC-DATA-03 由 FAIL→PASS；AC-DOC-01 以本报告存在为前提，现已满足）。
- 浏览器 QA（Edge headless + CDP，脚本 `qa-tools/qa-game.mjs`、`qa-dynamic.mjs`；dev server 已停止）：
  - 主流程 `qa-results.json`：`saveUnchangedOnEnter=true`、`consoleErrors=0`、`exceptions=0`、`externalRequests=0`、`logErrors=1`（仅 `/favicon.ico` 404，仓库原有）、`allRequestCount=244`（全部本地）、`screenshots=25`（与磁盘 25 张主流程 PNG 一致）。
  - 布局：1600×1000 初始/预设/应用状态行/各幕 `scrollWidth=1600, scrollHeight=1000, scrollY=0`；1024×768 初始 `scrollWidth=1024, scrollHeight=768, scrollY=0`，带状态行 `layout_1024_status` 同为 `1024×768, scrollY=0`；编辑器打开时 1600 `scrollHeight=1132` / 1024 `scrollHeight=1036`（纵向滚动、无横向溢出）。
  - 交互：自定义 7 token 回答（99.25s、解码 7 步、KV 150→192、25 tokens）、橘猫预设（13 字符→10 token、28 输入 tokens/12 步）、本地上传 PNG（`imageName: s06-end-1600`、01/03 幕显影与切块）、reduced 初始（t=10.00 静帧/无 rAF/按钮「播放动效」）与点击 opt-in（tokenize t≈1.03 播放）、返回标题、存档不变。
  - 动态布局 `dynamic-results.json`：`ok=true`、`consoleErrors=0`、`exceptions=0`、`externalRequests=0`（122 条本地请求）、`logErrors=1`（仅 favicon 404）、`screenshots=7`；验证自定义 tokenize t=11.67、vision t=13.43、fuse t=10.43（2+7+16=25）、prefill t=6.93（KV 100/150）、橘猫 decode t=11.63（N=28/M=12）、1-token decode 终态 t=3.62（19 tokens、114→120 KV）与 1-token output t=14.00（单卡/重播）。
  - 截图：`qa/` 共 32 张 PNG（主流程 `00`–`23` + `20b` 共 25 张；动态 `24`–`30` 共 7 张）；主流程 + 动态关键帧已逐张/重点复检（具体见 `qa-report.md`）。
- 报告与证据：`.superpowers/sdd/llm-animation-game-integration/` 下 `task-1-report.md` … `task-5-report.md`、`qa-report.md`、`review.md`、本报告与 `qa/`。

## 4. 独立审查 findings 处置

| ID | 级别 | 问题摘要 | 处置与验证 |
|---|---|---|---|
| F-01 | major | 分词用 UTF-16 `.length` 判断单字，emoji/非 BMP 合法文案被误拒 | `tokenize.ts` 两处改用 `chars.length === 1`（code point）；新增 14 emoji 提问 / 24 emoji 回答 / 混合 14 字测试；独立探针复核 14 emoji→11 token（3 合并）、24 emoji→12 token、混合→11 token；AC-DATA-03 PASS |
| F-02 | minor | 键盘作用域宽于「组件内或 body」 | `onKeyDown` 对任何 `!owned` 且非 body/documentElement 直接 return；新增外部 role button、external `tabIndex=-1`、外部原生按钮与 body 测试；无回归 |
| F-03 | minor | task-2/4 报告、README §2.10 引用、QA JSON `screenshots`、plan checkbox、final report | 全部修正：报告与实现一致；README 改为「设计规格 §2 第 10 项」；`qa-results.json` 25 项 + `dynamic-results.json` 7 项截图映射；plan 29 个实际步骤全部勾选并写执行记录；本报告生成；`standalone/README.md` 引用已有效 |
| F-04 | minor | 应用状态行后 1600×1000 出现约 25px 纵向滚动 | CSS 播放器改为 `100vh - 340px`；重跑 QA：1600×1000（含状态行）与 1024×768（含 `layout_1024_status`）均 `scrollHeight === viewport`；spec/QA 报告同步 |
| F-05 | minor | `getData()` 返回可变共享引用 | `compileScenario` 成功结果递归 `deepFreeze`；`getData()` 返回冻结数据；测试断言递归冻结、篡改抛 `TypeError` 且值不变 |
| F-06 | minor | 关键 AC 测试缺口（场景切换、matchMedia change、FileReader 失败/竞态、回答 token>12、外部按钮 Space） | 全部补测为实质断言：`cancelAnimationFrame` spy + 旧帧失效；媒体查询 `change` 进入/退出；FileReader `onerror`；受控 FileReader 过期/新读取；24 字含词典词 13 token 错误；外部按钮/role/panel Space；图片加载失败此前已补 |

复审记录见 `review.md` 末尾（最终 **PASS**，F-01~F-06 均关闭）。

## 5. AC 通过情况

独立审查按 spec §5 逐条核对结果（修复后 21/21）：`AC-DEL-01`、`AC-DATA-01~04`、`AC-IMG-01`、`AC-COMP-01~05`、`AC-UI-01~04`、`AC-A11Y-01/02`、`AC-CSS-01`、`AC-ROB-01`、`AC-DOC-01`、`AC-REG-01` 全部 **PASS**。

- 其中 AC-DATA-03 在初审为 FAIL（F-01），修复后由复审确认为 PASS。
- AC-DOC-01 以本 `final-report.md` 已生成、QA JSON 截图映射完整为前提，现已满足。
- AC-REG-01 对应最终 gate 结果见 §3；独立审查者因约定仅复核定向 85 tests/typecheck，全量 661/180/build 由 Captain 执行（记录于 §3）。

## 6. 已知限制与残余风险

- `renderer.ts` 保留顶部 `// @ts-nocheck` 作为迁移边界；公开 API/数据/控制器/UI/测试严格类型；后续可单独做渲染器类型化重构。
- 默认灯塔保留 v1 手写数据；自定义场景（含上传图片）的分词、注意力、字幕/摘要、单卡 QA 与 patch 标签均为教学示意自动生成；不接入真实模型推理。
- 文案/图片不持久化（刷新回到默认）；不支持远程图片 URL；提问 ≤14 非空白字符/11 token、回答 ≤24 非空白字符/12 token；超出只能精简；图片 ≤5MB 且仅本地 `image/*`。
- 宽度 <1024px 不在正式保证范围；1600×1000 与 1024×768 编辑器关闭（含状态行）一屏可见；编辑器展开时纵向滚动（无横向溢出）。
- 仓库原有 `/favicon.ico` 404：两次 QA 的唯一 `logErrors`，`index.html` 无 favicon，与动画代码无关；`consoleErrors=0`、`exceptions=0`。
- `npm run build` 有既有 chunk >500kB 警告（JS 约 591kB / gzip 189kB）；本任务未新增依赖或构建步骤。
- `standalone/` 整体在当前 git 中未跟踪，无法以基线 diff 证明其运行时未改；以文件大小/哈希（185,214 bytes / `611FF3…`）、静态检索与报告声明为准。
- 真实浏览器 QA 由 Captain 执行；独立审查只读复核了关键截图与 QA JSON，未逐张查看全部截图、未人工验证屏幕阅读器与真实对比度；不建议把 `<1024px` 与真实 AT 体验作为已验收项。
- dev server 文件监听在编辑 `.superpowers`/临时文件时可能触发 Vite EBUSY（工具性限制，不影响开发/构建/运行时）；所有 QA 均在停止编辑后重启 dev server 执行，最终已停止前台/后台 dev 任务。
- 未 commit / 未 push（按用户/项目要求）。

## 7. 用户使用方式（最终交付）

1. `npm run dev:client`（或 `npm run dev`）启动后打开游戏，在标题页或关卡选择点击「**推理动画**」。
2. 默认「月夜灯塔」自动播放 7 幕（108s）；可切换「橘猫窗台」或点击「编辑文案与图片」。
3. 编辑提问/回答（遵守上限）或选择本地图片，点击「生成并播放」后从头播放；错误会以中文列出并禁用按钮；「取消」放弃草稿。
4. 组件复用与完整 API/限制见 `README.md`「多模态推理动画（游戏内）」；设计与实现差异见 `docs/superpowers/specs/2026-12-16-llm-animation-game-integration-design.md` §2/§7；独立单文件版仍可使用 `standalone/llm-process-animation.html` 与 `standalone/README.md`。
