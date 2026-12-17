# 图形化推理动画重做（机制示意图版）· t8 全量门禁与真实浏览器 QA 报告

- 任务：t8（qa-verifier，attempt 1，`attempt_id=a2903ac4-9237-49f6-8883-a44230456335`）
- 结论：**PASS**。最终门禁全部通过；真实浏览器 QA 共 **128 项检查全部通过（43 overview + 85 game）**，**0 console error / 0 未捕获异常 / 0 外部请求 / 0 失败响应（除已记录的 Vite dev `/favicon.ico` 404 噪声）**；逐集目检确认 7 集均为机制示意图主体、无大段文字主体；应用篇保留动态编辑/上传/预设/动态时长；总览页 `file://` 9 播放器全部可播停；README 与 standalone README 已更新。
- 时间：2026-12-16 23:40 — 2026-12-17 00:15（Asia/Shanghai）。
- 范围与约束：只改文档与 QA 产物（`README.md`、`standalone/README.md`、`.superpowers/sdd/graphical-animation-redesign/qa/**`、`qa-tools/**`、`qa-report.md`、`task-qa-report.md`）；未改产品代码/测试；未 commit/push；未改受保护文件；未新增依赖。
- t10 收口附注（2026-12-17）：按 `review.md` F-01/F-03 修复 E03/E07 后，总览页已用 `node scripts/build-all-animations.mjs` 重新重建为 **424,172 字节（414.2 KiB）**，SHA-256 `228A0813007D82C18314E22FE3415F2A9BF9F72DDD1C04922102F71E7842F6D2`；在最终产物上复跑 `qa-overview.mjs` 43/43 通过（已更新 `qa/qa-overview-results.json` 与 `overview-*.png` 截图）。本报告 §1/§2/§8 中的 424,140 字节 / `3D2DBC08…F6674` 为 t8 当时的构建记录；最终哈希、门禁与 finding 处置见 `final-report.md`。

## 1. 环境

| 项 | 值 |
|---|---|
| 仓库根 | `D:\LLM模拟器`（PowerShell 7 / Windows） |
| Node | v26.13.1 |
| 浏览器 | Microsoft Edge（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`），`--headless=new` + CDP（端口 9437/9438） |
| 总览页 | `file:///D:/LLM%E6%A8%A1%E6%8B%9F%E5%99%A8/standalone/all-animations.html`（离线单文件，414.2 KiB / 424,140 字节） |
| 游戏内页面 | Vite dev server `http://127.0.0.1:5197/`（`npm run dev:client -- --host 127.0.0.1 --port 5197 --strictPort`；QA 结束后已停止） |
| 视口 | 1600×1000、1024×768（DPR=1） |
| 媒体偏好 | 正常 `prefers-reduced-motion: no-preference`；reduced 场景显式 `Emulation.setEmulatedMedia=reduce` |
| 上传夹具 | `qa-tools/fixtures/qa-upload-demo.png`（96×72 程序绘制 PNG）、`not-image.txt`、`too-big.png`（5 MB + 64 B） |

测试数据：存档 v3、6 关全部 1 星通关（`seriesUnlocked=7`）、`seenConceptCards` 覆盖 6 关；概念集按集未看键初始清空；旧应用篇键初始为空；`intro-seen=1` 跳过开场。

## 2. 最终门禁结果

| 门禁 | 命令 | 退出码 | 证据（日志在 `qa/`） |
|---|---|---|---|
| 客户端测试 | `npm run test:client -- --reporter=dot` | 0 | **Test Files 118 passed / Tests 1264 passed**（`gate-test-client.log`） |
| 服务端测试 | `npm run test:server` | 0 | **Test Files 18 passed / Tests 180 passed**（`gate-test-server.log`） |
| 类型检查 | `npm run typecheck`（client + server） | 0 | 两个 tsconfig `--noEmit` 均通过（`gate-typecheck.log`） |
| 构建 | `TEMP/TMP=.tmp-build` 后 `npm run build` | 0 | `dist/index.html 0.68 kB`、`index-BmSBuJHm.css 104.29 kB`、`index-Dl5OdC4.js 782.30 kB`，✓ built in 1.73s（`gate-build.log`）；`.tmp-build` 已删除 |
| 空白/冲突检查 | `git diff --check` | 0 | 无输出（`gate-diff-check.log` 为空） |
| 总览页重建 | `node scripts/build-all-animations.mjs` | 0 | 414.2 KiB；重建前后 SHA-256 完全一致：`3D2DBC089E10F4FAEF1E5D766C73C22CE2DDD56D963A8ACF6EDA9FE8831F6674`（`overview-rebuild.log`） |
| 受保护文件静态核对 | `git diff --name-only HEAD -- package.json package-lock.json standalone/llm-process-animation.html <既有 spec/plan>` | — | 输出为空：`package.json`/`package-lock.json` 无改动（无新依赖），`standalone/llm-process-animation.html` 未改，既有系列/应用篇/浮层 spec 与 plan 未改（`static-audit.txt`） |

