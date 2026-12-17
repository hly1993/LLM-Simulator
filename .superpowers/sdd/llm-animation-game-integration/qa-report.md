# Task 6 浏览器 QA 报告（Edge headless + CDP）

- 日期：2026-12-16
- 环境：Windows，Microsoft Edge headless（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`），CDP 脚本经 `node` 运行；Vite 6 开发服务器 `npm run dev:client -- --host 127.0.0.1 --port 5180 --strictPort`，完成后已停止。
- 脚本：`.superpowers/sdd/llm-animation-game-integration/qa-tools/qa-game.mjs`（主流程）、`qa-dynamic.mjs`（动态布局与边界）；仅设置 `llm-agent-sim/intro-seen=1` 跳过开场，不写存档。
- 证据：`.superpowers/sdd/llm-animation-game-integration/qa/`（32 张截图：主流程 25 张 `00`–`23` + `20b`，动态 7 张 `24`–`30`；`qa-results.json` 的 `screenshots` 记录主流程 25 个文件名，`dynamic-results.json` 的 `screenshots` 记录动态 7 个文件名）。
- 逐张目检：32 张截图均经 `read_image` 查看（首轮 31 张逐张查看；按独立审查修正布局后重点复检 `02/07/12/13/15/18/20/20b/21/22/26/29/30`，内容与读数一致）。日志中的 1 条 `logErrors` 为 `/favicon.ico` 的 404（`index.html` 无 favicon，`Invoke-WebRequest` 复核为 404，与动画代码无关；`consoleErrors=0`、`exceptions=0`）。

## 主流程（`qa-results.json`，1600×1000 + 1024×768 + reduced）

| 项目 | 结果 |
|---|---|
| 标题页入口 | 截图 `00`：「推理动画」按钮位于动作区（进入运行时 / 今日挑战 / 选择关卡 / 推理动画 / 继续上次 / 重置存档） |
| 进入动画屏 | `h1Count=1`；唯一 h1「多模态大模型如何读懂一张图」；组件场景标题 h2；默认灯塔、autoplay=true |
| 1600×1000 布局 | 舞台 1173×660；初始/预设/应用状态行/各幕截图状态均 `scrollWidth=1600`、`scrollHeight=1000`、`scrollY=0`（编辑器关闭时整屏一屏可见）；编辑器打开时 `scrollHeight=1132`、无横向溢出 |
| 存档不变 | 进入动画 `saveUnchangedOnEnter=true`；返回标题后仍与进入前完全一致（逐字节 JSON 比较） |
| 默认 7 幕 | 截图 `02`–`08`：input（t≈7.6，灯塔与提示词完整）/ tokenize / vision / fuse / prefill（KV 106/174）/ decode（t≈11.6，步骤 6/12）/ output（t≈13.6，双问答卡 + 复盘） |
| 返回标题 | 截图后点击「← 返回标题」，标题屏恢复；存档仍不变 |
| 编辑器 | 打开（`09`）：提问/回答/图片三栏、默认值、计数 `14/14 字 · 11/11 token`、`17/24 字 · 12/12 token`；焦点进入提问输入框；`aria-expanded=true`；页面 `scrollHeight=1132`（编辑器展开纵向滚动，符合设计） |
| 校验 | 清空提问：错误「提问不能为空。」、`applyDisabled=true`；随后自定义合法草稿错误消失 |
| 自定义文案应用 | 提问「请描述图片的主要内容」、回答「一只橘猫趴在窗台上。」→ 应用后关闭编辑器、`rev` 重挂载、`playing=true`、`sceneId=input`、`t=0.00`、摘要显示新文本；解码摘要 `共 7 步`、`KV 由 150 格增至 192 格`（截图 `11`–`13`）；输出摘要 `7 个输出 token…10 个字符`、输入 `25 tokens`；保存不变 |
| 橘猫预设 | 摘要/场景使用「窗台上有什么？它在看什么？」与「窗台上的橘猫」；截图 `15` 显示内置 SVG 橘猫插画、`13 字符 → 10 token`；截图 `16` 显示 4×4 patch 网格；新控制器从头播放 |
| 本地上传 | 通过 `DOM.setFileInputFiles` 选择 16:9 PNG（`s06-end-1600x1000.png`）→ 文件名清洗为 `s06-end-1600`、预览缩略图、错误消失；应用后摘要/场景图像名更新（截图 `17`–`19`），图片在 01 幕 cover 扫描显影、03 幕切 4×4 patch |
| 1024×768 | 截图 `20`：舞台 761×428；`scrollWidth=1024`、`scrollHeight=768`、`scrollY=0`，无横向溢出、整屏一屏可见；切到橘猫预设后带状态行（截图 `20b`，`layout_1024_status`）：舞台 761×428（top=94）、`scrollWidth=1024`、`scrollHeight=768`、`scrollY=0`，状态行加入后仍一屏可见；打开编辑器（截图 `21`）：单列面板、纵向滚动（`scrollHeight=1036`）、`scrollWidth=1024`，无横向溢出、控件可用 |
| reduced 初始 | 模拟 `prefers-reduced-motion: reduce` 后进入：`data-reduced=true`、`data-playing=false`、`t=10.00`、`sceneId=input`、按钮「播放动效」、提示可见、无 rAF；截图 `22` 终态静帧 |
| reduced opt-in | 真实点击「播放动效」：`data-reduced=false`、`data-playing=true`、进入 tokenize 播放（t≈1.0）、hint 隐藏、按钮变「暂停」；截图 `23` 为播放中的 tokenize |
| 控制台/网络 | `consoleErrors=0`、`exceptions=0`、`externalRequests=0`（244 条请求全部来自本地 127.0.0.1:5180 的模块/资源请求）；唯一 `logErrors` 为 `/favicon.ico` 404 |

## 动态布局与边界（`dynamic-results.json`）

| 场景 | 数据 | 实测状态/截图 |
|---|---|---|
| 自定义 tokenize | 10 字符 → 3 次合并 → 7 token | t=11.67；字符行/7 token 行/合并槽/统计均居中且对齐；截图 `24` |
| 自定义 vision | N=25（k=7） | t=13.43；16 个图像 token 缩略图全部亮起；截图 `25` |
| 自定义 fuse | 2 + 7 + 16 = 25 tokens | t=10.43；25 槽居中、来源 chips 7 文本 token、等式与位置号正确；截图 `26` |
| 自定义 prefill | N=25，6×25=150 格 | t=6.93；KV 100/150、波前与 25 通道重排正确；截图 `27` |
| 橘猫 decode | N=28，M=12 | t=11.63；步骤 6/12、KV 198→200 中间态、猫语义 patch（猫身/猫脸/星点等）；截图 `28` |
| 1-token 边界 | prompt=图，answer=猫；N=19，M=1，decode=4.75s | decode 终态 t=3.62：步骤 01/01、输入 S02 `<assistant>`、输出 O01「猫」、KV 120；摘要 `共 1 步…114→120`；截图 `29` |
| 1-token output | 1 token → 1 字符 | t=14.00 终态；句子「猫」、`1 个 token → 1 个字符`、审阅统计 19 tokens / 1 次前向 / 1 步 / 120 格 KV、单张通栏问答卡；按钮显示「重播」；截图 `30` |
| 控制台/网络 | — | `ok=true`、`consoleErrors=0`、`exceptions=0`、`externalRequests=0`（122 条本地请求）；唯一 `logErrors` 为 `/favicon.ico` 404 |

## 目检结论

- 默认灯塔 7 幕与 standalone 视觉口径一致：7 幕、29 tokens、174→246 KV（预填充终值/输出终态）、12 步、双问答卡与手写字幕保持。
- 动态场景（7 token 自定义、N=25、N=28、M=1）在 02/04/05/06/07 幕均无重叠、裁切或越界；字号随宽度收缩；统计/摘要/字幕读数自洽。
- 编辑器/上传/预设/reduced/1024×768 控件均可见可点；无横向溢出；编辑器打开时页面纵向滚动属于设计允许；1600×1000 与 1024×768 在编辑器关闭、含应用状态行时均一屏可见（`scrollHeight` 等于视口高度）。
- 截图 `01`、`11`、`14` 是切入/应用/切预设后不足 1 秒的早期帧（提示词/图片尚在入场动画中），属于动画正常阶段，非缺陷；各幕完整状态见对应后续截图。
- 失败运行（Vite 文件监听被临时文件替换触发 EBUSY）产生的 `98-dynamic-error.png` 已删除，不计入证据；重跑后所有步骤通过。该 dev-server 与 `.superpowers` 临时文件的监听冲突不影响构建产物或运行时。

## 结论

浏览器 QA **通过**。未发现需要修复的功能或视觉缺陷；已知事项仅为仓库原有 `/favicon.ico` 404 与 dev server 工具性限制，已在最终报告/规格中记录。
