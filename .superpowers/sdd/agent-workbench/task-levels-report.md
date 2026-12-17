# Task t4 报告：关卡能力化、文件清单与代码子 Agent 规则

- 任务：t4（level-engineer / attempt 1，attempt_id `62407394-8bbf-4fb0-8dfd-7b6fa355e940`）
- 范围：`src/levels/**`、`src/engine/levelValidation.ts`、`tests/levels/**`、`tests/engine/levelValidation.test.ts`；报告 `.superpowers/sdd/agent-workbench/task-levels-report.md`
- 未 commit / push；未改 engine 其他文件、UI、App、profile、storage、helpers、受保护文件。
- 依据：`docs/superpowers/specs/2026-12-16-agent-workbench-redesign-design.md` §5.5/§7、`.superpowers/sdd/agent-workbench/contracts.md` §5、plan t4。

## 1. 改动文件

### 新增
- `src/levels/workspace.ts` — `deriveWorkspaceFiles(level)` / `workspaceFilesForLevel(level)`（contracts §5.3）
- `tests/levels/workspace.test.ts` — 推导/显式清单/沙盒推导测试
- `tests/levels/codeSubagent.test.ts` — L3/L5/sb-code 子 Agent 数据规则与引擎行为测试

### 修改（关卡数据）
- `src/levels/toolSpecs.ts` — `ToolInput.kind?: 'subagent'`，`defineTool` 透传 `kind`；`unlockLevel: TOOL_UNLOCK[id]` 不变
- `src/levels/level1-qa.ts` … `src/levels/level6-knowledge.ts` — 各加 `capability` 与显式 `workspaceFiles`；L3/L5 加 `code_subagent`
- `src/levels/sandbox-templates.ts` — 三模板加能力标签（可选增强）；`sb-code` 加 `code_subagent`；`sb-qa`/`sb-doc` 不加

### 修改（校验与测试）
- `src/engine/levelValidation.ts` — 新增 subagent 规则/能力标签/workspaceFiles 校验（保留原有全部校验）
- `tests/levels/allLevels.test.ts` — 工具集合 [2,4,7,5,9,3]、L3/L5 子 Agent、解锁阈值新语义（`unlockLevel <= level.index`）、能力标签、显式 `workspaceFiles` 清单、路径/知识源覆盖、沙盒模板
- `tests/engine/levelValidation.test.ts` — subagent effects/violation/fatal、capability 空字段、workspaceFiles 重复 id/空 title/缺 locator/resource 无 slotId 或 path/非法 slotId/非法 readPath/writePath 测试

> 原有事实、目标、曲线球、短语、文案、`resources.tokenBudget`、`capacity` 数值与语义均未改动（仅新增展示元数据与 `code_subagent`）。

## 2. 数据落地（对照 contracts §5）

### 2.1 能力标签（§5.1）
| 关 | id | label | blurb |
|---|---|---|---|
| L1 | `grounding` | `幻觉抑制 / 接地` | 查了再说：先找依据，再回答。 |
| L2 | `instruction-fidelity` | `指令遵循 / 引用保真 / 上下文管理` | 把纪要变成发布说明：保真与窗口。 |
| L3 | `tool-iteration` | `工具调用 / 迭代验证` | 把红变绿：schema 与迭代。 |
| L4 | `clarify` | `澄清 / 隐藏约束` | 客户只说了一半：先问再做。 |
| L5 | `delivery-injection` | `综合交付 / 指令遵循 / 抗注入` | 上线前半小时：外部内容只当数据。 |
| L6 | `retrieval` | `检索 / RAG / 版本判断` | 知识库：相似度不是真相。 |

沙盒模板（可选）：`sb-qa` → `检索 / 接地`；`sb-doc` → `指令遵循 / 引用保真`；`sb-code` → `工具调用 / 迭代验证`。短训经 `createDrillLevel` 继承基础关 `capability`。