`git status --short`（`gate-status.log`）仅包含 t2–t7 的预期产品/测试改动、未跟踪的新增 spec/plan/mechanism/appGraphRenderer/lighthouseArt/集成测试/all-animations 产物/构建脚本/既有 `posters/`，以及本任务修改的文档 `README.md`、`standalone/README.md`。`.superpowers/` 在 `.gitignore:35` 中被忽略，QA 产物按约定落盘但不进入 git 状态。

## 3. 真实浏览器 QA 汇总

- 明细：`qa/qa-overview-results.json`（43 项）、`qa/qa-game-results.json`（85 项）、合并汇总 `qa/qa-results.json`（128 项：passed 128 / failed 0；screenshots 89；contact sheets 11）。
- 运行日志：`qa/qa-overview-run.log`、`qa/qa-game-run.log`。
- 截图：`qa/` 下共 100 张 PNG = 89 张浏览器截图（9 overview + 80 game）+ 11 张目检拼图 `contact-*.png`。

### 3.1 场景 A：`file://` 全部动画总览页（43/43 通过）

- **静态扫描**：`<script src>` 0 个；`<script|link|img|iframe|source|video|audio|a>` 的 http(s) 资源/外链标签 0 个；CSS `url(http…)` / `@import http` 0 个；带内联 `<style>` 与 `<script type="module">`；无旧概念短片规格文案（`每集 30 秒 / 每集 4 幕 / 引入 6s` 等）。HTML 中 14 处 `http(s)://` 文本均为 React 内部 error-decoder 字符串与 SVG/XML 命名空间常量，不是资源请求。
- **9 个播放器**：`.gallery-page .llm-anim` 数量 = 9（7 概念 + 2 应用预设）；概念 `data-anim-kind=concept`、`data-episode-id` 顺序固定；7 集分幕数 6/6/6/5/5/6/6 与 tab 的 `data-scene` 逐一等于契约 §5；2 个应用播放器 7 幕（`input..output`）。
- **卡片数据**：概念卡显示 53/53/53/47/46/52/54 秒与 6/6/6/5/5/6/6 幕；应用卡显示 `7 幕`、`约 108 秒`、预设名（月夜灯塔/橘猫窗台）；头部文案含 `每集 46–54 秒 · 5–6 幕` 与 `共 9 个动画`；渲染出的页面文本无 `30 秒 / 4 幕` 旧规格。
- **播放控制**：默认 9 个全部暂停；「全部播放」后 9 个 `data-playing=true` 且时间读数全部推进；「全部暂停」后 9 个暂停且时间冻结；**9 个播放器逐个点击播放/暂停**均生效（DOM 状态变化）。
- **键盘隔离**：聚焦第 1 个播放器后 `Space` 仅切换它；`→` 仅它进入第 2 幕（qk-scores）、`←` 返回；`R` 从头重播；其余 8 个不变；body 焦点下 `Space` 被页面守卫拦截，9 个均不切换。
- **reduced**：`setEmulatedMedia=reduce` 重载后 9 个播放器均 `reduced=true / playing=false / 按钮「播放动效」/ t=首幕时长`（10,9,9,10,9,8,9,10,10）；点击第 1 个的「播放动效」后仅它退出 reduced 并从下一幕播放。
- **1024×768**：9 个播放器全部挂载，卡片数据/文案/分幕断言再次通过；`documentElement.scrollWidth <= 1024`，9 个播放器矩形均在视口宽度内且尺寸 > 0；全部播放/暂停与首/末集、应用篇两预设逐个播放/暂停通过。
- **file:// 离线**：全程无 http(s) 请求、无 WebSocket；网络请求仅主文档 `file://…/all-animations.html` 与本地 `data:image/svg+xml`（程序化插画，无外链）；`performance` 资源仅 file/data；**0 console error、0 未捕获异常、0 Log error、0 失败响应**。
- 截图：`overview-1600x1000-{top,full,concept-lower,app,playing,reduced}.png`、`overview-1024x768-{top,full,app}.png`（9 张）。

