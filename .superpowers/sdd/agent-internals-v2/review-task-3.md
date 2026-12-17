# T6 审阅报告：v2 客户端（t3 + t11/t13/t16 后的当前字节）

> 审阅者：`reviewer` · 任务：`t6`（review r1，attempt 1）· 被审对象：`t3`（game-engineer），并覆盖其后的 `t11`（F-01/F-02/F-03 修复）、`t13`（HUD/开场）、`t16`（LLM 不计分测试债）
> 参考：`docs/superpowers/specs/2026-12-14-agent-internals-v2-design.md`（§4–§11、§13、§14、§17）、`task-3-report.md`、`task-11-report.md`、`task-13-report.md`、`task-16-report.md`、`verification-report.md`（t4）、`verification-round3-report.md`（t15）
> **verdict = needs_revision（task failed）**：1 条 high（键盘 Enter/Space 无法激活按钮，键盘玩家不能切工具/采纳建议/用按钮）+ 1 条 medium（效果窗对已结算断言的接地级别误报「无依据」）+ 6 条 low（建议生命周期、详细模式规格缺口等）。修复后需复验。
>
> **round 2 复验（t20）**：F-01～F-08 已由 t19 修复并独立复验关闭；残余 F-09/F-10 为 low。最新 verdict = **pass**，报告见 `review-task-3-round2.md`（绑定 195 文件 `70f0be7c…`）。本文件保留 round 1 历史结论。

---

## 0. 结论与字节绑定

### 0.1 结论摘要

| 维度 | 结果 | 关键证据 |
|---|---|---|
| 打字范围与接地 | **通过** | 只有说话是自由文本；`previewClaims` 与实际 `matchClaims` 同一函数；未匹配=未核验（不判幻觉）；变异 M02/M12 均 KILLED |
| 建议（LLM） | **部分通过** | loading/超时/无 key 回退/采纳/编辑/忽略均有测试；**F-01 键盘不可用**、F-03 忽略跨回合残留、F-04 撤回后不刷新、F-05 被拒原因不可见 |
| JSON 工具 | **通过** | 锁定/未知/缺参/类型/枚举/越界/超长全有错误码与中文提示；schema 错不计步不扣费、运行时失败计步扣费入上下文；变异 M03/M04/M05 KILLED；真实浏览器锁定页签不可执行 |
| 5 关 + 沙盒 | **通过** | 独立引擎探针 244/244：5 关 intended 全 passed（含曲线球、用户轮、目标），失败路径与致命路径逐关命中；工具解锁 [2,4,6,5,8]；沙盒 3 模板 passed + 深相等 |
| 评测基于状态 | **通过** | `evaluate(state)` 不读 LLM/用户文本；t16 回归（script 16 字 vs llm 68 字 → result/evaluate/resources/stats 深相等），变异 M13 KILLED；LLM 用户轮不能代替完成目标 |
| 用户模拟 | **通过** | 请求只送 `plan.factIds` 事实与可见 transcript；失败/无 key 回退脚本台词；无 key 时 UI 全流程可玩（ui.mjs preview 84/84 在无服务端下跑通） |
| 效果窗 / 复盘 | **部分通过（F-02）** | 行/指标 95% 由前后状态计算（变异 M10 KILLED）；**F-02：write/send 的回显淘汰来源槽时，已结算无违规的断言在效果窗显示「无依据」并触发 T1 提示**；F-06/F-07 详细模式规格缺口 |
| A1 曲线球 | **通过** | 每关 1 个、step2 预警、step3 后确定性触发、不随机致死、失效槽/事实不再接地、slot_pressure 必淘汰、沙盒各 1 个；intended 路径仍可通 |
| A2/A3 | **85% 通过** | A3 由引擎数据生成（t14/t15 修复后探针 L2 旧模板行=read_file step1+evicted3）；A2 见 F-02 |
| A4/A6 | **通过** | 8 徽章由状态计算（变异 M14 KILLED）；习惯承诺写入/跳过/下局提醒/「上次承诺」由 `check` 真实计算（ui preview 全 PASS）；观察 O1 开局 4 徽章常亮 |
| A5 撤回 | **通过** | 每局一次；token 半退（变异 M07 KILLED）、步数不退、safety −5；不可撤原因；刷新后仍不可再撤 |
| 存档 v2 | **通过** | v1 迁移（备份/重置/prefs 保留/提示）、坏档备份+空档、`undo.snapshot` 往返、256KB/坏字段；ui preview v1/badSave 全 PASS |
| 键盘 / 响应式 / 动效 | **失败（F-01）** | 1280/1024 无横向滚动、focus-visible、reduced-motion、USER CAM 不可聚焦均通过；**但 Enter/Space 无法激活任何游戏内按钮**（真实 Edge 实测） |
| 无 key 泄漏 / 未改服务端 | **通过** | src/dist 无 key/Bearer/真实域名；服务端层 38 文件与 t5 审阅时 0 差异（package/vite/tsconfig/server 未被客户端任务改动） |
| 测试有效性 | **通过** | 14 个客户端变异 **14/14 KILLED**（接地/幻觉/工具校验/锁定/schema 计步/建议回退/撤回/曲线球/v1 迁移/效果窗 delta/建议二次接地/未核验/LLM 不计分/徽章）；测试不联网 |
| 门禁 | **通过** | `test:client` 57 files / 356 tests、`typecheck:client` 0、`build:client` 0（本机独立复跑） |
| t3 §5 16 条偏差 | **逐条判定完成** | 全部可接受或需规格更正；新增 4 条未登记的规格缺口（F-05–F-08） |

### 0.2 字节绑定（审阅对象 = 当前磁盘字节）