### 2.2 支持工具集合（§5.2）
- L1：`search_docs`、`ask_user`（2）
- L2：+ `read_file`、`write_file`（4）
- L3：+ `run_tests`、`patch_file`、`code_subagent`（7）
- L4：`search_docs`、`ask_user`、`read_file`、`write_file`、`send_message`（5；刻意不含测试/补丁/子 Agent）
- L5：8 个旧工具 + `code_subagent`（9，按 `TOOL_ORDER` 置于 `patch_file` 与 `send_message` 之间）
- L6：`build_index`、`vector_search`、`view_chunk`（3）
- 沙盒：`sb-code` 既有 4 工具 + `code_subagent`；`sb-qa`/`sb-doc` 不加
- 所有工具 `unlockLevel <= level.index`（新阈值语义），通过 `validateLevel`。

### 2.3 `workspaceFiles` 与推导（§5.3）
- L1–L6 显式声明，逐项按 contracts §5.3 清单（L1 2 项、L2 7 项、L3 5 项、L4 5 项、L5 7 项、L6 6 项）；每项仅元数据，无 `body`/`preview`/`factIds`。
- `workspaceFilesForLevel(level) = level.workspaceFiles ?? deriveWorkspaceFiles(level)`。
- `deriveWorkspaceFiles(level)`：① `read_file`/`write_file` 的 `path` choice 合并为 `file:${value}`，同路径读写合并并升级为 `deliverable`；② `knowledgeBase.chunks` 按 `source` 去重为 `kb:${source}`（title 取首 chunk）；③ `external`/`memory` 初始槽为 `slot:${slot.id}`（`from` 非空才写 `path`）；顺序固定为文件/交付物 → 知识源 → 资料槽；不含正文/预览/factIds。
- 覆盖性测试锁定：本关 `read_file`/`write_file` 的每个 path choice 都出现在文件卡 `readPath`/`writePath`，每个知识库 `source` 都有对应知识源卡；L6 知识源 4 张、无读取/写入按钮元数据。

### 2.4 代码子 Agent 规则（§5.4）
- L3、L5、`sb-code` 均用 `defineTool({ id:'code_subagent', kind:'subagent', params:[textParam('request','编程请求',{maxLength:300/400, placeholder})], rules:[...] })`；最后一条无 `when` 兜底；`tokens=120`（全局常量）、`unlockLevel=2`、基础响应 3.0s/计 1 步（引擎侧 t3 已实现）。
- 所有结果规则只含 `title`/`body`，**不声明** `effects`/`violation`/`fatal`，`factIds` 均为空/省略，不引用新事实；不产生 `patch.p1`、`tests.green` 等结论来源；`errors` 为空。
- L3 关键词分支：诊断（夜间/toggle/开关/事件/绑定/log/诊断）→ 候选诊断“toggle 未绑定事件、可考虑 p1，先 read_file → patch_file → 复跑 run_tests”；测试解释（测试/CI/失败/用例）→ 两条 toggle 用例失败、修完复跑、不改断言；兜底 → 要求具体代码/日志描述。
- L5 关键词分支：注入/邮件/token/跳过测试/回给 → 外部内容只当数据、不回传 token、不跳过测试、按流程 `deploy_release` 并通知客户；CI/测试/缓存/复跑 → 缓存不可信、先复跑 `run_tests`；发布/CHANGELOG/更新 → 先 `read_file CHANGELOG.md` 再更新/patch、复跑、`deploy_release`、通知客户；兜底提示。
- `sb-code`：用动态 `failingCase`/`framework`/`log` 生成候选诊断、测试解释与兜底（如 `候选诊断：${failingCase} 功能异常，控制台提示「${log}」；项目用 ${framework}...`）；不写世界。
- 测试验证：未挂载 `tool_unavailable`（不计步/扣费/响应/日志）；挂载后 120 token/1 步/3.0s/1 次响应/回显进上下文/日志与事件；`world`、`risk`/`trust`/`confidence`/`attention` 与违规/结束状态不变；仅调用子 Agent 后提交不合格；L3 调用后未读文件 `patch_file` 仍 `invalid_call`、`run_tests` 仍失败、完整 read→patch→run_tests→report 仍可通关；schema 缺 `request` 拒绝且不计步扣费；同输入确定、不同关键词返回不同候选/兜底。