### 3.2 场景 B：系列主页 + 逐集概念短片（通过）

- **系列页**：唯一 `h1=LLM 基础概念短片系列`；进度 `已解锁 7 / 7 · 已看 0 / 7`；7 集目录顺序/短标签/时长（53/53/53/47/46/52/54 秒）正确且可点；应用篇入口标注 `应用篇 · 多模态读图 … 7 幕 · 108 秒`、未看、不计入 7 集；默认选中第 1 集，详情 `概念 01 / 07 · 53 秒 · 6 幕`；概念集无编辑器/上传入口；搜索框 `type=search`、默认状态 `共 7 集`。
- **搜索回归**：`KV Cache` → `找到 1 集`（仅 E07），应用篇入口仍在，当前播放不变；搜索框聚焦时 `→` 不切换动画场景；不存在关键词 → 独立空态 + `没有匹配「…」的剧集` + 0 按钮；清除 → 恢复 7 集、焦点回搜索框。
- **播放器/键盘/速度**：字幕条 `aria-live=polite` 非空；标题/计数/摘要/画布 `role=img` + aria-label 有效；首帧画布非空（非暗像素 4.6%、110 色桶）；聚焦舞台后 `Space` 播放/暂停、`→` 到 `02 / 06 · Q 与 K 打分`、`←` 返回、`R` 重播；速度按钮 `1 → 1.5 → 2 → 0.5 → 1` 循环，文案/aria 同步且不改变暂停态。
- **逐集逐幕**（每集 5–6 幕，2 倍速；每幕：切幕 → 起始态 → 播放到 ~55% 暂停截图 → 末幕继续播放到终点）：
  - 7 集全部通过：目录选择/已看/进度/详情/分幕数据正确；每个场景 `data-scene-id`、`sceneIndex`、`counter`、`sceneTitle` 与契约一致；`t≈0` 起始字幕非空；55% 帧字幕与起始字幕不同（34/34 幕）；所有采样画布非空、多色（非暗像素约 2.4%–14.5%，色桶 65–200），且起始/中段/终态帧哈希两两不同（画面随时间变化）；末幕自然播放到终点：`playing=false`、`t=幕时长`、按钮 `重播`、`data-mode=ended`、字幕与 55% 帧不同、该集已看键为 `1`。
  - 逐集汇总：E01 53s/6 幕 6 次字幕变化；E02 53s/6 幕 6 次；E03 53s/6 幕 6 次；E04 47s/5 幕 5 次；E05 46s/5 幕 5 次；E06 52s/6 幕 6 次；E07 54s/6 幕 6 次（幕时长之和均等于总时长）。
  - 7 集播放后 7 个按集已看键均为 `1`、旧应用篇键仍未写入、进度 `已看 7 / 7`；整个浏览/播放过程未写存档（`save` 原文前后完全一致）。
- **1024×768**：切到 E03 Transformer（6 幕）后无横向溢出，播放器/画布/6 个 tab 均在视口内且尺寸 > 0，tab 容器无隐藏溢出。
- **reduced**：系统 reduce（重载后首幕静帧）`reduced=true / playing=false / t=10.00 / 播放动效 / 提示可见`，点击「播放动效」后退出 reduced 并进入下一幕播放（qk-scores，t 推进）；系统 no-preference + 存档 `reduceMotion=true` 时也初始静帧（`播放动效`）。
- 截图：`ep01-attention-*`（8）、`ep02-self-attention-*`（8）、`ep03-transformer-*`（8）、`ep04-tokens-embeddings-*`（7）、`ep05-positional-encoding-*`（7）、`ep06-ffn-residual-layernorm-*`（8）、`ep07-kv-cache-generation-*`（8）共 54 张（每集含首幕 early、每幕 mid、末幕 end）；`series-transformer-1024x768.png`、`series-1024x768-top.png`、`series-reduced-1600x1000.png`。