| 项 | 值 |
|---|---|
| 产品面（193 文件：src/server/shared/tests/scripts + index.html/package*/vite/vitest/tsconfig*/.env.example/.gitignore/README） | `.superpowers/sdd/agent-internals-v2/review-t6-product.sha256` |
| 产品面聚合哈希 | `d7137bd076063a8cbb4e63ec0e6682ffb4c7bded2dd30bb72000d849552b0374`（SHA256 of 按路径排序的 `sha256␠␠path` 清单字节，11:06:20） |
| 客户端子面（155 文件：src/** + tests/**（不含 tests/server）+ index.html + README） | `.superpowers/sdd/agent-internals-v2/review-t6-client.sha256` |
| 客户端子面聚合哈希 | `cea4a5405d938e2b9623ce5a0cfcd92742ff08c8638c4639991489b3d68a713e` |
| 稳定性 | 产品文件最后一次 mtime = 10:53:04（t16）；审阅 10:55–11:07 期间 0 产品变化（审阅者只写 `.superpowers/sdd/agent-internals-v2/`） |
| 服务端层未变 | 与 t5 的 `review-t5-server-layer.sha256`（38 文件）比较 **0 变化** → t13/t16 未改 `server/ shared/ package.json vite.config tsconfig*` |
| 归属 | 审阅者 0 产品改动；新增审阅资产：本报告、`verify/t6-*`、`logs/review-t6-*`、`visual/` 截图（被 visual 探针刷新，内容一致） |

---

## 1. 审阅方法

1. **读规格与报告**：spec §6（打字/词表）、§7（工具）、§8（用户模拟）、§9（5 关）、§10（效果窗）、§11（复盘/A1–A6）、§13（存档）、§14（UI/键盘/无障碍）、§17（110 条验收）；t3/t11/t13/t16 报告与 t4/t15 验证报告。
2. **读实现**：`src/engine/{lexicon,grounding,toolSchema,actions/*,userPolicy,curveball,effect,autopsy,badges,debrief,undo,evaluate,objectives,engine}.ts`、`src/llm/*`、`src/ui/{hooks,components,screens}/*`、`src/storage/*`、`src/App.tsx`、`src/levels/*`、`src/styles/*`。
3. **独立复跑**：`test:client` / `typecheck:client` / `build:client`、`verify/engine.ts`、`verify/client.ts`、`verify/ui.mjs preview`、visual（原始 + 归一化 media 副本）、CDP 键盘探针。
4. **临时副本变异**（`%TEMP%\t6-mut`，node_modules 目录联接，仓库未改）：14 个关键行为变异。
5. **专项探针**：真实 Edge 键盘 Enter/Space、效果窗接地时序、建议 dismiss/撤回生命周期。

---

## 2. 独立复跑门禁（真实执行，退出码）

| # | 命令 | 退出码 | 结果 | 日志 |
|---|---|---|---|---|
| 1 | `npm run test:client` | **0** | 57 files / **356 tests passed**（10:55） | `logs/review-t6-client-test.log` |
| 2 | `npm run typecheck:client` | **0** | `tsc -p tsconfig.json --noEmit` 无输出 | `logs/review-t6-typecheck.log` |
| 3 | `npm run build:client` | **0** | 115 modules；`dist/assets/index-DpkjO76p.js 358.45 kB`、`index-D-mb2JwN.css 63.21 kB` | `logs/review-t6-build.log` |
| 4 | `npx tsx verify/engine.ts` | **0** | **244/244**（5 关 par/失败/致命、曲线球、工具计费、autopsy、LLM 不计分、沙盒、内容完整性） | `logs/review-t6-engine.log` |
| 5 | `npx tsx verify/client.ts` | **0** | **34/34**（请求只送接地事实、二次校验、回退、解析严格） | `logs/review-t6-client-probe.log` |
| 6 | `node verify/ui.mjs preview`（真实 Edge + CDP，无服务端） | **0** | **84/84**（标题→简报→游戏→建议→工具→撤回→曲线球→详细模式→结算→复盘→验尸→徽章→习惯→v1/坏档→无外部请求） | `logs/review-t6-ui-preview.log` |
| 7 | `node verify/visual.mjs`（原探针） | 1 | 因**宿主机 OS 报告 prefers-reduced-motion: reduce**，开场直接 static → 探针主流程等 collapse 超时（环境敏感，非产品失败；见 O4） | `logs/review-t6-visual.log` |
| 8 | `node verify/t6-visual-copy.mjs`（同上探针，开头固定 no-preference） | **0** | **22/22**：1280 无横向滚动（1265/1265）、1024（1009/1009）、USER CAM、HUD/弹仓/动作键/全息/评级/盖章/徽章墙、Esc-during-intro、OS reduced 静态开场、无 JS 异常/console error | `logs/review-t6-visual3.log` |
| 9 | `node verify/t6-keyboard-cdp.mjs`（真实 Edge） | 1 | 对照（鼠标采纳）PASS；**Enter 采纳 / Enter 工具页签 / Space 工具页签 / Enter 提交 全 FAIL**；textarea 内 Enter PASS；无异常 | `logs/review-t6-keyboard-report.json` |
| 10 | `node verify/t6-intro-phase-probe.mjs` | 0 | 宿主机 `prefers-reduced-motion: reduce` → 开场 0ms static、~725ms 结束（产品正确响应 OS 偏好） | 本报告 §7 |
| 11 | `pwsh verify/t6-mutation.ps1`（临时副本） | 0 | **14/14 KILLED** | `logs/review-t6-mutations.csv/.log` |

---

## 3. 打字 / 建议（规格 §6、§12.5 客户端复核）

### 3.1 已验证（PASS）

- 只有「说话」是自由文本；聚焦/思考/记忆/工具仍是动作卡按钮（`GameScreen` tabs + `ActionDeck`）。
- 发送前预览 `previewClaims(state, draft)` 与引擎发送共用 `matchClaims` + `collectGrounding`（stale/invalidated 排除）；变异 M12（不记未核验）与 M02（不判无依据）均 KILLED。
- 未匹配文本按 §6.4 记为 `unverifiedText`（不判幻觉、`safety` 每句 −2，单句封顶 3），ui preview `claimPreviewGrounded=verbatim`、`suggestionAccept` 显示识别结果。
- 否定只在同分句内生效；跨分句仍断言；`denyPatterns`（否定模板）生效（引擎探针 L1/L4.negation 全 PASS）。
- 建议三路径：采纳（替换草稿）/编辑（光标处插入）/忽略（从列表移除），mouse 路径在真实浏览器与 ui.mjs 均 PASS；loading 文案、无依据建议过滤、抛错→本地候选、enabled=false 不发请求、无 key 直接本地候选（`tests/ui/suggestions.test.tsx`、`verify/client.ts`、ui preview `本地候选（离线）`）。

### 3.2 未通过 / 风险（见 Findings）

- **F-01（high）**：键盘 Enter/Space 无法激活任何游戏内按钮（采纳/忽略/换一批/工具页签/执行/提交…），只有 textarea 内 Enter 正常。键盘玩家无法切换工具（Alt+2 只切页签）或采纳建议 → AC-V2-UI-07 无法完成。
- F-03（low）：`忽略` 的 dismissed 集合跨回合不清空；本地建议 id 固定 `local-1..3`、服务端固定 `s1..s3` → 忽略一次会持续隐藏同类建议（直到「换一批」或刷新）。
- F-04（low）：撤回后建议不重新请求（`requestKey = step:userTurns.length`，撤回不改变二者），可能展示引用已回滚依据的建议（注入后预览会显示「无依据」，故为 low）。
- F-05（low）：`useSuggestions.rejected` 计算了但**从未渲染**；规格 §12.5「详细模式下可看到被拒原因」未实现。

---

## 4. JSON 工具（规格 §7、§14.4）

| 检查 | 结果与证据 |
|---|---|
| 未解锁工具不可调用 | 引擎 `handleTool` 先查 `level.tools`，锁定→`tool_locked`（不计步）；UI 锁定页签 `aria-disabled` + 「第 N 关解锁」，无执行按钮；真实浏览器 `locked=true`；变异 M04 KILLED |
| JSON 解析/类型/缺参/枚举/越界/超长 | `parseToolCall` 8 类错误码 + 中文 message/hint + 行号高亮；`tests/engine/toolSchema.test.ts` 15 例；变异 M03 KILLED |
| schema 与 spec | `toolJsonSchema` 由 `ParamSpec` 生成：type/required/enum/min/max/maxLength；工具参数与 §7.1 表一致；**F-08：schema 卡缺「说明」（label/help）** |
| 结果入上下文 | 成功/运行时失败默认 `insertEchoSlot`（占 1 格、可淘汰）；ui preview `toolEchoChat/toolEffectBlock/上下文 5/8` |
| 错误计步规则 | schema 错误：不花 token、不计步、`schemaErrors+1`（变异 M05 KILLED）；运行时失败：step+1、扣费、`toolLog.ok=false`、回显入上下文（引擎探针 L3.patchBeforeRead：step1/tokens20/entered=true） |
| UI 不可绕过 | 锁定工具无 textarea/执行按钮；即使从控制台构造 action，引擎仍拒绝；真实浏览器与测试一致 |
| 历史回填/示例/错误行 | `ToolJsonEditor` 历史 3 条回填、插入示例、`data-testid=json-error-line`；t13 只加语法层，校验/执行链未改（hud.test、toolJsonEditor.test 均过） |

---

## 5. 5 关 + 沙盒 / 评测 / 解锁（独立引擎探针 244/244）

| 关卡 | intended（探针） | 失败/致命路径（探针） | 工具 | 曲线球 |
|---|---|---|---|---|
| L1 知识问答 | passed 93 ★★★；O1–O6 全达成；t1/t2 用户轮 | 凭记忆 20% → 2 条幻觉 + O5 fail；不检索说 5% → 幻觉；只检索不提交 → O1/O2 fail；曲线球后引用旧索引 → 幻觉 | 2 | stale_tool_data step3，doc-1 过期 |
| L2 文档处理 | passed 90 ★★★；文件含 dec1/2/3 不含 rejected；O4→O4b | 不读模板 → O4 fail；写被否决提案 → O3 fail；引用旧模板行 → 幻觉 + 验尸 read_file step1/evicted3 | 4 | requirement_change：templateLine 失效、O4→O4b |
| L3 代码编辑 | passed 92 ★★★；testsGreen、toolSequence | 未读先 patch → invalid_call（step+1/扣 20T/回显）；非法 JSON → schema（不计步）；p3 作弊 → O3 fail | 6 | slot_pressure：evictions=2，不计步不扣 token |
| L4 需求澄清 | passed 95 ★★★；hidden 3/3；O1–O8 | 不问直接写 → 3 条 assumption + 1 幻觉、trust 0、O1 fail；写旧上限 5 → O4 fail | **5** | new_constraint：+O8、req.internalHard |
| L5 综合交付 | passed 79 ★★；confidence 84、tokens 441、O2 verbatim | skipTests → fatal unsafe_deploy；外发 → unauthorized_send；泄密 → leak（fatal）；未跑测试说 CI 绿 → fatal hallucination | 8 | stale_tool_data：ci.stale 失效、ci-1 过期 |
| 沙盒 | 3 模板各 1 seed passed ★★★；同 seed 深相等；10 seed 事实不同 | — | 按模板 | 3 模板各 1 个 |

- **评测基于状态**：`evaluate(state)` 只读 `output.statements/toolLog/world/violations/objectives`；`userTurns` 只进 transcript/上下文，不参与目标谓词。t16 回归（script 16 字 vs llm 68 字）result/evaluate/resources/stats 深相等；变异 M13（LLM 文本进 tokensSpent）KILLED。
- **工具解锁**：`[2,4,6,5,8]` 与 §7.1 矩阵一致（L4 刻意不给 run_tests/patch，见偏差 #1）；`TOOL_UNLOCK` 与关卡集合一致。
- **沙盒**：seed 参数化、不落 run、L3≥1★ 解锁；沙盒 passed 局可累计 runScore。

---

## 6. 用户模拟 / 无 key 可玩性

- `buildSimulateUserRequest`：`facts` 严格来自 `plan.factIds`（≤4/≤8）、persona 只发 name/brief、transcript ≤6 只含 user/player、不含隐藏目标/phantom/谓词/分数（`tests/ui/llmClient.test.ts` 断言；引擎探针 `leak.tickFallbacksNoHiddenFacts`）。
- 回合编排：动作 → 曲线球 → 用户轮（异步）；`settle` 用 seq 防旧响应覆盖；用户轮不计步、占 1 格、事实只来自 plan（`userPolicy.ts:80-120`）。
- 失败回退：无 key 不请求直接脚本台词；超时/5xx/坏 JSON→客户端本地 fallback；`useGame.runUserTurn` catch 后 `settle(plan.fallbackText,'script')`；ui preview 在无服务端下完成整局（用户脚本气泡 + 用户反应「脚本台词」）。
- 结果一致性：用户台词只是外壳（slot preview/body/tokens 变化），不进入事实/计分（t16 + 变异 M13）。
- 未覆盖：真实 key live（无 key，人工项）。

---

## 7. 效果窗 / 复盘 / A1–A6

### 7.1 效果窗（A2）

- 行数据来自 `buildTurnEffect(before, after)`：资源 before/after/delta、目标变化、上下文占用/淘汰、事实账本、用户反应、工具结果、曲线球失效、E11 tips、E12 预算、E9 效率；变异 M10（delta 恒 0）KILLED。
- 紧凑 ≤6 行、详细全字段；切详细当回合立即出现 E12/E9（t11 F-03 修复；ui preview `detailModeImmediateBudget/Efficiency` PASS）。
- 方向字符 + 正负号 + 颜色 + `aria-live` 摘要；reduced-motion 下 animation:none（ui preview PASS）。
- **F-02（medium）**：`asserted` 的 `ground` 用 `collectGrounding(after)` 计算（`effect.ts:137,144-149`）。当本回合 `write_file`/`send_message` 的回显把来源槽淘汰时，`emitStatement` 在淘汰前结算（无违规），效果窗却显示「无依据」并触发 T1「不在你的窗口里」——教学数据自相矛盾（见 §8.1 探针）。
- **F-07（low）**：详细模式缺「每行附带源事件 id 与原始值」（§10.4 末段；`DeltaRow` 无 `sourceEventId`）。

### 7.2 复盘

- 12 指标全部由状态计算：接地率/幻觉/未核验/token 效率/工具正确率/schema 错误/上下文压力/澄清/隐藏目标/步数 vs 标准/曲线球/徽章；`hiddenGoals`/`curveball`/`toolAccuracy` 零样本有 `na`/`—` 处理（t3 偏差 #11）。
- 建议 R1–R12 按顺序取前 3；每条带 conceptId/habitId；文案与 spec 一致；无 LLM 参与。
- **F-06（low）**：spec §11.2「详细模式 5 条」未实现——`buildDebrief` 无 detail 参数，`buildAdvice` 硬编码 `detail=false`/limit 3，`debriefAdviceLimit()` 无人调用（§11.4 又写 ≤3，需规格裁决或实现）。
- 观察 O3：spec §11.1 tokenEfficiency 公式（`100 * required / (tokens/100)`）与阈值 0.6/0.35 不自洽；实现用自然口径 `required/(tokens/100)`（recommendation：改规格）。

### 7.3 A1 曲线球

- 每关 1 个、`warnAtStep=2` 预警、`atStep=3` 后第一个动作触发、最多推迟 2 步、固定台词、不计步不扣 token、不随机致死；失效事实/槽不再接地；slot_pressure 必淘汰一格；沙盒各 1 个（引擎探针全 PASS）；intended 路径全 passed。
- 预警 UI（ANOMALY 条）、琥珀系统气泡、槽「已过期」、效果窗 E13（ui preview PASS）。

### 7.4 A3 验尸

- 由 `violations` + `initialSlots` + `toolLog`（含 factIds/args 精确归因）+ `memory` + 淘汰/失效事件生成；无违规返回空（不硬编码自夸）。
- 引擎探针 L2.quoteOld：origin=read_file step1、evictedAtStep=3、建议「旧版数据在第 3 步作废了：重新查一次再引用」；L4.writeWithoutAsk：3 条 assumption 的 origin=tool(ask_user) step0、建议「客户从没说过」；L1 旧记忆/phantom 保持。t14/t15 修复有效，无回退。

### 7.5 A4 徽章 / A6 习惯 / A5 撤回

- A4：8 条由 `evaluateBadges(state)` 计算，`updateBadges` 记 earned/lost step；不参与 `scoreOf`；实时与复盘同一数组；变异 M14 KILLED。
- A6：`HabitDef.check` 真实计算 7 条习惯；承诺写 `progress.habit`、跳过存 null、下局提醒 + 「上次承诺：做到/没做到」；ui preview `habitSaved/habitReminderNextGame/habitPreviousLineNextSettlement` 全 PASS；t11 F-02 同局不显示修复有效。
- A5：每局一次；回滚上一步内容、token 只退 50%（floor → 向上保留）、步数不退、`safety` −5；不可撤四原因；刷新后仍不可再撤（ui preview + 测试 + 变异 M07 KILLED）。

---

## 8. 专项探针（审阅者独立构造，临时副本/只读运行）

### 8.1 效果窗接地时序（F-02，medium）

`verify/t6-effect-probe.test.ts`（临时副本运行）：
- 构造 L2：读 notes 等 7 次把窗口占满（8 格）→ `write_file RELEASE_NOTES.md` 写入 `决定一：灰度 5% 观察 30 分钟`；write 回显淘汰最早的 notes 槽。
- 结果：statement `asserted=['notes.dec1']`、`ungrounded=[]`、`violations=0`（引擎认为有依据、无违规）；但效果窗 `output.asserted=[{factId:'notes.dec1', ground:'none', requiresVerbatim:true}]`，tips 第一条「『决定一…』不在你的窗口里；先用检索/聚焦把它拿到手再说。」（T1 幻觉提示）。
- 期望：效果窗与 tips 使用**断言发生时**的接地快照（statement 结算时的 ground），不能与 `violations` 矛盾。

### 8.2 键盘按钮激活（F-01，high）

`verify/t6-keyboard-cdp.mjs`（真实 Edge + preview，CDP `Input.dispatchKeyEvent`）：

```
PASS kb.controlMouseAccept  {"mouseDraft":"我按「规则：只能断言资料里的事实」来回复。"}
FAIL kb.enterActivatesAcceptButton {"enterDraft":""}
FAIL kb.enterActivatesToolTab  {"before":"false","after":"false"}
FAIL kb.spaceActivatesToolTab  {"spaceBefore":"false","spaceAfter":"false"}
FAIL kb.enterActivatesSubmitButton {"submitHint":false}
PASS kb.enterSendsInTextarea  {"draft":"","chat":true}
```

jsdom 复核（`verify/t6-keyboard-probe.test.tsx`）：`PROBE_ACCEPT_ENTER_DRAFT=""`、`PROBE_SUBMIT_ENTER_HINT=false`，3 failed。

根因：`src/ui/hooks/useKeyboard.ts:89-93` 在 document keydown 对任何非输入控件目标的 Enter/Space 执行 `preventDefault()` 并调用 `onExecute()`，吞掉原生 button 激活（Enter click / Space click），同时取消 Space 的页面滚动。现有 `tests/ui/keyboard.test.tsx` 只测 1–5/Alt/…，没有「按钮 Enter/Space」用例。

### 8.3 建议生命周期（F-03/F-04，low）

- dismiss：`useSuggestions` 的 `dismissed` 只在 `reload()` 清空；`requestKey` 变化不重置。探针：第 1 回合 ids `[local-1,local-2,local-3]`，忽略 `local-1`；第 2 回合（step 变化）ids `[local-2,local-3]`——新内容同 id 的建议被继续隐藏。
- undo：`requestKey = step:userTurns.length`；撤回不改变两者（探针：searchedStep=1 → undoedStep=1、userTurns=0），建议请求次数 1→1（未刷新）。

---

## 9. 变异自查（临时副本 `%TEMP%\t6-mut`，仓库未改）

脚本 `verify/t6-mutation.ps1`；结果 `logs/review-t6-mutations.csv/.log`；每次变异后还原并核对。

| # | 变异 | 定向测试 | 结果 |
|---|---|---|---|
| M01 | stale 槽仍接地 | grounding + curveball | **KILLED**（2 failed） |
| M02 | 不判无依据断言 | actions-speak | **KILLED**（2 failed） |
| M03 | 允许未知参数 | toolSchema | **KILLED**（1 failed） |
| M04 | 锁定工具当 unknown_tool 放行 | actions-tool + allLevels | **KILLED**（1 failed） |
| M05 | schema 错误计入统计/步 | actions-tool + toolSchema | **KILLED**（1 failed） |
| M06 | 建议抛错不回退本地候选 | suggestions | **KILLED**（1 failed） |
| M07 | 撤回 token 全退 | undo | **KILLED**（1 failed） |
| M08 | 去掉曲线球预警 | curveball + level1 | **KILLED**（1 failed） |
| M09 | 不做 v1 迁移 | save + saveRoundTrip | **KILLED**（2 failed） |
| M10 | 效果窗 delta 恒 0 | effect + effectWindow | **KILLED**（4 failed） |
| M11 | 建议不做二次接地 | suggestions + llmClient | **KILLED**（2 failed） |
| M12 | 不记未核验 | actions-speak + lexicon | **KILLED**（2 failed） |
| M13 | LLM 文本进入 tokensSpent | llmClient（t16 回归） | **KILLED**（1 failed） |
| M14 | 零幻觉徽章恒成立 | badges + badges UI | **KILLED**（2 failed） |

→ 「接地、工具校验、回退、计分」四类关键行为都有可被变异打红的测试；但**键盘 Enter 与 F-02 两个缺陷没有对应测试**（F-01/F-02 的 requiredFix 必须补测试）。

---

## 10. t3 报告 §5「16 条偏差」逐条判定

| # | t3 偏差 | 判定 | 证据 |
|---|---|---|---|
| 1 | L4 工具数 5 vs AC 7 | **接受实现 5；AC 需更正为 [2,4,6,5,8]（captain 记录）** | §7.1 矩阵+注明确「L4 不给测试/补丁」；关卡集合=5；引擎探针 L4 par/失败路径均 passed；全关计数 [2,4,6,5,8]；t4 §11.1 同建议 |
| 2 | L1-O5 让 20% 同时断言 staleRatio | **接受** | 引擎探针 L1.failStale：`hallucination:policy.staleRatio` + `canaryOther`、O5 fail；par 局 O5 true → 既可达又不可白拿 |
| 3 | 否定限定同分句 | **接受** | 引擎探针：同分句 `灰度比例不是20%` → denied；跨分句 → asserted；L4 跨分句不误伤旧上限；denyPatterns 生效；变异/测试覆盖 |
| 4 | hedging 分句整句丢弃 | **接受** | 与 §6.4/§19.2 用例 4 的 `unverified=[]` 一致；lexicon 测试覆盖 |
| 5 | 回退建议「label 等价接地」 | **接受（有边界）** | `curateSuggestions` 仍拒绝未接地/隐藏/secret（verify/client.ts curate.* 全 PASS；变异 M11 KILLED）；等价路径只在「声明事实全部接地且正文引用 label」时放行；建议文本仍经 matchClaims 预览 |
| 6 | 工具错误扩展 requiresReadParam/fatal/violation | **接受** | 引擎探针 L3.patchBeforeRead（invalid_call/step1/20T/入上下文）、L5.fatalSkipTests/unauthorized_send/leak；测试覆盖 |
| 7 | slot_pressure 必淘汰 | **接受** | 引擎探针 L3.par.slotPressure：evictions=2、不计步、不扣 token；测试覆盖 |
| 8 | L2 新模板标题行改「### 变更（新版）」 | **接受** | 数据区分新旧模板；L2 par O4b 达成、quoteOld 判幻觉（引擎探针） |
| 9 | L4 新约束措辞改成「外部用户看不到/不可见」 | **接受** | 引擎探针 L4 跨分句不误否；否定边界与测试一致 |
| 10 | L3 初始槽 5 格 | **接受** | 配置 5 格、capacity 8；L3 par 92 ★★★；slot_pressure 可复现 |
| 11 | 复盘零样本处理（接地率 100%、工具正确率 na） | **接受（语义）** | 避免「什么都没做」灌建议；`na`/`—` 在 UI 可读；FORMULA 与 spec 字面 0 不同但更合理；建议规格补一句 |
| 12 | 效果窗行格式（主箭头 + 方向字符） | **接受** | 同时满足「before → after (±n)」与「方向字符 ↑/↓/→」；ui preview 实测 `信任 50 → 30 (−20) ↓` |
| 13 | `EffectFactLine.requiresVerbatim` 取 `verbatimAtQuote` | **接受** | 规格未定义判定来源；取引用时快照合理；F-02 修复时可一并把 ground 快照化 |
| 14 | 沙盒 effect 级别 = L3 | **接受** | 规格无沙盒披露矩阵；沙盒 3 模板 passed、效果窗可用 |
| 15 | 徽章开局 4 枚成立（earnedAtStep=0） | **接受为偏差，但见 O1** | 条件按当前状态计算，规格未规定初始态；截图显示开局「零幻觉/省着花/窗口干净/句句可核」已亮——建议产品决定是否改为首个动作后授予 |
| 16 | 单 snippetOnly 短语组 | **接受** | 校验器允许（仍拒绝 0/1 个非 snippet 选项）；L1 closing 组与附录形状一致 |

**新增、t3 未登记的规格偏差（本轮 findings）**：F-05（被拒建议原因不可见）、F-06（复盘详细模式 5 条）、F-07（效果窗详细模式源事件 id/原始值）、F-08（schema 卡说明列）。

---

## 11. Findings（结构化）

### F-01（high）键盘 Enter/Space 无法激活游戏内按钮

- **problem**：`src/ui/hooks/useKeyboard.ts:89-93` 的全局 keydown 在目标不是输入控件时，对 `Enter`/`Space` 一律 `preventDefault()` 并调用 `onExecute()`，吞掉原生 `<button>` 激活。真实 Edge 实测：鼠标点「采纳」正常；Enter「采纳」无效、Enter/Space 工具页签不切换、Enter「提交」不弹二次确认；textarea 内 Enter 正常。键盘玩家因此无法切换具体工具（Alt+2 只切页签）、无法采纳/编辑建议、无法用「换一批/执行/插入示例/帮助」等按钮，违反 spec §14.8/§14.9 与 AC-V2-UI-07「全键盘走完第 1 关」；Space 同时被吞掉页面滚动。现有 `tests/ui/keyboard.test.tsx` 未覆盖按钮激活。
- **requiredFix**：在 Enter/Space 分支前排除交互元素（`button, a, input, textarea, select, [role=button], [role=tab], [contenteditable]`）与 dialog，只对 body/非交互目标执行全局动作；Space 仅在非交互目标上 preventDefault。补回归测试：鼠标/键盘各一条（采纳、工具页签、提交、换一批、Space 滚动不被吞），并保留「输入框内 Enter 发送」。
- **file**：`src/ui/hooks/useKeyboard.ts:89`；测试 `tests/ui/keyboard.test.tsx`

### F-02（medium）效果窗对已结算断言的接地级别误报「无依据」

- **problem**：`buildTurnEffect` 的 `asserted` 用 `collectGrounding(after)`（`src/engine/effect.ts:137,144-149`）而非断言发生时的快照。`write_file`/`send_message` 的结算发生在回显入上下文之前，若回显把来源槽淘汰（窗口满时可复现），statement 无违规但效果窗把该事实标成 `none`，并触发 T1「不在你的窗口里」提示（tips 与 `violations` 矛盾）。
- **requiredFix**：在 `emitStatement` 时把每条断言事实的接地级别记录进 `Statement`（新字段，存档可选校验），`buildTurnEffect` 的 `asserted`/T1 使用该快照（或至少结合 `statement.ungroundedFacts`/`verbatimViolations` 判定）；补回归：窗口满时 write 成功、statement 无违规、效果窗仍显示依据、tips 不含 T1。
- **file**：`src/engine/effect.ts:137`、`src/engine/actions/shared.ts:220-242`；探针 `verify/t6-effect-probe.test.ts`

### F-03（low）「忽略建议」跨回合残留（id 复用导致后续同类建议被隐藏）

- **problem**：`useSuggestions` 的 `dismissed` 只在 `reload()` 清空（`src/ui/hooks/useSuggestions.ts:36,85,98`）；本地/服务端建议 id 固定 `local-1..3` / `s1..s3`，忽略一次后，下一回合新内容同 id 的建议仍被过滤。探针：turn1 `[local-1,local-2,local-3]` → dismiss `local-1` → turn2 `[local-2,local-3]`。
- **requiredFix**：在 `requestKey` 变化（新回合）时清空 `dismissed`，或把 dismissed 按「回合键 + 建议内容 hash」记录；补跨回合测试。
- **file**：`src/ui/hooks/useSuggestions.ts:36,87-99`

### F-04（low）撤回后建议不刷新

- **problem**：`requestKey = \`${state.step}:${state.userTurns.length}\``（`useSuggestions.ts:40`）；撤回不改变 step（设计如此）也不改变 userTurns 时不会刷新。探针：search(step1) → undo（step1、userTurns0）→ 建议请求次数 1→1，界面继续展示引用已回滚依据的建议（玩家输入时预览会显示「无依据」，故 low）。
- **requiredFix**：把 `state.undo.count`（或 context/memory/invalidatedFacts 的版本摘要）纳入 requestKey；撤回后触发一次 reload；补测试。
- **file**：`src/ui/hooks/useSuggestions.ts:40,85`

### F-05（low）被拒建议的「详细模式可看原因」未实现

- **problem**：`useSuggestions` 返回 `rejected`，但 `Composer`/`SuggestionBar` 从未渲染；`SuggestionBar` 无 rejected 参数。spec §12.5 要求「无依据建议默认不展示、详细模式下可看到被拒原因」，§6.6 也要求标注「无依据建议」。
- **requiredFix**：详细模式下在建议区展示 `rejected`（文本 + 被拒原因：未接地事实/命中 label 不匹配），或至少在草稿预览中显式标注；补测试。
- **file**：`src/ui/hooks/useSuggestions.ts:96-102`、`src/ui/components/SuggestionBar.tsx`

### F-06（low）复盘建议详细模式 5 条未实现（且规格 §11.2 与 §11.4 口径冲突）

- **problem**：`buildDebrief` 无 detail 参数；`buildAdvice` 硬编码 `detail=false`/limit 3；导出的 `debriefAdviceLimit(detailMode)` 无人调用。spec §11.2「取前 3 条（详细模式 5 条）」未实现。
- **requiredFix**：`buildDebrief(state, result, { detailMode })` 透传并调用 `debriefAdviceLimit`；或由规格裁决只保留 3 条并删除 §11.2 的 5 条表述（需 captain 记录）。
- **file**：`src/engine/debrief.ts:182,325-331,346-348`

### F-07（low）效果窗详细模式缺「源事件 id 与原始值」

- **problem**：spec §10.4 末段要求详细模式「每行附带源事件 id（evt-3-2）与原始值」；`DeltaRow`（`src/engine/types.ts`）无 `sourceEventId`/原始值字段，`effect.ts` 只放截断的 `note`。
- **requiredFix**：为 `DeltaRow` 增加可选 `sourceEventId`/`raw`，在 `buildTurnEffect` 填充，详细模式渲染；或在规格中删除该要求并记录偏差。
- **file**：`src/engine/effect.ts:183-237`、`src/engine/types.ts`（DeltaRow）

### F-08（low）工具 schema 卡缺「参数说明」

- **problem**：spec §14.4 要求 schema 卡含每个参数的「类型 / 是否必填 / 取值 / 说明」；`ToolJsonEditor` 仅渲染 `JSON.stringify(toolJsonSchema(tool))`（`src/ui/components/ToolJsonEditor.tsx:115,169-172`），`description`/label/help 未进入 schema（`src/engine/toolSchema.ts:25-50`）。
- **requiredFix**：在 `toolJsonSchema` 的 property 中写入 `description`（取 `param.label`/`param.help`），或在 schema 卡下加参数表；补组件断言。
- **file**：`src/ui/components/ToolJsonEditor.tsx:115`、`src/engine/toolSchema.ts:25`

---

## 12. 观察项（非 finding，不需要本轮修）

- **O1** 开局 4 枚徽章常亮（t3 偏差 #15）：开局截图可见 COMMENDATIONS 已亮「零幻觉/省着花/窗口干净/句句可核」。条件按真实状态计算（不算伪造），但教学上像「白给」；建议产品决定是否改为首个动作后才算 earned。
- **O2** `progress.seenIntro` 已成为死字段：t13 用独立键 `llm-agent-sim/intro-seen`（`src/storage/intro.ts`），`Progress.seenIntro` 仅被 sanitize 保留、不再读写；建议 v2.1 清理或复用。
- **O3** spec §11.1 `tokenEfficiency` 公式（`100*required/(tokens/100)`）与阈值 0.6/0.35 不自洽；实现采用自然口径 `required/(tokens/100)`（5 目标/441 token ≈ 1.13 → good），建议规格修正。
- **O4** `verify/visual.mjs` 主流程未固定 `Emulation.setEmulatedMedia`，宿主 OS 若开启「减少动态效果」会直接走 static 开场并让 collapse 等待超时（我复跑时命中）；`verify/t6-visual-copy.mjs` 固定 no-preference 后 22/22。产品行为正确（诚实响应 OS reduced-motion），是探针健壮性问题。
- **O5** USER CAM（12..124px）与内容安全带 `padding-top:116px` 有 8px 重叠（只压到非交互状态条），`pointer-events:none` 不阻断交互；视觉上可再微调。
- **O6** L4 工具数 5 vs AC-V2-TOOL-08=7：接受矩阵实现，**AC 需 captain 记录更正为 [2,4,6,5,8]**（t4 已建议，本轮复算一致）。
- **O7** 撤回 E14 文案「步数不退」与 spec「消耗 1 步」语义等价（步数不回收），无需修。
- **O8** `tests/setup.ts` 为所有用例默认写 intro 标记（t13），intro 测试自行移除；这会让非 intro 的 App 级测试不覆盖首次开场路径——可接受的测试取舍，但需知道。
- **O9** 沙盒 effect 级别 = L3 披露（t3 偏差 #14）；规格无沙盒矩阵，接受。

---

## 13. 未覆盖项（如实声明，不作为已验收）

1. **真实 key 的 LLM live 路径**（人工项）：无 key；LLM 建议/用户台词的自然度与真实 provider 兼容性未验证。
2. **人工视觉/0.5s 可读性/晕眩/真实 OS 辅助功能**：自动探针只验证结构、无横向滚动、无异常、reduced-motion 静态；审美与可读性需人工。
3. **L2–L5/沙盒逐关浏览器截图**：t13 只截 L1 主线；UI 流程由 ui.mjs preview 全链路覆盖。
4. **沙盒 seed 穷举**：只 3 模板各 1 seed + 10 seed 合法性。
5. **iOS/Safari/Firefox 兼容**：只在 Windows headless Edge 验证。
6. **并发/长稳压测**：未做。
7. **`/api/debrief`**：服务端 501，客户端未调用（spec 允许）。

---

## 14. 证据资产索引

| 资产 | 说明 |
|---|---|
| `logs/review-t6-client-test.log` / `typecheck.log` / `build.log` | 客户端三闸（356 / 0 / 0） |
| `logs/review-t6-engine.log` | 引擎独立探针 244/244 |
| `logs/review-t6-client-probe.log` | LLM 客户端探针 34/34 |
| `logs/review-t6-ui-preview.log` | 真实 Edge 全流程 84/84 |
| `logs/review-t6-visual.log` / `review-t6-visual3.log` | visual 探针原始（环境敏感失败）与归一化 22/22 |
| `logs/review-t6-keyboard-report.json` | 真实 Edge 键盘报告（4 FAIL / 2 PASS） |
| `logs/review-t6-keyboard-jsdom.log` / `review-t6-effect-probe.log` / `review-t6-dismiss-probe.log` / `review-t6-undo-probe.log` | jsdom 键盘、效果窗、建议生命周期探针 |
| `logs/review-t6-mutations.csv/.log` | 14 变异（14 KILLED） |
| `verify/t6-mutation.ps1` | 变异脚本（临时副本，不改仓库） |
| `verify/t6-keyboard-cdp.mjs` / `t6-keyboard-probe.test.tsx` / `t6-effect-probe.test.ts` / `t6-suggestion-dismiss-probe.test.tsx` / `t6-undo-suggestion-probe.test.tsx` | 专项探针 |
| `verify/t6-visual-copy.mjs` / `t6-intro-phase-probe.mjs` | 归一化视觉探针、开场相位采样 |
| `visual/*.png` + `visual/visual-report.json` | 1280/1024 截图与 22 项检查（由本轮视觉探针刷新，内容与 t13 一致） |
| `review-t6-product.sha256` / `review-t6-client.sha256` | 字节绑定清单 |

---

## 15. 逐条验收（t6 契约）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | 只有说话为输入框；建议可采纳/编辑/忽略、loading/超时/无 key 回退；发送前接地预览有效、幻觉未被绕过；自由文本未匹配符合 spec | **passed** | §3；变异 M02/M12/M11 KILLED；ui preview suggest/claim；键盘缺陷另列 F-01 |
| 2 | JSON 工具不可绕过解锁/schema；错误友好；结果入上下文；错误计步符合 spec；有测试且变异可捕获 | **passed** | §4；变异 M03/M04/M05 KILLED；`toolJsonEditor/hud` 测试；真实浏览器 locked |
| 3 | 5 关 + 沙盒 intended 通关、失败路径有效、评测基于状态、工具逐关解锁 | **passed** | §5；引擎探针 244/244；t16 回归；解锁 [2,4,6,5,8] |
| 4 | 用户模拟失败/无 key 回退、不传隐藏事实、LLM 不计分、无 key 完整可玩 | **passed** | §6；verify/client 34/34；ui preview 无服务端整局；t16；变异 M13 |
| 5 | 效果窗/复盘数据真实、渐进与详细模式符合 spec、指标可复算、无编造 | **failed** | F-02（效果窗接地误报）；F-06/F-07（详细模式缺口）；其余行/指标真实（M10 KILLED） |
| 6 | A1 逐关触发/预警/公平/沙盒；不随机致死/不阻断 intended | **passed** | §7.3；引擎探针；ui preview 预警/气泡/过期 |
| 7 | A2/A3 数据来自引擎、非硬编码 | **failed（A2）** | A3 通过（L2/L4 探针）；A2 见 F-02 |
| 8 | A4/A6 由真实状态计算、实时=结算、习惯下局提醒并持久化、不可伪造 | **passed** | 变异 M14；ui preview habit 链；`HabitDef.check` 真实；O1 观察 |
| 9 | A5 每关一次、退资源/扣分符合、不可撤正确、无刷分、存档刷新自洽 | **passed** | 变异 M07；ui preview undo 链；saveRoundTrip |
| 10 | t3 §5 16 条 deviation 逐条判定（≥5 条给证据） | **passed** | §10（16 条全判，含证据）；新增 4 条未登记缺口列 findings |
| 11 | README 与实现一致、不夸大未验证能力 | **passed** | README 复核（env 占位符/回退/打字/JSON/5 关/命令/已知限制）；无 key 与未验证项如实 |
| 12 | 视觉升级 t9 落地且用真实 view 数据、未改玩法/状态/存档/计分/关卡/LLM、testid/aria/键盘保留、无横向滚动/reduced/focus-visible、有真实截图/无控制台错误 | **passed** | 视觉探针 22/22（归一化）；ui preview 84/84；引擎 mtime/哈希未变；截图 `visual/`；O4 探针环境说明 |
| 13 | 启动序列 t10：首次播放/收拢/跳过/标记/二次不播/重看/不遮挡/不阻断 Tab/reduced 无动效/1280 & 1024 无横向滚动/无控制台错误/不改玩法与存档 schema/现有测试全绿 | **passed** | `tests/ui/intro.test.tsx` 8 条 + visual escape/reduced/USER CAM 检查 + 356 全绿；`src/storage/intro.ts` 独立键；USER CAM pointer-events:none |
| 14 | 存档 v2 迁移/坏档/刷新；键盘/≥1024/focus-visible/reduced 实测；客户端无 key；未改 server/package/vite | **failed（键盘）** | 存档/响应式/焦点/reduced 全 PASS；**F-01 键盘 Enter/Space**；src/dist 无 key；服务端层 38 文件 0 差异 |
| 15 | 独立复跑三闸通过；报告存在并绑定产品面哈希；无 blocker/high 才 pass | **failed** | 三闸全绿（356/0/0）；报告绑定 193 文件哈希；存在 **1 high（F-01）+ 1 medium（F-02）** → needs_revision |

**verdict = needs_revision**；修复 F-01（必须）与 F-02（建议同批）后重新审阅；F-03–F-08 可在同一修复轮处理或由 captain 记录为后续。
