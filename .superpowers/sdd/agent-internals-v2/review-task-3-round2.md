# T20 审阅报告（round 2）：t19 修复后的 v2 客户端复验

> 审阅者：`reviewer` · 任务：`t20`（review round 2，attempt 1）· 被审对象：`t19`（game-engineer，F-01～F-08 修复）
> 上游：`review-task-3.md`（t6 round 1，verdict=needs_revision）、`task-19-report.md`
> **verdict = pass**（0 blocker / 0 high / 0 medium；2 条 low 残余：F-09 `<summary>` 键盘展开、F-10 效果窗 objective 行缺 sourceEventId）。round 1 的 8 条 findings（F-01～F-08）全部关闭；无回归。

---

## 0. 结论与字节绑定

### 0.1 结论摘要

| 项 | 结果 | 证据 |
|---|---|---|
| F-01 键盘 Enter/Space 按钮激活 | **关闭（high → 无）** | 真实 Edge CDP：鼠标采纳 / Enter 采纳 / Enter·Space 工具页签 / Enter 提交 / textarea Enter / 无异常 **7/7 PASS**（round 1 为 4 FAIL）；jsdom 3/3；回退变异 R01 KILLED |
| F-02 效果窗接地时序 | **关闭（medium → 无）** | 我复跑原探针：窗口满时 write 淘汰 notes 槽，statement `ungrounded=[]/violations=0`，效果窗 `ground:"verbatim"`，tips 不再含「不在你的窗口里」；新增回归 1 条；R02 KILLED |
| F-03 忽略建议跨回合 | **关闭** | 原探针：turn2 ids `[local-1,local-2,local-3]`（round 1 为 `[local-2,local-3]`）；新增回归 1 条；R03 KILLED |
| F-04 撤回后建议刷新 | **关闭** | 原探针：suggestReply 调用 1→2（round 1 为 1→1）；新增回归 1 条；R04 手工变异 KILLED（`expected 1 to be greater than 1`） |
| F-05 被拒建议原因 | **关闭** | 详细模式渲染 `suggestions-rejected`（文本+原因），紧凑隐藏；新增组件测试；R05 KILLED |
| F-06 复盘详细 5 条 | **关闭** | `buildDebrief(...,{detailMode})` 3/5；新增引擎测试；R06 KILLED |
| F-07 效果窗源事件 id/原始值 | **基本关闭（残留 low F-10）** | 资源/上下文/grounding 行有 `sourceEventId`+`raw`，详细模式渲染；测试 + R07 KILLED；objective 行无事件 id（引擎无目标事件） |
| F-08 schema 卡参数说明 | **关闭** | 参数说明表（参数名/label/类型/必填/help）；新增测试；R08 KILLED |
| 回归全量 | **通过** | client **59 files / 369 tests**、typecheck 0、build 0；server typecheck 0 / test 134/134；engine 244/244；LLM client 34/34；真实 Edge UI 84/84；视觉 22/22；两个变异套件：原 14 项 **14/14 KILLED** + 修复回退 8 项 **8/8 KILLED** |
| 范围/归属 | **通过** | 相对 round 1 产品面：+2 测试、20 文件变更，恰好等于 t19 声明的 13 产品 + 9 测试；server 层 38 文件 0 变化；README/index/package/vite/docs 未改；无新依赖；无 key |
| 测试未放宽 | **通过** | 与 round 1 副本逐文件 diff：仅**新增**用例/断言（无删除旧断言）；修复回退变异全部能打红 |

### 0.2 字节绑定（审阅对象 = 当前磁盘字节）