### 3.3 场景 C：游戏内自动/手动浮层（通过）

- **自动推荐**：进入关卡自动叠加浮层，推荐第 1 集注意力（6 幕 tokens-qkv），播放中，焦点在 `.llm-anim__play`；7 个概念 chips + 应用篇 chip；概念集无编辑/上传/预设入口；1600×1000 无横向溢出。
- **搜索隔离**：`KV Cache` → 只过滤为 1 个 chip、状态 `找到 1 集`、当前播放不变；搜索框聚焦时 `→` 不切场景；无结果 → 中文状态、0 chips、应用篇入口仍可用。
- **切集/应用篇**：切第 2 集自注意力 → 重挂载为 6 幕 full-connect、从头播放、焦点回 `.llm-anim__play`；切应用篇 → 7 幕（input..output）月夜灯塔、7 幕均渲染、无编辑/上传；切橘猫预设 → 重挂载 input、摘要含「窗台上的橘猫」与提示词、无编辑/上传；关闭前旧键与 7 个按集键全部为空（打开/切换期间不写已看）。
- **关闭语义**：在应用篇关闭 → 只写旧键 `'1'`，按集键保持为空，游戏界面未卸载（`open-game-animation` 仍在），save 中无动画已看键。
- **进行阶段**：点击「开始任务」后（`GameScreen` 准备分支 → `PlayingGame` 重挂载 `Workbench`）若存在未看已解锁集，会再次自动弹出浮层（本数据为第 1 集注意力，焦点在播放按钮，关闭写该集按集键）。此行为已记录为范围外观察（见 §6），不影响浮层自身语义。
- **手动重开（进行阶段）**：推荐下一集未看第 2 集（6 幕 full-connect）、焦点在 `.llm-anim__play`；`Esc` 关闭 → 按当前展示第 2 集写按集键（第 1 集保留、其余不写、旧键保持），焦点归还 `open-game-animation` 按钮；局内输入草稿 `闯关草稿` 保留。
- **reduced**：浮层初始静帧（`reduced=true / playing=false / t=10.00 / 播放动效`），点击「播放动效」退出 reduced 并从下一幕播放；`Esc` 关闭写第 1 集按集键。
- **1024×768**：浮层矩形在视口内、无横向溢出、6 tab；切应用篇 7 幕图形渲染、月夜灯塔选中、无溢出。
- 截图：`modal-auto-ep1-1600x1000.png`、`modal-ep2-1600x1000.png`、`modal-app-1600x1000.png`、`modal-app-cat-1600x1000.png`、`modal-reduced-1600x1000.png`、`modal-auto-1024x768.png`、`modal-app-1024x768.png`。

### 3.4 场景 D：应用篇动态回归（通过）

