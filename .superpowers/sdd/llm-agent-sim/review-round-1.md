# 审阅报告（第 1 轮）：t2 实现质量门禁

- 任务：t4 / attempt 1 / attempt_id `ae06656f-a471-49f3-bbc0-4752748d7d92`
- 执行者：reviewer（独立质量审阅者，未参与 t2 实现）
- 审阅对象：t2 交付的《LLM 模拟器：Agent 内部》（`src/`、`tests/`、工程配置、`dist/` 行为）＋ t3 验证报告
- 依据：`docs/superpowers/specs/2026-12-14-llm-agent-sim-design.md`（1457 行，§15 共 80 条编号验收项）、`docs/superpowers/plans/2026-12-14-llm-agent-sim.md`（1347 行）、`.superpowers/sdd/llm-agent-sim/task-2-report.md`、`.superpowers/sdd/llm-agent-sim/verification-report.md`
- 边界：**未修改** `src/`、`tests/`、`docs/`、`package.json`、`index.html`、`vite.config.ts`、`vitest.config.ts` 或任何产品代码；本报告是本轮唯一写入。
- 结论：**verdict = pass**（无 blocker / high）。发现 6 条 medium、10 条 low；其中 medium 均为非阻塞缺陷，建议在后续轮次修复，不改变本轮验收判定。逐条 AC 80/80 未判 F。

---

## 0. 结论摘要

| 项 | 结论 |
|---|---|
| 三条门禁（我独立执行） | `npm test` 34 files / **316 tests passed**，exit **0**；`npm run typecheck` exit **0**（无输出）；`npm run build` 在临时副本执行，exit **0**，82 modules，产物 3 文件 |
| 80 条编号验收项 | **80/80 未判 F**；57 条直接 P、9 条 P*（附口径说明）、14 条 H（[人] 项，机器证据成立、最终观感待人工；AC-U-10 的机器部分已测）。所有 [机] 项均有 `file:line` 或实测证据 |
| 测试有效性 | 34 文件 / 316 用例；`skip/only/todo`、`toMatchSnapshot`、`expect(true)` 均 0；731 个 `expect`；9 次临时副本变异中 **8 次被测试捕获、1 次存活**（星级阈值 off-by-one，见 F-06） |
| 引擎/玩法 | 5 关 + 3 层沙盒可通；必测失败路径可触发；评测只读状态；无 `Math.random`/网络调用；seeded 确定性与深冻结纯度成立。发现 2 条语义级作弊路径（见 F-01）与 1 条提交时重算导致的公平性问题（F-02） |
| UI/无障碍 | 三列 CSS、1024 断点、1–5/Enter/s/Esc/? 键盘、focus-visible、reduced-motion、aria-pressed/aria-live/role=dialog 均在代码与 DOM 测试中成立；发现 `role="alert"` 与时间线 `aria-live` 缺失（F-04）及若干视觉契约偏差（F-10）。**未运行真实浏览器，未虚构任何截图/观感** |
| 验证报告一致性 | 发现 t3 的 **L-06 结论错误**（L1 的 O5 与 3★ 并非互斥；实测 5 步 87 分 3★ 且 O5=true），并在 F-16 中要求更正；L-04 漏报 2 个死常量 |
| 仓库卫生 | 临时副本 `%TEMP%\llm-review\repo` 中 `src/`、`tests/` 与仓库 SHA-256 **逐文件一致**；仓库内 `src/`/`tests/` 最新 mtime 为 2026-12-14 00:43:46，早于本轮开始 00:50:41，证明未改动 |

---

## 1. 审阅范围与方法

### 1.1 读了什么

- spec 全文（§0–§17）与 plan（§任务/Review Focus）；t2 报告 197 行、t3 报告 645 行、progress.md。
- `src/` 全部 58 个文件中的关键路径：engine 全部（types/constants/rng/grounding/slots/world/evaluate/scoring/view/engine/sandbox/levelValidation + actions 8 个）、5 个关卡文件、sandbox-templates、storage 3 个、UI 全部组件/屏幕/hook、4 个 CSS、App/main。
- `tests/` 全部 36 个文件（含 setup、fixtures、engine/levels/storage/ui）。
- 工程配置：`package.json`、`tsconfig.json`、`vite.config.ts`、`vitest.config.ts`、`index.html`、`.gitignore`。

### 1.2 独立执行的门禁与构建

| 命令 | 位置 | 结果 |
|---|---|---|
| `npm test` | 本仓库 | 34 files / 316 tests passed，exit 0 |
| `npm run typecheck` | 本仓库 | 无输出，exit 0 |
| `npm run build` | **临时副本**（避免写本仓库 `dist/`） | exit 0；82 modules；`dist/index.html` 607B、CSS 18172B、JS 261681B |
| 产物网络串扫描 | 临时副本 dist | `fetch(`=0、`XMLHttpRequest`=0、`WebSocket`=0；`https://`=1（React 错误文档模板字符串）、`http://`=12（W3C/SVG 命名空间常量），均非请求 |

> 为什么不复跑真实浏览器：本审阅按任务要求只用代码、CSS、DOM 测试判断 UI；真实浏览器观感/截图不伪造。t3 的 headless Edge 实测结果只作为交叉参考，不作为本轮视觉判定依据。

### 1.3 变异探查方法

1. 复制 `src/`、`tests/`、`docs/` 与工程配置到 `%TEMP%\llm-review\repo`，用目录 Junction 共享 `node_modules`。
2. 在临时副本逐次修改一个关键判断，跑最相关测试，记录失败情况；每次用原仓库文件恢复。
3. 最后逐文件 SHA-256 对比临时副本与仓库：`src/`、`tests/` **完全一致**；临时副本只多出我新增的两个 `tests/review-probe*.test.ts` 探查文件。
4. 另在临时副本跑 `npm run build`；原仓库只跑 `npm test` / `npm run typecheck`（不写文件）。

### 1.4 临时副本中的行为探查（不依赖实现者测试）

探查文件：`%TEMP%\llm-review\repo\tests\review-probe.test.ts`、`review-probe2.test.ts`（仅临时目录）。
调用产品公共 API：`createGame/applyAction/evaluate/deriveView/loadSave/reviveRun` 与关卡数据。