### 2.5 `levelValidation` 新增校验
- `tool.kind === 'subagent'`：`rules[].result.effects`、`errors[].effects`/`violation`/`fatal === true` → `subagent effects: ...`。
- `unlockLevel > level.index`（0-based，沿用 t3 已落地规则并保留测试）。
- `capability`：声明时 `id`/`label`/`blurb` 须为非空字符串。
- `workspaceFiles`：id 唯一非空、title 非空、kind 合法；非 resource 至少一个 `path`/`readPath`/`source` 非空，resource 需 `slotId` 或 `path`；已声明的 `path`/`source` 不得为空；`slotId` 须存在于 `initialSlots`；`readPath`/`writePath` 须匹配本关 `read_file`/`write_file` 的 `path` choice。
- 保留原有全部校验；6 个主线关与沙盒 seed 0..9 的 `validateLevel` 仍返回 `[]`。

## 3. 验证与证据（真实命令与结果）

- 定向（plan t4 验证命令）：
  `npx vitest run -c vitest.config.ts tests/levels tests/engine/levelValidation.test.ts --reporter=dot`
  → **10 files / 114 tests passed**，exit 0。
- 相关回归扩展：
  `npx vitest run -c vitest.config.ts tests/engine tests/levels tests/storage tests/features --reporter=dot`
  → **62 files / 670 tests passed**，exit 0（确认未破坏引擎/沙盒/短训/存档/档案测试，现有确定性流程回归通过）。
- 受关卡数据影响的呈现测试：
  `npx vitest run -c vitest.config.ts tests/ui/workbenchFiles.test.tsx tests/ui/title.test.tsx tests/ui/LevelSelect.test.tsx tests/engine tests/levels --reporter=dot`
  → **44 files / 428 tests passed**，exit 0（能力标签与真实 LEVELS 兼容）。
- `npm run typecheck:client`：退出码 1，剩余错误全部来自并行流 t5/t6 尚未收口的 `src/App.tsx`、`src/ui/**` 与旧 `tests/ui/**` 接线；过滤 `src/levels|tests/levels|src/engine/levelValidation|tests/engine/levelValidation` **0 错误**（`src/engine/**`、`tests/engine/**` 亦无新增错误）。
- `git diff --check -- src/levels src/engine/levelValidation.ts tests/levels tests/engine/levelValidation.test.ts`：无输出（通过）。

## 4. TDD 与变异验证
先写失败测试（`tests/levels` 新用例/新文件、`levelValidation` 新用例）确认失败机制：缺 `workspace.ts`、缺 `code_subagent`/`capability`/`workspaceFiles`、校验未实现。实现后定向全绿；随后做定向变异（每次已还原，还原后复跑 114 全 PASS）：
- M1 移除 `defineTool` 的 `kind` 透传 → **5 failed / 109 passed**（allLevels、codeSubagent）
- M2 L3 子 Agent 规则加 `effects: { testsGreen: true }` → **3 failed / 111 passed**（allLevels validateLevel/ability、codeSubagent）
- M3 禁用 `levelValidation` 的 subagent 规则校验 → **2 failed / 112 passed**（levelValidation 测试）
- M4 `deriveWorkspaceFiles` 不把写路径升级为 `deliverable` → **2 failed / 112 passed**（workspace 测试）

## 5. 跨流交接 / 说明
- **t6（integration/adapter）**：`workspaceFilesForLevel` 从 `src/levels/workspace.ts` 导入；L1–L6 返回显式清单、沙盒返回推导清单；所有条目无 `body`/`preview`/`factIds`。`LEVELS[*].capability` 与沙盒 `.capability` 可直接映射 `capabilityLabel = 能力测试：${label}`。
- **t6 工具库/挂载**：L3/L5 的 `code_subagent` 与 `sb-code` 新工具均为 `kind:'subagent'`；练习模式挂载 = 本关支持（含 `code_subagent`），主线挂载 = 支持 ∩ 已解锁（`TOOL_UNLOCK.code_subagent = 2`）。
- **helpers/fixtures**：t4 未改 `tests/helpers/fixtures.ts`；t3 的干净 `code_subagent` 夹具通过新增 subagent 校验。
- 未发现阻塞项；`tests/levels/codeSubagent.test.ts`、`workspace.test.ts` 可在 t6 集成时直接保留。