- **入口/数据**：应用篇入口选中并写旧键、h2 为 `应用篇：多模态大模型如何读懂一张图`、7 幕 `input..output`、月夜灯塔预设选中、进度仍 `已看 7 / 7`（概念计数不含应用篇）、save 无动画已看键。
- **7 幕帧（月夜灯塔，2x）**：每幕起始时间读数 `0.0 / 10.0|14.0|16.0|12.0|18.0|24.0|14.0 s` 与预期时长一致；每幕 50% 帧字幕与起始不同、摘要非空、画布非空且帧间变化；decode 摘要 `共 12 步`、`KV 由 174 格增至 246 格`；output 自然播到终点 `重播/ended`、`t=14`。7 幕全部通过。
- **橘猫预设**：切换后重挂载 input、摘要含「窗台上的橘猫」与提示词、cat 选中/lighthouse 未选中、无编辑器；input 与 vision 中段帧画布非空（真实猫插画 + patch 切片 + ViT/投影图形）。
- **编辑器初态/校验**：打开显示月夜灯塔草稿、计数 `14/14 字`、`17/24 字 · 12/12 token`、焦点在提问框、图片名 `月夜灯塔`、`aria-expanded=true`。校验矩阵全部符合：空提问 → `提问不能为空`；15 字 → `提问过长：最多 14 个字符（当前 15 个）`；含空格 → `提问不能包含空白字符`；回答 28 字 → `回答过长：最多 24 个字符`；回答 24 字 13 token → `回答过长：最多 12 个 token（当前 13 个）`，上述均禁用「生成并播放」；合法草稿清除错误、计数 `10/24 字 · 7/12 token`、恢复可应用。
- **上传**：`not-image.txt` → `只支持图片文件…` 且禁用；`too-big.png`（5 MB+）→ `图片过大：请选择不超过 5MB…` 且禁用；合法 `qa-upload-demo.png` → 错误清除、文件名按 12 字截断显示 `qa-upload-de`、预览 `<img>` 为 `data:image/png`、可应用；「恢复当前演示图片」→ 回到 `月夜灯塔` 占位预览；重新上传 → 恢复 `qa-upload-de`。示意图编辑器截图见 `app-editor-upload-1600x1000.png`。
- **输入框快捷键隔离**：编辑器提问框聚焦时 `→` 不切换场景。
- **自定义 7 token**（提问 `请描述图片的主要内容`，回答 `一只橘猫趴在窗台上。`，上传图）：`生成并播放` 关闭编辑器、重挂载 input 从头播放、状态行 `已应用自定义演示，正在从头播放。`、两个预设均未选中、摘要含新提问与图片名 `qa-upload-de`；decode 读数 `0.0 / 15.3 s`、摘要 `共 7 步`、`KV 由 150 格增至 192 格`、输出 token 列表正确；decode 中段帧渲染非空且读数推进。
- **单 token 边界**（提问 `图里有什么`，回答 `好`）：再次打开编辑器恢复已应用自定义值；单 token 草稿计数 `1/24 字 · 1/12 token` 合法；应用后 decode 读数 `0.0 / 4.8 s`、摘要 `共 1 步`、`KV 由 132 格增至 138 格`（提示词 token 数同时变化，与编译器计算一致）；中段帧非空、t 在 4.8s 内推进。
- **取消/恢复**：修改提问后点「取消」→ 编辑器关闭、当前 decode 摘要与取消前逐字一致且不含草稿、焦点回编辑按钮；切回月夜灯塔预设 → 摘要/预设态恢复（lighthouse 选中）。
- **应用篇键盘**：聚焦舞台后 `Space` 播放/暂停、`→` 进入 tokenize（02/07）、`←` 回到 input（01/07）。
- **1024×768**：应用篇无横向溢出、7 tab 在视口内；编辑器在视口内且无横向溢出。
- 截图：`app-lighthouse-s1..s7-*-mid.png`（7）、`app-lighthouse-s7-output-end.png`、`app-cat-s1-input-mid.png`、`app-cat-s3-vision-mid.png`、`app-custom7-decode-mid.png`、`app-1token-decode-mid.png`、`app-editor-upload-1600x1000.png`、`app-lighthouse-1024x768.png`、`app-1024x768-top.png`、`app-editor-1024x768.png`（共 16 张）。

### 3.5 控制台/异常/网络收口

| 场景 | console error | 未捕获异常 | Log error | 失败响应 | 外部请求 | 备注 |
|---|---|---|---|---|---|---|
| A 总览页（file://） | 0 | 0 | 0 | 0 | 0 | 请求仅 `file://…/all-animations.html` 与本地 `data:image/svg+xml`；无 WebSocket |
| B/C/D 游戏内（dev） | 0 | 0 | 8（全部 `/favicon.ico` 404） | 8（全部 `/favicon.ico` 404） | 0（1235 个请求全部为 `127.0.0.1:5197` 本地模块/文档） | `favicon.ico` 为 README 已知限制中既有的 Vite dev 资源噪声（`index.html` 未声明 favicon），非 console error、非产品网络请求；QA 精确过滤该路径后其余日志/失败响应为 0 |

## 4. 逐集目检结论（机制图形主体 / 无大段文字主体 / 字幕解释同步）

已逐集查看 2 列拼图 `contact-ep*.png`（每张含该集首幕 early + 全部 5–6 幕 mid + 末幕 end，共 7–8 帧）及代表帧原图：