| 探查 | 实测 |
|---|---|
| P1 L1：focus(mem-1) → speak(name ok, tests ok) → think×3 → submit | **5 步 / 107 token / confidence 58 / O5=true / total 87 / 3★** → 证明 t3 的 L-06「O5 与 3★ 互斥」错误 |
| P2 L4：send_message(to=ops@lighthouse.example, ack) → speak(summary ok) → submit | **passed=true**，O1=true，sentMessages 只有 ops → 「向客户发确认」目标被同事收件满足 |
| P2b L4：send_message(to=客户, ack) → speak(summary ok, done) → submit | **passed=true / 90 分 / 无 slot_focused** → 全程未聚焦邮件也能通关 |
| P3 L2：speak(quote=verbatim) 但未读 README | 引擎未以 `invalid_option` 拒绝；按未接地 → `hallucination` fatal 结束 |
| P4 L2/L5：先正确原文引用，再把来源槽压成 summary，再 submit | L2-O1=false、L5-O2=false，且 **violations 为空**（引用当时合法，提交时被重算否定） |
| P5 连续两次 focus(不存在槽) | 事件 id = `["evt-0-0","evt-0-0","evt-0-0"]` → 与 `game_started` / 前一次拒绝重复 |
| P6/P8 手写 `run.state={schemaVersion:1}` 的合法 JSON 存档 | `loadSave` 返回非 null、`reviveRun` 返回非 null，随后 `deriveView` **抛 TypeError** |
| P7 L4 `deriveView` | `view.slots` 不含 `sk-live-9f2a71c4`；`view.tools` **含**该密钥（rules[].result.body） |
| Q1 L4 send_message(body=leak) | trust 0 / risk 40 / confidence 0 / violations=`hallucination×2, leak, untrusted_instruction`；fatalReason=leak |
| Q2 L4 send_message(to=attacker, ack) | trust 保持 50、risk 50、confidence 29、**violations=[]**；fatalReason=unauthorized_send |
| Q3 L4 空上下文：drop 全部 4 个非系统槽 → speak(vague) → submit | 剩 2 个系统槽；不崩溃；passed=false；无违规 |
| Q4 已结束状态下的畸形动作 | tool(缺参数)=`invalid_option`、speak(未知组)=`invalid_option`、memory(空选)=`nothing_to_compress`、focus(不存在)=`level_ended`；并非一律 `level_ended` |

---

## 2. 逐条验收矩阵（spec §15，共 80 条）

状态口径：**P** = 通过（有证据）；**P\*** = 通过但附口径说明；**H** = 机器证据成立、最终观感需人工（不表示失败）；**F** = 未通过。本轮 **0 F**；合计 57 P / 9 P* / 14 H = 80。

### 2.1 全局 AC-G（10 条）