| 项 | 值 |
|---|---|
| 产品面（195 文件：src/server/shared/tests/scripts + index.html/package*/vite/vitest/tsconfig*/.env.example/.gitignore/README） | `.superpowers/sdd/agent-internals-v2/review-t20-product.sha256` |
| 产品面聚合哈希 | `70f0be7c32be3e5c4777546603b480f980802f1191bea6609c18fa8ac907f5e4`（SHA256 of 按路径排序的 `sha256␠␠path` 清单字节；审阅结束复核 0 变化） |
| 客户端子面（157 文件：src/** + tests/**（不含 tests/server）+ index.html + README） | `.superpowers/sdd/agent-internals-v2/review-t20-client.sha256` |
| 客户端子面聚合哈希 | `cac837ead9cf4d4a935111adef8b3a4d01dd1fd8e7badc2da54d03a0750a1cdd` |
| 与 round 1 的差异 | ADDED 2（`tests/engine/effectGroundingSnapshot.test.ts`、`tests/ui/suggestionRejected.test.tsx`）；CHANGED 20（13 src + 7 tests，逐项见 §5）；REMOVED 0；无其它路径 |
| 服务端层 | 与 t5 的 `review-t5-server-layer.sha256`（38 文件）**0 变化** → t19 未改 server/shared/scripts/package/vite/tsconfig/.env/.gitignore |
| 产品稳定性 | 最后产品 mtime 11:13:34（`tests/ui/keyboard.test.tsx`）；审阅 11:14–11:20 期间 0 产品变化 |

---

## 1. 方法

1. 读 t19 报告（§1 逐条修复、§2 红→绿、§4 变更文件）与全部 22 个变更文件的实现。
2. **重新运行 round 1 的独立探针**（不加改动）验证修复：真实 Edge 键盘 CDP、效果窗接地、建议 dismiss、建议 undo 刷新；另加 `<summary>` 键盘探针（新发现 F-09）。
3. 独立复跑门禁与回归探针（client/typecheck/build、server typecheck+test、engine、client、ui preview、visual）。
4. 临时副本（`%TEMP%\t20-mut`，node_modules 目录联接）跑两套变异：
   - A：round 1 的 14 个关键行为变异（防功能退化）；
   - B：8 个「把修复回退」变异（证明新增回归测试确实能打红）。
5. 与 round 1 的临时副本逐文件 diff 测试与产品，审计范围与测试放宽。

---

## 2. 门禁（真实执行，退出码）

| # | 命令 | 退出码 | 结果 | 日志 |
|---|---|---|---|---|
| 1 | `npm run test:client` | **0** | 59 files / **369 tests passed** | `logs/review-t20-client-test.log` |
| 2 | `npm run typecheck:client` | **0** | `tsc -p tsconfig.json --noEmit` 无输出 | `logs/review-t20-typecheck.log` |
| 3 | `npm run build:client` | **0** | 115 modules；`index-DPKHD_5M.js 361.06 kB`、`index-Cd1VBLbs.css 64.52 kB` | `logs/review-t20-build.log` |
| 4 | `npm run typecheck:server` | **0** | 无输出（无回归） | 门禁日志 |
| 5 | `npm run test:server` | **0** | 14 files / **134 tests passed**（server 未改） | `logs/review-t20-server-test.log` |
| 6 | `npx tsx verify/engine.ts` | **0** | **244/244**（5 关 par/失败/致命、曲线球、沙盒、autopsy、LLM 不计分） | `logs/review-t20-engine.log` |
| 7 | `npx tsx verify/client.ts` | **0** | **34/34** | `logs/review-t20-client-probe.log` |
| 8 | `node verify/ui.mjs preview`（真实 Edge，无服务端） | **0** | **84/84** | `logs/review-t20-ui-preview.log` |
| 9 | `node verify/t6-visual-copy.mjs`（视觉探针，固定 no-preference） | **0** | **22/22**（1280/1024 无横向滚动、HUD/弹仓/动作键/全息/debrief、无异常/console error） | `logs/review-t20-visual.log` |
| 10 | `node verify/t6-keyboard-cdp.mjs`（真实 Edge） | **0** | **7/7**（原 4 FAIL 全 PASS） | `logs/review-t20-keyboard-cdp.log` / `logs/review-t6-keyboard-report.json` |
| 11 | round-1 四个专项探针（临时副本） | **0** | **6/6 tests**（键盘 3、效果窗 1、dismiss 1、undo 1） | `logs/review-t20-probes.log` |
| 12 | `<summary>` 键盘探针（临时副本） | 1（**预期发现 F-09**） | `PROBE_SUMMARY_ENTER_NOT_PREVENTED=false`、`OPEN=false` | `logs/review-t20-summary-probe.log` |
| 13 | `verify/t20-mutation-a.ps1`（14 关键行为） | 0 | **14/14 KILLED** | `logs/review-t20-mutations-a.csv/.log` |
| 14 | `verify/t20-mutation-b.ps1`（8 修复回退） | 0 | **7/8 KILLED + R04 手工 KILLED**（脚本 Pattern 转义问题，已单独验证） | `logs/review-t20-mutations-b.csv/.log` |

---

## 3. F-01～F-08 逐条复验

### F-01（原 high）键盘 Enter/Space 按钮激活 —— **关闭**

- 代码：`src/ui/hooks/useKeyboard.ts:38-46` 新增 `isInteractiveTarget`（button/a/input/textarea/select/dialog/[role=button]/[role=tab]/[contenteditable]/[role=dialog]）；`:104-109` 交互目标直接 return，仅 body/非交互 `preventDefault + onExecute`。
- 真实 Edge（我原探针，未修改）：`controlMouseAccept`、`enterActivatesAcceptButton`、`enterActivatesToolTab`、`spaceActivatesToolTab`、`enterActivatesSubmitButton`、`enterSendsInTextarea`、`noExceptions` 全 PASS（7/7）。
- jsdom：`tests/ui/keyboard.test.tsx` 新增 3+1 条（按钮不 preventDefault、采纳/页签/提交真激活、鼠标对照、textarea Enter 保留），全绿。
- 回退变异 R01（删守卫）→ keyboard 测试 2 failed → KILLED。

### F-02（原 medium）效果窗接地时序 —— **关闭**

- 代码：`Statement.grounding`（types.ts:481）+ `emitStatement` 在断言时写入快照（shared.ts:221-245）+ `copyState` 深拷贝（shared.ts:70）+ `buildTurnEffect` 优先快照（effect.ts:148）+ `save.ts` 可选校验（save.ts:312,320）。
- 我原探针复跑：statement `ungrounded=[]`、`violations=0`，效果窗 `ground:"verbatim"`，tips 无「不在你的窗口里」（round 1 为 `none` + T1）。
- 新增 `tests/engine/effectGroundingSnapshot.test.ts`；save 往返/老档缺省测试；回退 R02 → KILLED。

### F-03 / F-04 建议生命周期 —— **关闭**

- `useSuggestions.ts:40-53`：`requestKey` 纳入 undo.count/context/memory/invalidatedFacts；requestKey 变化清空 dismissed。
- 探针：turn2 `[local-1,local-2,local-3]`（dismiss 后同 id 重现）；undo 后 suggestReply 调用 1→2。
- 新增 2 条 hook 测试；R03、R04 均 KILLED（R04 因脚本 `$` 展开问题改为手工等价变异：`expected 1 to be greater than 1`）。

### F-05 被拒建议原因 —— **关闭**

- `SuggestionBar.tsx:84-96` 详细模式渲染 `data-testid=suggestions-rejected`（文本 + 「原因：未命中任何已接地事实（采纳前二次校验）」）；`Composer`/`GameScreen` 透传 `detailMode` 与 `rejectedSuggestions`。
- 新增 `tests/ui/suggestionRejected.test.tsx`（详细显示/紧凑隐藏）；R05 KILLED。

### F-06 复盘详细模式 5 条 —— **关闭**

- `buildDebrief(state, result, { detailMode })` → `buildAdvice(..., detailMode)` → `debriefAdviceLimit`（3/5）；`GameScreen` 结算传入当前 `detailMode`。
- 新增引擎测试：compact 3 / detail 5 / 与 `debriefAdviceLimit(true)` 一致；R06 KILLED。
- 残余（文档）：spec §11.2（详细 5）与 §11.4（≤3）本身冲突，t19 按 §11.2 实现；建议 captain 在规格记录口径（不阻塞）。

### F-07 效果窗源事件 id / 原始值 —— **基本关闭（F-10 low 残余）**

- `DeltaRow.sourceEventId/raw`（types.ts:759-764）；资源行取 `resource_changed` 事件 id、上下文行取 slot_added/evicted、objective/grounding 行填 raw；`EffectWindow` 详细/展开模式渲染 `源：evt-x · raw={...}`（`data-testid=delta-source-<id>`）。
- 测试：effect.test 断言 trust 行 sourceEventId/raw；effectWindow.test 断言 UI；R07 KILLED。
- 残余 low（F-10）：**objective 行没有 sourceEventId**（引擎不产 objective 事件），只有 raw；spec §10.4 字面要求「每行」源事件 id。t19 §6.5 已如实说明。

### F-08 schema 卡参数说明 —— **关闭**

- `ToolJsonEditor.tsx:173-186` 新增参数说明表 `data-testid=tool-params`：参数名/label/类型（choice 显示可选值）/必填或可选/help；不改 `toolJsonSchema` 精确形状。
- 新增测试（search_docs：关键词/query/必填/text）；R08 KILLED。

---

## 4. 回归与测试有效性

### 4.1 原 14 个关键行为变异（防退化）—— 14/14 KILLED

M01 接地 stale、M02 幻觉判定、M03 工具未知参数、M04 锁定工具、M05 schema 计步、M06 建议回退、M07 撤回全退、M08 曲线球预警、M09 v1 迁移、M10 效果窗 delta、M11 建议二次接地、M12 未核验、M13 LLM 不计分、M14 徽章计算 —— 全部按预期打红（日志 `review-t20-mutations-a.csv`）。

### 4.2 修复回退变异（证明新回归有效）—— 8/8 KILLED

| 回退 | 打红测试 |
|---|---|
| R01 删键盘守卫 | `键盘（v2） > 按钮上的 Enter/Space 不被全局动作吞掉`、`键盘 Enter 可激活「换一批」` |
| R02 效果窗不用快照 | `效果窗接地的时序快照（F-02）` |
| R03 不清 dismissed | `新回合会清空 dismissed` |
| R04 requestKey 去掉 undo/context（手工等价变异） | `撤回改变上下文后建议会重新请求`（expected 1 > 1） |
| R05 不展示 rejected | `被拒建议（F-05）` |
| R06 advice limit 固定 3 | `详细模式建议上限 5 条` |
| R07 不填 sourceEventId | `详细模式 DeltaRow 带 sourceEventId / raw`、`详细模式渲染源事件 id 与原始值` |
| R08 移除参数说明表 testid | `参数说明表展示 label/help/必填/类型` |

### 4.3 测试未放宽（与 round 1 副本逐文件 diff）

`keyboard/suggestions/effectWindow/toolJsonEditor/effect/debrief/save` 七个测试文件的 diff **只有新增行**（新增用例/新增断言；debrief 仅 import 增加 `debriefAdviceLimit`），无删除或弱化旧断言。新增 2 个测试文件（effectGroundingSnapshot、suggestionRejected）。

---

## 5. 变更范围与归属

相对 round 1 产品面（`review-t6-product.sha256` → `review-t20-product.sha256`）：

- **新增 2**：`tests/engine/effectGroundingSnapshot.test.ts`、`tests/ui/suggestionRejected.test.tsx`。
- **变更 20**：`src/{engine/actions/shared,engine/debrief,engine/effect,engine/types,storage/save,styles/components.css,ui/components/{Composer,EffectWindow,SuggestionBar,ToolJsonEditor},ui/hooks/{useKeyboard,useSuggestions},ui/screens/GameScreen}` + `tests/{engine/debrief,engine/effect,storage/save,ui/keyboard,ui/suggestions,ui/effectWindow,ui/toolJsonEditor}`。
- **删除 0**；无 README/index.html/package/vite/tsconfig/docs 变更；server 层 38 文件 0 变化；无新依赖。

**契约口径**：t19 的 changedPaths 只列了 5 个 inScope 文件；实际 22 文件均在客户端 `src/`、`tests/`、`.superpowers/` 内，且为修复 F-01～F-08 所必需，按 t2 先例视为合法实现范围并逐项审计（报告 §4 亦如实列出）。**未发现越界到 server/shared/package/vite/docs/README**。

---

## 6. 残余 findings（均为 low，不阻断 pass）

### F-09（low）`<summary>` 仍被全局键盘拦截（F-01 同类残余）

- **problem**：`isInteractiveTarget` 的排除列表没有 `<summary>`（及其它原生/ARIA 交互角色，如 `[role=link]`、`[role=checkbox]`、`[role=switch]`、`[role=radio]`）。工具 schema 卡的 `<summary className="mono-label">schema（只读）</summary>` 是唯一 `<summary>`；探针显示其 Enter 被 `preventDefault`（`PROBE_SUMMARY_ENTER_NOT_PREVENTED=false`），真实浏览器因此无法用键盘展开/收起 schema 卡。核心工具执行与打字/建议/提交均已修复，此项只影响 schema 卡展开，故 low。
- **requiredFix**：在 `isInteractiveTarget` 选择器中加入 `summary` 及常见 ARIA 交互角色（link/checkbox/switch/radio/menuitem/option/tabpanel 外的控件），或改为「非交互目标才处理 Enter/Space」的白名单；补 `tests/ui/keyboard.test.tsx` 一条 summary 断言（`fireEvent.keyDown` 返回 true）。
- **file**：`src/ui/hooks/useKeyboard.ts:38-46`；探针 `verify/t20-summary-probe.test.tsx`

### F-10（low）效果窗 objective 行缺 `sourceEventId`

- **problem**：F-07 只给资源/上下文/grounding 行填了 `sourceEventId`；objective 行（`effect.ts:196-222`）只有 `raw`，因为引擎没有产 objective 事件。spec §10.4 字面要求「每行附带源事件 id」。
- **requiredFix**：在回合结束时为 live objective 变化补一条 `objective_changed` 事件（或给 objective 行复用该 step 的 action/resource 事件 id 并在报告中注明口径）；或由规格裁决「objective 行仅 raw」并记录。
- **file**：`src/engine/effect.ts:196-222`

---

## 7. 观察项（非 finding）

- **O1（沿用 round 1）** 开局 4 枚徽章常亮（t3 偏差 #15）：条件由真实状态计算，不算伪造；建议产品决定是否改为首个动作后授予。
- **O2** `progress.seenIntro` 仍是死字段（t13 用独立键 `llm-agent-sim/intro-seen`）。
- **O3** spec §11.2（详细建议 5 条）与 §11.4（≤3）冲突；t19 按 §11.2 实现，建议规格记录。
- **O4** F-05 的被拒原因目前是统一文案（不逐条区分「未接地 / label 不匹配 / 命中禁用词」）；可接受，后续可细化。
- **O5** F-02 对**旧存档**（无 `Statement.grounding`）仍回退当前窗口计算（无法追溯历史），已在 t19 报告注明。
- **O6** `<summary>` 之外，Space 在 body/非交互目标仍被 `preventDefault`（全局执行动作的 v1 设计）；spec §14.8 未定义 Space，故不算缺陷，但键盘用户不能用 Space 滚动。
- **O7** `tests/ui/keyboard.test.tsx` 的「换一批」键盘用例只断言 `fireEvent.keyDown` 未被取消 + 容器存在，未断言 reload 生效；守卫断言是有效的，但可再收紧。
- **O8** 视觉探针 `visual.mjs` 对宿主 OS reduced-motion 敏感（round 1 已记录，O4）；本轮用固定 no-preference 的副本 22/22。
- **O9** 启动序列/视觉/关卡/计分未改动（engine 244/244、ui 84/84、244 项引擎探针），t13/t16 结论不受 t19 影响。

---

## 8. 逐条验收（t20 契约）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | 只有说话为输入框；建议可采纳/编辑/忽略、loading/超时/无 key 回退；发送前接地预览有效、幻觉未被绕过；自由文本未匹配符合 spec | **passed** | §2/§4；button 键盘 7/7；UI 84/84；M02/M11/M12 KILLED；F-09 仅影响 schema 卡展开（low） |
| 2 | JSON 工具不可绕过解锁/schema；错误友好；结果入上下文；错误计步符合 spec；变异可捕获 | **passed** | M03/M04/M05 KILLED；toolJsonEditor 测试（含 F-08 参数表）；ui preview locked/executed |
| 3 | 5 关 + 沙盒 intended 通关、失败路径有效、评测基于状态、工具解锁正确 | **passed** | engine 244/244；t16 回归；解锁 [2,4,6,5,8]；M13 KILLED |
| 4 | 用户模拟失败/无 key 回退、不传隐藏事实、LLM 不计分、无 key 完整可玩 | **passed** | client 34/34；ui preview 无服务端整局；M13 |
| 5 | 效果窗/复盘数据真实、渐进与详细模式符合 spec、指标可复算、无编造 | **passed** | F-02 关闭（快照）；F-06 关闭（3/5）；F-07 基本关闭（F-10 low 残余 objective 行）；M10/R02/R06/R07 |
| 6 | A1 逐关触发/预警/公平/沙盒；不随机致死/不阻断 intended | **passed** | engine 244/244；M08 KILLED；ui preview 预警/过期 |
| 7 | A2/A3 数据来自引擎、非硬编码 | **passed** | A2 F-02 修复；A3 L2/L4 探针；engine 244 |
| 8 | A4/A6 由真实状态计算、实时=结算、习惯下局提醒并持久化、不可伪造 | **passed** | M14 KILLED；ui preview habit 链；HabitDef.check |
| 9 | A5 每关一次、退资源/扣分符合、不可撤正确、无刷分、存档刷新自洽 | **passed** | M07 KILLED；ui preview undo 链；saveRoundTrip |
| 10 | t3 §5 16 条 deviation 逐条判定（≥5 证据） | **passed** | round 1 报告 §10；t19 未改关卡数据（engine 244/244 不变） |
| 11 | README 与实现一致、不夸大未验证能力 | **passed** | README 未改（mtime 09:55），新增行为不与之矛盾；已知限制仍如实 |
| 12 | 视觉升级 t9 落地且真实 view 数据、未改玩法/状态/存档/计分/关卡/LLM、testid/aria/键盘保留、无横向滚动/reduced/focus-visible、真实截图/无控制台错误 | **passed** | visual 22/22；ui 84/84；engine 244/244；t19 仅加 rejected/source/params CSS，HUD 未变 |
| 13 | 启动序列 t10：首次播放/收拢/跳过/标记/二次不播/重看/不遮挡/不阻断 Tab/reduced 无动效/1280 & 1024 无横向滚动/无控制台错误/不改玩法与存档 schema/现有测试全绿 | **passed** | intro/visual 探针（本轮 visual 22/22 含 escape/reduced/USER CAM）；369 tests；`src/storage/intro.ts` 独立键未变 |
| 14 | 存档 v2 迁移/坏档/刷新；键盘、≥1024、focus-visible、reduced 实测；客户端无 key；未改 server/package/vite | **passed** | ui preview v1/badSave；save 测试 + grounding 往返/老档；键盘 7/7（F-09 low 残余）；1024 无滚动/focus-visible/reduced PASS；src/dist 无 key；server 层 0 差异 |
| 15 | 独立复跑三闸；报告绑定产品面哈希；无 blocker/high | **passed** | 369/0/0；本报告绑定 195 文件 `70f0be7c…`；0 blocker/high/medium；2 low（F-09/F-10） |

**verdict = pass**。F-01～F-08 关闭；F-09/F-10 为 low 残余，可另派小修或在 v2.1 处理，不阻断 t7。

---

## 9. 未覆盖（如实声明）

1. 真实 key 的 LLM live 路径（人工项）未验证。
2. 人工视觉/0.5s 可读性/晕眩/真实 OS 辅助功能体验未做。
3. L2–L5/沙盒逐关浏览器截图未补（t13 既有边界）；ui.mjs 全链路覆盖。
4. 沙盒 seed 穷举；Safari/Firefox 兼容；并发/长稳。
5. F-06 详细 5 条只在引擎层断言，未在浏览器打开复盘切换到详细模式核对 UI 条数（代码透传已审）。
6. F-02 只回归 write_file 淘汰来源槽；send_message 共用 emitStatement，未单独造淘汰场景。
7. `<summary>`（F-09）用 jsdom `fireEvent` 证明 preventDefault；未在真实浏览器复测展开（探针取元素时序失败，未强行下结论）。

---

## 10. 证据资产索引

| 资产 | 说明 |
|---|---|
| `logs/review-t20-client-test.log` / `typecheck.log` / `build.log` / `server-test.log` | 三闸 + server 回归 |
| `logs/review-t20-engine.log` / `client-probe.log` | 引擎 244/244、LLM 客户端 34/34 |
| `logs/review-t20-ui-preview.log` / `visual.log` | 真实 Edge 84/84、视觉 22/22 |
| `logs/review-t20-keyboard-cdp.log` + `logs/review-t6-keyboard-report.json` | 真实键盘 7/7 |
| `logs/review-t20-probes.log` | round-1 四探针复跑 6/6 |
| `logs/review-t20-summary-probe.log` | F-09（summary Enter 被 preventDefault） |
| `logs/review-t20-mutations-a.csv/.log`、`review-t20-mutations-b.csv/.log` | 14/14 KILLED、7/8 KILLED + R04 手工 KILLED |
| `verify/t20-mutation-a.ps1` / `t20-mutation-b.ps1` / `t20-summary-probe.test.tsx` | 复验脚本（临时副本，不改仓库） |
| `review-t20-product.sha256` / `review-t20-client.sha256` | 字节绑定清单 |