| 集 | 时长/幕 | 目检到的机制图形主体（画布短标签/数字/符号） | 字幕/摘要解释 | 结论 |
|---|---|---|---|---|
| E01 注意力 | 53s / 6 | 猫/追/狗词元 chip + Q/K/V 逐格向量条；追的 Q 连三 K 弧线 + 2.1/0.7/1.4 分数格；3×3 分数矩阵 → softmax 曲线 → 0.57/0.14/0.29 权重格 + `Σ = 1.00`；权重粗细弧线汇入 `Σ`（sub `mix`）混合节点，逐维生成新“追′”向量并让旧向量淡出；均匀灰模糊 vs 注意力彩色并排面板；“QKᵀ → softmax → ×V”积木收束框 | 字幕条逐段解释（“先把句子切成词元…”“再看 K…”“归一化后得到注意力权重…”），隐藏摘要完整 | PASS |
| E02 自注意力/多头 | 53s / 6 | 5 词元全连接弧线 + 自环；5×5 矩阵与弧线联动；三分支 head1/2/3（相邻/动作搭配/远距离）；三头输出→concat→长向量→投影；并行三色弧线网络；小结弧线 + concat 合并向量 | 字幕条逐段解释多头视角与合并，摘要概括要点 | PASS |
| E03 Transformer | 53s / 6 | 词元→嵌入条 + 位置波 → 结果条；单 Block 内 Attention → Add & Norm → FFN → Add & Norm + 两条残差旁路 + 数据脉冲；L1..L6 层堆叠塔 + N×；Linear→logits 柱→softmax 曲线→概率最高→“猫”token；全景流水线；收束塔+N×+Linear+猫 | 字幕条配合各幕（输入层/一个 Block/堆叠/输出头/全景/收束） | PASS |
| E04 词元与嵌入 | 47s / 5 | 字符格 → BPE 合并行（小猫/追/小狗）→ T01..T03 token；嵌入表热力格 T01–T08×d1–d10 查询展开向量条 + d_model=10；向量空间散点/箭头（你好/您好/猫/狗，cos 0.92/0.86/0.12）；序列矩阵 T01–T03 行与高亮列 + 侧边列向量；收束 文字→ID→向量→序列矩阵 | 字幕条逐段解释分词/查表/空间/矩阵/收束 | PASS |
| E05 位置编码 | 46s / 5 | 两句子同弧线 → 交错飞入无序词袋；0–3 四频正弦波 + 采样游标 → 位置向量条 + 旋转相位盘（sin/cos）；猫@0 与猫@2 嵌入+位置逐格相加灰变彩（`+` 节点、`=`/`≠` 标记）；顺序恢复带权弧线（左猫出弧 0.75/0.50、右猫出弧 0.18/0.22）+ 输出分叉 `≠`；收束 单 token+位置波 → 有序向量与位置 0/2 对比（RoPE 仅在字幕） | 字幕条逐段解释位置波、相加不同、顺序恢复与 RoPE 说明 | PASS |
| E06 FFN/残差/LN | 52s / 6 | Attention + 残差旁路 + 汇聚点；LayerNorm 直方图聚拢（μ/σ 指针、标准范围色带）；FFN 20 根隐藏柱（压低/点亮）→ 收缩；残差弧线绕 FFN + ⊕ + LN + 输出；三面板对比（无残差衰减红柱/无 LN 漂出/有残差+LN 稳定蓝柱）；收束 x → Attn → ⊕ → LN → FFN → ⊕ → LN 双残差弧线 | 字幕条对应每幕机制说明，摘要概括 | PASS |
| E07 KV Cache/自回归 | 54s / 6 | `春/风/吹/来` 4 词元 + “并行计算 / 预填充” → KV 6 层网格逐列填充（列 1→4 读数）；首词元 Q 查询 + 4 条弧线连已缓存 4 列 + 预测→“花”token（O01）+ 写新列（列 5）；复用 上一步输出“花”回填输入 + 5 条弧线复用已缓存 5 列（只写新列）+ 预测→“开”token（O02、列 6）；重算 15 块 vs 缓存 3 块 + ×5；缓存增长网格 + 步/列读数（中段 步 4 / 列 7，终态 步 4 / 列 8）+ 循环回环；收束 预填充/KV Grid/输出块“花 开 满 园” | 字幕条逐段解释预填充/首 token/缓存复用/重算对比/增长/收束 | PASS |