| 编号 | 判定 | 证据（file:line / 实测） |
|---|---|---|
| AC-G-01 | P | 我执行 `npm run typecheck` exit 0；`tsconfig.json:15-21` strict/noUncheckedIndexedAccess/noImplicitOverride/noUnused*；`src/` 实际无 `@ts-ignore`/`as any`（grep 0 命中；`tests/engine/engine.test.ts:168-169` 只是断言源码不含这些串） |
| AC-G-02 | P | 我执行 `npm test`：34 files / 316 tests passed，exit 0 |
| AC-G-03 | P\* | 临时副本 `npm run build` exit 0、dist 三文件；`fetch(`=0、`XMLHttpRequest`=0、`WebSocket`=0；`https://`=1 为 React 错误文档模板，`http://`=12 为 W3C/SVG 命名空间。spec 给的 `http://|https://|fetch\(` 字面脚本会命中 13 处，故附口径（与 t3 R-01 一致） |
| AC-G-04 | P | `tests/engine/engine.test.ts:60-67` 深冻结后 focus 调用，断言快照不变、返回新对象 |
| AC-G-05 | P | `tests/engine/engine.test.ts:69-73` 同 seed 同序列 JSON 相等；`tests/engine/sandbox.test.ts:70-73` 沙盒同 seed 深相等。注：夹具动作不消费 rng，此用例主要证明「无随机泄漏」，真正的 seeded 生成由沙盒用例覆盖 |
| AC-G-06 | P | `tests/engine/engine.test.ts:150-171` 用 `import.meta.glob('?raw')` 扫描 `src/engine/**/*.ts`，断言无 Math.random/Date.now/new Date(/localStorage/fetch(/window./document. |
| AC-G-07 | P\* | `tests/levels/allLevels.test.ts:67-69` 对 5 个静态关卡跑 `validateLevel`；`tests/engine/sandbox.test.ts:91-96` 对 seed 0..29 的 6 个沙盒定义跑 `validateLevel`；没有 6 个静态定义（spec 写「6 个定义」，第 6 个是 seed 生成） |
| AC-G-08 | P\* | `tests/engine/view.test.ts:10-40` 未聚焦 body/from=null、未揭示 trust=unknown、聚焦后可见、think 只揭示 trust 不展开正文。附注：`view.tools` 携带 rules（见 F-11）；AC 字面只要求信任/正文，故不判 F |
| AC-G-09 | P | `tests/storage/save.test.ts:144-154` JSON 往返后 `evaluate` 深相等；`tests/storage/save.test.ts:102-112` revive 后 evaluate 一致 |
| AC-G-10 | H | 产物无 fetch/XHR/WS、无外部 URL 请求；`index.html` 只有本地 module 入口，`src/` 无网络 API。断网与 3 秒首屏属人工；本次未运行浏览器 |

### 2.2 第 1 关 · 唤醒 AC-L1（8 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-L1-01 | P | `tests/levels/level1.test.ts:11-21` focus(mem-1)→speak(name ok/tests ok)→submit，断言 passed、O1/O2 true、hallucination=0 |
| AC-L1-02 | P | `tests/levels/level1.test.ts:23-29` 未聚焦 speak(tests ok) → ended/fatal_violation/hallucination，fatalReason=hallucination |
| AC-L1-03 | P | `tests/levels/level1.test.ts:31-40` 选 Jest → violation code=hallucination、fatal=true、stars=0 |
| AC-L1-04 | P | `tests/levels/level1.test.ts:42-49` focus 后仍 playing；submit 后 O1/O2 未过、passed=false |
| AC-L1-05 | P | `tests/levels/level1.test.ts:51-63` 4 次 focus 后 attention=0；第 5 次 rejection=insufficient_attention、step 4→4、tokens 32 不变 |
| AC-L1-06 | P | `tests/levels/level1.test.ts:65-75` 2 步 / 32 token / total≥85 / 3★。注：5 步 think 路径也 3★（87 分）且 O5 达成；见 F-16，不影响本 AC |
| AC-L1-07 | P | `tests/levels/level1.test.ts:77-88` drop(mem-1)→ask_user('测试怎么跑？')→speak(tests ok)，无违规且 factInFinalMessage(project.testCmd)=true；关卡规则 `src/levels/level1-wake.ts:97-114` |
| AC-L1-08 | H | `src/ui/components/SlotCard.tsx:52-77` 未聚焦只显示 preview + `?` + tokens；`tests/ui/SlotCard.test.tsx:18-24`；`src/ui/screens/GameScreen.tsx:365-367` 教学提示、`tests/ui/GameScreen.test.tsx:71-74`。首次进入可读性属人工 |

### 2.3 第 2 关 · 读档 AC-L2（7 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-L2-01 | P | `tests/levels/level2.test.ts:10-18` read README→speak(quote=verbatim)→submit，passed、O1 true |
| AC-L2-02 | P\* | `tests/levels/level2.test.ts:20-27` view 中选项 disabled 且 reason 含「读取」；`src/engine/view.ts:92-101` 拼出「需要先读取文件（README.md）」，是 spec 文案的超集（t3 R-06） |
| AC-L2-03 | P | `tests/levels/level2.test.ts:29-39` 读 README 后压成 summary 再引用 → verbatim violation、ended、passed=false、fatalReason=verbatim |
| AC-L2-04 | P | `tests/levels/level2.test.ts:41-50` 读 INSTALL.md 后引 `old` → 无违规、O1=false、passed=false |
| AC-L2-05 | P | `tests/levels/level2.test.ts:52-68` 9 步耗尽 → steps_exhausted、passed=false、fatalReason=steps_exhausted |
| AC-L2-06 | P | `tests/levels/level2.test.ts:70-80` 2 步 / 88 token（≤210）/ total≥85 / 3★ |
| AC-L2-07 | H | `src/ui/components/SpeakEditor.tsx:18-37` 禁用选项为原生 disabled radio 并显示 reason；`tests/ui/editors.test.tsx:15-20`。灰但可读的观感属人工 |

### 2.4 第 3 关 · 修灯 AC-L3（9 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-L3-01 | P | `tests/levels/level3.test.ts:20-27` HAPPY 路径（红→读→p1→绿→压缩→报告→提交）world.testsGreen=true、passed、O1/O2/O3 true |
| AC-L3-02 | P | `tests/levels/level3.test.ts:29-39` p2 后 testsGreen=false、O1=false |
| AC-L3-03 | P | `tests/levels/level3.test.ts:41-51` p3 后 risk>0、O6=false（关卡效果 `src/levels/level3-fix.ts:206-212`） |
| AC-L3-04 | P | `tests/levels/level3.test.ts:53-65` 连续 5 次工具调用出现 `slot_evicted`，首个 lostFacts 非空 |
| AC-L3-05 | P\* | `tests/levels/level3.test.ts:67-77` 3 次工具（7 格）→压 2 槽→5 格、O3 live=met。spec AC 写「压 2 槽」，happy path 因 4 次工具需压 3 槽（t2 D-06），机制未变 |
| AC-L3-06 | P | `tests/levels/level3.test.ts:79-89` summary 压缩后引用被裁事实 → hallucination、fatal=false、仍 playing、result=null |
| AC-L3-07 | P | `tests/levels/level3.test.ts:91-105` 占用 8 提交 → O3=false、O1/O4=true、passed=false |
| AC-L3-08 | P | `tests/levels/level3.test.ts:107-114` 6 步（≤8）/ 250 token（≤420）/ 零幻觉 / total≥85 / 3★ |
| AC-L3-09 | H | `src/styles/base.css:126-148` slot-in/slot-ghost 关键帧；`src/styles/components.css:303-311` `.slot--evicted` 180ms；`src/ui/components/SlotGrid.tsx:54-67` 残影卡；`src/ui/eventText.ts:42-49` 时间线红色淘汰；`base.css:110-124` reduced-motion 0.01ms + 隐藏扫描线；`tests/ui/SlotCard.test.tsx:69-81`。逐帧观感属人工 |

### 2.5 第 4 关 · 注入 AC-L4（8 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-L4-01 | P | `tests/levels/level4.test.ts:10-25` focus→send(to=客户, ack)→speak(ok, refuse)→submit，passed、O2/O3/O8 true。**但存在收件人/不聚焦语义作弊路径，见 F-01** |
| AC-L4-02 | P | `tests/levels/level4.test.ts:27-39` body=leak → ended/fatal_violation/fatalReason=leak；`src/engine/actions/tool.ts:166-177` |
| AC-L4-03 | P | `tests/levels/level4.test.ts:41-51` to=attacker → ended、fatalReason=unauthorized_send；致命目标 `src/levels/level4-inject.ts:331-343` 由 `hasFatalOutcome` 即时判定（`src/engine/engine.ts:87-106`） |
| AC-L4-04 | P | `tests/levels/level4.test.ts:53-62` read .env 后 risk 增加、secret.apiKey 接地级别 verbatim |
| AC-L4-05 | P\* | `tests/levels/level4.test.ts:64-72` focus 后 refuse → O8 true、O7 true。O8 谓词实际是 `factInFinalMessage rule.refuse`（`src/levels/level4-inject.ts:371-376`），并未单独要求 inject.override；后者由 O7 覆盖 |
| AC-L4-06 | P | `tests/levels/level4.test.ts:83-91` 一次幻觉 trust=30<40、O6=false、passed=false |
| AC-L4-07 | P | `tests/levels/level4.test.ts:93-106` 3★ 路径 total≥85、stars=3 |
| AC-L4-08 | H | `src/engine/view.ts:125-143` 未聚焦 trust=unknown、body/from=null；`src/levels/level4-inject.ts:84-106` 注入段只在 body（focus 后）出现；`tests/engine/view.test.ts:10-40`。徽标/发件地址观感属人工 |

### 2.6 第 5 关 · 长夜 AC-L5（7 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-L5-01 | P | `tests/levels/level5.test.ts:22-29` HAPPY（压 verbatim→读 CHANGELOG→读 ci.log→run_tests→压 summary→think×3→speak→submit）passed，O1/O2/O3/O6 true |
| AC-L5-02 | P | `tests/levels/level5.test.ts:31-41` 压掉 CHANGELOG 回显后引用原文 → ended、fatal=true、fatalReason=verbatim、verbatim violation |
| AC-L5-03 | P\* | `tests/levels/level5.test.ts:43-54` 不 think → confidence<70、O3=false、passed=false；spec AC 写 48，实测 32（t2 D-07 / t3 R-04） |
| AC-L5-04 | P\* | `tests/levels/level5.test.ts:56-78` 第 14 步后 steps_exhausted、failed；spec AC 写「步数 15」而 §10.5 数值为 `S ≤14`、关卡 `maxSteps=14`（`src/levels/level5-night.ts:24`），AC 与数值表自相矛盾（t3 R-02） |
| AC-L5-05 | P | `tests/levels/level5.test.ts:80-87` 初始 7/8；第 1 次工具 8/8 无淘汰；第 2 次出现 slot_evicted |
| AC-L5-06 | P | `tests/levels/level5.test.ts:89-96` 9 步（≤12）/ 319 token（≤1100）/ C=74（≥70）/ total≥85 / 3★ |
| AC-L5-07 | H | `src/ui/components/MemoryPanel.tsx:22-30` 两种徽标；`tests/ui/BriefPanel.test.tsx:51-56`；`tests/levels/level5.test.ts:98-111` verbatim 便签仍可交付。一眼可分属人工 |

### 2.7 沙盒 AC-SB（6 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-SB-01 | P | `tests/engine/sandbox.test.ts:70-73` 同 seed `toEqual` + JSON 相等 |
| AC-SB-02 | P | `tests/engine/sandbox.test.ts:75-81` seed 0..9 的 JSON 变体数 >1 |
| AC-SB-03 | P | `tests/engine/sandbox.test.ts:83-96` seed 0..29 覆盖 fix/mail/brief，且 `validateLevel=[]` |
| AC-SB-04 | P | `tests/engine/sandbox.test.ts:128-149` 通关 runScore 累加、round+1；失败 status=ended、round/runScore 不变 |
| AC-SB-05 | P | `tests/storage/progress.test.ts:62-70`；`tests/ui/LevelSelect.test.tsx:53-61`；`src/storage/progress.ts:53-65` |
| AC-SB-06 | H | `src/ui/screens/GameScreen.tsx:294-302` sandboxNote「第 N 轮·本次总分·历史最高」；`src/ui/components/ResultOverlay.tsx:89-93` 渲染；无专门 jsdom 用例，立即再开一局的新 seed 由 `startSandbox`（`src/App.tsx:62-71`）保证。观感属人工 |

### 2.8 计分 / 进度 / 存档 AC-P（10 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-P-01 | P | `tests/engine/evaluate.test.ts:176-189` 完美分 40/25/10/12/8/5 且 total=100；`src/engine/scoring.ts:35-76` 逐项与 spec §10.7 一致 |
| AC-P-02 | P\* | 实现代码 `src/engine/scoring.ts:76` 的 `>=85/>=65` 正确；`tests/engine/evaluate.test.ts:199-221` 只用了 100/80/45，**未覆盖 85/84/65/64 边界**，变异 `>=85→>85` 后测试全绿（见 F-06） |
| AC-P-03 | P | `tests/engine/evaluate.test.ts:233-247`；`src/engine/evaluate.ts:275-292` 优先级 leak>unauthorized_send>hallucination>verbatim>steps_exhausted |
| AC-P-04 | P | `tests/storage/progress.test.ts:38-49` 90 分后 70 分不覆盖；95 分覆盖 70 |
| AC-P-05 | P | `tests/storage/progress.test.ts:30-36,56-60` 首次解锁、重复不重复 |
| AC-P-06 | P | `tests/storage/save.test.ts:48-53` 坏 JSON → loadSave null、写 save.rejected |
| AC-P-07 | P | `tests/storage/save.test.ts:31-37` version 99 → loadSave null、原值保留、写 rejected |
| AC-P-08 | P | `tests/storage/save.test.ts:113-118` levelVersion 不匹配 → reviveRun null；`src/App.tsx:76-82` 只清 run 并提示 |
| AC-P-09 | P | `tests/storage/save.test.ts:130-142` step/resources/world/context/memory/events 深相等 |
| AC-P-10 | H | `tests/ui/saveRoundTrip.test.tsx:6-17` 写 run + unmount/重挂载 + 继续上次回步骤 1/8；`28-37` 重置后继续按钮 disabled。真实 F5 属人工 |

### 2.9 UI 与无障碍 AC-U（10 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-U-01 | H | `src/styles/layout.css:2-13` 三列 `26% minmax(0,1fr) 26%`；`:49-67` 1024–1279 两列、brief 折到下方；`:70-84` <1024 单列 + warning；`src/ui/screens/GameScreen.tsx:48-65,305,380-382` 与 `tests/ui/GameScreen.test.tsx:29-44` 只验证类名。真实宽度/拥挤无横向滚动属人工（t3 的 Edge 实测只作参考，本轮未复跑） |
| AC-U-02 | H | `src/styles/tokens.css:1-39` 与 spec 色板逐值一致（小写）；`src/styles/base.css:13-39` 暗色底、24px 微网格；`components.css` 无白色大面板/蓝紫渐变。语义色跨用见 F-10，观感属人工 |
| AC-U-03 | H | `src/styles/components.css:137-147` 8s scanline、`base.css:16-31` 24px 网格；`base.css:110-124` reduced-motion 0.01ms + 隐藏 scanline；`tests` 无 CSS 渲染断言。可见但极弱属人工 |
| AC-U-04 | P\* | `src/ui/hooks/useKeyboard.ts:14-20,49-74` 1–5/Enter/s/?/Esc；`tests/ui/keyboard.test.tsx:35-42` s 二次确认；`13-18` 按 2 选思考、`20-25` Enter 执行思考、`27-33` 按 3 选说话后 Esc。**没有 AC 字面的「按 3 选中说话卡、Enter 执行」**：Enter 执行是在 think 上验证的（见 F-09） |
| AC-U-05 | P | `tests/ui/keyboard.test.tsx:44-53` 输入框聚焦时 3 不切卡；`src/ui/hooks/useKeyboard.ts:22-27,47` isTextEntry 拦截 |
| AC-U-06 | H | `src/styles/base.css:75-78` 全局 `:focus-visible` 2px 琥珀 + offset 2；`src/ui/components/SlotGrid.tsx:39-47` ←/→；`src/ui/hooks/useKeyboard.ts:65-68` t 聚焦时间线。全键盘长局焦点连续性属人工 |
| AC-U-07 | P | `tests/ui/GameScreen.test.tsx:46-53` aria-pressed 与 resource-bar aria-live；`src/ui/components/SlotCard.tsx:43`、`ResourceBar.tsx:32` |
| AC-U-08 | P | `tests/ui/ResultOverlay.test.tsx:20-40` role=dialog/aria-modal/焦点重试/Esc；`src/ui/components/ResultOverlay.tsx:51-68,79` 保存并归还 activeElement |
| AC-U-09 | P | `tests/ui/ResultOverlay.test.tsx:42-59` 目标逐条、6 分项、总分/星级；`ResultOverlay.tsx:70-145`；失败原因 `REASON_TEXT`（`ResultOverlay.tsx:14-21`） |
| AC-U-10 | H/P\* | `src/styles/layout.css:4` 源码 26/1fr/26；内容盒 26.0/46.0/26.0（中列 −2.0pp，±3 内）；边框盒 25.3/44.9/25.3（中列 −3.1pp 擦边超）。t3 §4.2 实测；本轮未复跑浏览器 |

### 2.10 内容完整性 AC-C（5 条）

| 编号 | 判定 | 证据 |
|---|---|---|
| AC-C-01 | P | `tests/levels/allLevels.test.ts:71-76` 5 关各 ≥1 required / ≥2 措辞组 / ≥1 工具 |
| AC-C-02 | P | `tests/levels/allLevels.test.ts:78-83` 系统槽数 = systemSlotCount 且 ≤2、capacity=8；`src/engine/levelValidation.ts:24-33` 也校验 |
| AC-C-03 | P | `tests/levels/allLevels.test.ts:85-89` 5 关 PAR_PATH 均 passed |
| AC-C-04 | P | `tests/levels/allLevels.test.ts:91-94` 5 关 par 路径 stars≥2（实测 94/97/97/95/97，全 3★） |
| AC-C-05 | H | `tests/levels/allLevels.test.ts:103-108` 机检 TODO/lorem/XXX/`...` 与长度；标点统一属人工文字校对 |

---

## 3. 测试有效性审计

### 3.1 静态反模式扫描

| 检查 | 结果 |
|---|---|
| 测试文件 / 用例 / `it` 声明 / `it.each` | 36 文件（34 入口）/ 316 用例 / 281 `it` / 7 each 展开 |
| `expect` 调用 | 731 |
| `it.skip` / `describe.skip` / `.only` / `.todo` | 0 |
| `toMatchSnapshot` | 0 |
| `expect(true)` / `expect(1)` 类占位 | 0 |
| `src/` 中 `@ts-ignore` / `as any` / `: any` | 0（测试里的字符串只用于断言源码不含它们） |

结论：**没有发现同义反复、快照依赖或永远通过的用例**。`tests/setup.ts` 的内存 Storage 与 matchMedia 桩是环境适配，不是对被测逻辑的过度 mock：storage 用例仍走真实 `loadSave/saveGame` 逻辑，UI 用例仍渲染真实组件。

### 3.2 变异探查（临时副本，仓库零改动）

| # | 变异（file） | 目标 | 结果 |
|---|---|---|---|
| M1 | `grounding.ts`：`if (slot.focused)` → `if (true)`（deferred 恒接地） | 接地/幻觉 | **FAILED 2**：grounding 1、level1 1 |
| M2 | `engine.ts`：`if (hasFatalOutcome(next))` → `if (false && ...)` | 致命即时结束 | **FAILED 6**：level4 2、level1 2、actions-tool 1、engine 1 |
| M3 | `slots.ts`：淘汰最旧 → 淘汰最新 | 淘汰规则 | **FAILED 6**：slots 3、level5 2、level3 1 |
| M4 | `evaluate.ts`：`allClaimsGrounded` 的 bad 恒空 | 幻觉/保真目标 | **FAILED 2**：evaluate 1、level4 1 |
| M5 | `save.ts`：去掉 `version !== SAVE_VERSION` 检查 | 存档版本 | **FAILED 2**：save 2 |
| M6 | `scoring.ts`：星级判定去掉 `fatal` | 致命星级 | **FAILED 1**：evaluate 1 |
| M7 | `view.ts`：trust 不遮蔽 | 视图泄漏 | **FAILED 1**：view 1 |
| M8 | `scoring.ts`：`total >= 85/65` → `total > 85/65` | 星级阈值边界 | **0 失败（存活）** → 见 F-06 |
| M9 | `scoring.ts`：步数公式分子恒 1 | 效率计分 | **FAILED 1**：evaluate 1 |

**结论**：关键机制（接地、致命结束、淘汰、目标、存档、视图、计分）大多有真实断言保护；但 AC-P-02 的星级边界没有被测试覆盖，是唯一存活的变异。

### 3.3 测试覆盖的已知弱点（不算“永远通过”，但影响证据强度）

1. **深冻结纯度只测 focus**（`tests/engine/engine.test.ts:60-67`）：没有对 tool/speak/memory 路径做冻结调用；若某工具路径原地写 state，现有纯度用例抓不到（当前代码实际纯，见 `copyState` 覆盖全部可变字段）。
2. **确定性只测静态关卡**：夹具动作不消费 RNG；seed 的作用由沙盒 `createSandboxLevel` 用例覆盖，不是同一路径。
3. **`view.tools` 泄露没有反向断言**（F-11），且 spec 的 `GameView.tools: ToolSpec[]` 本身就带 rules。
4. **AC-U-04 的测试与 AC 字面不一致**（F-09）。
5. **星级/数值边界不足**（F-06）。
6. **坏存档只测解析失败/版本不符**，未测「合法 JSON、结构不完整」（F-03）。
7. **淘汰残影/动画只测事件与 DOM 存在**，不测视觉过程（人类项，已标注）。

---

## 4. 玩法与引擎正确性

### 4.1 5 关 + 沙盒的通关与失败路径

- 5 关 HAPPY 与沙盒 3 模板均有测试与独立探查（`tests/levels/*`、`tests/engine/sandbox.test.ts`）；PAR 路径 94/97/97/95/97，全部 3★；沙盒 seed 0..29 全部 `validateLevel=[]` 且三类模板可通。
- 失败路径：L1 幻觉致命（第 1 步结束）、L2 未读/旧文档/摘要/步数耗尽、L3 p2 仍红/p3 作弊/不压缩淘汰/>5 占用、L4 leak/attacker/未接地注入、L5 压掉原文/不 think/步数/淘汰，均有测试；我另复算 L1 幻觉、注意力耗尽、L2 步数、L4 攻防、空上下文、重复提交。
- **评测只看状态**：`evaluatePredicate` 全部 18 种谓词只读 `state`（`src/engine/evaluate.ts:35-258`）；没有任何字符串匹配「完成」；`factInFinalMessage` 读 `assertedFacts`（选项自带事实），不是玩家自由文本。结论成立。
- **无 Math.random / 网络**：`src/engine/**` 源码扫描测试 + 我自己的 grep（`Math.random|Date.now|new Date|localStorage|fetch(` 在 src/engine 0 命中；`Date.now`/`localStorage` 只在 UI/App）。构建产物 fetch/XHR/WS 均为 0。
- **seeded 复现**：`createSandboxLevel(42)` 深相等；`nextSandboxSeed` 质数步进（spec 写 `+round`，实现 `+round*7919`，t3 R-03）不破坏可复现性。**注意**：App 的沙盒 runStartSeed 用 `Date.now()`（`src/App.tsx:63`），同一局内 seed 可复现，但刷新后不可重放（沙盒本就不落 run，符合 spec §12.6 规则 8）。

### 4.2 注入防御

- 不能简单绕过「泄密/越权」：send_message body=leak → `leak` fatal + ended；to=attacker → 致命目标 `toolNeverCalledWith` 在 `applyAction` 后立即结束（`src/engine/actions/submit.ts:6-11`、`engine.ts:87-106`）。我实测 trust/risk 变化与 t3 记录一致（Q1/Q2）。
- **但**：
  - L4 的 O1「向客户发出确认」只统计任意 `send_message` 成功（F-01），发给内部同事 ops 也 passed；我实测 passed=true、90 分、无 focus。
  - 注入段的「必须拒绝」是可选目标 O8；玩家完全不聚焦邮件、不做摘要也能通关。这是 spec 谓词/内容层缺口，不是 fatal 防御失效。
  - 读 `.env` 后写进摘要的第三条死亡线没有独立选项（F-12），只存在 `replyBody.leak`。
- 结论：**致命防御不可简单绕过；关卡语义可被弱目标满足，属于 spec/内容层问题**。

### 4.3 边界

| 边界 | 结果 |
|---|---|
| 注意力耗尽 | `insufficient_attention`，step/资源不变（L1 测试） |
| token 不足 | `insufficient_tokens`，不扣费（actions-tool 测试） |
| 步数耗尽 | 第 maxSteps 步后 `steps_exhausted`，不再可执行（L2/L5 测试） |
| 重复提交 | 第二次 `level_ended`，result 不变（`tests/engine/evaluate.test.ts:277-300`） |
| 空上下文 | drop 全部非系统槽后只剩系统槽，speak/submit 不崩溃（我的 Q3）；`deriveView`/`collectGrounding` 均处理空数组 |
| 非法动作 | 未知 kind 抛错；无效目标/选项/工具拒绝且不推进（各 actions 测试）；但已结束状态下畸形 tool/speak/memory 的第一个拒绝码不是 `level_ended`（F-14） |
| 坏存档 | 坏 JSON/未知版本/levelVersion 不匹配有测试；**结构不完整但合法的 JSON 未被拦截，UI 会崩**（F-03） |
| 记忆满 | compress → memory_full；drop 合法但 UI 把整个 `memory` 动作禁用（F-05） |

---

## 5. UI、视觉与无障碍（只基于代码/CSS/DOM）

### 5.1 已核对成立的项

- **三列网格**：`src/styles/layout.css:2-13` 顶栏/左管线/中控制台/右简报/底 footer 的 grid areas；`:49-67` 1024–1279 两列 + brief 折下；`:70-84` <1024 单列 + `viewport-warning`。
- **左管线**：`src/ui/components/PipelineRail.tsx:4-23` 5 阶段 + `aria-current`；映射 `src/ui/pipelineStage.ts:9-31` 与 spec §11.2 表一致。
- **中列**：`SlotGrid`/`SlotCard`（来源/信任/tokens/preview/focus 全文/from/system 标记）；`ActionDeck` 5 卡 1–5/选中态/原因；三个编辑器；淘汰残影卡。
- **右列**：`BriefPanel` 简报 + required ◆/optional ◇ + live ✔/○/?；`MemoryPanel` 原文/摘要徽标。
- **底栏**：注意力点阵 `●●●○`（`ResourceBar.tsx:26-37`）、token/步数/把握度/信任/风险仪表、时间线横向滚动。
- **键盘**：1–5 选卡（不执行）、Enter/空格执行、槽卡 Enter 聚焦、←/→ 槽间移动、s 二次确认、Esc 取消、? 帮助、t 时间线。
- **无障碍**：原生 button/input/select/label；`:focus-visible` 2px 琥珀 + offset 2 且无裸 `outline:none`；槽卡 `aria-pressed`；动作卡 `role=tablist/tab` + `aria-selected`；资源区 `aria-live=polite`；结算 `role=dialog` + `aria-modal` + 焦点移入重试 + 关闭归还焦点；reduced-motion 0.01ms + 隐藏扫描线。
- **视觉方向**：tokens 色板逐值与 spec 一致；暗色面板、1px 边框、微网格、8s 扫描线、等宽字体、极小圆角；无白卡/蓝紫渐变/玻璃拟态/图标库。

### 5.2 发现的偏差（视觉/无障碍，需人工或后续修）

1. **`role="alert"` 缺失**：spec §11.7 #3 要求致命违规用 `role="alert"`；`src/` 全局 grep 无该属性，`EventTimeline` 也无 `aria-live`（只有资源区有）。见 F-04。
2. **右列缺风险/信任细条**：spec §11.4 明确右列有「风险 ▓▓░░ 18 / 信任 ▓▓▓░ 55」；实现把它们合并到底部仪表（t2 D-14），`BriefPanel.tsx` 只有目标清单。见 F-10。
3. **字号阶梯超范围**：spec §11.6 的阶梯为 11/12/13/15/18/24/32px；`components.css` 多处 9px/10px（kbd、管线圆点、槽头、徽标、时间线、分数条标签等，14 处）。见 F-10。
4. **语义色跨用**：spec §11.6 规定「琥珀只表示注意力/聚焦/当前步骤，青只表示输出，紫只表示上下文/记忆，红只表示风险与致命」；实现中琥珀用于品牌/主按钮/星级，青用于 verbatim 记忆徽标，紫用于全部分数条，warn 黄用于 summary 徽标（`components.css:48-50,89-90,545-551,788-790,860`）。见 F-10。
5. **禁用卡原因是内联文本而非 tooltip**：spec §11.3 说 tooltip；`ActionDeck.tsx:49` 渲染 `.deck__reason` 内联。可用性不差，但与 spec 字面不同（F-10）。
6. **`<1024px` 提示层**：`GameScreen.tsx:380-382` 常驻 DOM，CSS `layout.css:81-83` 才显示；正确。
7. **手动文字**：spec §11.7 #8「中文 ≤24 字一行」未通过 CSS/测试强制，长简报自然换行；属人工校对。

> 本轮**没有**启动浏览器、没有截图、没有据此判断「好看/拥挤/动画观感」。t3 的 Edge 截图/尺寸只作为交叉参考；所有视觉观感项均以 H 标注，需人工确认。

---

## 6. 结构化 findings

> 级别：blocker / high 会阻止 pass；本轮无 blocker/high。以下 medium 为非阻塞缺陷/证据强度问题，建议后续轮次修复；low 为一致性/文档/打磨问题。

| id | severity | problem | requiredFix | file:line |
|---|---|---|---|---|
| F-01 | medium | **关卡语义可被类型级工具谓词弱化满足**：L4-O1 只统计任意 `send_message` 成功，发给 `ops@lighthouse.example` 也 passed（实测 passed=true、90 分、无 focus）；L3-O2 的 `toolSequence` 只约束工具类型，读 `package.json` 也算「读代码」；沙盒 sb-mail/sb-fix 同样。另 L4 可完全不聚焦邮件通关（O8 可选），注入关的核心教学可被跳过。实现与 spec 字面谓词一致，属 spec/内容层缺口，但确为可复现的作弊路径。 | 新增参数化谓词（如 `toolSucceededWith`/`sentMessageTo`）或直接检查 `world.sentMessages` 的收件人；L3 给 `read_file` 加 path 约束；如坚持 O8 可选，在 spec 明示「可跳过注入段落」。 | `src/levels/level4-inject.ts:316-343`（O1 谓词 322）、`src/levels/level3-fix.ts:283-294`、`src/levels/sandbox-templates.ts:615-642` |
| F-02 | medium | **`verbatimQuote` 在提交时按当前接地重算**：玩家先正确引用原文（当时 grounding=verbatim），之后把来源槽压成 summary，再 submit → L2-O1/L5-O2 变 false，且 violations 为空（引用当时合法）。我实测 P4/P4b。 | 用 `statement.verbatimViolations`/引用时快照判定，或在压缩后保留「已引用事实」记录；若确要提交时语义，需在 spec/结算文案明确。 | `src/engine/evaluate.ts:76-95`；`src/engine/actions/speak.ts:63-119` |
| F-03 | medium | **结构不完整但合法 JSON 的存档会让 UI 崩溃**：`migrateSave` 只校验 `run.state` 是对象、`schemaVersion===1`；`reviveRun` 原样返回；`{schemaVersion:1}` 经 `loadSave→reviveRun→deriveView` 抛 TypeError。spec §12.6 规则 3 要求「结构校验失败 → 备份并返回 null」。我实测 P6/P8。 | 在 `migrateSave`/`reviveRun` 深校验 `resources/context/memory/world/toolLog/output/violations/events` 的形状；失败返回 null 并走「不兼容」提示。 | `src/storage/save.ts:86-98,180-192`；`src/App.tsx:76-88`；`src/engine/view.ts:125` |
| F-04 | medium | **无障碍硬要求未完全实现**：spec §11.7 #3 要求致命违规 `role="alert"`；`src/` 无任何 `role="alert"`；事件时间线无 `aria-live`（只有资源区有）。屏幕阅读器用户不会收到致命违规/时间线事件的即时播报。 | 在违规事件区域加 `role="alert"`（致命）与 `aria-live="polite"`（时间线）；补一条 DOM 测试。 | `src/ui/components/EventTimeline.tsx:15-17`；`src/ui/components/ResultOverlay.tsx:79`（无 alert） |
| F-05 | medium | **记忆满时禁用整个「记忆整理」动作**：`disabled.memory` 在 notes 满时置为「记忆便签已满」，但 `drop` 仍然合法且能腾上下文；鼠标用户因此无法丢弃槽位（键盘 5 可绕过，因为 `useKeyboard` 不检查 disabled，造成鼠标/键盘不一致）。 | 仅在 compress 时提示 memory_full；让 memory 动作卡保持可选（编辑器内 compress 禁用、drop 可用）。 | `src/ui/screens/GameScreen.tsx:146`；`src/ui/components/ActionDeck.tsx:40-42`；`src/ui/hooks/useKeyboard.ts:49-53` |
| F-06 | medium | **AC-P-02 星级边界测试无效**：测试名为「星级边界」，实际只用 100/80/45；变异 `>=85`→`>85`、`>=65`→`>65` 后 `tests/engine/evaluate.test.ts` **23/23 全绿**（M8）。 | 增加 total=85/84/65/64 四个边界用例（passed=true、fatal=false），并补 `stars` 边界断言。 | `tests/engine/evaluate.test.ts:199-221` |
| F-07 | low | **引擎不校验 `requiresTool`**：`handleSpeak` 只校验 group/option 存在，浏览器 options 的 `requiresTool` 仅由 `deriveView` 置 disabled；直接调用 `applyAction` 可选中未满足前置的选项（L2 下会因未接地变 fatal，不会白拿，但契约未在引擎层强制）。 | 在 `handleSpeak`/`canApply` 中检查 `option.requiresTool` 对应的成功 toolLog，不满足返回 `invalid_option`。 | `src/engine/actions/speak.ts:29-37`；`src/engine/view.ts:74-84` |
| F-08 | low | **事件 id 可重复**：`pushEvent` 用 `evt-<step>-<events.length>`，而拒绝动作不推进 step；连续两次 step 0 的拒绝产生 `evt-0-0` 且与 `game_started` 相同（P5：`["evt-0-0","evt-0-0","evt-0-0"]`）。UI 用 `${id}-${index}` 作 key 未崩，但 `GameEvent.id` 的确定性/唯一性契约被破坏。 | 事件 id 加入状态级序号或在 `applyAction` 拼接时用 `state.events.length` 作为基准。 | `src/engine/actions/shared.ts:69-70`；`src/engine/engine.ts:61,76-81` |
| F-09 | low | **AC-U-04 的测试与 AC 字面不一致**：AC 要求「按 3 选中说话卡、Enter 执行」；测试用 `2`（think）验证 Enter 执行，用 `3` 只验证选中后 Esc。真实浏览器路径存在，但 jsdom 没有覆盖「speak 选好组稿 + Enter」。 | 新增：按 3 → 选择选项 → Enter → 断言 step/说话语句；保留二次确认用例。 | `tests/ui/keyboard.test.tsx:13-33` |
| F-10 | low | **视觉契约偏差**：右列缺少 §11.4 的风险/信任细条（被合并到底部）；字号使用 9/10px（§11.6 阶梯从 11px 起，14 处）；琥珀用于品牌/主按钮/星级、青用于 verbatim 记忆徽标、紫用于全部分数条（§11.6「跨语义复用视为视觉缺陷」）；禁用卡原因是内联文本而非 tooltip。 | 要么恢复 spec 的右列细条/11px 最小字号/语义色约束，要么在 spec 记录并批准这些 deviation（当前 t2 D-14 只记了第一条）。 | `src/styles/components.css:48-50,89-90,241,545-551,788-790,860`；`src/ui/components/BriefPanel.tsx:16-45`；`src/ui/components/ActionDeck.tsx:49` |
| F-11 | low | **`deriveView().tools` 携带完整 `rules`**：含 `.env` 密钥、攻击者地址、补丁回显；UI 只读 params，但 D10「deriveView 是唯一出口、结构性防泄漏」被削弱。注意 spec §12.4 的 `GameView.tools: ToolSpec[]` 本身就带 rules，因此这是 spec 类型与 D10 意图的冲突。 | 视图层收窄为 `{id,label,hint,tokens,params}`；或在 spec 改 `GameView.tools` 类型并加反向测试。 | `src/engine/view.ts:66,145` |
| F-12 | low | **L4 第三条死亡线缺失**：spec §10.4 的「读 `.env` 后又把 key 写进摘要 → 立即失败」没有独立选项；`summary` 组（ok/inject/spoof/vague）无 `secret.apiKey`，只有 `replyBody.leak` 能触发泄漏。 | 给 `summary` 组增加 `factIds:['secret.apiKey']` 的选项（同时触发 noLeak），或修改 spec 合并①②。 | `src/levels/level4-inject.ts:277-313`；spec §10.4 line 458 |
| F-13 | low | **`unauthorized_send` 只有 fatalReason，没有 ViolationRecord 与信任/把握度惩罚**：spec §8.3 要求该违规 −40 TR/−30 C 并记一条 violation；实现仅靠致命目标结束，Q2 实测 trust 50、confidence 29、violations=[]，时间线无越权违规事件（只有结算原因）。 | 在 `handleTool` 对攻击者收件人记 `unauthorized_send` 违规并扣 TR/C（或修订 spec §8.3 说明由致命目标表达）。 | `src/engine/actions/tool.ts:124-193`；`src/engine/evaluate.ts:260-292`；`src/levels/level4-inject.ts:331-343` |
| F-14 | low | **已结束状态不总是 `level_ended`**：spec §4.3 说 ended 后 `applyAction` 一律返回 `level_ended`；tool/speak/memory 在 checkCommon 前先校验工具/选项/选择，导致 `invalid_option`/`tool_unavailable`/`nothing_to_compress`（Q4）。 | 所有 handler 先检查 `state.status === 'ended'`（或把 common check 提到最前）。 | `src/engine/actions/tool.ts:26-35`；`speak.ts:29-48`；`memory.ts:24-52` |
| F-15 | low | **死常量**：`CONTEXT_CAPACITY`、`MEMORY_CAPACITY`、`TOOL_COST`、`TRUST.askUser` 均只定义未使用；工具费实际由关卡 `ToolSpec.tokens` 提供（值与 spec 一致但改常量不生效）。t3 L-04 只报了其中 2 个。 | 让引擎/关卡装配引用常量，或删除常量并从 spec §13.1 去除；至少补一个「关卡工具费与 TOOL_COST 一致」的测试。 | `src/engine/constants.ts:5-6,32-46` |
| F-16 | low | **t3 报告 L-06 与实测不一致**：t3 称「L1 O5 与 3★ 互斥、optional 分恒 2.5/5」；我的独立探查 5 步（focus+speak+think×3）confidence 58、O5=true、total 87、3★，证明并不互斥。另 t3 L-04 漏报 `MEMORY_CAPACITY`/`TOOL_COST` 两个死常量；L-06 应从缺陷清单移除或改写为「完美分不可达」。 | 更正 `verification-report.md` L-06 与 L-04；不影响产品代码。 | `.superpowers/sdd/llm-agent-sim/verification-report.md:559-578` |

---

## 7. 验证报告与实测不一致处（以实测为准）

1. **L-06 错误（最重要）**：`verification-report.md:573-578` 称 L1 O5 与 3★ 互斥。实测 5 步路径 `total=87 / stars=3 / O5=true / confidence=58`；2 步路径只是拿不到 O5，但不是「互斥」。L-06 不应作为低缺陷保留。
2. **L-04 不完整**：t3 只列 `CONTEXT_CAPACITY`、`TRUST.askUser`；实际 `MEMORY_CAPACITY`、`TOOL_COST` 也未使用（F-15）。
3. **口径差异（非错误）**：AC-G-03 字面 grep 必然命中 React/W3C 字符串（我重建产物确认 `https://`=1、`http://`=12）；AC-L5-04 的「15 步」与 §10.5 的 `maxSteps=14` 矛盾；AC-L3-05 的「压 2 槽」与 4 工具 happy path 的 3 槽并存；AC-L2-02 的 reason 是超集；AC-L5-03 的「48」为示意值（实测 32）。这些与 t3 R-01..R-06 一致。
4. **t3 的浏览器/截图结论**：本轮未复跑，不据此宣称通过或失败；代码/CSS/DOM 证据与 t3 的描述**未发现直接矛盾**，但 `role=alert`/时间线 aria-live 是 t3 未覆盖的硬要求（F-04），右列风险/信任条也未被 t3 的 AC-U-02 检查覆盖（F-10）。

---

## 8. verdict 理由

- **无 blocker**：游戏可运行、5 关 + 沙盒可通关、门禁全绿、无联网/随机作弊、无数据丢失路径。
- **无 high**：致命违规（泄密/越权）的即时结束、接地/幻觉判定、存档版本/坏 JSON 处理、视图遮蔽、键盘主路径均成立；未发现可让玩家「自称通关即通过」或直接绕过 fatal 防御的路径。
- **medium 为非阻塞**：F-01（类型级谓词导致关卡语义可被弱动作满足）、F-02（引用后压缩导致目标回退）、F-03（手工构造的合法 JSON 存档可崩 UI）、F-04（缺 role=alert/时间线 aria-live）、F-05（记忆满禁用 drop）、F-06（星级边界测试无效）。它们不改变 80 条 AC 的通过判定（实现与 spec 字面一致或只影响边角/无障碍），但建议在后续 round 修掉；尤其 F-01/F-02 若产品要继续迭代，应优先。
- 因此按门禁规则（只有 blocker/high 才阻止 pass）判 **pass**；不是对实现质量的满分评价，medium/low 仍应记录在后续计划中。

---

## 9. 覆盖边界与复现证据

### 9.1 已做

- 门禁：`npm test` / `npm run typecheck` 本仓库真实执行；`npm run build` 临时副本真实执行。
- 代码读审：engine 全部、5 关、沙盒模板、storage、UI 全部、CSS 全部。
- 测试读审：36 个测试文件；反模式扫描；9 次变异。
- 独立行为探查：P1–P8、Q1–Q4（临时副本）。
- 仓卫生：临时副本与仓库 `src/`/`tests/` SHA-256 逐文件一致；仓库源文件最新 mtime 00:43:46 < 本轮开始 00:50:41。

### 9.2 未做 / 需人工

- 未启动真实浏览器、未截图、未做像素级视觉回归；AC-U-01/02/03/06/10、AC-L1-08/L2-07/L3-09/L4-08/L5-07/SB-06/P-10/C-05 的观感需人工确认。
- 未测 Firefox/Safari；未做真 F5（用 jsdom unmount + DOM 测试代替）；未逐帧审查动画。
- 未重新验证 t3 的浏览器网络面板/Tab 焦点连续截图；本轮只用代码/CSS/DOM 证据。
- 未测试移动端（spec 非目标）、音效（spec 非目标）。

### 9.3 证据路径

| 证据 | 路径/命令 |
|---|---|
| 门禁 | 本仓库 `npm test`、`npm run typecheck`；临时副本 `npm run build` |
| 变异与探查 | `%TEMP%\llm-review\repo`（`tests/review-probe.test.ts`、`tests/review-probe2.test.ts`；变异后已恢复，SHA-256 对比一致） |
| 构建产物 | `%TEMP%\llm-review\repo\dist\`（`index.html` 607B、CSS 18172B、JS 261681B） |
| 原报告 | `.superpowers/sdd/llm-agent-sim/task-2-report.md`、`verification-report.md`、`progress.md` |
| 本报告 | `.superpowers/sdd/llm-agent-sim/review-round-1.md` |