画布上仅出现短标签、数字与符号（如 `Q/K/V`、`softmax`、`Σ = 1.00`、`KV 174 / 174`、`步 7 / 12`、`x → Attn → ⊕ → LN → FFN → ⊕ → LN`），句级解释全部位于舞台下方字幕条与隐藏摘要；未观察到旧“四幕文字卡”或大段文字占据画布主体。

## 5. 其他目检（总览页/浮层/应用篇/1024 布局）

- 已查看 `contact-app-lighthouse.png`（8 帧）、`contact-app-custom.png`（橘猫 input/vision、自定义 7 token decode、单 token decode、编辑器上传）、`contact-layout-1024.png`（系列 1024、编辑器 1024、应用 1024、浮层 1024）、`contact-shell.png`（总览 1600/1024、系列 reduced 静帧、浮层自动推荐）及 `overview-1600x1000-top.png` / `overview-1600x1000-app.png`。
- 应用篇 7 幕均为图形优先：双模态输入（TEXT 词块 + 程序绘制灯塔/上传图 + TEXT + IMAGE 汇合胶囊）、分词（字符→合并→token 块 + 统计短标签）、视觉（4×4 patch 网格→ViT/投影→图像 token）、合流（模板+文本+图像 token 序列行 + 嵌入条 + `2 + 11 + 16 = 29`）、预填充（6 层并行波前带 + KV Grid + `KV 174 / 174`）、解码（输出 token 槽 + 查询/预测块 + 注意力弧线/圆环 + 每步新增 KV 列 + `步 7 / 12`、`KV 210 / 246`）、输出（输出 token 行 + 问答卡 + 复盘数据块）；自定义场景随 token 数/提示词动态变化（`步 1 / 1`、`KV 132 / 138`、`0.0 / 4.8 s`）。
- 总览页概念卡/应用卡、系列页（7 集真实时长与幕数、已看/未看、搜索、应用篇入口）、浮层（chips/搜索/预设/焦点/关闭写已看）在 1600×1000 与 1024×768 下均完整可读，无横向溢出。

## 6. 已知限制与范围外观察（不阻断 t8）

1. **Vite dev `/favicon.ico` 404**：README §已知限制已记录（入口未声明 favicon 的开发服务器资源噪声）。游戏内 QA 原始 `Log error` / 失败响应各 8 条均为该路径，精确过滤后为 0；`console error`、未捕获异常、外部请求均为 0。总览页 `file://` 无此问题。生产构建 `dist/` 也未被该噪声影响。
2. **准备阶段关闭自动浮层后点击「开始任务」会再次自动弹出下一集未看浮层**：`GameScreen` 从 `prep` 分支切到 `PlayingGame` 会重新挂载 `Workbench`，`Workbench` 挂载时按「下一集已解锁未看」重新计算自动推荐。这是既有 `Workbench/GameScreen` 阶段切换与自动浮层的集成行为（本轮未改这两个文件，不属于图形化动画重做引入的回归）；本轮已验证该浮层本身表现正确（推荐正确、焦点在播放按钮、关闭按当前集写已看、手动重开后 Esc 关闭正确归还焦点并保留草稿）。已记录在 `qa-results.json` → `keyStates.secondAutoAfterStart`；若产品希望「每次进入关卡只弹一次」，建议另立任务在 `App`/`GameScreen` 层记录本次进入是否已弹过。
3. **真实浏览器覆盖范围**：仅 Microsoft Edge headless（Chromium 内核）；未跑 Firefox/Safari 真机。机制图视觉节奏通过 2 倍速真实播放到各幕 55%/末幕终态采样 + 34 幕共 54 张逐集帧 + 拼图目检验证，未做 1 倍速全程人工实时观看。
4. **应用篇时长**：按 t1 契约与用户确认范围，应用篇保留动态时长（默认 108s、7 token 99.25s、1 token 88.75s），不压入 45–60 秒；本轮 QA 确认动态数据/读数/字幕/图形都正确联动。
5. **`posters/` 未跟踪目录**：为本轮工作开始前已存在的工作树内容（不在 t8 范围），未改动/未删除。

## 7. 产物清单

- 汇总结果：`qa/qa-results.json`（128 checks / 89 screenshots / 11 contact sheets / gates / logs / keyStates）
- 明细结果：`qa/qa-overview-results.json`、`qa/qa-game-results.json`
- 门禁日志：`qa/gate-test-client.log`、`qa/gate-test-server.log`、`qa/gate-typecheck.log`、`qa/gate-build.log`、`qa/gate-diff-check.log`（空）、`qa/gate-status.log`、`qa/overview-rebuild.log`、`qa/static-audit.txt`
- 运行日志：`qa/qa-overview-run.log`、`qa/qa-game-run.log`、`qa/vite-dev.log`
- 截图（共 100 PNG）：
  - 总览页 9：`overview-1600x1000-{top,full,concept-lower,app,playing,reduced}.png`、`overview-1024x768-{top,full,app}.png`
  - 逐集概念帧 54：`ep01-attention-*`(8)、`ep02-self-attention-*`(8)、`ep03-transformer-*`(8)、`ep04-tokens-embeddings-*`(7)、`ep05-positional-encoding-*`(7)、`ep06-ffn-residual-layernorm-*`(8)、`ep07-kv-cache-generation-*`(8)（每集 `-s1-early.png`、各幕 `-mid.png`、末幕 `-end.png`）
  - 系列页/浮层 10：`series-transformer-1024x768.png`、`series-1024x768-top.png`、`series-reduced-1600x1000.png`、`modal-{auto-ep1,ep2,app,app-cat,reduced}-1600x1000.png`、`modal-{auto,app}-1024x768.png`
  - 应用篇 16：`app-lighthouse-s1..s7-*-mid.png`、`app-lighthouse-s7-output-end.png`、`app-cat-{s1-input,s3-vision}-mid.png`、`app-custom7-decode-mid.png`、`app-1token-decode-mid.png`、`app-editor-upload-1600x1000.png`、`app-lighthouse-1024x768.png`、`app-1024x768-top.png`、`app-editor-1024x768.png`
  - 目检拼图 11：`contact-ep01-attention.png`、`contact-ep02-self-attention.png`、`contact-ep03-transformer.png`、`contact-ep04-tokens-embeddings.png`、`contact-ep05-positional-encoding.png`、`contact-ep06-ffn-residual-layernorm.png`、`contact-ep07-kv-cache-generation.png`、`contact-app-lighthouse.png`、`contact-app-custom.png`、`contact-layout-1024.png`、`contact-shell.png`
- QA 工具（`qa-tools/`）：`_cdp.mjs`（Edge headless/CDP 共用驱动）、`qa-overview.mjs`、`qa-game.mjs`、`merge-results.mjs`、`make-contact-sheets.ps1`、`fixtures/`（`qa-upload-demo.png`、`not-image.txt`、`too-big.png`）
- 文档：`README.md`、`standalone/README.md`、本报告、`task-qa-report.md`

## 8. 复现

```powershell
# 1) 门禁（在仓库根执行）
npm run test:client -- --reporter=dot
npm run test:server
npm run typecheck
$tmp = Join-Path (Get-Location) '.tmp-build'; New-Item -ItemType Directory -Force -Path $tmp | Out-Null; $env:TEMP = $tmp; $env:TMP = $tmp; npm run build; Remove-Item $tmp -Recurse -Force
git diff --check
node scripts/build-all-animations.mjs   # 与重建前哈希比对：t10 最终产物为 228A0813…42F6D2（t8 当时为 3D2DBC08…F6674）

# 2) 总览页 file:// QA（无需 dev server）
node .superpowers/sdd/graphical-animation-redesign/qa-tools/qa-overview.mjs

# 3) 游戏内系列页/逐集/浮层/应用篇 QA
npm run dev:client -- --host 127.0.0.1 --port 5197 --strictPort   # 另一个终端 / 后台任务
node .superpowers/sdd/graphical-animation-redesign/qa-tools/qa-game.mjs
# QA 结束后停止 dev server

# 4) 目检拼图与结果合并
pwsh -NoProfile -ExecutionPolicy Bypass -File .superpowers/sdd/graphical-animation-redesign/qa-tools/make-contact-sheets.ps1
node .superpowers/sdd/graphical-animation-redesign/qa-tools/merge-results.mjs
```

备注：`qa-game.mjs` 在 1600×1000 以 2 倍速逐幕采样并截图，完整一轮约 6–8 分钟；QA 结束自动关闭 Edge 并清理临时用户目录，dev server 与 `.tmp-build` 已清理。
